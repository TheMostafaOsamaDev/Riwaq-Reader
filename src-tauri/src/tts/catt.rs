//! CATT: Arabic diacritization (tashkeel), a port of `catt_tashkeel`'s
//! encoder-decoder inference (abjadai/catt, Apache-2.0).
//!
//! Undiacritized Arabic → letters in Buckwalter → encoder once → decoder one
//! letter at a time, greedily, each step choosing that letter's mark.
//!
//! One change from the original: the book's own marks are kept. Python
//! strips every mark and predicts all of them; here a letter the book has
//! already vowelled is forced to that mark during decoding, so the author's
//! tashkeel wins and the marks predicted after it are conditioned on it.

use ort::session::Session;
use ort::value::Tensor;
use std::path::Path;

use super::onnx;

// Model vocabularies, in id order (tokenizer.py).
const LETTERS: &[&str] = &[
    "<PAD>", "<BOS>", "<EOS>", " ", "$", "&", "'", "*", "<", ">", "A", "D", "E", "H", "S", "T",
    "Y", "Z", "b", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "q", "r", "s", "t", "v", "w",
    "x", "y", "z", "|", "}", "<MASK>",
];
const TASHKEEL: &[&str] = &[
    "<PAD>", "<BOS>", "<EOS>", "<NT>", "<SD>", "<SDD>", "<SF>", "<SFF>", "<SK>", "<SKK>", "F", "K",
    "N", "a", "i", "o", "u", "~",
];
const BOS: i64 = 1;
const EOS: i64 = 2;
const NT: i64 = 3;
const SPACE: i64 = 3; // ' ' in LETTERS

/// A phrase longer than this is split at spaces before diacritizing: the
/// decoder is quadratic in length, and punctuation normally keeps phrases
/// far shorter.
const MAX_LETTERS: usize = 180;

const FATHATAN: char = '\u{064B}';
const DAMMATAN: char = '\u{064C}';
const KASRATAN: char = '\u{064D}';
const FATHA: char = '\u{064E}';
const DAMMA: char = '\u{064F}';
const KASRA: char = '\u{0650}';
const SHADDA: char = '\u{0651}';
const SUKUN: char = '\u{0652}';

fn is_mark(c: char) -> bool {
    ('\u{064B}'..='\u{0652}').contains(&c)
}

/// Letters outside CATT's alphabet that have a close Arabic one. Without
/// this the diacritizer drops them, and a name like چارد loses its first
/// letter.
fn fold_letter(c: char) -> char {
    match c {
        'چ' => 'ج',
        'گ' | 'ک' => 'ك',
        'پ' => 'ب',
        'ڤ' | 'ڥ' => 'ف',
        'ی' => 'ي',
        'ٱ' => 'ا',
        _ => c,
    }
}

fn to_buckwalter(c: char) -> Option<char> {
    Some(match c {
        'ء' => '\'',
        'آ' => '|',
        'أ' => '>',
        'ؤ' => '&',
        'إ' => '<',
        'ئ' => '}',
        'ا' => 'A',
        'ب' => 'b',
        'ة' => 'p',
        'ت' => 't',
        'ث' => 'v',
        'ج' => 'j',
        'ح' => 'H',
        'خ' => 'x',
        'د' => 'd',
        'ذ' => '*',
        'ر' => 'r',
        'ز' => 'z',
        'س' => 's',
        'ش' => '$',
        'ص' => 'S',
        'ض' => 'D',
        'ط' => 'T',
        'ظ' => 'Z',
        'ع' => 'E',
        'غ' => 'g',
        'ف' => 'f',
        'ق' => 'q',
        'ك' => 'k',
        'ل' => 'l',
        'م' => 'm',
        'ن' => 'n',
        'ه' => 'h',
        'و' => 'w',
        'ى' => 'Y',
        'ي' => 'y',
        _ => return None,
    })
}

fn letter_id(bw: char) -> i64 {
    let s = bw.to_string();
    LETTERS
        .iter()
        .position(|l| *l == s)
        .map(|i| i as i64)
        .unwrap_or(0)
}

/// One letter of the input and the mark the book gave it, if any.
#[derive(Debug, Clone, PartialEq)]
pub struct Letter {
    pub ch: char,
    /// Tashkeel id the book already fixes for this letter.
    pub given: Option<i64>,
}

/// The book's marks on one letter, as a CATT tashkeel id.
fn given_id(marks: &[char]) -> Option<i64> {
    let shadda = marks.contains(&SHADDA);
    let vowel = marks.iter().copied().find(|c| *c != SHADDA);
    let tag = match (shadda, vowel) {
        (true, Some(FATHA)) => "<SF>",
        (true, Some(DAMMA)) => "<SD>",
        (true, Some(KASRA)) => "<SK>",
        (true, Some(FATHATAN)) => "<SFF>",
        (true, Some(DAMMATAN)) => "<SDD>",
        (true, Some(KASRATAN)) => "<SKK>",
        (true, _) => "~",
        (false, Some(FATHA)) => "a",
        (false, Some(DAMMA)) => "u",
        (false, Some(KASRA)) => "i",
        (false, Some(SUKUN)) => "o",
        (false, Some(FATHATAN)) => "F",
        (false, Some(DAMMATAN)) => "N",
        (false, Some(KASRATAN)) => "K",
        (false, _) => return None,
    };
    TASHKEEL.iter().position(|t| *t == tag).map(|i| i as i64)
}

