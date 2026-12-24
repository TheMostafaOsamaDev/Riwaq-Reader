//! The text side of an F5-family voice (SILMA): vocabulary, chunking, and
//! how many mel frames to generate. Pure functions, so they are tested on
//! every platform even though the ONNX runtime itself is desktop-only.
//!
//! Mirrors SILMA's `silma_tts.infer.utils_infer` (F5-TTS 1.1.7): character
//! input (no phonemiser), duration from the reference clip's speaking rate,
//! and text split so reference + chunk stays inside the model's window.

use std::collections::HashMap;

/// Reference clip + generated chunk must fit in this many seconds. F5's own
/// batching uses 22 s; the exported graph allows ~43 s, so this keeps the
/// margin F5 was tuned for.
const WINDOW_SECONDS: f32 = 22.0;

pub struct Vocab(HashMap<String, i32>);

impl Vocab {
    /// `vocab.txt`: one token per line, its line number is its id. A line
    /// may be a single space, so only the newline is stripped.
    pub fn parse(text: &str) -> Vocab {
        Vocab(
            text.split('\n')
                .enumerate()
                .filter(|(_, line)| !line.is_empty())
                .map(|(i, line)| {
                    (
                        line.strip_suffix('\r').unwrap_or(line).to_string(),
                        i as i32,
                    )
                })
                .collect(),
        )
    }

    /// Characters → ids. Unknown characters map to 0 (the pad/space slot),
    /// which is what F5's `list_str_to_idx` does.
    pub fn ids(&self, chars: &[String]) -> Vec<i32> {
        chars.iter().map(|c| *self.0.get(c).unwrap_or(&0)).collect()
    }

    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.0.len()
    }
}

/// F5's character conversion for non-Chinese text: the same characters,
/// with `;` read as `,` and curly quotes straightened.
pub fn to_chars(text: &str) -> Vec<String> {
    text.chars()
        .map(|c| match c {
            ';' => ',',
            '\u{201C}' | '\u{201D}' => '"',
            '\u{2018}' | '\u{2019}' => '\'',
            other => other,
        })
        .map(String::from)
        .collect()
}

/// The reference transcript as the model expects it: F5 appends a space
/// when it ends in a single-byte (ASCII) character, so the generated text
/// doesn't fuse onto the last word.
pub fn ref_text(text: &str) -> String {
    let t = text.trim();
    match t.chars().last() {
        Some(c) if c.is_ascii() => format!("{t} "),
        _ => t.to_string(),
    }
}

/// How many characters of new text fit alongside a reference clip of
/// `ref_seconds` that reads `ref_chars` characters.
pub fn max_chunk_chars(ref_chars: usize, ref_seconds: f32) -> usize {
    let room = (WINDOW_SECONDS - ref_seconds).max(4.0);
    ((ref_chars as f32 / ref_seconds.max(0.5)) * room).max(40.0) as usize
}

const STRONG_STOPS: &[char] = &['.', '!', '?', '؟', '…', '\n'];
const WEAK_STOPS: &[char] = &[',', '،', ';', '؛', ':'];

/// Split a paragraph into chunks of at most `max_chars` characters, at
/// sentence ends where possible, then at commas, then at spaces. A chunk is
/// never empty and the chunks concatenate (modulo trimmed spaces) back to
/// the input.
pub fn chunk_text(text: &str, max_chars: usize) -> Vec<String> {
    let text = text.trim();
    if text.chars().count() <= max_chars {
        return if text.is_empty() {
            vec![]
        } else {
            vec![text.to_string()]
        };
    }
    let mut pieces = split_keep(text, STRONG_STOPS);
    pieces = pieces
        .into_iter()
        .flat_map(|p| {
            if p.chars().count() > max_chars {
                split_keep(&p, WEAK_STOPS)
            } else {
                vec![p]
            }
        })
        .flat_map(|p| {
            if p.chars().count() > max_chars {
                split_words(&p, max_chars)
            } else {
                vec![p]
            }
        })
        .collect();
    // Greedily pack the pieces back up to the limit.
    let mut chunks: Vec<String> = Vec::new();
    for piece in pieces {
        let piece = piece.trim();
        if piece.is_empty() {
            continue;
        }
        match chunks.last_mut() {
            Some(last) if last.chars().count() + 1 + piece.chars().count() <= max_chars => {
                last.push(' ');
                last.push_str(piece);
            }
            _ => chunks.push(piece.to_string()),
        }
    }
    chunks
}

