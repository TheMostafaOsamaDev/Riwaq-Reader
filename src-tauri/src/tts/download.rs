//! Installing a model: download every file, check it, then make it live in
//! one rename.
//!
//! Each file streams to `<version>.tmp/<path>.part`. A `.part` that is
//! already there (a cancelled or dropped download in this session) resumes
//! with a `Range` request. A file is only renamed into place after its size
//! and sha256 match the manifest. Once all files are in, the `.tmp` folder
//! is renamed to `<version>` and installed.json is updated. A failure at
//! any step leaves the previous install, if any, untouched.
//!
//! Files come straight from the model authors' hosting (Hugging Face); the
//! pinned commit in the URL and the sha256 here are what make that safe.

use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use super::manifest::{ManifestFile, ManifestModel};
use super::store::{self, InstalledModel, InstalledState, TMP_SUFFIX};

/// How often progress is reported at most. Downloads are hundreds of MB;
/// an event per chunk would flood the webview bridge.
const PROGRESS_EVERY: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub id: String,
    pub bytes: u64,
    pub total: u64,
    /// "download" | "verify" | "done" | "failed" | "cancelled"
    pub phase: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum InstallError {
    Cancelled,
    /// The file arrived but isn't the one the manifest pinned. Shown to the
    /// user as "the file check didn't match".
    Checksum {
        path: String,
    },
    Network(String),
    Disk(String),
    Invalid(String),
}

impl std::fmt::Display for InstallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            InstallError::Cancelled => write!(f, "cancelled"),
            InstallError::Checksum { path } => write!(f, "checksum mismatch: {path}"),
            InstallError::Network(e) => write!(f, "network: {e}"),
            InstallError::Disk(e) => write!(f, "disk: {e}"),
            InstallError::Invalid(e) => write!(f, "invalid: {e}"),
        }
    }
}

fn disk(e: std::io::Error) -> InstallError {
    InstallError::Disk(e.to_string())
}

pub fn client(app_version: &str) -> Result<reqwest::Client, String> {
    // No overall timeout: a 600 MB model on a slow link is legitimately
    // slow. A stalled connection is caught by the read timeout instead.
    reqwest::Client::builder()
        .user_agent(format!("Riwaq/{app_version}"))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())
}

fn sha256_file(path: &Path) -> Result<String, InstallError> {
    let mut f = fs::File::open(path).map_err(disk)?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).map_err(disk)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}

/// Download one file to `dest`, resuming a `.part` if present. `done` is
/// the byte count of files already finished, so progress covers the whole
/// model rather than restarting per file.
async fn fetch_file(
    client: &reqwest::Client,
    file: &ManifestFile,
    dest: &Path,
    cancel: &AtomicBool,
    done: u64,
    report: &mut (dyn FnMut(u64) + Send),
) -> Result<(), InstallError> {
    let part = PathBuf::from(format!("{}.part", dest.display()));
    if let Some(parent) = part.parent() {
        fs::create_dir_all(parent).map_err(disk)?;
    }
    let mut have = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if have > file.bytes {
        // Bigger than the real file: not a prefix of it. Start over.
        fs::remove_file(&part).map_err(disk)?;
        have = 0;
    }

    if have < file.bytes {
        let mut req = client.get(&file.url);
        if have > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
        }
        let mut resp = req
            .send()
            .await
            .map_err(|e| InstallError::Network(e.to_string()))?;
        let status = resp.status();
        let append = if status == reqwest::StatusCode::PARTIAL_CONTENT {
            true
        } else if status.is_success() {
            // The server ignored the Range and sent the whole file.
            have = 0;
            false
        } else {
            return Err(InstallError::Network(format!(
                "{}: HTTP {status}",
                file.path
            )));
        };

        let mut out = fs::OpenOptions::new()
            .create(true)
            .write(true)
            .append(append)
            .truncate(!append)
            .open(&part)
            .map_err(disk)?;
        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| InstallError::Network(e.to_string()))?
        {
            if cancel.load(Ordering::Relaxed) {
                out.flush().map_err(disk)?;
                return Err(InstallError::Cancelled);
            }
            if have + chunk.len() as u64 > file.bytes {
                // More than the manifest says: not our file. Don't let a
                // wrong or hostile response fill the disk.
                drop(out);
                let _ = fs::remove_file(&part);
                return Err(InstallError::Checksum {
                    path: file.path.clone(),
                });
            }
            out.write_all(&chunk).map_err(disk)?;
            have += chunk.len() as u64;
            report(done + have);
        }
        out.flush().map_err(disk)?;
    }

    if have != file.bytes || sha256_file(&part)? != file.sha256 {
        let _ = fs::remove_file(&part);
        return Err(InstallError::Checksum {
            path: file.path.clone(),
        });
    }
    fs::rename(&part, dest).map_err(disk)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Install `model` under `root` (the voices folder) and record it in
