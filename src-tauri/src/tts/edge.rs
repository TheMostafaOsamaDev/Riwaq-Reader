//! Optional online voices: Microsoft Edge's read-aloud service.
//!
//! The protocol (WebSocket, SSML, the Sec-MS-GEC token in `edge_drm.rs`)
//! follows the `msedge-tts` crate (MIT/Apache-2.0), reimplemented here so
//! TLS uses bundled root certificates and works the same on Android, where
//! the crate's OS-verifier route needs JNI setup.
//!
//! Unlike the downloaded models this needs the network, and the text being
//! read leaves the device. The UI says so and asks first. It is also an
//! unofficial endpoint, so it can change without notice: a failure is
//! reported as such and never swapped for another voice.
//!
//! The service only speaks MP3 (`audio-24khz-48kbitrate-mono-mp3`), so a
//! clip is cached as `<key>.mp3` with its word timings in `<key>.json`.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

use super::synth::{trim_cache, Clip, Word, CACHE_CAP_BYTES};

/// The pseudo model id Edge voices are assigned under (`{ model: "edge",
/// voice: "ar-SA-HamedNeural" }`), so assignments, the picker and the
/// player treat them like any other voice.
pub const ID: &str = "edge";

const FORMAT: &str = "audio-24khz-48kbitrate-mono-mp3";
/// 48 kbit/s, constant: bytes → milliseconds.
const BYTES_PER_SECOND: u64 = 6000;
const CACHE_VERSION: &str = "edge-2";
/// Edge's voices come back about 4 dB under the local voices (which are
/// levelled to -16 dBFS in synth.rs); this brings them alongside.
const VOLUME: &str = "+50%";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EdgeVoice {
    /// `ar-SA-HamedNeural`: also the id used for synthesis.
    pub id: String,
    pub name: String,
    pub locale: String,
    /// `ar` or `en`.
    pub lang: String,
    pub gender: Option<String>,
    /// Reads Arabic as well as its own language, whatever its locale says.
    pub multilingual: bool,
}

/// Whether `id` is one of Microsoft's multilingual voices.
pub fn is_multilingual(id: &str) -> bool {
    id.contains("Multilingual")
}

/// The voices offered, best first within each language. Microsoft lists
/// dozens of regional variants that read Modern Standard Arabic or English
/// alike; a reader wants a handful of good ones, not forty.
///
/// One multilingual voice, William, for both languages. The multilingual
/// voices are much slower on this endpoint (a paragraph of Arabic took
/// William 33 s for 20 s of speech; a regional voice takes 1.5–3 s), so
/// the player asks for them a few sentences at a time and allows them a
/// longer wait (`SLOW_IO_TIMEOUT`). The other multilingual voices dropped
/// the connection too often to offer.
const CURATED: &[(&str, &str)] = &[
    ("ar-SA-ZariyahNeural", "female"),
    ("ar-SA-HamedNeural", "male"),
    ("ar-EG-SalmaNeural", "female"),
    ("ar-EG-ShakirNeural", "male"),
    ("ar-AE-FatimaNeural", "female"),
    ("ar-AE-HamdanNeural", "male"),
    ("en-US-AriaNeural", "female"),
    ("en-US-GuyNeural", "male"),
    ("en-US-JennyNeural", "female"),
    ("en-GB-SoniaNeural", "female"),
    ("en-GB-RyanNeural", "male"),
    ("en-AU-WilliamMultilingualNeural", "male"),
];

fn describe(id: &str, gender: Option<String>) -> Option<EdgeVoice> {
    let mut parts = id.splitn(3, '-');
    let (lang, region, rest) = (parts.next()?, parts.next()?, parts.next()?);
    if lang != "ar" && lang != "en" {
        return None;
    }
    let name = rest
        .trim_end_matches("Neural")
        .trim_end_matches("Multilingual");
    let multilingual = rest.contains("Multilingual");
    Some(EdgeVoice {
        id: id.to_string(),
        name: if multilingual {
            format!("{name} (multilingual)")
        } else {
            name.to_string()
        },
        locale: format!("{lang}-{region}"),
        lang: lang.to_string(),
        gender: gender.map(|g| g.to_lowercase()),
        multilingual,
    })
}

const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0";
const ORIGIN: &str = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const TOKEN: &str = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const HOST: &str = "speech.platform.bing.com";
/// The service rejects a handshake that doesn't carry this version string.
const GEC_VERSION: &str = "2-155.0.4283.45";
/// Budget for one sentence, like the service's own idle limit.
const IO_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(12);
/// A multilingual voice can go quiet for longer than that mid-sentence.
const SLOW_IO_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(40);

/// The Edge voices offered, best first. Listing them asks nothing of the
/// service, so opening the voice list sends nothing to Microsoft.
pub async fn voices() -> Vec<EdgeVoice> {
    CURATED
        .iter()
        .filter_map(|(id, g)| describe(id, Some(g.to_string())))
        .collect()
}