/// Split after each delimiter, keeping it (and any closing quote) with the
/// text before it.
fn split_keep(text: &str, delims: &[char]) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        cur.push(c);
        if delims.contains(&c) {
            while let Some(&n) = chars.peek() {
                if matches!(n, '"' | '\'' | '”' | '’' | '»' | ')') || delims.contains(&n) {
                    cur.push(n);
                    chars.next();
                } else {
                    break;
                }
            }
            out.push(std::mem::take(&mut cur));
        }
    }
    if !cur.trim().is_empty() {
        out.push(cur);
    }
    out
}

fn split_words(text: &str, max_chars: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for word in text.split_whitespace() {
        match out.last_mut() {
            Some(last) if last.chars().count() + 1 + word.chars().count() <= max_chars => {
                last.push(' ');
                last.push_str(word);
            }
            _ => out.push(word.to_string()),
        }
    }
    out
}

/// Total mel frames to generate (reference + new speech), from the
/// reference clip's characters-per-frame. Short chunks are slowed a little,
/// as SILMA does, because the rate estimate overshoots on a few words.
pub fn duration_frames(ref_frames: usize, ref_chars: usize, gen_chars: usize, speed: f32) -> usize {
    let speed = if gen_chars < 25 {
        (speed / 1.3).max(0.3)
    } else {
        speed
    };
    let per_char = ref_frames as f32 / ref_chars.max(1) as f32;
    ref_frames + (per_char * gen_chars as f32 / speed) as usize
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vocab_ids_by_line_number_with_unknowns_as_zero() {
        let v = Vocab::parse(" \na\nب\n");
        assert_eq!(v.ids(&to_chars("aبx ")), vec![1, 2, 0, 0]);
        assert_eq!(v.len(), 3);
    }

    #[test]
    fn chars_fold_semicolons_and_curly_quotes() {
        assert_eq!(to_chars("“a;’").concat(), "\"a,'");
    }

    #[test]
    fn ref_text_gets_a_trailing_space_only_after_ascii() {
        assert_eq!(ref_text("hello."), "hello. ");
        assert_eq!(ref_text("مرحبا"), "مرحبا");
    }

    #[test]
    fn short_text_is_one_chunk() {
        assert_eq!(chunk_text("  Hello there.  ", 100), vec!["Hello there."]);
        assert!(chunk_text("   ", 100).is_empty());
    }

    #[test]
    fn long_text_splits_at_sentences_then_commas_then_words() {
        let text = "One two three. Four five six! Seven, eight, nine ten eleven twelve thirteen.";
        let chunks = chunk_text(text, 20);
        assert!(chunks.iter().all(|c| c.chars().count() <= 20), "{chunks:?}");
        assert_eq!(
            chunks.join(" ").split_whitespace().collect::<Vec<_>>(),
            text.split_whitespace().collect::<Vec<_>>()
        );
        assert_eq!(chunks[0], "One two three.");
    }

    #[test]
    fn arabic_question_marks_and_commas_split() {
        let text = "هل انتظرت سلمى طويلا؟ نعم، انتظرت حتى المساء ثم عادت.";
        let chunks = chunk_text(text, 25);
        assert_eq!(chunks[0], "هل انتظرت سلمى طويلا؟");
        assert!(chunks.iter().all(|c| c.chars().count() <= 25), "{chunks:?}");
    }

    #[test]
    fn chunk_budget_scales_with_the_reference_rate() {
        // 100 chars in 8 s → 12.5 chars/s, 14 s of room → 175 chars.
        assert_eq!(max_chunk_chars(100, 8.0), 175);
        assert_eq!(max_chunk_chars(1, 20.0), 40);
    }

    #[test]
    fn duration_follows_the_reference_rate() {
        assert_eq!(duration_frames(750, 100, 100, 1.0), 1500);
        assert_eq!(duration_frames(750, 100, 100, 2.0), 1125);
        // Short text is slowed by 1.3.
        assert_eq!(
            duration_frames(750, 100, 10, 1.0),
            750 + (7.5f32 * 10.0 / (1.0 / 1.3)) as usize
        );
    }
}
