//! Read aloud: the voice catalogue, installed models, and synthesis.
//!
//! Spec: docs/superpowers/specs/2026-12-17-read-aloud-voices-design.md.
//!
//! Everything here works on `$APPDATA/riwaq/voices/`. Models are not
//! bundled: the user installs them from the Read aloud settings page, and
//! the files come from each model's authors, checked against the manifest.

mod ar_phonemes;
mod catt;
mod device;
pub mod download;
pub mod edge;
mod edge_drm;
pub mod f5;
pub mod f5_text;
pub mod manifest;
mod moss;
mod onnx;
mod spm;
pub mod store;
mod synth;
mod tinyvoca;
pub mod wav;

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use manifest::VoiceManifest;
use store::{InstalledState, VoiceRef};

const INSTALL_EVENT: &str = "tts://install";

/// Runtime kinds this build can run. A model whose kind isn't here shows as
/// "Needs a newer Riwaq" and can't be installed.
///
/// Every runtime is built on every platform. Whether a model is *offered*
/// on a phone is the manifest's call (`requirements.platforms`): SILMA is
/// heavy for a phone CPU, so it is listed for desktop, and for Android only
/// where a build is being tested.
pub const RUNTIMES: &[&str] = &["f5", "tinyvoca", "moss"];

/// Development only: path to a local manifest that replaces the bundled
/// one, whose files may be served from `http://127.0.0.1:<port>`. Lets the
/// whole install → speak path be tested before anything is hosted. Ignored
/// in release builds.
const DEV_MANIFEST_ENV: &str = "RIWAQ_VOICES_MANIFEST";

/// Debug builds only: `<voices root>/dev-manifest.json`, for a phone, where
/// the host's environment never reaches the app (push it with adb run-as).
static DEV_MANIFEST_FILE: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

/// A developer's local catalogue, in debug builds: `$RIWAQ_VOICES_MANIFEST`,
/// else `dev-manifest.json` in the voices folder.
fn dev_manifest_path() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    std::env::var_os(DEV_MANIFEST_ENV)
        .map(PathBuf::from)
        .or_else(|| DEV_MANIFEST_FILE.get().filter(|p| p.is_file()).cloned())
}

/// Serialises every read-modify-write of installed.json across commands.
/// The sections it guards never await.
static STATE_LOCK: Mutex<()> = Mutex::new(());

/// Cancel flags of installs in flight, by model id. Also what stops the
/// same model being installed twice at once.
static INSTALLS: Mutex<BTreeMap<String, Arc<AtomicBool>>> = Mutex::new(BTreeMap::new());

fn voices_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no app data dir: {e}"))?
        .join("riwaq")
        .join("voices"))
}

/// The catalogue in effect. For now the copy bundled with the app (or a
/// developer's local one); the signed remote manifest replaces it when a
/// newer verified revision is cached (see the spec's "Trust chain").
fn current_manifest() -> Result<VoiceManifest, String> {
    if let Some(path) = dev_manifest_path() {
        let body =
            std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        return manifest::parse(&body);
    }
    manifest::parse(manifest::BUNDLED)
}

/// Clear unfinished installs and unknown versions. Called once at launch,
/// off the main thread.
pub fn sweep_at_launch<R: Runtime>(app: &AppHandle<R>) {
    let Ok(root) = voices_root(app) else { return };
    if cfg!(debug_assertions) {
        let _ = DEV_MANIFEST_FILE.set(root.join("dev-manifest.json"));
    }
    let _guard = STATE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let state = store::load(&root);
    let n = store::sweep(&root, &state);
    if n > 0 {
        println!("[tts] swept {n} unfinished voice folder(s)");
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicesSnapshot {
    manifest: VoiceManifest,
    installed: InstalledState,
    platform: &'static str,
    runtimes: &'static [&'static str],
    /// The online Edge voices are available on this build.
    edge: bool,
    app_version: String,
    /// Memory in MB; absent when the system does not say.
    #[serde(skip_serializing_if = "Option::is_none")]
    ram_mb: Option<u64>,
    /// Ids with an install in flight, so a reopened page shows progress
    /// rather than a fresh Download button.
    installing: Vec<String>,
}

#[tauri::command]
pub fn tts_voices<R: Runtime>(app: AppHandle<R>) -> Result<VoicesSnapshot, String> {
    let root = voices_root(&app)?;
    let installed = {
        let _guard = STATE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        store::load(&root)
    };
    let installing = INSTALLS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .keys()
        .cloned()
        .collect();
    Ok(VoicesSnapshot {
        manifest: current_manifest()?,
        installed,
        platform: std::env::consts::OS,
        runtimes: RUNTIMES,
        edge: true,
        app_version: app.package_info().version.to_string(),
        ram_mb: device::ram_mb(),
        installing,
    })
}

/// Removes the install's cancel flag however the install ends.
struct InstallSlot(String);
impl Drop for InstallSlot {
    fn drop(&mut self) {
        INSTALLS
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&self.0);
    }
}

