//! Speaking a paragraph: pick the installed model, keep its engine warm,
//! write the audio as a WAV in the cache folder, and hand the path back.
//!
//! The webview plays the file through the asset protocol, so audio never
//! crosses IPC as bytes, and a paragraph read twice is a cache hit. The
//! cache key covers model, version, voice, language and the exact
//! (normalised) text, so a changed model or edited text never replays stale
//! audio.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use super::f5;
use super::manifest::ManifestModel;
use super::moss::Moss;
use super::tinyvoca::TinyVoca;
use super::{store, wav};

/// Synth cache cap. A paragraph is 0.5-1.5 MB at 24 kHz 16-bit, so this
/// holds a few hundred paragraphs: a chapter re-read is free, a book is not
/// kept forever.
pub const CACHE_CAP_BYTES: u64 = 300 * 1024 * 1024;

enum Engine {
    F5 {
        engine: f5::F5Engine,
        /// Reference clips by voice id, loaded on first use.
        refs: BTreeMap<String, Arc<f5::Reference>>,
    },
    TinyVoca(TinyVoca),
    Moss(Box<Moss>),
}

/// The one loaded engine: F5 sessions take ~1.5 GB, so only the model in
/// use stays resident. Keyed by "<model id>@<version>".
struct Loaded {
    key: String,
    engine: Engine,
}

static ENGINE: Mutex<Option<Loaded>> = Mutex::new(None);
static JOBS: Mutex<BTreeMap<String, Arc<AtomicBool>>> = Mutex::new(BTreeMap::new());

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub path: String,
    pub duration_ms: u64,
    pub cached: bool,
    /// Per-word timings, when the voice reports them (Edge does; the
    /// downloaded models don't).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub words: Vec<Word>,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Word {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

/// Bumped when what we do to the audio after synthesis changes, so clips
/// made the old way are not replayed.
const AUDIO_PIPELINE: &str = "loudness-2";

/// Speech is brought to this loudness (RMS of the voiced part, dBFS)…
const TARGET_RMS_DB: f32 = -16.0;
/// …boosting no more than this (dB)…
const MAX_GAIN_DB: f32 = 20.0;
/// …with peaks above the knee (dBFS) rounded off softly so none passes the
/// ceiling. Capping the gain at the loudest peak instead left a clip with
/// one sharp consonant 2–3 dB quieter than its neighbours.
const LIMIT_KNEE_DB: f32 = -6.0;
const PEAK_CEILING_DB: f32 = -1.0;

fn db(x: f32) -> f32 {
    10f32.powf(x / 20.0)
}

/// Even out loudness: voices and models differ by 10 dB or more, and a
/// quiet one is hard to hear on a phone speaker.
pub fn normalize_loudness(wave: &mut [f32]) {
    let floor = db(-50.0);
    let (mut sum, mut n, mut peak) = (0f64, 0usize, 0f32);
    for s in wave.iter() {
        let a = s.abs();
        peak = peak.max(a);
        if a > floor {
            sum += (a * a) as f64;
            n += 1;
        }
    }
    if n == 0 || peak <= 0.0 {
        return;
    }
    let rms = (sum / n as f64).sqrt() as f32;
    let gain = (db(TARGET_RMS_DB) / rms).min(db(MAX_GAIN_DB));
    let (knee, ceiling) = (db(LIMIT_KNEE_DB), db(PEAK_CEILING_DB));
    for s in wave.iter_mut() {
        let v = *s * gain;
        let a = v.abs();
        *s = if a <= knee {
            v
        } else {
            v.signum() * (knee + (ceiling - knee) * ((a - knee) / (ceiling - knee)).tanh())
        };
    }
}

pub fn cache_key(model: &ManifestModel, voice: &str, lang: &str, text: &str) -> String {
    let mut h = Sha256::new();
    for part in [
        AUDIO_PIPELINE,
        model.id.as_str(),
        model.version.as_str(),
        voice,
        lang,
        text,
    ] {
        h.update(part.as_bytes());
        h.update([0u8]);
    }
    h.finalize()
        .iter()
        .take(16)
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn wav_duration_ms(path: &Path) -> u64 {
    // Our own 44-byte header, 16-bit mono; the rate is at byte 24.
    let Ok(bytes) = fs::read(path) else { return 0 };
    let rate = bytes
        .get(24..28)
        .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .filter(|r| *r > 0)
        .unwrap_or(24000);
    (bytes.len() as u64).saturating_sub(44) / 2 * 1000 / rate as u64
}

/// Delete the least recently written clips until the cache fits its cap.
pub fn trim_cache(dir: &Path, cap: u64) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<(std::time::SystemTime, u64, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            m.is_file().then(|| {
                (
                    m.modified().unwrap_or(std::time::UNIX_EPOCH),
                    m.len(),
                    e.path(),
                )
            })
        })
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    files.sort_by_key(|f| f.0);
    for (_, len, path) in files {
        if total <= cap {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total -= len;
        }
    }
}

