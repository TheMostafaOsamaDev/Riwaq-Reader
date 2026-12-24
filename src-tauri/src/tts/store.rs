//! What is installed, where it lives, and who reads which language.
//!
//! Layout under `$APPDATA/riwaq/voices/`:
//!
//! ```text
//! installed.json              InstalledState (below)
//! models/<id>/<version>/      the model's files, exactly as manifest paths
//! models/<id>/<version>.tmp/  an install in progress (swept at launch)
//! ```
//!
//! `installed.json` is only rewritten after a model's folder is complete and
//! verified, and always through a temp file + rename, so it never names a
//! folder that isn't fully there.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use super::manifest::safe_segment;

const STATE_FILE: &str = "installed.json";
const MODELS_DIR: &str = "models";
pub const TMP_SUFFIX: &str = ".tmp";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledModel {
    pub version: String,
    /// Unix milliseconds.
    pub installed_at: u64,
    pub bytes: u64,
}

/// Who reads a language: a downloaded model's voice, or the OS voice.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum VoiceRef {
    Model {
        model: String,
        voice: String,
    },
    System {
        system: bool,
        #[serde(rename = "voiceURI", default, skip_serializing_if = "Option::is_none")]
        voice_uri: Option<String>,
    },
}

impl VoiceRef {
    pub fn system() -> Self {
        VoiceRef::System {
            system: true,
            voice_uri: None,
        }
    }