/// Install a model. Progress arrives as `tts://install` events; the result
/// is the new installed state. Errors are short codes the page maps to
/// words: `cancelled`, `checksum`, `network`, `disk`, `invalid`, `busy`,
/// `unknown`, `unsupported`.
#[tauri::command]
pub async fn tts_install<R: Runtime>(
    app: AppHandle<R>,
    id: String,
) -> Result<InstalledState, String> {
    let manifest = current_manifest()?;
    let model = manifest
        .models
        .iter()
        .find(|m| m.id == id)
        .cloned()
        .ok_or("unknown")?;
    if !RUNTIMES.contains(&model.runtime.kind.as_str()) {
        return Err("unsupported".into());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut installs = INSTALLS.lock().unwrap_or_else(|p| p.into_inner());
        if installs.contains_key(&id) {
            return Err("busy".into());
        }
        installs.insert(id.clone(), cancel.clone());
    }
    let _slot = InstallSlot(id.clone());

    let root = voices_root(&app)?;
    let client = download::client(&app.package_info().version.to_string())?;
    let emitter = app.clone();
    let mut on_progress = move |p: download::Progress| {
        let _ = emitter.emit(INSTALL_EVENT, p);
    };
    let allow_local_http = dev_manifest_path().is_some();
    let result = download::install(
        &client,
        &root,
        &model,
        &cancel,
        &STATE_LOCK,
        allow_local_http,
        &mut on_progress,
    )
    .await;
    match result {
        Ok(state) => Ok(state),
        Err(e) => {
            let (phase, code) = match &e {
                download::InstallError::Cancelled => ("cancelled", "cancelled"),
                download::InstallError::Checksum { .. } => ("failed", "checksum"),
                download::InstallError::Network(_) => ("failed", "network"),
                download::InstallError::Disk(_) => ("failed", "disk"),
                download::InstallError::Invalid(_) => ("failed", "invalid"),
            };
            eprintln!("[tts] install {id}: {e}");
            let _ = app.emit(
                INSTALL_EVENT,
                download::Progress {
                    id,
                    bytes: 0,
                    total: model.total_bytes(),
                    phase,
                    error: Some(code.into()),
                },
            );
            Err(code.into())
        }
    }
}

/// Stop an install. Its partial files stay until the next launch, so
/// installing again in this session resumes where it stopped.
#[tauri::command]
pub fn tts_cancel_install(id: String) {
    if let Some(flag) = INSTALLS.lock().unwrap_or_else(|p| p.into_inner()).get(&id) {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn tts_delete<R: Runtime>(app: AppHandle<R>, id: String) -> Result<store::Deleted, String> {
    let root = voices_root(&app)?;
    let manifest = current_manifest()?;
    let _guard = STATE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let mut state = store::load(&root);
    let dependents: Vec<String> = manifest
        .models
        .iter()
        .filter(|m| state.models.contains_key(&m.id) && m.frontend.requires.contains(&id))
        .map(|m| m.name.clone())
        .collect();
    // The loaded engine may hold this model's files open.
    synth::unload();
    store::delete(&root, &mut state, &id, &dependents)
}

#[tauri::command]
pub fn tts_assign<R: Runtime>(
    app: AppHandle<R>,
    lang: String,
    voice: VoiceRef,
) -> Result<InstalledState, String> {
    if let VoiceRef::Model {
        model,
        voice: voice_id,
    } = &voice
    {
        if model == "edge" {
            // A multilingual voice reads either language; any other only its own.
            let speaks =
                voice_id.starts_with(&format!("{lang}-")) || edge::is_multilingual(voice_id);
            if !edge::valid_voice(voice_id) || !speaks {
                return Err(format!("edge has no voice {voice_id} for {lang}"));
            }
            let root = voices_root(&app)?;
            let _guard = STATE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
            let mut state = store::load(&root);
            store::assign(&root, &mut state, &lang, voice)?;
            return Ok(state);
        }
        let manifest = current_manifest()?;
        let entry = manifest
            .models
            .iter()
            .find(|m| &m.id == model)
            .ok_or("unknown")?;
        if !entry.voices.iter().any(|v| &v.id == voice_id) {
            return Err(format!("{model} has no voice {voice_id}"));
        }
        if !entry.languages.iter().any(|l| l.tag == lang) {
            return Err(format!("{model} does not speak {lang}"));
        }
    }
    let root = voices_root(&app)?;
    let _guard = STATE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let mut state = store::load(&root);
    store::assign(&root, &mut state, &lang, voice)?;
    Ok(state)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Storage {
    models_bytes: u64,
    cache_bytes: u64,
}

fn cache_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("no cache dir: {e}"))?
        .join("riwaq")
        .join("tts"))
}

