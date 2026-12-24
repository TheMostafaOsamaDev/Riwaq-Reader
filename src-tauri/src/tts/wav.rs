//! Just enough WAV for read aloud: read a voice's reference clip (16-bit PCM,
//! mono) and write synthesised paragraphs for the webview's <audio>.
//! Hand-rolled rather than a crate because both ends are files we control.

use std::io::Write;

pub struct Pcm16 {
    pub sample_rate: u32,
    /// Samples scaled to -1.0..1.0.
    pub samples: Vec<f32>,
}

fn u16_at(b: &[u8], i: usize) -> Option<u16> {
    Some(u16::from_le_bytes(b.get(i..i + 2)?.try_into().ok()?))
}

fn u32_at(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?))
}

/// Parse a RIFF/WAVE file holding 16-bit PCM mono. Walks the chunk list, so
/// LIST/INFO and other metadata chunks before `data` are skipped.
pub fn read_pcm16_mono(bytes: &[u8]) -> Result<Pcm16, String> {
    if bytes.get(0..4) != Some(b"RIFF") || bytes.get(8..12) != Some(b"WAVE") {
        return Err("not a WAV file".into());
    }
    let mut pos = 12;
    let mut format: Option<(u16, u16, u32, u16)> = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32_at(bytes, pos + 4).ok_or("truncated chunk")? as usize;
        let body = pos + 8;
        match id {
            b"fmt " => {
                format = Some((
                    u16_at(bytes, body).ok_or("truncated fmt")?,
                    u16_at(bytes, body + 2).ok_or("truncated fmt")?,
                    u32_at(bytes, body + 4).ok_or("truncated fmt")?,
                    u16_at(bytes, body + 14).ok_or("truncated fmt")?,
                ));
            }
            b"data" => {
                let (fmt, channels, sample_rate, bits) = format.ok_or("data before fmt")?;
                // 1 = PCM, 0xFFFE = WAVE_FORMAT_EXTENSIBLE (PCM subformat).
                if !(fmt == 1 || fmt == 0xFFFE) || channels != 1 || bits != 16 {
                    return Err(format!(
                        "need 16-bit mono PCM, got fmt={fmt} ch={channels} bits={bits}"
                    ));
                }
                let end = (body + size).min(bytes.len());
                let samples = bytes[body..end]
                    .chunks_exact(2)
                    .map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0)
                    .collect();
                return Ok(Pcm16 {
                    sample_rate,
                    samples,
                });
            }
            _ => {}
        }
        // Chunks are word-aligned: an odd size carries a pad byte.
        pos = body + size + (size & 1);
    }
    Err("no data chunk".into())
}

/// Encode mono samples (-1.0..1.0) as a 16-bit PCM WAV.
pub fn write_pcm16_mono(
    samples: &[f32],
    sample_rate: u32,
    out: &mut impl Write,
) -> std::io::Result<()> {
    let data_len = (samples.len() * 2) as u32;
    out.write_all(b"RIFF")?;
    out.write_all(&(36 + data_len).to_le_bytes())?;
    out.write_all(b"WAVEfmt ")?;
    out.write_all(&16u32.to_le_bytes())?;
    out.write_all(&1u16.to_le_bytes())?; // PCM
    out.write_all(&1u16.to_le_bytes())?; // mono
    out.write_all(&sample_rate.to_le_bytes())?;
    out.write_all(&(sample_rate * 2).to_le_bytes())?; // byte rate
    out.write_all(&2u16.to_le_bytes())?; // block align
    out.write_all(&16u16.to_le_bytes())?; // bits
    out.write_all(b"data")?;
    out.write_all(&data_len.to_le_bytes())?;
    let mut buf = Vec::with_capacity(samples.len() * 2);
    for s in samples {
        buf.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes());
    }
    out.write_all(&buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_through_a_wav_file() {
        let samples = vec![0.0, 0.5, -0.5, 1.0, -1.0];
        let mut wav = Vec::new();
        write_pcm16_mono(&samples, 24000, &mut wav).unwrap();
        let back = read_pcm16_mono(&wav).unwrap();
        assert_eq!(back.sample_rate, 24000);
        for (a, b) in samples.iter().zip(&back.samples) {
            assert!((a - b).abs() < 1e-3, "{a} vs {b}");
        }
    }

    #[test]
    fn skips_metadata_chunks_before_data() {
        let mut wav = Vec::new();
        write_pcm16_mono(&[0.25], 16000, &mut wav).unwrap();
        // Splice a LIST chunk (odd-sized, so padded) between fmt and data.
        let list = b"LIST\x03\x00\x00\x00abc\x00";
        let mut spliced = wav[..36].to_vec();
        spliced.extend_from_slice(list);
        spliced.extend_from_slice(&wav[36..]);
        let back = read_pcm16_mono(&spliced).unwrap();
        assert_eq!(back.samples.len(), 1);
    }

    #[test]
    fn rejects_non_wav_and_stereo() {
        assert!(read_pcm16_mono(b"not a wav at all").is_err());
        let mut wav = Vec::new();
        write_pcm16_mono(&[0.0, 0.0], 24000, &mut wav).unwrap();
        wav[22] = 2; // channels
        assert!(read_pcm16_mono(&wav).is_err());
    }
}