/// installed.json. Replaces an older installed version of the same id only
/// after the new one is complete.
pub async fn install(
    client: &reqwest::Client,
    root: &Path,
    model: &ManifestModel,
    cancel: &AtomicBool,
    state_lock: &Mutex<()>,
    allow_local_http: bool,
    on_progress: &mut (dyn FnMut(Progress) + Send),
) -> Result<InstalledState, InstallError> {
    model
        .check_with(allow_local_http)
        .map_err(InstallError::Invalid)?;
    install_files(client, root, model, cancel, state_lock, on_progress).await
}

/// `install` without the manifest check, which demands https; the tests
/// drive this against a plain-http local server.
async fn install_files(
    client: &reqwest::Client,
    root: &Path,
    model: &ManifestModel,
    cancel: &AtomicBool,
    state_lock: &Mutex<()>,
    on_progress: &mut (dyn FnMut(Progress) + Send),
) -> Result<InstalledState, InstallError> {
    let final_dir =
        store::model_dir(root, &model.id, &model.version).map_err(InstallError::Invalid)?;
    let tmp_dir = PathBuf::from(format!("{}{TMP_SUFFIX}", final_dir.display()));
    fs::create_dir_all(&tmp_dir).map_err(disk)?;

    let total = model.total_bytes();
    let mut done = 0u64;
    let mut last = Instant::now() - PROGRESS_EVERY;
    for file in &model.files {
        let dest = tmp_dir.join(&file.path);
        if !dest.is_file() {
            let mut report = |bytes: u64| {
                if last.elapsed() >= PROGRESS_EVERY {
                    last = Instant::now();
                    on_progress(Progress {
                        id: model.id.clone(),
                        bytes,
                        total,
                        phase: "download",
                        error: None,
                    });
                }
            };
            fetch_file(client, file, &dest, cancel, done, &mut report).await?;
        }
        done += file.bytes;
    }

    on_progress(Progress {
        id: model.id.clone(),
        bytes: total,
        total,
        phase: "verify",
        error: None,
    });
    if final_dir.exists() {
        // Same version already there (a reinstall after a failed state
        // write): replace it with the freshly verified copy.
        fs::remove_dir_all(&final_dir).map_err(disk)?;
    }
    fs::rename(&tmp_dir, &final_dir).map_err(disk)?;

    let state = {
        let _guard = state_lock.lock().unwrap_or_else(|p| p.into_inner());
        let mut state = store::load(root);
        let previous = state.models.insert(
            model.id.clone(),
            InstalledModel {
                version: model.version.clone(),
                installed_at: now_ms(),
                bytes: total,
            },
        );
        store::save(root, &state).map_err(InstallError::Disk)?;
        if let Some(prev) = previous.filter(|p| p.version != model.version) {
            if let Ok(old) = store::model_dir(root, &model.id, &prev.version) {
                let _ = fs::remove_dir_all(old);
            }
        }
        state
    };
    on_progress(Progress {
        id: model.id.clone(),
        bytes: total,
        total,
        phase: "done",
        error: None,
    });
    Ok(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tts::manifest::{Frontend, License, Requirements, Runtime};
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::sync::Arc;

    /// A tiny HTTP/1.1 server for one test: serves `files` by path, honours
    /// `Range: bytes=N-`, and counts requests. Enough to exercise resume and
    /// checksum paths without the network.
    fn serve(
        files: Vec<(&'static str, Vec<u8>)>,
        honour_range: bool,
    ) -> (String, Arc<std::sync::atomic::AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let hits = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let hits2 = hits.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                hits2.fetch_add(1, Ordering::SeqCst);
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
                let mut range_from = None;
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).unwrap() == 0 || h == "\r\n" {
                        break;
                    }
                    if let Some(v) = h.to_ascii_lowercase().strip_prefix("range: bytes=") {
                        range_from = v.trim().trim_end_matches('-').parse::<usize>().ok();
                    }
                }
                let mut stream = stream;
                match files.iter().find(|(p, _)| *p == path) {
                    Some((_, body)) => {
                        let (status, slice) = match range_from.filter(|_| honour_range) {
                            Some(from) => ("206 Partial Content", &body[from..]),
                            None => ("200 OK", &body[..]),
                        };
                        let _ = write!(
                            stream,
                            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            slice.len()
                        );
                        let _ = stream.write_all(slice);
                    }
                    None => {
                        let _ = write!(stream, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                }
            }
        });
        (format!("http://{addr}"), hits)
    }

    fn sha(bytes: &[u8]) -> String {
        Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    fn model(base: &str, files: &[(&str, &[u8])], version: &str) -> ManifestModel {
        ManifestModel {
            id: "test-voice".into(),
            name: "Test".into(),
            family: "Test".into(),
            version: version.into(),
            status: "candidate".into(),
            runtime: Runtime {
                kind: "f5".into(),
                min_app: "0.0.0".into(),
                steps: None,
            },
            languages: vec![],
            voices: vec![],
            frontend: Frontend {
                arabic_diacritics: "ignored".into(),
                numbers_as_words: true,
                requires: vec![],
            },
            files: files
                .iter()
                .map(|(p, b)| ManifestFile {
                    path: (*p).into(),
                    // https so check() passes; install_http swaps it back.
                    url: format!("https://{}/{p}", base.trim_start_matches("http://")),
                    sha256: sha(b),
                    bytes: b.len() as u64,
                })
                .collect(),
            license: License {
                spdx: "MIT".into(),
                url: "".into(),
                attribution: "".into(),
                commercial: true,
            },
            requirements: Requirements {
                platforms: vec![],
                min_ram_mb: 0,
                accel: "none".into(),
            },
            perf: None,
            sample_rate: 24000,
        }
    }

    async fn install_http(
        root: &Path,
        mut m: ManifestModel,
        cancel: &AtomicBool,
    ) -> (Result<InstalledState, InstallError>, Vec<Progress>) {
        // The manifest as published passes the real check (https URLs)...
        m.check().unwrap();
        // ...and is then pointed at the plain-http test server.
        for f in &mut m.files {
            f.url = f.url.replacen("https://", "http://", 1);
        }
        let mut events = Vec::new();
        let client = reqwest::Client::new();
        let lock = Mutex::new(());
        let r = install_files(&client, root, &m, cancel, &lock, &mut |p| events.push(p)).await;
        (r, events)
    }

    fn tmp_root(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("riwaq-tts-dl-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        p
    }

    const A: &[u8] = b"model weights, pretend this is 300 MB";
    const B: &[u8] = b"RIFF....reference clip";

    #[tokio::test]
    async fn installs_all_files_and_records_the_model() {
        let (base, _) = serve(
            vec![("/model.onnx", A.to_vec()), ("/voices/ref.wav", B.to_vec())],
            true,
        );
        let root = tmp_root("ok");
        let m = model(&base, &[("model.onnx", A), ("voices/ref.wav", B)], "1.0.0");
        let (r, events) = install_http(&root, m, &AtomicBool::new(false)).await;
        let state = r.unwrap();
        assert_eq!(state.models["test-voice"].bytes, (A.len() + B.len()) as u64);
        let dir = store::model_dir(&root, "test-voice", "1.0.0").unwrap();
        assert_eq!(fs::read(dir.join("model.onnx")).unwrap(), A);
        assert_eq!(fs::read(dir.join("voices/ref.wav")).unwrap(), B);
        assert!(!PathBuf::from(format!("{}{TMP_SUFFIX}", dir.display())).exists());
        assert_eq!(events.last().unwrap().phase, "done");
    }

    #[tokio::test]
    async fn resumes_a_partial_file_with_range() {
        let (base, hits) = serve(vec![("/model.onnx", A.to_vec())], true);
        let root = tmp_root("resume");
        let m = model(&base, &[("model.onnx", A)], "1.0.0");
        let tmp = PathBuf::from(format!(
            "{}{TMP_SUFFIX}",
            store::model_dir(&root, "test-voice", "1.0.0")
                .unwrap()
                .display()
        ));
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("model.onnx.part"), &A[..10]).unwrap();
        let (r, _) = install_http(&root, m, &AtomicBool::new(false)).await;
        r.unwrap();
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let dir = store::model_dir(&root, "test-voice", "1.0.0").unwrap();
        assert_eq!(fs::read(dir.join("model.onnx")).unwrap(), A);
    }

    #[tokio::test]
    async fn restarts_when_the_server_ignores_range() {
        let (base, _) = serve(vec![("/model.onnx", A.to_vec())], false);
        let root = tmp_root("norange");
        let m = model(&base, &[("model.onnx", A)], "1.0.0");
        let tmp = PathBuf::from(format!(
            "{}{TMP_SUFFIX}",
            store::model_dir(&root, "test-voice", "1.0.0")
                .unwrap()
                .display()
        ));
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("model.onnx.part"), &A[..10]).unwrap();
        let (r, _) = install_http(&root, m, &AtomicBool::new(false)).await;
        r.unwrap();
        let dir = store::model_dir(&root, "test-voice", "1.0.0").unwrap();
        assert_eq!(fs::read(dir.join("model.onnx")).unwrap(), A);
    }

    #[tokio::test]
    async fn a_wrong_file_fails_the_check_and_installs_nothing() {
        let (base, _) = serve(
            vec![(
                "/model.onnx",
                b"something else entirely!!!!!!!!!!!!!!".to_vec(),
            )],
            true,
        );
        let root = tmp_root("bad");
        let m = model(&base, &[("model.onnx", A)], "1.0.0");
        let (r, _) = install_http(&root, m, &AtomicBool::new(false)).await;
        assert_eq!(
            r.unwrap_err(),
            InstallError::Checksum {
                path: "model.onnx".into()
            }
        );
        assert!(store::load(&root).models.is_empty());
        assert!(!store::model_dir(&root, "test-voice", "1.0.0")
            .unwrap()
            .exists());
    }

    #[tokio::test]
    async fn an_oversized_response_is_cut_off() {
        let mut big = A.to_vec();
        big.extend_from_slice(&[0u8; 4096]);
        let (base, _) = serve(vec![("/model.onnx", big)], true);
        let root = tmp_root("big");
        let m = model(&base, &[("model.onnx", A)], "1.0.0");
        let (r, _) = install_http(&root, m, &AtomicBool::new(false)).await;
        assert!(matches!(r, Err(InstallError::Checksum { .. })));
    }

    #[tokio::test]
    async fn cancel_stops_before_anything_is_live() {
        let (base, _) = serve(vec![("/model.onnx", A.to_vec())], true);
        let root = tmp_root("cancel");
        let m = model(&base, &[("model.onnx", A)], "1.0.0");
        let (r, _) = install_http(&root, m, &AtomicBool::new(true)).await;
        assert_eq!(r.unwrap_err(), InstallError::Cancelled);
        assert!(store::load(&root).models.is_empty());
    }

    #[tokio::test]
    async fn a_new_version_replaces_the_old_one_after_it_is_complete() {
        let (base, _) = serve(
            vec![("/model.onnx", A.to_vec()), ("/v2.onnx", B.to_vec())],
            true,
        );
        let root = tmp_root("upgrade");
        install_http(
            &root,
            model(&base, &[("model.onnx", A)], "1.0.0"),
            &AtomicBool::new(false),
        )
        .await
        .0
        .unwrap();
        let mut v2 = model(&base, &[("model.onnx", B)], "2.0.0");
        v2.files[0].url = v2.files[0].url.replace("/model.onnx", "/v2.onnx");
        let state = install_http(&root, v2, &AtomicBool::new(false))
            .await
            .0
            .unwrap();
        assert_eq!(state.models["test-voice"].version, "2.0.0");
        assert!(!store::model_dir(&root, "test-voice", "1.0.0")
            .unwrap()
            .exists());
    }

    #[test]
    fn hashes_files() {
        let p = std::env::temp_dir().join(format!("riwaq-sha-{}", std::process::id()));
        fs::write(&p, b"abc").unwrap();
        assert_eq!(
            sha256_file(&p).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