#[tauri::command]
pub async fn tts_storage<R: Runtime>(app: AppHandle<R>) -> Result<Storage, String> {
    let models = store::models_root(&voices_root(&app)?);
    let cache = cache_root(&app)?;
    // Walking a few hundred MB of files is quick but not free; keep it off
    // the IPC thread.
    tauri::async_runtime::spawn_blocking(move || Storage {
        models_bytes: store::dir_size(&models),
        cache_bytes: store::dir_size(&cache),
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn tts_clear_cache<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let cache = cache_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _ = std::fs::remove_dir_all(&cache);
    })
    .await
    .map_err(|e| e.to_string())
}

/// Speak one paragraph. `text` is already normalised by the webview; `job`
/// is the webview's id for it, used by `tts_cancel`. Returns the cached WAV
/// to play. Errors: `unsupported`, `cancelled`, or a message.
#[tauri::command]
pub async fn tts_synthesize<R: Runtime>(
    app: AppHandle<R>,
    job: String,
    model: String,
    voice: String,
    lang: String,
    text: String,
) -> Result<synth::Clip, String> {
    if model == edge::ID {
        let cache = cache_root(&app)?;
        return tauri::async_runtime::spawn_blocking(move || {
            let _slot = synth::register_job(&job);
            edge::synthesize(&cache, &voice, &text, &|| synth::is_cancelled(&job))
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    let manifest = current_manifest()?;
    let entry = manifest
        .models
        .into_iter()
        .find(|m| m.id == model)
        .ok_or("unknown")?;
    let root = voices_root(&app)?;
    let cache = cache_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        synth::synthesize(&root, &cache, &entry, &voice, &lang, &text, &job)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Load a model's engine in the background so the first paragraph doesn't
/// wait for it. Best effort: errors are left for the real request to report.
#[tauri::command]
pub async fn tts_warm<R: Runtime>(app: AppHandle<R>, model: String) -> Result<(), String> {
    if model == edge::ID {
        return Ok(());
    }
    let manifest = current_manifest()?;
    let entry = manifest
        .models
        .into_iter()
        .find(|m| m.id == model)
        .ok_or("unknown")?;
    let root = voices_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || synth::warm(&root, &entry))
        .await
        .map_err(|e| e.to_string())?
}

/// Free the loaded engine's memory (hundreds of MB for MOSS, ~1.5 GB for
/// F5) once read aloud has been idle a while. The next paragraph loads it
/// again. Waits for a synthesis in progress, off the main thread.
#[tauri::command]
pub async fn tts_release() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(synth::unload)
        .await
        .map_err(|e| e.to_string())
}

/// Arabic and English voices of the online Edge service: a built-in list,
/// so listing them sends nothing to Microsoft.
#[tauri::command]
pub async fn tts_edge_voices() -> Result<Vec<serde_json::Value>, String> {
    Ok(edge::voices()
        .await
        .into_iter()
        .map(|v| serde_json::to_value(v).unwrap_or_default())
        .collect())
}

#[tauri::command]
pub fn tts_cancel(job: String) {
    synth::cancel(&job);
}