/// A voice id is `<lang>-<REGION>-<Name>Neural`: nothing else is sent to
/// the service as a voice name.
pub fn valid_voice(id: &str) -> bool {
    describe(id, None).is_some() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn cache_key(voice: &str, text: &str) -> String {
    let mut h = Sha256::new();
    for part in [CACHE_VERSION, voice, text] {
        h.update(part.as_bytes());
        h.update([0u8]);
    }
    h.finalize()
        .iter()
        .take(16)
        .map(|b| format!("{b:02x}"))
        .collect()
}

type Socket =
    tungstenite::WebSocket<rustls::StreamOwned<rustls::ClientConnection, std::net::TcpStream>>;

fn tls_config() -> Result<std::sync::Arc<rustls::ClientConfig>, String> {
    static CONFIG: std::sync::OnceLock<Result<std::sync::Arc<rustls::ClientConfig>, String>> =
        std::sync::OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let roots = rustls::RootCertStore {
                roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
            };
            // The provider is named explicitly: the app links two crypto
            // backends, so rustls can't choose a default and would panic.
            let provider = std::sync::Arc::new(rustls::crypto::aws_lc_rs::default_provider());
            rustls::ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .map_err(|e| e.to_string())
                .map(|b| std::sync::Arc::new(b.with_root_certificates(roots).with_no_client_auth()))
        })
        .clone()
}

fn connect(timeout: std::time::Duration) -> Result<Socket, String> {
    use tungstenite::client::IntoClientRequest;
    use tungstenite::http::header;
    let url = format!(
        "wss://{HOST}/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken={TOKEN}&ConnectionId={}&Sec-MS-GEC={}&Sec-MS-GEC-Version={GEC_VERSION}",
        uuid::Uuid::new_v4().simple(),
        super::edge_drm::generate_sec_ms_gec(),
    );
    let mut request = url.into_client_request().map_err(|e| e.to_string())?;
    let h = request.headers_mut();
    let hv = |s: &'static str| header::HeaderValue::from_static(s);
    h.insert(header::PRAGMA, hv("no-cache"));
    h.insert(header::CACHE_CONTROL, hv("no-cache"));
    h.insert(header::USER_AGENT, hv(USER_AGENT));
    h.insert(header::ORIGIN, hv(ORIGIN));

    let tcp = std::net::TcpStream::connect((HOST, 443)).map_err(|e| format!("edge: {e}"))?;
    tcp.set_nodelay(true).ok();
    tcp.set_read_timeout(Some(timeout)).ok();
    tcp.set_write_timeout(Some(timeout)).ok();
    let name = rustls::pki_types::ServerName::try_from(HOST).map_err(|e| e.to_string())?;
    let conn = rustls::ClientConnection::new(tls_config()?, name).map_err(|e| e.to_string())?;
    let stream = rustls::StreamOwned::new(conn, tcp);
    let (socket, _) = tungstenite::ClientHandshake::start(stream, request, None)
        .map_err(|e| format!("edge: {e}"))?
        .handshake()
        .map_err(|e| format!("edge: {e}"))?;
    Ok(socket)
}

fn timestamp() -> String {
    // Any RFC-2822-looking value is accepted; only the shape matters.
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format!("{secs}")
}

fn xml_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            c if c.is_control() && !matches!(c, '\n' | '\t') => {}
            c => out.push(c),
        }
    }
    out
}

fn fetch(voice: &str, text: &str) -> Result<(Vec<u8>, Vec<Word>), String> {
    fetch_at(voice, text, VOLUME)
}

