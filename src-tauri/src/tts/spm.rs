//! A SentencePiece BPE encoder: enough of the library to tokenize text for
//! MOSS-TTS-Nano (`tokenizer.model`: BPE, nmt_nfkc, byte fallback). Parity
//! with the Python package is checked by `matches_the_python_library`.
//!
//! What it leaves out: the precompiled normalization map is approximated by
//! the NMT whitespace/control rules plus NFKC, which is what that map was
//! built from; sampling, n-best and decoding are not needed.

use std::collections::HashMap;
use unicode_normalization::UnicodeNormalization;

const SPACE: char = '\u{2581}'; // ▁

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Normal,
    Unknown,
    Control,
    User,
    Byte,
    Unused,
}

pub struct Spm {
    /// piece → (id, score), for pieces BPE may produce.
    vocab: HashMap<String, (u32, f32)>,
    /// User-defined pieces, matched whole before BPE (longest first).
    user: Vec<(String, u32)>,
    bytes: [u32; 256],
    unk: u32,
}

/// (field number, wire type, payload).
type Field<'a> = (u64, u64, &'a [u8]);

/// Minimal protobuf reading: varints and length-delimited fields.
struct Reader<'a> {
    b: &'a [u8],
    i: usize,
}
impl<'a> Reader<'a> {
    fn varint(&mut self) -> Result<u64, String> {
        let mut v = 0u64;
        for shift in (0..64).step_by(7) {
            let byte = *self.b.get(self.i).ok_or("truncated tokenizer")?;
            self.i += 1;
            v |= u64::from(byte & 0x7f) << shift;
            if byte & 0x80 == 0 {
                return Ok(v);
            }
        }
        Err("bad varint".into())
    }
    /// (field number, wire type, payload) of the next field.
    fn field(&mut self) -> Result<Option<Field<'a>>, String> {
        if self.i >= self.b.len() {
            return Ok(None);
        }
        let key = self.varint()?;
        let (num, wire) = (key >> 3, key & 7);
        let start = self.i;
        let len = match wire {
            0 => {
                self.varint()?;
                return Ok(Some((num, wire, &self.b[start..self.i])));
            }
            1 => 8,
            2 => self.varint()? as usize,
            5 => 4,
            _ => return Err(format!("unsupported wire type {wire}")),
        };
        let start = self.i;
        let end = start
            .checked_add(len)
            .filter(|e| *e <= self.b.len())
            .ok_or("truncated tokenizer")?;
        self.i = end;
        Ok(Some((num, wire, &self.b[start..end])))
    }
}

impl Spm {
    pub fn from_bytes(model: &[u8]) -> Result<Spm, String> {
        let mut vocab = HashMap::new();
        let mut user = Vec::new();
        let mut bytes = [u32::MAX; 256];
        let mut unk = 0;
        let mut r = Reader { b: model, i: 0 };
        let mut id: u32 = 0;
        while let Some((num, _, payload)) = r.field()? {
            if num != 1 {
                continue; // trainer/normalizer specs: the settings are known
            }
            let mut p = Reader { b: payload, i: 0 };
            let (mut piece, mut score, mut kind) = (String::new(), 0f32, Kind::Normal);
            while let Some((n, wire, v)) = p.field()? {
                match (n, wire) {
                    (1, 2) => piece = String::from_utf8_lossy(v).into_owned(),
                    (2, 5) => score = f32::from_le_bytes([v[0], v[1], v[2], v[3]]),
                    (3, 0) => {
                        kind = match (Reader { b: v, i: 0 }).varint()? {
                            2 => Kind::Unknown,
                            3 => Kind::Control,
                            4 => Kind::User,
                            5 => Kind::Unused,
                            6 => Kind::Byte,
                            _ => Kind::Normal,
                        }
                    }
                    _ => {}
                }
            }
            match kind {
                Kind::Normal => {
                    vocab.insert(piece, (id, score));
                }
                Kind::User => {
                    vocab.insert(piece.clone(), (id, 0.0));
                    user.push((piece, id));
                }
                Kind::Byte => {
                    if let Some(b) = piece
                        .strip_prefix("<0x")
                        .and_then(|s| s.strip_suffix('>'))
                        .and_then(|h| u8::from_str_radix(h, 16).ok())
                    {
                        bytes[b as usize] = id;
                    }
                }
                Kind::Unknown => unk = id,
                Kind::Control | Kind::Unused => {}
            }
            id += 1;
        }
        user.sort_by_key(|(p, _)| std::cmp::Reverse(p.len()));
        Ok(Spm {
            vocab,
            user,
            bytes,
            unk,
        })
    }

