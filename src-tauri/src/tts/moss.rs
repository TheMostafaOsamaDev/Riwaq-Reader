//! The MOSS runtime: MOSS-TTS-Nano-100M (OpenMOSS, Apache-2.0), a port of
//! its own ONNX CPU runtime (`ort_cpu_runtime.py`, "fixed" sampling).
//!
//! ```text
//! text → SentencePiece ids ─┐
//! voice prompt codes ───────┴→ prefill → [frame graph → decode step] × n
//!                                         → codec decode (48 kHz stereo)
//! ```
//!
//! A voice is either one of the model's built-in prompts (by name, from
//! `browser_poc_manifest.json`) or a reference clip, encoded once by the
//! codec into prompt codes.
//!
//! Install layout keeps the two upstream repositories side by side, as the
//! upstream manifest's relative paths expect:
//! `MOSS-TTS-Nano-100M-ONNX/…` and `MOSS-Audio-Tokenizer-Nano-ONNX/…`.

use ort::session::Session;
use ort::value::{DynValue, Tensor};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use super::onnx;
use super::spm::Spm;
use super::wav;

const TTS_DIR: &str = "MOSS-TTS-Nano-100M-ONNX";
const CODEC_DIR: &str = "MOSS-Audio-Tokenizer-Nano-ONNX";
/// Frames the codec decodes per step (8 × 80 ms). Decoding a whole chunk in
/// one pass cost about 1.2 GB for ten seconds of audio, enough for Android's
/// low-memory killer to close the app mid-chapter; a small window carried
/// through the streaming decoder's state keeps it to a few megabytes.
const DECODE_WINDOW: usize = 8;
/// Text tokens per generated chunk (upstream's voice-clone default).
const MAX_CHUNK_TOKENS: usize = 75;
const SENTENCE_END: &str = ".!?。！？；;؟";
const CLAUSE: &str = ",，、；;：:،؛";
const CLOSING: &str = "\"'”’)]}）】》」』»";

#[derive(Deserialize)]
struct TtsConfig {
    n_vq: usize,
    audio_pad_token_id: i32,
    audio_start_token_id: i32,
    audio_end_token_id: i32,
    audio_user_slot_token_id: i32,
    audio_assistant_slot_token_id: i32,
}

#[derive(Deserialize)]
struct Templates {
    user_prompt_prefix_token_ids: Vec<i32>,
    user_prompt_after_reference_token_ids: Vec<i32>,
    assistant_prompt_prefix_token_ids: Vec<i32>,
}

#[derive(Deserialize)]
struct Defaults {
    max_new_frames: usize,
}

#[derive(Deserialize)]
struct Builtin {
    voice: String,
    prompt_audio_codes: Vec<Vec<i32>>,
}

#[derive(Deserialize)]
struct Manifest {
    tts_config: TtsConfig,
    prompt_templates: Templates,
    generation_defaults: Defaults,
    builtin_voices: Vec<Builtin>,
}

#[derive(Deserialize)]
struct OnnxNames {
    prefill_output_names: Vec<String>,
    decode_input_names: Vec<String>,
}

#[derive(Deserialize)]
struct ModelConfig {
    audio_codebook_sizes: Vec<usize>,
}

#[derive(Deserialize)]
struct TtsMeta {
    files: HashMap<String, String>,
    onnx: OnnxNames,
    model_config: ModelConfig,
}

#[derive(Deserialize)]
struct CodecMeta {
    files: HashMap<String, String>,
    codec_config: CodecConfig,
    streaming_decode: Streaming,
}

/// The codec's streaming decoder: the state it carries from one window of
/// frames to the next, as named inputs and the outputs that update them.
#[derive(Deserialize)]
struct Streaming {
    transformer_offsets: Vec<OffsetState>,
    attention_caches: Vec<CacheState>,
}

#[derive(Deserialize)]
struct OffsetState {
    input_name: String,
    output_name: String,
    shape: Vec<usize>,
}

#[derive(Deserialize)]
struct CacheState {
    offset_input_name: String,
    offset_output_name: String,
    cached_keys_input_name: String,
    cached_keys_output_name: String,
    cached_values_input_name: String,
    cached_values_output_name: String,
    cached_positions_input_name: String,
    cached_positions_output_name: String,
    offset_shape: Vec<usize>,
    cache_shape: Vec<usize>,
    positions_shape: Vec<usize>,
}