/// The phrase as CATT reads it: Arabic letters and single spaces, each
/// letter carrying whatever mark the book gave it. Everything else (digits,
/// Latin, punctuation, tatweel) becomes a word break, as in Python's
/// `remove_non_arabic`.
pub fn letters_of(text: &str) -> Vec<Letter> {
    let mut out: Vec<Letter> = Vec::new();
    let mut marks: Vec<char> = Vec::new();
    let flush = |out: &mut Vec<Letter>, marks: &mut Vec<char>| {
        if let Some(last) = out.last_mut() {
            if last.ch != ' ' && !marks.is_empty() {
                last.given = given_id(marks);
            }
        }
        marks.clear();
    };
    for raw in text.chars() {
        let c = fold_letter(raw);
        if is_mark(c) {
            marks.push(c);
            continue;
        }
        // Tatweel, the dagger alif and the minor marks (madda, hamza above…)
        // sit inside words: skip them rather than break the word.
        if c == '\u{0640}' || c == '\u{0670}' || ('\u{0653}'..='\u{065F}').contains(&c) {
            continue;
        }
        flush(&mut out, &mut marks);
        if to_buckwalter(c).is_some() {
            out.push(Letter { ch: c, given: None });
        } else if out.last().is_some_and(|l| l.ch != ' ') {
            out.push(Letter {
                ch: ' ',
                given: None,
            });
        }
    }
    flush(&mut out, &mut marks);
    while out.last().is_some_and(|l| l.ch == ' ') {
        out.pop();
    }
    out
}

/// Arabic text from letters and their predicted tashkeel ids.
fn render(letters: &[Letter], tashkeel: &[i64]) -> String {
    let mut s = String::new();
    for (l, t) in letters.iter().zip(tashkeel) {
        s.push(l.ch);
        if l.ch == ' ' {
            continue;
        }
        let tag = TASHKEEL.get(*t as usize).copied().unwrap_or("<NT>");
        let marks: &[char] = match tag {
            "<SF>" => &[SHADDA, FATHA],
            "<SD>" => &[SHADDA, DAMMA],
            "<SK>" => &[SHADDA, KASRA],
            "<SFF>" => &[SHADDA, FATHATAN],
            "<SDD>" => &[SHADDA, DAMMATAN],
            "<SKK>" => &[SHADDA, KASRATAN],
            "~" => &[SHADDA],
            "a" => &[FATHA],
            "u" => &[DAMMA],
            "i" => &[KASRA],
            "o" => &[SUKUN],
            "F" => &[FATHATAN],
            "N" => &[DAMMATAN],
            "K" => &[KASRATAN],
            _ => &[],
        };
        s.extend(marks);
    }
    s
}

pub struct Diacritizer {
    encoder: Session,
    decoder: Session,
}

impl Diacritizer {
    /// `dir` holds CATT's `encoder.onnx` and `decoder.onnx` (ed_model v2).
    pub fn load(dir: &Path) -> Result<Diacritizer, String> {
        let threads = onnx::threads(4);
        Ok(Diacritizer {
            encoder: onnx::session(&dir.join("encoder.onnx"), threads)?,
            decoder: onnx::session(&dir.join("decoder.onnx"), threads)?,
        })
    }

    /// Fully vowel one phrase. Returns Arabic letters, marks and single
    /// spaces only, which is what the phonemizer expects.
    pub fn diacritize(&mut self, phrase: &str) -> Result<String, String> {
        let letters = letters_of(phrase);
        if letters.is_empty() {
            return Ok(String::new());
        }
        // Long phrases go in word-aligned pieces.
        let mut out = String::new();
        let mut start = 0;
        while start < letters.len() {
            let mut end = (start + MAX_LETTERS).min(letters.len());
            if end < letters.len() {
                if let Some(sp) = letters[start..end].iter().rposition(|l| l.ch == ' ') {
                    if sp > 0 {
                        end = start + sp;
                    }
                }
            }
            if !out.is_empty() {
                out.push(' ');
            }
            out.push_str(&self.run(&letters[start..end])?);
            start = end;
            while start < letters.len() && letters[start].ch == ' ' {
                start += 1;
            }
        }
        Ok(out)
    }