pub fn cancel(job: &str) {
    if let Some(flag) = JOBS.lock().unwrap_or_else(|p| p.into_inner()).get(job) {
        flag.store(true, Ordering::Relaxed);
    }
}

struct JobSlot(String);
impl Drop for JobSlot {
    fn drop(&mut self) {
        JOBS.lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&self.0);
    }
}

/// Make `model` the resident engine, loading it if another (or none) is.
fn ensure_loaded(
    guard: &mut Option<Loaded>,
    model: &ManifestModel,
    dir: &Path,
    version: &str,
) -> Result<(), String> {
    let engine_key = format!("{}@{version}", model.id);
    if guard.as_ref().map(|l| l.key == engine_key).unwrap_or(false) {
        return Ok(());
    }
    *guard = None; // free the old engine's memory before loading the next
    let engine = match model.runtime.kind.as_str() {
        "f5" => Engine::F5 {
            engine: f5::F5Engine::load(dir, model.runtime.steps.unwrap_or(16) as usize)?,
            refs: BTreeMap::new(),
        },
        "tinyvoca" => Engine::TinyVoca(TinyVoca::load(dir)?),
        "moss" => Engine::Moss(Box::new(Moss::load(dir)?)),
        _ => return Err("unsupported".into()),
    };
    *guard = Some(Loaded {
        key: engine_key,
        engine,
    });
    Ok(())
}

/// Load `model`'s engine ahead of the first paragraph, so reading starts
/// without the model's load time (seconds on a phone). Blocking.
pub fn warm(voices_root: &Path, model: &ManifestModel) -> Result<(), String> {
    if !super::RUNTIMES.contains(&model.runtime.kind.as_str()) {
        return Err("unsupported".into());
    }
    let installed = store::load(voices_root);
    let version = installed
        .models
        .get(&model.id)
        .map(|m| m.version.clone())
        .ok_or("not installed")?;
    let dir = store::model_dir(voices_root, &model.id, &version)?;
    let mut guard = ENGINE.lock().unwrap_or_else(|p| p.into_inner());
    ensure_loaded(&mut guard, model, &dir, &version)
}

/// Synthesise `text` with `voice` of `model` (installed under `voices_root`)
/// into `cache_dir`. Blocking: call from a blocking task.
pub fn synthesize(
    voices_root: &Path,
    cache_dir: &Path,
    model: &ManifestModel,
    voice_id: &str,
    lang: &str,
    text: &str,
    job: &str,
) -> Result<Clip, String> {
    let key = cache_key(model, voice_id, lang, text);
    let out = cache_dir.join(format!("{key}.wav"));
    if out.is_file() {
        return Ok(Clip {
            path: out.display().to_string(),
            duration_ms: wav_duration_ms(&out),
            cached: true,
            words: Vec::new(),
        });
    }
    if !super::RUNTIMES.contains(&model.runtime.kind.as_str()) {
        return Err("unsupported".into());
    }
    let voice = model
        .voices
        .iter()
        .find(|v| v.id == voice_id)
        .ok_or("unknown voice")?;
    if !model.has_voice_clip(voice) {
        return Err("voice clip is not one of the model's files".into());
    }
    let installed = store::load(voices_root);
    let version = installed
        .models
        .get(&model.id)
        .map(|m| m.version.clone())
        .ok_or("not installed")?;
    let dir = store::model_dir(voices_root, &model.id, &version)?;

    let cancel_flag = Arc::new(AtomicBool::new(false));
    JOBS.lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(job.to_string(), cancel_flag.clone());
    let _slot = JobSlot(job.to_string());

    let mut guard = ENGINE.lock().unwrap_or_else(|p| p.into_inner());
    // A job cancelled while it waited for the engine never starts.
    if cancel_flag.load(Ordering::Relaxed) {
        return Err("cancelled".into());
    }
    ensure_loaded(&mut guard, model, &dir, &version)?;
    let loaded = guard.as_mut().expect("engine just loaded");
    let (mut wave, rate) = match &mut loaded.engine {
        Engine::F5 { engine, refs } => {
            let reference = match refs.get(voice_id) {
                Some(r) => r.clone(),
                None => {
                    let clip = voice.r#ref.as_ref().ok_or("voice has no reference clip")?;
                    let r = Arc::new(f5::Reference::load(&dir.join(&clip.file), &clip.text)?);
                    refs.insert(voice_id.to_string(), r.clone());
                    r
                }
            };
            (
                engine.synthesize(text, &reference, &cancel_flag)?,
                f5::SAMPLE_RATE,
            )
        }
        Engine::TinyVoca(tv) => (
            tv.synthesize(text, &voice.id, &cancel_flag)?,
            tv.sample_rate,
        ),
        Engine::Moss(m) => {
            // A voice with a reference clip is cloned from it; one without
            // names a built-in voice.
            let reference = voice.r#ref.as_ref().map(|r| dir.join(&r.file));
            (
                m.synthesize(text, &voice.id, reference.as_deref(), &cancel_flag)?,
                m.sample_rate,
            )
        }
    };
    drop(guard);
    normalize_loudness(&mut wave);

    fs::create_dir_all(cache_dir).map_err(|e| e.to_string())?;
    let tmp = cache_dir.join(format!("{key}.wav.tmp"));
    {
        let mut f = std::io::BufWriter::new(fs::File::create(&tmp).map_err(|e| e.to_string())?);
        wav::write_pcm16_mono(&wave, rate, &mut f).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &out).map_err(|e| e.to_string())?;
    trim_cache(cache_dir, CACHE_CAP_BYTES);
    Ok(Clip {
        path: out.display().to_string(),
        duration_ms: wave.len() as u64 * 1000 / rate as u64,
        cached: false,
        words: Vec::new(),
    })
}