    fn model_id(&self) -> Option<&str> {
        match self {
            VoiceRef::Model { model, .. } => Some(model),
            VoiceRef::System { .. } => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledState {
    pub schema: u32,
    pub models: BTreeMap<String, InstalledModel>,
    /// Language tag ("ar", "en") → voice. A language missing here is read
    /// by the system voice.
    pub assign: BTreeMap<String, VoiceRef>,
}

impl Default for InstalledState {
    fn default() -> Self {
        Self {
            schema: 1,
            models: BTreeMap::new(),
            assign: BTreeMap::new(),
        }
    }
}

pub fn models_root(root: &Path) -> PathBuf {
    root.join(MODELS_DIR)
}

/// `models/<id>/<version>`. Both segments are checked, so a bad id from the
/// webview can't point outside the voices folder.
pub fn model_dir(root: &Path, id: &str, version: &str) -> Result<PathBuf, String> {
    if !safe_segment(id) || !safe_segment(version) {
        return Err(format!("unsafe model id or version: {id:?} {version:?}"));
    }
    Ok(models_root(root).join(id).join(version))
}

pub fn load(root: &Path) -> InstalledState {
    // A missing or unreadable file is "nothing installed". The folders are
    // the truth for disk usage either way, and a broken state file must not
    // take the reader down with it.
    fs::read(root.join(STATE_FILE))
        .ok()
        .and_then(|b| serde_json::from_slice::<InstalledState>(&b).ok())
        .unwrap_or_default()
}

pub fn save(root: &Path, state: &InstalledState) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| format!("voices dir: {e}"))?;
    let tmp = root.join(format!("{STATE_FILE}{TMP_SUFFIX}"));
    let body = serde_json::to_vec_pretty(state).map_err(|e| e.to_string())?;
    let mut f = fs::File::create(&tmp).map_err(|e| format!("write state: {e}"))?;
    f.write_all(&body)
        .map_err(|e| format!("write state: {e}"))?;
    f.sync_all().map_err(|e| format!("write state: {e}"))?;
    drop(f);
    fs::rename(&tmp, root.join(STATE_FILE)).map_err(|e| format!("write state: {e}"))
}

/// Remove `<version>.tmp` folders left by an install that never finished
/// (crash, kill, power loss), and version folders installed.json doesn't
/// know about. Returns how many folders were removed.
pub fn sweep(root: &Path, state: &InstalledState) -> usize {
    let Ok(ids) = fs::read_dir(models_root(root)) else {
        return 0;
    };
    let mut removed = 0;
    for id_entry in ids.flatten() {
        let id = id_entry.file_name().to_string_lossy().into_owned();
        let keep = state.models.get(&id).map(|m| m.version.clone());
        let Ok(versions) = fs::read_dir(id_entry.path()) else {
            continue;
        };
        for v in versions.flatten() {
            let name = v.file_name().to_string_lossy().into_owned();
            if keep.as_deref() != Some(name.as_str()) && fs::remove_dir_all(v.path()).is_ok() {
                removed += 1;
            }
        }
        let _ = fs::remove_dir(id_entry.path()); // only succeeds when empty
    }
    removed
}

pub fn dir_size(path: &Path) -> u64 {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    fs::read_dir(path)
        .map(|it| it.flatten().map(|e| dir_size(&e.path())).sum())
        .unwrap_or(0)
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deleted {
    pub freed_bytes: u64,
    /// Languages that were read by this model and now fall back to the
    /// system voice.
    pub reassigned: Vec<String>,
}

/// Delete an installed model. `dependents` are other installed models whose
/// manifest entry `requires` this one; deleting is refused while any exist,
/// and the error names them.
pub fn delete(
    root: &Path,
    state: &mut InstalledState,
    id: &str,
    dependents: &[String],
) -> Result<Deleted, String> {
    if !dependents.is_empty() {
        return Err(format!("needed by {}", dependents.join(", ")));
    }
    let Some(installed) = state.models.get(id).cloned() else {
        return Err(format!("{id} is not installed"));
    };
    let dir = model_dir(root, id, &installed.version)?;
    let freed_bytes = dir_size(&dir);
    state.models.remove(id);
    let mut reassigned = Vec::new();
    for (lang, voice) in state.assign.iter_mut() {
        if voice.model_id() == Some(id) {
            *voice = VoiceRef::system();
            reassigned.push(lang.clone());
        }
    }
    // State first: if the folder removal fails half way, the model is
    // already gone from the list and the next launch's sweep finishes it.
    save(root, state)?;
    let _ = fs::remove_dir_all(models_root(root).join(id));
    Ok(Deleted {
        freed_bytes,
        reassigned,
    })
}

/// Point `lang` at `voice`. A model voice must be installed and its id must
/// be one of the model's voices (checked by the caller against the
/// manifest).
pub fn assign(
    root: &Path,
    state: &mut InstalledState,
    lang: &str,
    voice: VoiceRef,
) -> Result<(), String> {
    if !matches!(lang, "ar" | "en") {
        return Err(format!("unknown language {lang:?}"));
    }
    if let Some(id) = voice.model_id() {
        // An online voice has nothing to install: the caller checked the voice.
        if id != super::edge::ID && !state.models.contains_key(id) {
            return Err(format!("{id} is not installed"));
        }
    }
    state.assign.insert(lang.to_string(), voice);
    save(root, state)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_root(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("riwaq-tts-store-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn installed(state: &mut InstalledState, root: &Path, id: &str, bytes: usize) {
        let dir = model_dir(root, id, "1.0.0").unwrap();
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("model.onnx"), vec![0u8; bytes]).unwrap();
        state.models.insert(
            id.into(),
            InstalledModel {
                version: "1.0.0".into(),
                installed_at: 1,
                bytes: bytes as u64,
            },
        );
    }

    #[test]
    fn state_round_trips_and_missing_file_is_empty() {
        let root = tmp_root("roundtrip");
        assert_eq!(load(&root), InstalledState::default());
        let mut s = InstalledState::default();
        installed(&mut s, &root, "kareem", 10);
        s.assign.insert(
            "ar".into(),
            VoiceRef::Model {
                model: "kareem".into(),
                voice: "default".into(),
            },
        );
        s.assign.insert("en".into(), VoiceRef::system());
        save(&root, &s).unwrap();
        assert_eq!(load(&root), s);
        let json = fs::read_to_string(root.join(STATE_FILE)).unwrap();
        assert!(json.contains(r#""system": true"#), "{json}");
    }

    #[test]
    fn corrupt_state_loads_as_empty() {
        let root = tmp_root("corrupt");
        fs::write(root.join(STATE_FILE), b"{not json").unwrap();
        assert_eq!(load(&root), InstalledState::default());
    }

    #[test]
    fn model_dir_refuses_traversal() {
        let root = PathBuf::from("/voices");
        assert!(model_dir(&root, "..", "1").is_err());
        assert!(model_dir(&root, "a", "../../etc").is_err());
        assert_eq!(
            model_dir(&root, "a", "1.0").unwrap(),
            PathBuf::from("/voices/models/a/1.0")
        );
    }

    #[test]
    fn sweep_removes_unfinished_and_unknown_versions_only() {
        let root = tmp_root("sweep");
        let mut s = InstalledState::default();
        installed(&mut s, &root, "kept", 4);
        fs::create_dir_all(model_dir(&root, "kept", "0.9.0").unwrap()).unwrap();
        fs::create_dir_all(models_root(&root).join("kept").join("1.1.0.tmp")).unwrap();
        fs::create_dir_all(models_root(&root).join("orphan").join("1.0.0.tmp")).unwrap();
        assert_eq!(sweep(&root, &s), 3);
        assert!(model_dir(&root, "kept", "1.0.0")
            .unwrap()
            .join("model.onnx")
            .is_file());
        assert!(!models_root(&root).join("orphan").exists());
    }

    #[test]
    fn delete_frees_space_and_reassigns_to_system() {
        let root = tmp_root("delete");
        let mut s = InstalledState::default();
        installed(&mut s, &root, "silma", 1000);
        assign(
            &root,
            &mut s,
            "ar",
            VoiceRef::Model {
                model: "silma".into(),
                voice: "v".into(),
            },
        )
        .unwrap();
        assign(
            &root,
            &mut s,
            "en",
            VoiceRef::Model {
                model: "silma".into(),
                voice: "v".into(),
            },
        )
        .unwrap();
        let d = delete(&root, &mut s, "silma", &[]).unwrap();
        assert_eq!(d.freed_bytes, 1000);
        assert_eq!(d.reassigned, vec!["ar".to_string(), "en".to_string()]);
        assert_eq!(s.assign["ar"], VoiceRef::system());
        assert!(!models_root(&root).join("silma").exists());
        assert_eq!(load(&root), s);
    }

    #[test]
    fn delete_is_blocked_by_dependents_and_unknown_ids() {
        let root = tmp_root("blocked");
        let mut s = InstalledState::default();
        installed(&mut s, &root, "catt", 5);
        let err = delete(&root, &mut s, "catt", &["kareem".into()]).unwrap_err();
        assert!(err.contains("kareem"));
        assert!(s.models.contains_key("catt"));
        assert!(delete(&root, &mut s, "nope", &[]).is_err());
    }

    #[test]
    fn assign_checks_language_and_install() {
        let root = tmp_root("assign");
        let mut s = InstalledState::default();
        assert!(assign(&root, &mut s, "fr", VoiceRef::system()).is_err());
        let ghost = VoiceRef::Model {
            model: "ghost".into(),
            voice: "v".into(),
        };
        assert!(assign(&root, &mut s, "ar", ghost).is_err());
        assign(&root, &mut s, "ar", VoiceRef::system()).unwrap();
    }

    #[test]
    fn an_online_voice_needs_no_install() {
        let root = tmp_root("online");
        let mut s = InstalledState::default();
        let edge = VoiceRef::Model {
            model: "edge".into(),
            voice: "ar-SA-HamedNeural".into(),
        };
        assign(&root, &mut s, "ar", edge.clone()).unwrap();
        assert_eq!(load(&root).assign.get("ar"), Some(&edge));
        let missing = VoiceRef::Model {
            model: "tiny-voca-arabic".into(),
            voice: "nm2".into(),
        };
        assert!(assign(&root, &mut s, "ar", missing).is_err());
    }
}