#[derive(Deserialize)]
struct CodecConfig {
    sample_rate: u32,
    channels: usize,
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

/// A tiny deterministic generator for the sampling graph's uniforms.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f32 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        let v = self.0.wrapping_mul(0x2545_F491_4F6C_DD1D);
        ((v >> 40) as f32 / (1u64 << 24) as f32).min(0.999_999_94)
    }
}

pub struct Moss {
    prefill: Session,
    decode: Session,
    frame: Session,
    codec_encode: Session,
    codec_step: Session,
    streaming: Streaming,
    spm: Spm,
    m: Manifest,
    meta: TtsMeta,
    pub sample_rate: u32,
    codec_channels: usize,
    /// Prompt codes by voice id, for voices made from a reference clip.
    prompts: HashMap<String, Vec<Vec<i32>>>,
}

impl Moss {
    pub fn load(dir: &Path) -> Result<Moss, String> {
        let tts = dir.join(TTS_DIR);
        let codec = dir.join(CODEC_DIR);
        let m: Manifest = read_json(&tts.join("browser_poc_manifest.json"))?;
        let meta: TtsMeta = read_json(&tts.join("tts_browser_onnx_meta.json"))?;
        let cmeta: CodecMeta = read_json(&codec.join("codec_browser_onnx_meta.json"))?;
        let threads = onnx::threads(8);
        let file = |files: &HashMap<String, String>, k: &str| {
            files
                .get(k)
                .cloned()
                .ok_or_else(|| format!("MOSS meta has no {k} file"))
        };
        let spm = Spm::from_bytes(
            &std::fs::read(tts.join("tokenizer.model"))
                .map_err(|e| format!("tokenizer.model: {e}"))?,
        )?;
        Ok(Moss {
            prefill: onnx::session(&tts.join(file(&meta.files, "prefill")?), threads)?,
            decode: onnx::session(&tts.join(file(&meta.files, "decode_step")?), threads)?,
            frame: onnx::session(
                &tts.join(file(&meta.files, "local_fixed_sampled_frame")?),
                threads,
            )?,
            codec_encode: onnx::session(&codec.join(file(&cmeta.files, "encode")?), threads)?,
            codec_step: onnx::session(&codec.join(file(&cmeta.files, "decode_step")?), threads)?,
            spm,
            sample_rate: cmeta.codec_config.sample_rate,
            codec_channels: cmeta.codec_config.channels,
            streaming: cmeta.streaming_decode,
            m,
            meta,
            prompts: HashMap::new(),
        })
    }

    /// Prompt codes for `voice`: a built-in voice by name, else the reference
    /// clip at `reference` (any rate, 16-bit mono), encoded once.
    fn prompt(&mut self, voice: &str, reference: Option<&Path>) -> Result<Vec<Vec<i32>>, String> {
        if let Some(p) = self.prompts.get(voice) {
            return Ok(p.clone());
        }
        let codes = match reference {
            None => self
                .m
                .builtin_voices
                .iter()
                .find(|b| b.voice == voice)
                .map(|b| b.prompt_audio_codes.clone())
                .ok_or_else(|| format!("MOSS has no built-in voice {voice}"))?,
            Some(path) => self.encode_reference(path)?,
        };
        self.prompts.insert(voice.to_string(), codes.clone());
        Ok(codes)
    }

    fn encode_reference(&mut self, path: &Path) -> Result<Vec<Vec<i32>>, String> {
        let e = |e: ort::Error| e.to_string();
        let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let pcm = wav::read_pcm16_mono(&bytes)?;
        // read_pcm16_mono already gives samples in -1..1.
        let mono = resample(&pcm.samples, pcm.sample_rate, self.sample_rate);
        let n = mono.len();
        let mut wave = Vec::with_capacity(n * self.codec_channels);
        for _ in 0..self.codec_channels {
            wave.extend_from_slice(&mono);
        }
        let mut out = self
            .codec_encode
            .run(ort::inputs![
                "waveform" => Tensor::from_array(([1usize, self.codec_channels, n], wave)).map_err(e)?,
                "input_lengths" => Tensor::from_array(([1usize], vec![n as i32])).map_err(e)?,
            ])
            .map_err(e)?;
        let len = out["audio_code_lengths"]
            .try_extract_tensor::<i32>()
            .map_err(e)?
            .1[0] as usize;
        let codes = out.remove("audio_codes").ok_or("no audio_codes")?;
        let (shape, data) = codes.try_extract_tensor::<i32>().map_err(e)?;
        let q = shape[2] as usize;
        Ok((0..len.min(shape[1] as usize))
            .map(|f| data[f * q..f * q + q.min(self.m.tts_config.n_vq)].to_vec())
            .collect())
    }

