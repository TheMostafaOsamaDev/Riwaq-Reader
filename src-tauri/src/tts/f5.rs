//! The F5 runtime (SILMA TTS): three ONNX graphs exported with
//! DakeQQ/F5-TTS-ONNX.
//!
//! ```text
//! F5_Preprocess.onnx   reference audio + text ids + frame budget
//!                        → noise, rope tables, conditioning, decode hints
//! F5_Transformer.onnx  one flow-matching step; run nfe_step times,
//!                        feeding its output back in as the next noise
//! F5_Decode.onnx       final mel → 24 kHz waveform (Vocos inside)
//! ```
//!
//! The step count is baked into the export, so "SILMA · fast" (8 steps) and
//! "SILMA · quality" (16) are separate manifest entries, not a setting.

use ort::session::Session;
use ort::value::Tensor;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use super::f5_text::{self, Vocab};
use super::wav;

pub const SAMPLE_RATE: u32 = 24000;
const HOP: usize = 256;
/// The exported graphs' frame limit (metadata `max_signal_length`).
const MAX_FRAMES: usize = 4096;
/// Silence between chunks of one paragraph, as SILMA inserts.
const CHUNK_GAP_SECONDS: f32 = 0.10;

use super::onnx::session;

pub struct Reference {
    pub samples: Vec<f32>,
    pub text: String,
}

impl Reference {
    pub fn load(wav_path: &Path, text: &str) -> Result<Reference, String> {
        let bytes = std::fs::read(wav_path).map_err(|e| format!("{}: {e}", wav_path.display()))?;
        let pcm = wav::read_pcm16_mono(&bytes)?;
        if pcm.sample_rate != SAMPLE_RATE {
            return Err(format!(
                "reference clip must be {SAMPLE_RATE} Hz, is {}",
                pcm.sample_rate
            ));
        }
        Ok(Reference {
            samples: pcm.samples,
            text: f5_text::ref_text(text),
        })
    }

    fn seconds(&self) -> f32 {
        self.samples.len() as f32 / SAMPLE_RATE as f32
    }
}

pub struct F5Engine {
    preprocess: Session,
    transformer: Session,
    decode: Session,
    vocab: Vocab,
    nfe_steps: usize,
}

impl F5Engine {
    /// Load the three graphs and the vocabulary from a model folder.
    pub fn load(dir: &Path, nfe_steps: usize) -> Result<F5Engine, String> {
        let threads = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4)
            .clamp(1, 8);
        let vocab_text = std::fs::read_to_string(dir.join("vocab.txt"))
            .map_err(|e| format!("vocab.txt: {e}"))?;
        Ok(F5Engine {
            preprocess: session(&dir.join("F5_Preprocess.onnx"), threads)?,
            transformer: session(&dir.join("F5_Transformer.onnx"), threads)?,
            decode: session(&dir.join("F5_Decode.onnx"), threads)?,
            vocab: Vocab::parse(&vocab_text),
            nfe_steps,
        })
    }

    /// Speak `text` (already normalised by the webview) in the voice of
    /// `reference`. Long paragraphs are chunked so each fits the model's
    /// window; chunks are joined with a short pause. Polls `cancel`
    /// between chunks and between denoising steps.
    pub fn synthesize(
        &mut self,
        text: &str,
        reference: &Reference,
        cancel: &AtomicBool,
    ) -> Result<Vec<f32>, String> {
        let ref_chars = reference.text.chars().count();
        let max_chars = f5_text::max_chunk_chars(ref_chars, reference.seconds());
        let gap = vec![0.0f32; (CHUNK_GAP_SECONDS * SAMPLE_RATE as f32) as usize];
        let mut out = Vec::new();
        for (i, chunk) in f5_text::chunk_text(text, max_chars).iter().enumerate() {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            let wave = self.chunk(chunk, reference, cancel)?;
            if i > 0 {
                out.extend_from_slice(&gap);
            }
            out.extend(trim_silence(&wave));
        }
        Ok(out)
    }

    fn chunk(
        &mut self,
        text: &str,
        reference: &Reference,
        cancel: &AtomicBool,
    ) -> Result<Vec<f32>, String> {
        let ref_frames = reference.samples.len() / HOP;
        let chars = f5_text::to_chars(&format!("{}{}", reference.text, text));
        let ids = self.vocab.ids(&chars);
        let duration = f5_text::duration_frames(
            ref_frames,
            reference.text.chars().count(),
            text.chars().count(),
            1.0,
        );
        let max_duration = duration.max(ids.len().max(ref_frames + 1) + 1);
        if max_duration > MAX_FRAMES {
            return Err(format!(
                "chunk too long for the model ({max_duration} frames)"
            ));
        }

        let e = |e: ort::Error| e.to_string();
        let audio = Tensor::from_array((
            [1usize, 1, reference.samples.len()],
            reference.samples.clone(),
        ))
        .map_err(e)?;
        let text_ids = Tensor::from_array(([1usize, ids.len()], ids)).map_err(e)?;
        let max_dur = Tensor::from_array(([1usize], vec![max_duration as i64])).map_err(e)?;
        let pre = self
            .preprocess
            .run(ort::inputs!["audio" => audio, "text_ids" => text_ids, "max_duration" => max_dur])
            .map_err(e)?;

        let owned = |name: &str| -> Result<(Vec<i64>, Vec<f32>), String> {
            let (shape, data) = pre[name]
                .try_extract_tensor::<f32>()
                .map_err(|e| e.to_string())?;
            Ok((shape.to_vec(), data.to_vec()))
        };
        let (noise_shape, mut noise) = owned("noise")?;
        let rope_cos = owned("rope_cos")?;
        let rope_sin = owned("rope_sin")?;
        let cond = owned("cat_mel_text")?;
        let cond_drop = owned("cat_mel_text_drop")?;
        let rms_scale = owned("rms_scale")?;
        let ref_mel_tail = owned("ref_mel_tail")?;
        let ref_signal_len = {
            let (_, d) = pre["ref_signal_len"]
                .try_extract_tensor::<i64>()
                .map_err(e)?;
            d[0]
        };
        drop(pre);

        let t = |(shape, data): &(Vec<i64>, Vec<f32>)| {
            Tensor::from_array((shape.clone(), data.clone())).map_err(e)
        };
        for step in 0..self.nfe_steps {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            let outputs = self
                .transformer
                .run(ort::inputs![
                    "noise" => Tensor::from_array((noise_shape.clone(), noise)).map_err(e)?,
                    "rope_cos" => t(&rope_cos)?,
                    "rope_sin" => t(&rope_sin)?,
                    "cat_mel_text" => t(&cond)?,
                    "cat_mel_text_drop" => t(&cond_drop)?,
                    "time_step" => Tensor::from_array(([1usize], vec![step as i32])).map_err(e)?,
                ])
                .map_err(e)?;
            let (_, denoised) = outputs["denoised"].try_extract_tensor::<f32>().map_err(e)?;
            noise = denoised.to_vec();
        }

        let decoded = self
            .decode
            .run(ort::inputs![
                "denoised" => Tensor::from_array((noise_shape, noise)).map_err(e)?,
                "ref_signal_len" => Tensor::from_array(((), vec![ref_signal_len])).map_err(e)?,
                "rms_scale" => t(&rms_scale)?,
                "ref_mel_tail" => t(&ref_mel_tail)?,
            ])
            .map_err(e)?;
        let (_, wave) = decoded["output_audio"]
            .try_extract_tensor::<f32>()
            .map_err(e)?;
        Ok(wave.to_vec())
    }
}

