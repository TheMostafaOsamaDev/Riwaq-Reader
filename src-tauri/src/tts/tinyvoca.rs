//! The tiny-voca runtime: a 4.5M-parameter phoneme-to-waveform model
//! (oddadmix/tiny-voca-arabic-v2.1, Apache-2.0), small and fast enough for a
//! phone. Text goes through CATT (vowels) and `ar_phonemes` first.
//!
//! Model folder layout (as the manifest installs it):
//! ```text
//! onnx/model.onnx    tokens, stress, voice, speed, pitch_shift, pitch_range → audio
//! onnx/model.json    sample_rate, voices (index = voice id), symbols (index = token id)
//! catt/encoder.onnx  CATT ed_model v2
//! catt/decoder.onnx
//! ```

use ort::session::Session;
use ort::value::Tensor;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use super::ar_phonemes::{self, Token};
use super::catt::Diacritizer;
use super::onnx;

/// Tokens per model call (model.json `max_tokens` is 512; this leaves room
/// for the edges). A paragraph past it is read in phrase-aligned pieces.
const MAX_TOKENS: usize = 480;
/// Silence between those pieces.
const PIECE_GAP_SECONDS: f32 = 0.12;

#[derive(Deserialize)]
struct Meta {
    sample_rate: u32,
    voices: Vec<String>,
    symbols: Vec<String>,
}

pub struct TinyVoca {
    model: Session,
    catt: Diacritizer,
    pub sample_rate: u32,
    voices: Vec<String>,
    ids: HashMap<String, i64>,
    /// Phrase → vowelled phrase. Paragraphs repeat little, but a seek back
    /// re-reads them, and CATT is the slow half.
    cache: HashMap<String, String>,
}

impl TinyVoca {
    pub fn load(dir: &Path) -> Result<TinyVoca, String> {
        let meta_path = dir.join("onnx/model.json");
        let meta: Meta = serde_json::from_slice(
            &std::fs::read(&meta_path).map_err(|e| format!("{}: {e}", meta_path.display()))?,
        )
        .map_err(|e| format!("{}: {e}", meta_path.display()))?;
        let ids = meta
            .symbols
            .iter()
            .enumerate()
            .map(|(i, s)| (s.clone(), i as i64))
            .collect();
        Ok(TinyVoca {
            model: onnx::session(&dir.join("onnx/model.onnx"), onnx::threads(4))?,
            catt: Diacritizer::load(&dir.join("catt"))?,
            sample_rate: meta.sample_rate,
            voices: meta.voices,
            ids,
            cache: HashMap::new(),
        })
    }

    fn vowelled(&mut self, phrase: &str) -> Result<String, String> {
        if let Some(v) = self.cache.get(phrase) {
            return Ok(v.clone());
        }
        let v = self.catt.diacritize(phrase)?;
        if self.cache.len() > 2000 {
            self.cache.clear();
        }
        self.cache.insert(phrase.to_string(), v.clone());
        Ok(v)
    }

    /// Speak one paragraph of Arabic with `voice` (an id from model.json).
    pub fn synthesize(
        &mut self,
        text: &str,
        voice: &str,
        cancel: &AtomicBool,
    ) -> Result<Vec<f32>, String> {
        let voice_idx = self
            .voices
            .iter()
            .position(|v| v == voice)
            .ok_or_else(|| format!("unknown voice {voice}"))? as i64;
        let phrases = ar_phonemes::split_phrases(text);
        let mut vowelled = Vec::with_capacity(phrases.len());
        for (p, _) in &phrases {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            vowelled.push(self.vowelled(p)?);
        }

        // Greedy phrase groups that fit the model's token budget.
        let mut audio: Vec<f32> = Vec::new();
        let gap = vec![0.0f32; (PIECE_GAP_SECONDS * self.sample_rate as f32) as usize];
        let mut start = 0;
        while start < phrases.len() {
            let mut end = start + 1;
            let mut tokens = ar_phonemes::phonemize(&phrases[start..end], &vowelled[start..end]);
            while end < phrases.len() {
                let next =
                    ar_phonemes::phonemize(&phrases[start..end + 1], &vowelled[start..end + 1]);
                if next.len() > MAX_TOKENS {
                    break;
                }
                tokens = next;
                end += 1;
            }
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            // A piece of punctuation alone has nothing to say.
            if tokens
                .iter()
                .any(|t| ar_phonemes::VOWELS.contains(&t.symbol.as_str()))
            {
                let piece = self.run(&tokens, voice_idx)?;
                if !audio.is_empty() {
                    audio.extend_from_slice(&gap);
                }
                audio.extend(piece);
            }
            start = end;
        }
        Ok(audio)
    }

    fn run(&mut self, tokens: &[Token], voice: i64) -> Result<Vec<f32>, String> {
        let e = |e: ort::Error| e.to_string();
        let mut ids = Vec::with_capacity(tokens.len());
        let mut stress = Vec::with_capacity(tokens.len());
        for t in tokens.iter().take(MAX_TOKENS + 32) {
            ids.push(
                *self
                    .ids
                    .get(&t.symbol)
                    .or_else(|| self.ids.get("<unk>"))
                    .unwrap_or(&4),
            );
            stress.push(t.stress as i64);
        }
        let n = ids.len();
        let outputs = self
            .model
            .run(ort::inputs![
                "tokens" => Tensor::from_array(([1usize, n], ids)).map_err(e)?,
                "stress" => Tensor::from_array(([1usize, n], stress)).map_err(e)?,
                "voice" => Tensor::from_array(([1usize], vec![voice])).map_err(e)?,
                "speed" => Tensor::from_array(([1usize], vec![1.0f32])).map_err(e)?,
                "pitch_shift" => Tensor::from_array(([1usize], vec![0.0f32])).map_err(e)?,
                "pitch_range" => Tensor::from_array(([1usize], vec![1.0f32])).map_err(e)?,
            ])
            .map_err(e)?;
        let (_, data) = outputs["audio"].try_extract_tensor::<f32>().map_err(e)?;
        Ok(data.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Against the real model: `RIWAQ_TINYVOCA_DIR=<installed model dir>`.
    /// Writes tinyvoca_ar.wav there. `RIWAQ_TINYVOCA_VOICE` picks the voice.
    #[test]
    #[ignore]
    fn speaks() {
        let dir = std::env::var("RIWAQ_TINYVOCA_DIR").expect("RIWAQ_TINYVOCA_DIR");
        let dir = Path::new(&dir);
        let t = std::time::Instant::now();
        let mut tv = TinyVoca::load(dir).unwrap();
        eprintln!("load {:?}", t.elapsed());
        let text = "لم يسمَح چارد لنفسه بابتلاع الطُّعم. كان كبيرًا في السِّن، تجاوزَ الخمسين من عُمره، وكثيرًا ما رأى أمثال هذا اللورد الصَّغير يأتون ويذهبون.";
        let t = std::time::Instant::now();
        let audio = tv
            .synthesize(
                text,
                &std::env::var("RIWAQ_TINYVOCA_VOICE").unwrap_or("nm2".into()),
                &AtomicBool::new(false),
            )
            .unwrap();
        let secs = audio.len() as f32 / tv.sample_rate as f32;
        eprintln!(
            "{secs:.1}s audio in {:?}, RTF {:.3}",
            t.elapsed(),
            t.elapsed().as_secs_f32() / secs
        );
        let mut f = std::fs::File::create(dir.join("tinyvoca_ar.wav")).unwrap();
        super::super::wav::write_pcm16_mono(&audio, tv.sample_rate, &mut f).unwrap();
        assert!(secs > 3.0);
    }
}