/// Whether the job was cancelled (for the engines that poll).
pub fn is_cancelled(job: &str) -> bool {
    JOBS.lock()
        .unwrap_or_else(|p| p.into_inner())
        .get(job)
        .map(|f| f.load(Ordering::Relaxed))
        .unwrap_or(false)
}

/// Register `job` so `cancel` can reach it; the guard unregisters it.
pub fn register_job(job: &str) -> impl Drop {
    JOBS.lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(job.to_string(), Arc::new(AtomicBool::new(false)));
    JobSlot(job.to_string())
}

/// Drop the loaded engine (after a delete, or to free memory).
pub fn unload() {
    *ENGINE.lock().unwrap_or_else(|p| p.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quiet_speech_is_raised_and_peaks_are_kept_under_the_ceiling() {
        let rms_db = |w: &[f32]| {
            let v: Vec<f32> = w.iter().copied().filter(|s| s.abs() > db(-50.0)).collect();
            20.0 * ((v.iter().map(|s| s * s).sum::<f32>() / v.len() as f32).sqrt()).log10()
        };
        // A quiet tone (-28 dBFS RMS) with silence around it.
        let mut quiet: Vec<f32> = vec![0.0; 1000];
        quiet.extend((0..4800).map(|i| 0.056 * (i as f32 * 0.05).sin()));
        quiet.extend(vec![0.0; 1000]);
        normalize_loudness(&mut quiet);
        assert!(
            (rms_db(&quiet) - TARGET_RMS_DB).abs() < 0.5,
            "{}",
            rms_db(&quiet)
        );
        // Speech with a sharp peak still reaches the target; the peak is
        // rounded off under the ceiling rather than holding the rest down.
        let mut peaky: Vec<f32> = (0..4800).map(|i| 0.03 * (i as f32 * 0.05).sin()).collect();
        peaky[100] = 0.5;
        normalize_loudness(&mut peaky);
        let peak = peaky.iter().fold(0f32, |m, s| m.max(s.abs()));
        assert!(peak <= db(PEAK_CEILING_DB) + 1e-4, "{peak}");
        // (Within a dB: the spike counted towards the level before it was
        // rounded off.) The old peak cap left this at about -25 dBFS.
        assert!(
            (rms_db(&peaky) - TARGET_RMS_DB).abs() < 1.0,
            "{}",
            rms_db(&peaky)
        );
    }

    #[test]
    fn trim_keeps_the_newest_files_under_the_cap() {
        let dir = std::env::temp_dir().join(format!("riwaq-synth-cache-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for (i, name) in ["old", "mid", "new"].iter().enumerate() {
            fs::write(dir.join(name), vec![0u8; 100]).unwrap();
            let t =
                std::time::SystemTime::now() - std::time::Duration::from_secs(100 - i as u64 * 10);
            fs::File::options()
                .write(true)
                .open(dir.join(name))
                .unwrap()
                .set_modified(t)
                .unwrap();
        }
        trim_cache(&dir, 200);
        assert!(!dir.join("old").exists());
        assert!(dir.join("mid").exists() && dir.join("new").exists());
    }
}