    /// Speak `text` as `voice`. Returns mono samples at `sample_rate`.
    pub fn synthesize(
        &mut self,
        text: &str,
        voice: &str,
        reference: Option<&Path>,
        cancel: &AtomicBool,
    ) -> Result<Vec<f32>, String> {
        let prompt = self.prompt(voice, reference)?;
        let chunks = self.chunks(text);
        let mut audio = Vec::new();
        for (k, chunk) in chunks.iter().enumerate() {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            let ids: Vec<i32> = self
                .spm
                .encode(chunk)
                .into_iter()
                .map(|i| i as i32)
                .collect();
            let seed = chunk.bytes().fold(0x9E37_79B9_7F4A_7C15u64, |h, b| {
                (h ^ b as u64).wrapping_mul(0x100_0000_01B3)
            }) | 1;
            // The model sometimes keeps talking past the text (upstream does
            // the same, mostly in Arabic). A chunk can't need more than about
            // 1.2 frames (0.1 s) a character; one that reaches that cap ran
            // on, so try another draw and keep the shorter.
            let cap =
                (chunk.chars().count() * 6 / 5 + 20).min(self.m.generation_defaults.max_new_frames);
            let mut frames = self.generate(&prompt, &ids, seed, cap, cancel)?;
            if frames.len() >= cap {
                let again =
                    self.generate(&prompt, &ids, seed.rotate_left(17) ^ 0xA5A5, cap, cancel)?;
                if again.len() < frames.len() {
                    frames = again;
                }
            }
            audio.extend(self.decode_frames(&frames)?);
            if k + 1 < chunks.len() {
                let words = chunk.split_whitespace().count();
                let pause = if words <= 4 { 0.40 } else { 0.24 };
                audio.extend(std::iter::repeat_n(
                    0.0,
                    (pause * self.sample_rate as f32) as usize,
                ));
            }
        }
        Ok(audio)
    }