fn fetch_at(voice: &str, text: &str, volume: &str) -> Result<(Vec<u8>, Vec<Word>), String> {
    use tungstenite::Message;
    let mut socket = connect(if is_multilingual(voice) {
        SLOW_IO_TIMEOUT
    } else {
        IO_TIMEOUT
    })?;
    let config = format!(
        "X-Timestamp:{}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{{\"context\":{{\"synthesis\":{{\"audio\":{{\"metadataoptions\":{{\"sentenceBoundaryEnabled\":\"false\",\"wordBoundaryEnabled\":\"true\"}},\"outputFormat\":\"{FORMAT}\"}}}}}}}}",
        timestamp()
    );
    let ssml = format!(
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='{voice}'><prosody pitch='+0Hz' rate='+0%' volume='{volume}'>{}</prosody></voice></speak>",
        xml_escape(text)
    );
    let ssml = format!(
        "X-RequestId:{}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:{}\r\nPath:ssml\r\n\r\n{ssml}",
        uuid::Uuid::new_v4().simple(),
        timestamp()
    );
    socket
        .send(Message::Text(config.into()))
        .and_then(|_| socket.send(Message::Text(ssml.into())))
        .map_err(|e| format!("edge: {e}"))?;

    let mut audio = Vec::new();
    let mut words = Vec::new();
    let mut started = false;
    loop {
        match socket.read().map_err(|e| format!("edge: {e}"))? {
            Message::Text(t) => {
                if t.contains("audio.metadata") {
                    if let Some(i) = t.find("\r\n\r\n") {
                        words.extend(parse_words(&t[i + 4..]));
                    }
                } else if t.contains("turn.start") || t.contains("response") {
                    started = true;
                } else if t.contains("turn.end") {
                    break;
                }
            }
            Message::Binary(b) if started && b.len() > 2 => {
                let head = u16::from_be_bytes([b[0], b[1]]) as usize + 2;
                if head < b.len() {
                    audio.extend_from_slice(&b[head..]);
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
    let _ = socket.close(None);
    if audio.is_empty() {
        return Err("edge: empty audio".into());
    }
    Ok((audio, words))
}

/// `WordBoundary` entries of one `audio.metadata` message. Offsets and
/// durations are in 100 ns ticks.
fn parse_words(body: &str) -> Vec<Word> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(body) else {
        return Vec::new();
    };
    v["Metadata"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["Data"]["text"]["BoundaryType"].as_str() == Some("WordBoundary"))
        .filter_map(|m| {
            let offset = m["Data"]["Offset"].as_u64()?;
            let duration = m["Data"]["Duration"].as_u64().unwrap_or(0);
            Some(Word {
                text: m["Data"]["text"]["Text"].as_str()?.to_string(),
                start_ms: offset / 10_000,
                end_ms: (offset + duration) / 10_000,
            })
        })
        .collect()
}

/// Speak `text` with an Edge voice into `cache_dir`. Blocking. Retries once.
pub fn synthesize(
    cache_dir: &Path,
    voice: &str,
    text: &str,
    cancelled: &dyn Fn() -> bool,
) -> Result<Clip, String> {
    if !valid_voice(voice) {
        return Err("unknown voice".into());
    }
    let key = cache_key(voice, text);
    let mp3 = cache_dir.join(format!("{key}.mp3"));
    let meta = cache_dir.join(format!("{key}.json"));
    if mp3.is_file() {
        let words = fs::read(&meta)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        let bytes = fs::metadata(&mp3).map(|m| m.len()).unwrap_or(0);
        return Ok(Clip {
            path: mp3.display().to_string(),
            duration_ms: bytes * 1000 / BYTES_PER_SECOND,
            cached: true,
            words,
        });
    }
    if cancelled() {
        return Err("cancelled".into());
    }
    let (bytes, words) = match fetch(voice, text) {
        Ok(r) => r,
        Err(_) if !cancelled() => fetch(voice, text)?,
        Err(e) => return Err(e),
    };
    if cancelled() {
        return Err("cancelled".into());
    }
    fs::create_dir_all(cache_dir).map_err(|e| e.to_string())?;
    let tmp = cache_dir.join(format!("{key}.mp3.tmp"));
    fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    let _ = fs::write(&meta, serde_json::to_vec(&words).unwrap_or_default());
    fs::rename(&tmp, &mp3).map_err(|e| e.to_string())?;
    trim_cache(cache_dir, CACHE_CAP_BYTES);
    Ok(Clip {
        path: mp3.display().to_string(),
        duration_ms: bytes.len() as u64 * 1000 / BYTES_PER_SECOND,
        cached: false,
        words,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_ar_and_en_voice_ids_are_accepted() {
        assert!(valid_voice("ar-SA-HamedNeural"));
        assert!(valid_voice("en-AU-WilliamMultilingualNeural"));
        assert!(!valid_voice("fr-FR-DeniseNeural"));
        assert!(!valid_voice("ar-SA-Hamed Neural<"));
        assert!(!valid_voice("../x"));
    }

    /// Network: speaks one Arabic sentence and checks the cache + timings.
    #[test]
    #[ignore]
    fn speaks_arabic_online() {
        let dir = std::env::temp_dir().join(format!("riwaq-edge-{}", std::process::id()));
        let text = "كان الليل قد أرخى سدوله على المدينة القديمة.";
        let a = synthesize(&dir, "ar-SA-HamedNeural", text, &|| false).unwrap();
        assert!(!a.cached && a.duration_ms > 1500 && !a.words.is_empty());
        let b = synthesize(&dir, "ar-SA-HamedNeural", text, &|| false).unwrap();
        assert!(b.cached && b.words.len() == a.words.len());
        assert!(
            synthesize(&dir, "ar-SA-HamedNeural", text, &|| true)
                .unwrap()
                .cached
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_list_is_short_and_arabic_first() {
        let v = tauri::async_runtime::block_on(voices());
        assert_eq!(v.len(), CURATED.len());
        assert_eq!(v.iter().filter(|x| x.lang == "ar").count(), 6);
        assert_eq!(v[0].id, "ar-SA-ZariyahNeural");
        assert_eq!(v.iter().filter(|x| x.multilingual).count(), 1);
    }

    #[test]
    fn voices_get_a_readable_name() {
        let v = describe("ar-EG-SalmaNeural", Some("Female".into())).unwrap();
        assert_eq!((v.name.as_str(), v.locale.as_str()), ("Salma", "ar-EG"));
        assert_eq!(v.gender.as_deref(), Some("female"));
        let m = describe("en-AU-WilliamMultilingualNeural", None).unwrap();
        assert_eq!(m.name, "William (multilingual)");
        assert!(m.multilingual && !v.multilingual);
    }
}
