//! The voice catalogue, as Rust needs it to install models.
//!
//! The schema is specified in
//! docs/superpowers/specs/2026-12-17-read-aloud-voices-design.md and typed for
//! the webview in src/readAloud/manifest.ts, which also holds the publishing
//! rules (licences, pinned URLs). Rust re-checks only what keeps the disk
//! safe: ids, versions and file paths become directory names here, so a
//! hostile or malformed entry must never reach the filesystem.

use serde::{Deserialize, Serialize};

/// The schema major this build understands.
pub const SCHEMA: u32 = 1;

/// The catalogue shipped inside the app, so the voices page works offline
/// on first launch. Replaced by a newer fetched copy once one is verified.
pub const BUNDLED: &str = include_str!("../../resources/voices-manifest.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceManifest {
    pub schema: u32,
    pub revision: u32,
    pub updated: String,
    pub models: Vec<ManifestModel>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestModel {
    pub id: String,
    pub name: String,
    pub family: String,
    pub version: String,
    pub status: String,
    pub runtime: Runtime,
    pub languages: Vec<Language>,
    pub voices: Vec<Voice>,
    pub frontend: Frontend,
    pub files: Vec<ManifestFile>,
    pub license: License,
    pub requirements: Requirements,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub perf: Option<serde_json::Value>,
    pub sample_rate: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Runtime {
    pub kind: String,
    pub min_app: String,
    /// Flow-matching steps baked into an F5 export. Absent for other kinds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub steps: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Language {
    pub tag: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variety: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Voice {
    pub id: String,
    pub name: String,
    /// "female" or "male": shown in the voice picker.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gender: Option<String>,
    /// A short delivery style ("Story", "News"…), shown in the picker.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    /// The language this voice speaks natively, for a model that reads
    /// several: the picker lists it first for that language.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub r#ref: Option<VoiceRefClip>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceRefClip {
    pub file: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frontend {
    pub arabic_diacritics: String,
    pub numbers_as_words: bool,
    #[serde(default)]
    pub requires: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestFile {
    pub path: String,
    pub url: String,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct License {
    pub spdx: String,
    pub url: String,
    pub attribution: String,
    pub commercial: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Requirements {
    pub platforms: Vec<String>,
    pub min_ram_mb: u64,
    pub accel: String,
}

/// A name that is safe to use as ONE path segment: kebab-ish ASCII, no
/// separators, no dots at the ends (so never `.` or `..`).
pub fn safe_segment(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 96
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
        && !s.starts_with('.')
        && !s.ends_with('.')
}

/// A relative file path inside a model folder: one or more safe segments
/// joined by `/`.
pub fn safe_relative_path(p: &str) -> bool {
    !p.is_empty() && p.split('/').all(safe_segment)
}

fn is_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

impl ManifestModel {
    pub fn total_bytes(&self) -> u64 {
        self.files.iter().map(|f| f.bytes).sum()
    }

    /// The checks that protect the filesystem and the download. The
    /// publishing rules live in TypeScript and run in CI.
    #[cfg(test)]
    pub fn check(&self) -> Result<(), String> {
        self.check_with(false)
    }

    /// `allow_local_http` admits `http://127.0.0.1` / `http://localhost`
    /// URLs, and only those: it's for a developer's local manifest (see
    /// `DEV_MANIFEST_ENV` in tts/mod.rs), never for the published one.
    pub fn check_with(&self, allow_local_http: bool) -> Result<(), String> {
        if !safe_segment(&self.id) {
            return Err(format!("unsafe model id {:?}", self.id));
        }
        if !safe_segment(&self.version) {
            return Err(format!("{}: unsafe version {:?}", self.id, self.version));
        }
        if self.files.is_empty() {
            return Err(format!("{}: no files", self.id));
        }
        for f in &self.files {
            if !safe_relative_path(&f.path) {
                return Err(format!("{}: unsafe file path {:?}", self.id, f.path));
            }
            let local = allow_local_http
                && (f.url.starts_with("http://127.0.0.1:")
                    || f.url.starts_with("http://localhost:"));
            if !f.url.starts_with("https://") && !local {
                return Err(format!("{}: {} is not https", self.id, f.path));
            }
            if !is_sha256(&f.sha256) {
                return Err(format!("{}: {} has no sha256", self.id, f.path));
            }
            if f.bytes == 0 {
                return Err(format!("{}: {} has no size", self.id, f.path));
            }
        }
        for v in &self.voices {
            if !self.has_voice_clip(v) {
                return Err(format!(
                    "{}: voice {} names a clip it doesn't install",
                    self.id, v.id
                ));
            }
        }
        Ok(())
    }

    /// A voice's reference clip, if it has one, must be one of the model's
    /// own checked files: that keeps it inside the model's folder.
    pub fn has_voice_clip(&self, v: &Voice) -> bool {
        v.r#ref
            .as_ref()
            .is_none_or(|r| self.files.iter().any(|f| f.path == r.file))
    }
}

pub fn parse(body: &str) -> Result<VoiceManifest, String> {
    let m: VoiceManifest =
        serde_json::from_str(body).map_err(|e| format!("voice manifest: {e}"))?;
    if m.schema != SCHEMA {
        return Err(format!(
            "voice manifest schema {} is not {SCHEMA}",
            m.schema
        ));
    }
    Ok(m)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_manifest_parses_and_every_model_is_safe() {
        let m = parse(BUNDLED).expect("bundled manifest");
        for model in &m.models {
            model.check().unwrap();
        }
    }

    #[test]
    fn segments_reject_traversal_and_separators() {
        for bad in [
            "",
            ".",
            "..",
            "a/b",
            "a\\b",
            ".hidden",
            "trailing.",
            "sp ace",
            "ü",
        ] {
            assert!(!safe_segment(bad), "{bad:?} should be unsafe");
        }
        for good in ["silma-tts-v1", "1.0.0", "model.onnx", "ref_ar.wav"] {
            assert!(safe_segment(good), "{good:?} should be safe");
        }
    }

    #[test]
    fn relative_paths_allow_folders_but_not_escapes() {
        assert!(safe_relative_path("voices/ar.wav"));
        assert!(!safe_relative_path("../x"));
        assert!(!safe_relative_path("/abs"));
        assert!(!safe_relative_path("a//b"));
    }

    #[test]
    fn local_http_only_with_the_dev_flag() {
        let body = r#"{"id":"m","name":"M","family":"F","version":"1","status":"candidate",
            "runtime":{"kind":"f5","minApp":"0.0.0","steps":8},"languages":[{"tag":"ar"}],
            "voices":[{"id":"v","name":"V"}],
            "frontend":{"arabicDiacritics":"helps","numbersAsWords":true,"requires":[]},
            "files":[{"path":"a.onnx","url":"http://127.0.0.1:8766/a.onnx","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","bytes":1}],
            "license":{"spdx":"MIT","url":"","attribution":"","commercial":true},
            "requirements":{"platforms":["macos"],"minRamMb":0,"accel":"none"},"sampleRate":24000}"#;
        let mut m: ManifestModel = serde_json::from_str(body).unwrap();
        assert_eq!(m.runtime.steps, Some(8));
        assert!(m.check().is_err());
        assert!(m.check_with(true).is_ok());
        m.files[0].url = "http://example.com/a.onnx".into();
        assert!(m.check_with(true).is_err());
        m.files[0].url = "http://127.0.0.1:8766/a.onnx".into();
        m.voices = vec![Voice {
            id: "v".into(),
            name: "V".into(),
            gender: None,
            style: None,
            lang: None,
            r#ref: Some(VoiceRefClip {
                file: "../../secret.wav".into(),
                text: String::new(),
            }),
        }];
        assert!(
            m.check_with(true).is_err(),
            "a clip outside the model's files"
        );
        m.voices[0].r#ref.as_mut().unwrap().file = m.files[0].path.clone();
        assert!(m.check_with(true).is_ok());
    }

    #[test]
    fn rejects_other_schema_majors() {
        let body = r#"{"schema":2,"revision":1,"updated":"x","models":[]}"#;
        assert!(parse(body).is_err());
    }
}