    fn generate(
        &mut self,
        prompt: &[Vec<i32>],
        text: &[i32],
        seed: u64,
        cap: usize,
        cancel: &AtomicBool,
    ) -> Result<Vec<Vec<i32>>, String> {
        let e = |e: ort::Error| e.to_string();
        let c = &self.m.tts_config;
        let t = &self.m.prompt_templates;
        let width = c.n_vq + 1;
        let mut rows: Vec<i32> = Vec::new();
        let text_row = |rows: &mut Vec<i32>, id: i32| {
            rows.push(id);
            rows.extend(std::iter::repeat_n(c.audio_pad_token_id, c.n_vq));
        };
        for id in t
            .user_prompt_prefix_token_ids
            .iter()
            .copied()
            .chain([c.audio_start_token_id])
        {
            text_row(&mut rows, id);
        }
        for code in prompt {
            rows.push(c.audio_user_slot_token_id);
            for q in 0..c.n_vq {
                rows.push(code.get(q).copied().unwrap_or(c.audio_pad_token_id));
            }
        }
        let suffix = [c.audio_end_token_id]
            .into_iter()
            .chain(t.user_prompt_after_reference_token_ids.iter().copied())
            .chain(text.iter().copied())
            .chain(t.assistant_prompt_prefix_token_ids.iter().copied())
            .chain([c.audio_start_token_id]);
        for id in suffix {
            text_row(&mut rows, id);
        }
        let len = rows.len() / width;

        let mut out = self
            .prefill
            .run(ort::inputs![
                "input_ids" => Tensor::from_array(([1usize, len, width], rows)).map_err(e)?,
                "attention_mask" => Tensor::from_array(([1usize, len], vec![1i32; len])).map_err(e)?,
            ])
            .map_err(e)?;
        let mut hidden = last_hidden(&out)?;
        let mut past: Vec<(String, DynValue)> = Vec::new();
        for name in &self.meta.onnx.prefill_output_names[1..] {
            let v = out
                .remove(name.as_str())
                .ok_or_else(|| format!("prefill has no {name}"))?;
            past.push((name.replacen("present_", "past_", 1), v));
        }
        drop(out);
        let mut past_len = len as i32;

        let book = self.meta.model_config.audio_codebook_sizes[0];
        let mut seen = vec![0i32; c.n_vq * book];
        let mut rng = Rng(seed);
        let mut frames = Vec::new();
        for _ in 0..cap {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            let audio_u: Vec<f32> = (0..c.n_vq).map(|_| rng.next()).collect();
            let fo = self
                .frame
                .run(ort::inputs![
                    "global_hidden" => Tensor::from_array(([1usize, hidden.len()], hidden.clone())).map_err(e)?,
                    "repetition_seen_mask" => Tensor::from_array(([1usize, c.n_vq, book], seen.clone())).map_err(e)?,
                    "assistant_random_u" => Tensor::from_array(([1usize], vec![rng.next()])).map_err(e)?,
                    "audio_random_u" => Tensor::from_array(([1usize, c.n_vq], audio_u)).map_err(e)?,
                ])
                .map_err(e)?;
            let go_on = fo["should_continue"]
                .try_extract_tensor::<i32>()
                .map_err(e)?
                .1[0]
                != 0;
            if !go_on {
                break;
            }
            let frame: Vec<i32> = fo["frame_token_ids"]
                .try_extract_tensor::<i32>()
                .map_err(e)?
                .1
                .to_vec();
            drop(fo);
            for (q, tok) in frame.iter().enumerate() {
                if (0..book as i32).contains(tok) {
                    seen[q * book + *tok as usize] = 1;
                }
            }
            let mut row = vec![c.audio_assistant_slot_token_id];
            row.extend(frame.iter().copied());
            frames.push(frame);

            let mut inputs: Vec<(String, ort::session::SessionInputValue)> = vec![
                (
                    "input_ids".into(),
                    Tensor::from_array(([1usize, 1, width], row))
                        .map_err(e)?
                        .into_dyn()
                        .into(),
                ),
                (
                    "past_valid_lengths".into(),
                    Tensor::from_array(([1usize], vec![past_len]))
                        .map_err(e)?
                        .into_dyn()
                        .into(),
                ),
            ];
            let mut by_name: HashMap<String, DynValue> = past.drain(..).collect();
            for name in &self.meta.onnx.decode_input_names[2..] {
                let v = by_name
                    .remove(name)
                    .ok_or_else(|| format!("missing {name}"))?;
                inputs.push((name.clone(), v.into()));
            }
            let mut out = self.decode.run(inputs).map_err(e)?;
            hidden = last_hidden(&out)?;
            for name in &self.meta.onnx.decode_input_names[2..] {
                let present = name.replacen("past_", "present_", 1);
                let v = out
                    .remove(present.as_str())
                    .ok_or_else(|| format!("decode has no {present}"))?;
                past.push((name.clone(), v));
            }
            past_len += 1;
        }
        Ok(frames)
    }

    /// Codec frames to mono samples, a window at a time through the
    /// streaming decoder (see DECODE_WINDOW).
    fn decode_frames(&mut self, frames: &[Vec<i32>]) -> Result<Vec<f32>, String> {
        if frames.is_empty() {
            return Ok(Vec::new());
        }
        let e = |e: ort::Error| e.to_string();
        let q = self.m.tts_config.n_vq;
        let mut state = self.fresh_decode_state()?;
        let names = self.decode_state_names();
        let mut mono = Vec::new();
        for window in frames.chunks(DECODE_WINDOW) {
            let codes: Vec<i32> = window
                .iter()
                .flat_map(|f| f.iter().copied().chain(std::iter::repeat(0)).take(q))
                .collect();
            let mut inputs: Vec<(String, ort::session::SessionInputValue)> = vec![
                (
                    "audio_codes".into(),
                    Tensor::from_array(([1usize, window.len(), q], codes))
                        .map_err(e)?
                        .into_dyn()
                        .into(),
                ),
                (
                    "audio_code_lengths".into(),
                    Tensor::from_array(([1usize], vec![window.len() as i32]))
                        .map_err(e)?
                        .into_dyn()
                        .into(),
                ),
            ];
            for (name, v) in state.drain(..) {
                inputs.push((name, v.into()));
            }
            let mut out = self.codec_step.run(inputs).map_err(e)?;
            {
                let n = out["audio_lengths"]
                    .try_extract_tensor::<i32>()
                    .map_err(e)?
                    .1[0] as usize;
                let (shape, data) = out["audio"].try_extract_tensor::<f32>().map_err(e)?;
                let (ch, total) = (shape[1] as usize, shape[2] as usize);
                mono.extend(
                    (0..n.min(total))
                        .map(|i| (0..ch).map(|c| data[c * total + i]).sum::<f32>() / ch as f32),
                );
            }
            for (input, output) in &names {
                let v = out
                    .remove(output.as_str())
                    .ok_or_else(|| format!("codec decode_step has no {output}"))?;
                state.push((input.clone(), v));
            }
        }
        Ok(mono)
    }