    fn run(&mut self, letters: &[Letter]) -> Result<String, String> {
        let e = |e: ort::Error| e.to_string();
        let mut src: Vec<i64> = Vec::with_capacity(letters.len() + 2);
        src.push(BOS);
        for l in letters {
            src.push(if l.ch == ' ' {
                SPACE
            } else {
                letter_id(to_buckwalter(l.ch).unwrap_or(' '))
            });
        }
        src.push(EOS);
        let n = src.len();

        let enc = {
            let outputs = self
                .encoder
                .run(ort::inputs![
                    "src" => Tensor::from_array(([1usize, n], src.clone())).map_err(e)?,
                    "src_mask" => Tensor::from_array(([1usize, 1, n, n], vec![true; n * n])).map_err(e)?,
                ])
                .map_err(e)?;
            let (shape, data) = outputs["encoder_output"]
                .try_extract_tensor::<f32>()
                .map_err(e)?;
            (
                shape.iter().map(|d| *d as usize).collect::<Vec<_>>(),
                data.to_vec(),
            )
        };

        // Greedy decoding: target[k] is the mark of src[k].
        let mut trg: Vec<i64> = vec![BOS];
        for step in 0..n - 1 {
            let t = trg.len();
            let mut trg_mask = vec![false; t * t];
            for r in 0..t {
                for c in 0..=r {
                    trg_mask[r * t + c] = true;
                }
            }
            let outputs = self
                .decoder
                .run(ort::inputs![
                    "trg" => Tensor::from_array(([1usize, t], trg.clone())).map_err(e)?,
                    "enc_src" => Tensor::from_array((enc.0.clone(), enc.1.clone())).map_err(e)?,
                    "trg_mask" => Tensor::from_array(([1usize, 1, t, t], trg_mask)).map_err(e)?,
                    "src_trg_mask" => Tensor::from_array(([1usize, 1, t, n], vec![true; t * n])).map_err(e)?,
                ])
                .map_err(e)?;
            let (shape, data) = outputs["decoder_output"]
                .try_extract_tensor::<f32>()
                .map_err(e)?;
            let classes = shape[2] as usize;
            let last = &data[(t - 1) * classes..t * classes];
            let mut next = last
                .iter()
                .enumerate()
                .max_by(|a, b| a.1.total_cmp(b.1))
                .map(|(i, _)| i as i64)
                .unwrap_or(NT);
            // Position `step + 1` of src is the letter this token marks.
            let pos = step + 1;
            if src[pos] == SPACE {
                next = NT;
            } else if let Some(given) = letters.get(pos - 1).and_then(|l| l.given) {
                next = given;
            }
            trg.push(next);
        }

        // Drop BOS/EOS on both sides; a stray BOS/EOS mid-text reads as NT.
        let marks: Vec<i64> = trg[1..]
            .iter()
            .take(letters.len())
            .map(|t| {
                if *t == BOS || *t == EOS || *t == 0 {
                    NT
                } else {
                    *t
                }
            })
            .collect();
        Ok(render(letters, &marks))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_books_marks_and_folds_persian_letters() {
        let l = letters_of("چارد كَبيرٌ، 12 جدًّا");
        let s: String = l.iter().map(|x| x.ch).collect();
        assert_eq!(s, "جارد كبير جدا");
        let kaf = &l[5];
        assert_eq!(kaf.ch, 'ك');
        assert_eq!(kaf.given, Some(13)); // fatha → "a"
        let dal = l.iter().find(|x| x.ch == 'د' && x.given.is_some()).unwrap();
        assert_eq!(TASHKEEL[dal.given.unwrap() as usize], "<SFF>");
    }

    #[test]
    fn renders_marks_after_their_letter() {
        let l = letters_of("من");
        assert_eq!(render(&l, &[13, 15]), "مَنْ");
    }

    /// Run against the real model: `RIWAQ_CATT_DIR=<dir with encoder.onnx>`.
    #[test]
    #[ignore]
    fn diacritizes() {
        let dir = std::env::var("RIWAQ_CATT_DIR").expect("RIWAQ_CATT_DIR");
        let mut d = Diacritizer::load(Path::new(&dir)).unwrap();
        let t = std::time::Instant::now();
        let out = d.diacritize("لم يسمح چارد لنفسه بابتلاع الطعم").unwrap();
        eprintln!("{out}  ({:?})", t.elapsed());
        assert!(out.contains('َ') || out.contains('ِ'));
    }

    /// The same vowels as the Python package on the parity fixtures.
    #[test]
    #[ignore]
    fn matches_the_python_package() {
        let dir = std::env::var("RIWAQ_CATT_DIR").expect("RIWAQ_CATT_DIR");
        let mut d = Diacritizer::load(Path::new(&dir)).unwrap();
        let fixtures = include_str!("../../tests/fixtures/ar_phonemes.tsv");
        for line in fixtures.lines().filter(|l| !l.trim().is_empty()) {
            let cols: Vec<&str> = line.split('\t').collect();
            let phrases = super::super::ar_phonemes::split_phrases(cols[0]);
            for ((p, _), want) in phrases.iter().zip(cols[1].split(" | ")) {
                assert_eq!(d.diacritize(p).unwrap(), want, "{p}");
            }
        }
    }
}