/// Drop leading and trailing near-silence (40 dB under the peak, as
/// SILMA's `fast_trim`), keeping 30 ms either side so words aren't clipped.
pub fn trim_silence(wave: &[f32]) -> Vec<f32> {
    let peak = wave.iter().fold(0.0f32, |m, s| m.max(s.abs()));
    if peak == 0.0 {
        return Vec::new();
    }
    let floor = peak * 0.01;
    let pad = (0.03 * SAMPLE_RATE as f32) as usize;
    let first = wave.iter().position(|s| s.abs() > floor).unwrap_or(0);
    let last = wave
        .iter()
        .rposition(|s| s.abs() > floor)
        .unwrap_or(wave.len() - 1);
    wave[first.saturating_sub(pad)..(last + pad + 1).min(wave.len())].to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trims_silence_but_keeps_padding() {
        let mut wave = vec![0.0f32; 24000];
        wave[12000] = 0.5;
        let trimmed = trim_silence(&wave);
        assert_eq!(trimmed.len(), 720 * 2 + 1);
        assert!(trim_silence(&[0.0; 100]).is_empty());
    }

    /// Runs the real model. Needs the exported graphs: set
    /// RIWAQ_F5_DIR to a folder with the three .onnx files, vocab.txt and
    /// voices/ar.wav (SILMA's ar.ref.24k.wav), then
    /// `cargo test --lib f5::tests::speaks -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn speaks() {
        let dir = std::path::PathBuf::from(std::env::var("RIWAQ_F5_DIR").expect("RIWAQ_F5_DIR"));
        let steps: usize = std::env::var("RIWAQ_F5_STEPS")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(8);
        let mut engine = F5Engine::load(&dir, steps).unwrap();
        let reference = Reference::load(
            &dir.join("voices/ar.wav"),
            "ويدقق النظر في القرآن الكريم وسائر الكتب السماوية ويتبع مسالك الرسل العظام عليهم الصلاة والسلام.",
        )
        .unwrap();
        for (name, text) in [
            ("ar", "وصلت العبّارة متأخرة كعادتها، وكان الرصيف مبلّلًا بضوء أصفر خافت. وقفت سلمى عند الحافة تعدّ الأمواج، كأنها تنتظر أن تذكّرها إحداها بشيء نسيته."),
            ("en", "The ferry was late, as it always was, and the pier shone with a thin yellow light. Salma stood at the edge counting waves, as if one of them might remind her of something she had forgotten."),
        ] {
            let started = std::time::Instant::now();
            let wave = engine.synthesize(text, &reference, &AtomicBool::new(false)).unwrap();
            let secs = wave.len() as f32 / SAMPLE_RATE as f32;
            let took = started.elapsed().as_secs_f32();
            println!("{name}: {secs:.1}s audio in {took:.1}s, RTF {:.2}", took / secs);
            let mut f = std::fs::File::create(dir.join(format!("rust_{name}.wav"))).unwrap();
            wav::write_pcm16_mono(&wave, SAMPLE_RATE, &mut f).unwrap();
            assert!(secs > 3.0);
        }
    }
}