    /// (input, output) names of the streaming decoder's carried state.
    fn decode_state_names(&self) -> Vec<(String, String)> {
        let mut names: Vec<(String, String)> = self
            .streaming
            .transformer_offsets
            .iter()
            .map(|t| (t.input_name.clone(), t.output_name.clone()))
            .collect();
        for c in &self.streaming.attention_caches {
            names.push((c.offset_input_name.clone(), c.offset_output_name.clone()));
            names.push((
                c.cached_keys_input_name.clone(),
                c.cached_keys_output_name.clone(),
            ));
            names.push((
                c.cached_values_input_name.clone(),
                c.cached_values_output_name.clone(),
            ));
            names.push((
                c.cached_positions_input_name.clone(),
                c.cached_positions_output_name.clone(),
            ));
        }
        names
    }

    /// The streaming decoder's state before the first window: offsets and
    /// caches at zero, cached positions at -1 (empty), as upstream resets it.
    fn fresh_decode_state(&self) -> Result<Vec<(String, DynValue)>, String> {
        let e = |e: ort::Error| e.to_string();
        let ints = |shape: &[usize], fill: i32| -> Result<DynValue, String> {
            let n = shape.iter().product();
            Ok(Tensor::from_array((shape.to_vec(), vec![fill; n]))
                .map_err(e)?
                .into_dyn())
        };
        let floats = |shape: &[usize]| -> Result<DynValue, String> {
            let n = shape.iter().product();
            Ok(Tensor::from_array((shape.to_vec(), vec![0f32; n]))
                .map_err(e)?
                .into_dyn())
        };
        let mut state = Vec::new();
        for t in &self.streaming.transformer_offsets {
            state.push((t.input_name.clone(), ints(&t.shape, 0)?));
        }
        for c in &self.streaming.attention_caches {
            state.push((c.offset_input_name.clone(), ints(&c.offset_shape, 0)?));
            state.push((c.cached_keys_input_name.clone(), floats(&c.cache_shape)?));
            state.push((c.cached_values_input_name.clone(), floats(&c.cache_shape)?));
            state.push((
                c.cached_positions_input_name.clone(),
                ints(&c.positions_shape, -1)?,
            ));
        }
        Ok(state)
    }

    /// Upstream's voice-clone chunking: sentences, then clauses, then words,
    /// regrouped greedily up to the token budget. Arabic punctuation added.
    fn chunks(&self, text: &str) -> Vec<String> {
        let mut text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty() {
            return vec![];
        }
        if text.chars().last().is_some_and(char::is_alphanumeric) {
            text.push('.');
        }
        let count = |s: &str| self.spm.encode(s).len();
        let mut pieces: Vec<String> = Vec::new();
        for sentence in split_by(&text, SENTENCE_END) {
            if count(&sentence) <= MAX_CHUNK_TOKENS {
                pieces.push(sentence);
                continue;
            }
            for clause in split_by(&sentence, CLAUSE) {
                if count(&clause) <= MAX_CHUNK_TOKENS {
                    pieces.push(clause);
                    continue;
                }
                let mut cur = String::new();
                for w in clause.split(' ') {
                    let next = if cur.is_empty() {
                        w.to_string()
                    } else {
                        format!("{cur} {w}")
                    };
                    if !cur.is_empty() && count(&next) > MAX_CHUNK_TOKENS {
                        pieces.push(std::mem::replace(&mut cur, w.to_string()));
                    } else {
                        cur = next;
                    }
                }
                if !cur.is_empty() {
                    pieces.push(cur);
                }
            }
        }
        let mut chunks: Vec<String> = Vec::new();
        for p in pieces {
            match chunks.last_mut() {
                Some(last) if count(last) + count(&p) <= MAX_CHUNK_TOKENS => {
                    last.push(' ');
                    last.push_str(&p);
                }
                _ => chunks.push(p),
            }
        }
        // Very short text reads better with upstream's leading padding.
        if chunks.len() == 1 && chunks[0].split_whitespace().count() < 5 {
            chunks[0] = format!("        {}", chunks[0]);
        }
        chunks
    }
}