    /// nmt_nfkc: control characters dropped, odd spaces made plain, NFKC,
    /// extra whitespace removed, a leading ▁, spaces as ▁.
    fn normalize(text: &str) -> String {
        let cleaned: String = text
            .chars()
            .filter_map(|c| match c as u32 {
                0x00..=0x08 | 0x0B | 0x0E..=0x1F | 0x7F | 0x8F | 0x9F => None,
                0x09
                | 0x0A
                | 0x0C
                | 0x0D
                | 0x1680
                | 0x200B..=0x200F
                | 0x2028
                | 0x2029
                | 0x2581
                | 0xFEFF
                | 0xFFFD => Some(' '),
                _ => Some(c),
            })
            .collect();
        let nfkc: String = cleaned.nfkc().collect();
        let words: Vec<&str> = nfkc.split(' ').filter(|w| !w.is_empty()).collect();
        if words.is_empty() {
            return String::new();
        }
        let mut out = String::with_capacity(nfkc.len() + 4);
        for w in words {
            out.push(SPACE);
            out.push_str(w);
        }
        out
    }

    pub fn encode(&self, text: &str) -> Vec<u32> {
        let norm = Self::normalize(text);
        let mut ids = Vec::new();
        // User-defined pieces split the text; BPE runs between them.
        let (mut seg, mut i) = (0, 0);
        while i < norm.len() {
            if let Some((p, id)) = self
                .user
                .iter()
                .find(|(p, _)| norm[i..].starts_with(p.as_str()))
            {
                self.bpe(&norm[seg..i], &mut ids);
                ids.push(*id);
                i += p.len();
                seg = i;
                continue;
            }
            i += norm[i..].chars().next().map(char::len_utf8).unwrap_or(1);
        }
        self.bpe(&norm[seg..], &mut ids);
        ids
    }

    /// Merge adjacent symbols, best-scoring vocabulary piece first (leftmost
    /// on ties), until nothing merges; unknown symbols fall back to bytes.
    fn bpe(&self, text: &str, ids: &mut Vec<u32>) {
        if text.is_empty() {
            return;
        }
        let mut syms: Vec<&str> = Vec::new();
        let mut start = 0;
        for (i, _) in text.char_indices().skip(1) {
            syms.push(&text[start..i]);
            start = i;
        }
        syms.push(&text[start..]);
        // Symbols are contiguous slices of `text`, so a merge is a wider slice.
        let offset = |s: &str| s.as_ptr() as usize - text.as_ptr() as usize;
        loop {
            let mut best: Option<(usize, f32)> = None;
            for k in 0..syms.len().saturating_sub(1) {
                let a = offset(syms[k]);
                let joined = &text[a..offset(syms[k + 1]) + syms[k + 1].len()];
                if let Some((_, score)) = self.vocab.get(joined) {
                    if best.is_none_or(|(_, s)| *score > s) {
                        best = Some((k, *score));
                    }
                }
            }
            let Some((k, _)) = best else { break };
            let a = offset(syms[k]);
            let end = offset(syms[k + 1]) + syms[k + 1].len();
            syms[k] = &text[a..end];
            syms.remove(k + 1);
        }
        for s in syms {
            match self.vocab.get(s) {
                Some((id, _)) => ids.push(*id),
                None => {
                    for b in s.bytes() {
                        let id = self.bytes[b as usize];
                        ids.push(if id == u32::MAX { self.unk } else { id });
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `RIWAQ_MOSS_DIR=<dir with tokenizer.model>`; fixtures from
    /// sentencepiece 0.2 (tests/fixtures/moss_spm.tsv).
    #[test]
    #[ignore]
    fn matches_the_python_library() {
        let dir = std::env::var("RIWAQ_MOSS_DIR").expect("RIWAQ_MOSS_DIR");
        let spm =
            Spm::from_bytes(&std::fs::read(format!("{dir}/tokenizer.model")).unwrap()).unwrap();
        let mut bad = 0;
        for line in include_str!("../../tests/fixtures/moss_spm.tsv").lines() {
            let (text, want) = line.split_once('\t').unwrap();
            let text = text.replace("\\t", "\t").replace("\\n", "\n");
            let want: Vec<u32> = want.split(' ').map(|s| s.parse().unwrap()).collect();
            let got = spm.encode(&text);
            if got != want {
                bad += 1;
                eprintln!("{text:?}\n  want {want:?}\n  got  {got:?}");
            }
        }
        assert_eq!(bad, 0);
    }
}