fn last_hidden(out: &ort::session::SessionOutputs) -> Result<Vec<f32>, String> {
    let (shape, data) = out["global_hidden"]
        .try_extract_tensor::<f32>()
        .map_err(|e| e.to_string())?;
    let h = *shape.last().ok_or("empty hidden")? as usize;
    Ok(data[data.len() - h..].to_vec())
}

fn split_by(text: &str, marks: &str) -> Vec<String> {
    let cs: Vec<char> = text.chars().collect();
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut i = 0;
    while i < cs.len() {
        cur.push(cs[i]);
        if marks.contains(cs[i]) {
            let mut j = i + 1;
            while j < cs.len() && CLOSING.contains(cs[j]) {
                cur.push(cs[j]);
                j += 1;
            }
            let s = cur.trim().to_string();
            if !s.is_empty() {
                out.push(s);
            }
            cur.clear();
            while j < cs.len() && cs[j].is_whitespace() {
                j += 1;
            }
            i = j;
            continue;
        }
        i += 1;
    }
    let s = cur.trim().to_string();
    if !s.is_empty() {
        out.push(s);
    }
    out
}

/// Band-limited resampling (Hann-windowed sinc), for reference clips.
pub fn resample(x: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || x.is_empty() {
        return x.to_vec();
    }
    let ratio = to as f64 / from as f64;
    let cutoff = ratio.min(1.0) * 0.95;
    let half = 16.0 / cutoff;
    let n = (x.len() as f64 * ratio).round() as usize;
    (0..n)
        .map(|i| {
            let t = i as f64 / ratio;
            let lo = (t - half).floor().max(0.0) as usize;
            let hi = ((t + half).ceil() as usize).min(x.len() - 1);
            let mut acc = 0.0;
            for (k, s) in x.iter().enumerate().take(hi + 1).skip(lo) {
                let d = k as f64 - t;
                let w = 0.5 + 0.5 * (std::f64::consts::PI * d / half).cos();
                let arg = std::f64::consts::PI * d * cutoff;
                let sinc = if arg.abs() < 1e-9 {
                    1.0
                } else {
                    arg.sin() / arg
                };
                acc += *s as f64 * cutoff * sinc * w;
            }
            acc as f32
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resampling_keeps_a_tone() {
        let tone: Vec<f32> = (0..2400)
            .map(|i| (i as f32 * 2.0 * std::f32::consts::PI * 440.0 / 24000.0).sin())
            .collect();
        let up = resample(&tone, 24000, 48000);
        assert_eq!(up.len(), 4800);
        for i in 200..4600 {
            let want = (i as f32 * 2.0 * std::f32::consts::PI * 440.0 / 48000.0).sin();
            assert!((up[i] - want).abs() < 0.02, "{i}: {} vs {want}", up[i]);
        }
    }

    #[test]
    fn splits_sentences_with_their_closing_quotes() {
        assert_eq!(
            split_by("He said “go.” Then left! Ok", SENTENCE_END),
            vec!["He said “go.”", "Then left!", "Ok"]
        );
        assert_eq!(
            split_by("قال: نعم؟ ثم مضى.", SENTENCE_END),
            vec!["قال: نعم؟", "ثم مضى."]
        );
    }

    /// The streaming decoder, a window at a time, gives the same audio as
    /// the one-pass decoder did, at a fraction of the memory.
    /// `RIWAQ_MOSS_DIR=… cargo test --lib moss::tests::streamed -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn streamed_decode_matches_full() {
        let dir = std::env::var("RIWAQ_MOSS_DIR").expect("RIWAQ_MOSS_DIR");
        let mut m = Moss::load(Path::new(&dir)).unwrap();
        let no = AtomicBool::new(false);
        let rss = || {
            let out = std::process::Command::new("ps")
                .args(["-o", "rss=", "-p", &std::process::id().to_string()])
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout)
                .trim()
                .parse::<u64>()
                .unwrap_or(0)
                / 1024
        };
        let prompt = m.prompt("Ava", None).unwrap();
        let text = "However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families,";
        let ids: Vec<i32> = m.spm.encode(text).into_iter().map(|i| i as i32).collect();
        let frames = m.generate(&prompt, &ids, 7, 400, &no).unwrap();
        eprintln!("generated {} frames: {} MB", frames.len(), rss());
        let a = m.decode_frames(&frames).unwrap();
        eprintln!("decoded {} samples: {} MB", a.len(), rss());
        // Against the one-pass decoder, for the same frames.
        let full = onnx::session(
            &Path::new(&dir)
                .join(CODEC_DIR)
                .join("moss_audio_tokenizer_decode_full.onnx"),
            4,
        )
        .unwrap();
        let q = m.m.tts_config.n_vq;
        let codes: Vec<i32> = frames
            .iter()
            .flat_map(|f| f.iter().copied().chain(std::iter::repeat(0)).take(q))
            .collect();
        let mut full = full;
        let out = full
            .run(ort::inputs![
                "audio_codes" => Tensor::from_array(([1usize, frames.len(), q], codes)).unwrap(),
                "audio_code_lengths" => Tensor::from_array(([1usize], vec![frames.len() as i32])).unwrap(),
            ])
            .unwrap();
        let (shape, data) = out["audio"].try_extract_tensor::<f32>().unwrap();
        let (ch, total) = (shape[1] as usize, shape[2] as usize);
        let b: Vec<f32> = (0..total)
            .map(|i| (0..ch).map(|c| data[c * total + i]).sum::<f32>() / ch as f32)
            .collect();
        let n = a.len().min(b.len());
        let dot: f64 = (0..n).map(|i| a[i] as f64 * b[i] as f64).sum();
        let na: f64 = (0..n).map(|i| (a[i] as f64).powi(2)).sum::<f64>().sqrt();
        let nb: f64 = (0..n).map(|i| (b[i] as f64).powi(2)).sum::<f64>().sqrt();
        let r = dot / (na * nb);
        eprintln!(
            "full {} vs streamed {} samples; correlation {r:.4}",
            b.len(),
            a.len()
        );
        assert_eq!(a.len(), b.len());
        assert!(
            r > 0.999,
            "streamed decode drifted from the one-pass decoder: {r}"
        );
    }

    /// Resident memory across several paragraph-sized syntheses: it should
    /// level off after the first, not climb with every new input length.
    /// `RIWAQ_MOSS_DIR=… cargo test --lib moss::tests::memory -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn memory_levels_off() {
        let dir = std::env::var("RIWAQ_MOSS_DIR").expect("RIWAQ_MOSS_DIR");
        let mut m = Moss::load(Path::new(&dir)).unwrap();
        let no = AtomicBool::new(false);
        let rss = || {
            let out = std::process::Command::new("ps")
                .args(["-o", "rss=", "-p", &std::process::id().to_string()])
                .output()
                .unwrap();
            String::from_utf8_lossy(&out.stdout)
                .trim()
                .parse::<u64>()
                .unwrap_or(0)
                / 1024
        };
        eprintln!("loaded: {} MB", rss());
        let base = "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.";
        for n in [120, 360, 200, 360, 300] {
            let text: String = base.chars().take(n).collect();
            m.synthesize(&text, "Ava", None, &no).unwrap();
            eprintln!("after {n} chars: {} MB", rss());
        }
    }

    /// `RIWAQ_MOSS_DIR=<dir holding both MOSS folders>`; writes moss_*.wav.
    #[test]
    #[ignore]
    fn speaks() {
        let dir = std::env::var("RIWAQ_MOSS_DIR").expect("RIWAQ_MOSS_DIR");
        let dir = Path::new(&dir);
        let mut m = Moss::load(dir).unwrap();
        let no = AtomicBool::new(false);
        for (name, text, voice, reference) in [
            ("en", "The old lord had never seen the wildlings dead. He was not afraid of the cold, but of what it hid.", "Ava", None),
            ("ar", "لم يسمح جارد لنفسه بابتلاع الطعم. كان كبيرا في السن، تجاوز الخمسين من عمره.", "silma", Some(dir.join("voices/ar-m.wav"))),
        ] {
            let t = std::time::Instant::now();
            let a = m.synthesize(text, voice, reference.as_deref(), &no).unwrap();
            let secs = a.len() as f32 / m.sample_rate as f32;
            eprintln!("{name}: {secs:.1}s in {:?} (RTF {:.2})", t.elapsed(), t.elapsed().as_secs_f32() / secs);
            let mut f = std::fs::File::create(dir.join(format!("moss_{name}.wav"))).unwrap();
            wav::write_pcm16_mono(&a, m.sample_rate, &mut f).unwrap();
            assert!(secs > 2.0);
        }
    }
}
