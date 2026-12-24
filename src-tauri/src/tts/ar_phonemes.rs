//! Modern Standard Arabic → phonemes with word stress: a port of tiny-voca's
//! `arabic_frontend.py` and `text.py` (oddadmix/tiny-voca-arabic-v2.1,
//! Apache-2.0), rule for rule, so the model hears the inputs it was trained
//! on. Parity with the Python is checked by `matches_the_python_frontend`.
//!
//! text → phrases (split at punctuation) → CATT vowels each phrase → rules:
//! sun/moon letters, hamzat al-wasl, shadda, tanween, ta marbuta, pausal
//! forms, emphasis (backed a), and stress by syllable weight.

use std::collections::HashSet;

const FATHA: char = '\u{064E}';
const DAMMA: char = '\u{064F}';
const KASRA: char = '\u{0650}';
const SUKUN: char = '\u{0652}';
const SHADDA: char = '\u{0651}';
const FATHATAN: char = '\u{064B}';
const DAMMATAN: char = '\u{064C}';
const KASRATAN: char = '\u{064D}';
const DAGGER: char = '\u{0670}';

pub const PAUSE_PUNCT: &str = "،,.؟?!:;؛…";

fn is_mark(c: char) -> bool {
    matches!(
        c,
        FATHA | DAMMA | KASRA | SUKUN | SHADDA | FATHATAN | DAMMATAN | KASRATAN | DAGGER
    )
}
fn short(c: char) -> Option<&'static str> {
    match c {
        FATHA => Some("a"),
        DAMMA => Some("u"),
        KASRA => Some("i"),
        _ => None,
    }
}
fn tanween(c: char) -> Option<&'static str> {
    match c {
        FATHATAN => Some("a"),
        DAMMATAN => Some("u"),
        KASRATAN => Some("i"),
        _ => None,
    }
}
fn cons(c: char) -> Option<&'static str> {
    Some(match c {
        'ء' | 'أ' | 'إ' | 'ؤ' | 'ئ' => "ʔ",
        'ب' => "b",
        'ت' | 'ة' => "t",
        'ث' => "θ",
        'ج' => "dʒ",
        'ح' => "ħ",
        'خ' => "x",
        'د' => "d",
        'ذ' => "ð",
        'ر' => "r",
        'ز' => "z",
        'س' => "s",
        'ش' => "ʃ",
        'ص' => "sˤ",
        'ض' => "dˤ",
        'ط' => "tˤ",
        'ظ' => "ðˤ",
        'ع' => "ʕ",
        'غ' => "ɣ",
        'ف' => "f",
        'ق' => "q",
        'ك' => "k",
        'ل' => "l",
        'م' => "m",
        'ن' => "n",
        'ه' => "h",
        'و' => "w",
        'ي' => "j",
        _ => return None,
    })
}
fn is_sun(c: char) -> bool {
    "تثدذرزسشصضطظلن".contains(c)
}
const EMPHATIC: &[&str] = &["sˤ", "dˤ", "tˤ", "ðˤ", "q", "lˤ"];
const BACKING_BEFORE: &[&str] = &["x", "ɣ", "r"];
pub const VOWELS: &[&str] = &["a", "i", "u", "aː", "iː", "uː", "ɑ", "ɑː"];
const LONG: &[&str] = &["aː", "iː", "uː", "ɑː"];

fn is_vowel(p: &str) -> bool {
    VOWELS.contains(&p)
}
fn is_long(p: &str) -> bool {
    LONG.contains(&p)
}

/// Words whose spelling hides a long vowel or is irregular.
fn lexicon(bare: &str) -> Option<&'static str> {
    Some(match bare {
        "هذا" => "haːðaː",
        "هذه" => "haːðihi",
        "هذان" => "haːðaːni",
        "هذين" => "haːðajni",
        "هؤلاء" => "haːʔulaːʔi",
        "ذلك" => "ðaːlika",
        "ذلكم" => "ðaːlikum",
        "تلك" => "tilka",
        "لكن" => "laːkin",
        "لكنه" => "laːkinnahu",
        "لكنها" => "laːkinnahaː",
        "لكنني" => "laːkinnaniː",
        "لكني" => "laːkinniː",
        "أولئك" => "ʔulaːʔika",
        "هكذا" => "haːkaðaː",
        "الله" => "ʔallˤaːh",
        "والله" => "wallˤaːhi",
        "بالله" => "billaːhi",
        "لله" => "lillaːhi",
        "الرحمن" => "ʔarraħmaːn",
        "إله" => "ʔilaːh",
        "طه" => "tˤaːhaː",
        "داود" => "daːwuːd",
        "عمرو" => "ʕamr",
        "مئة" | "مائة" => "miʔa",
        _ => return None,
    })
}

/// Split a lexicon pronunciation into phones (Python's
/// `dʒ|sˤ|dˤ|tˤ|ðˤ|lˤ|[a-zʔʕħθðʃɣχ]ː?`).
fn split_ipa(s: &str) -> Vec<String> {
    let cs: Vec<char> = s.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < cs.len() {
        if i + 1 < cs.len() {
            let two: String = cs[i..i + 2].iter().collect();
            if ["dʒ", "sˤ", "dˤ", "tˤ", "ðˤ", "lˤ"].contains(&two.as_str()) {
                out.push(two);
                i += 2;
                continue;
            }
        }
        let c = cs[i];
        if c.is_ascii_lowercase() || "ʔʕħθðʃɣχ".contains(c) {
            let mut p = c.to_string();
            if i + 1 < cs.len() && cs[i + 1] == 'ː' {
                p.push('ː');
                i += 1;
            }
            out.push(p);
        }
        i += 1;
    }
    out
}

/// Python's `normalize`: NFC is done by the caller; strip tatweel, quotes
/// and brackets, and dashes, then collapse spaces.
pub fn normalize(text: &str) -> String {
    let mut s = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            'ـ' => {}
            '"' | '\'' | '«' | '»' | '“' | '”' | '(' | ')' | '[' | ']' | '{' | '}' | '<' | '>'
            | '*' | '_' | '~' | '`' | '-' => s.push(' '),
            _ => s.push(c),
        }
    }
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `[(phrase, punct)]`, split at pause punctuation; `punct` is the first mark
/// of the run that closes the phrase, or None at the end.
pub fn split_phrases(text: &str) -> Vec<(String, Option<char>)> {
    let text = normalize(text);
    let mut out: Vec<(String, Option<char>)> = Vec::new();
    let mut cur = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if PAUSE_PUNCT.contains(c) {
            // The whole run of punctuation closes this phrase.
            while chars.peek().is_some_and(|n| PAUSE_PUNCT.contains(*n)) {
                chars.next();
            }
            let ph = cur.trim().to_string();
            if !ph.is_empty() {
                out.push((ph, Some(c)));
            } else if let Some(last) = out.last_mut() {
                if last.1.is_none() {
                    last.1 = Some(c);
                }
            }
            cur.clear();
        } else {
            cur.push(c);
        }
    }
    let ph = cur.trim().to_string();
    if !ph.is_empty() {
        out.push((ph, None));
    }
    out
}

#[derive(Clone)]
struct L {
    c: char,
    m: HashSet<char>,
}

fn letters(word: &str) -> Vec<L> {
    let mut out: Vec<L> = Vec::new();
    for ch in word.chars() {
        if is_mark(ch) {
            if let Some(last) = out.last_mut() {
                last.m.insert(ch);
            }
        } else if ('ء'..='ي').contains(&ch) || ch == 'ٱ' {
            out.push(L {
                c: ch,
                m: HashSet::new(),
            });
        }
    }
    out
}

fn strip_marks(s: &str) -> String {
    s.chars().filter(|c| !is_mark(*c)).collect()
}

fn first_short(m: &HashSet<char>, default: char) -> &'static str {
    let mark = [FATHA, DAMMA, KASRA]
        .into_iter()
        .find(|c| m.contains(c))
        .unwrap_or(default);
    short(mark).unwrap_or("a")
}

/// Phones of one diacritized word, and whether it starts with hamzat al-wasl.
fn word_phones(word: &str, first_in_phrase: bool, last_in_phrase: bool) -> (Vec<String>, bool) {
    let bare = strip_marks(word);
    if let Some(ipa) = lexicon(&bare) {
        let mut seq = split_ipa(ipa);
        if bare.starts_with("ال") && !first_in_phrase {
            seq.drain(..2.min(seq.len()));
        }
        return (seq, bare.starts_with("ال"));
    }
    let mut ls = letters(word);
    if ls.is_empty() {
        return (vec![], false);
    }
    let mut out: Vec<String> = Vec::new();
    let mut wasl = false;
    let mut i = 0;
    let push = |out: &mut Vec<String>, p: &str| out.push(p.to_string());

    // A proclitic before the article: و ف ب ك + ال.
    let mut pro: Option<L> = None;
    if ls.len() > 2 && "وفبك".contains(ls[0].c) && ls[1].c == 'ا' && ls[2].c == 'ل' {
        pro = Some(ls[0].clone());
        i = 1;
    }
    let art_l =
        if i == 0 && ls.len() > 2 && ls[0].c == 'ل' && ls[1].c == 'ل' && !ls[0].m.contains(&SUKUN)
        {
            // لل = li + l(article)
            push(&mut out, "l");
            push(&mut out, "i");
            i = 1;
            true
        } else {
            false
        };
    if let Some(p) = &pro {
        push(&mut out, cons(p.c).unwrap_or(""));
        push(
            &mut out,
            first_short(&p.m, if p.c != 'ب' { FATHA } else { KASRA }),
        );
    }
    if !art_l && i + 1 < ls.len() && (ls[i].c == 'ا' || ls[i].c == 'ٱ') && ls[i + 1].c == 'ل' {
        let nxt = ls.get(i + 2).map(|l| l.c);
        if pro.is_none() {
            wasl = true;
            if first_in_phrase {
                push(&mut out, "ʔ");
                push(&mut out, "a");
            }
        }
        i += 1; // the alif
        if nxt.is_some_and(is_sun) {
            i += 1; // silent l; the sun letter carries shadda
            if ls[i].c != 'ل' {
                ls[i].m.insert(SHADDA);
            }
        } else {
            push(&mut out, "l");
            i += 1;
        }
    } else if art_l {
        let nxt = ls.get(2).map(|l| l.c);
        if nxt.is_some_and(|c| is_sun(c) && c != 'ل') {
            i = 2;
            ls[2].m.insert(SHADDA);
        } else {
            push(&mut out, "l");
            i = 2;
        }
    } else if i == 0 && (ls[0].c == 'ا' || ls[0].c == 'ٱ') {
        // Other hamzat al-wasl (verbs, ism, ibn …).
        wasl = true;
        let v = first_short(&ls[0].m, KASRA);
        if first_in_phrase {
            push(&mut out, "ʔ");
            push(&mut out, v);
        }
        i = 1;
    }

    let n = ls.len();
    while i < n {
        let c = ls[i].c;
        let mut m = ls[i].m.clone();
        let last = i == n - 1;
        let nxt = ls.get(i + 1).map(|l| l.c);
        let prev_v = out.last().cloned().unwrap_or_default();
        if c == 'ا' {
            if prev_v == "a" || prev_v == "ɑ" {
                *out.last_mut().unwrap() = "aː".into();
            } else if i == n - 1 && n > 1 && ls[i - 1].c == 'و' {
                // silent alif after plural waw (كتبوا)
            } else if i > 0 && ls[i - 1].m.contains(&FATHATAN) {
            } else {
                push(&mut out, "aː");
            }
            i += 1;
            continue;
        }
        if c == 'آ' {
            push(&mut out, "ʔ");
            push(&mut out, "aː");
            i += 1;
            continue;
        }
        if c == 'ى' {
            if prev_v == "a" || prev_v == "ɑ" || prev_v.is_empty() {
                match out.last_mut() {
                    Some(l) => *l = "aː".into(),
                    None => push(&mut out, "aː"),
                }
            } else if prev_v == "i" {
                *out.last_mut().unwrap() = "iː".into();
            } else {
                push(&mut out, "aː");
            }
            i += 1;
            continue;
        }
        let has_vowelish = m
            .iter()
            .any(|x| short(*x).is_some() || tanween(*x).is_some() || *x == SHADDA);
        if (c == 'و' || c == 'ي') && !has_vowelish {
            let (sv, lv) = if c == 'و' {
                ("u", "uː")
            } else {
                ("i", "iː")
            };
            if prev_v == sv {
                *out.last_mut().unwrap() = lv.into();
                i += 1;
                continue;
            }
            if (prev_v == "a" || prev_v == "ɑ") && m.contains(&SUKUN) {
                push(&mut out, cons(c).unwrap());
                i += 1;
                continue;
            }
            if (prev_v.is_empty() || is_vowel(&prev_v))
                && !m.contains(&SUKUN)
                && m.is_empty()
                && !is_vowel(&prev_v)
            {
                push(&mut out, lv);
                i += 1;
                continue;
            }
        }
        let cn = if c == 'ة' {
            if last_in_phrase {
                i += 1;
                continue; // pausal: …a(h)
            }
            "t"
        } else {
            match cons(c) {
                Some(x) => x,
                None => {
                    i += 1;
                    continue;
                }
            }
        };
        push(&mut out, cn);
        if (c == 'أ' || c == 'إ')
            && !m
                .iter()
                .any(|x| short(*x).is_some() || tanween(*x).is_some() || *x == SUKUN)
            && nxt.is_some_and(|x| !"اوي".contains(x))
        {
            m.insert(if c == 'إ' { KASRA } else { FATHA });
        }
        if m.contains(&SHADDA) {
            push(&mut out, cn);
        }
        if m.contains(&DAGGER) {
            push(&mut out, "aː");
        }
        let tv = [FATHATAN, DAMMATAN, KASRATAN]
            .into_iter()
            .find(|x| m.contains(x))
            .and_then(tanween);
        let sv = [FATHA, DAMMA, KASRA]
            .into_iter()
            .find(|x| m.contains(x))
            .and_then(short);
        if let Some(v) = tv {
            if last_in_phrase {
                if v == "a" && c != 'ة' {
                    push(&mut out, "aː");
                }
            } else {
                push(&mut out, v);
                push(&mut out, "n");
            }
        } else if let Some(v) = sv {
            if !(last && last_in_phrase) {
                push(&mut out, v);
            }
        }
        i += 1;
    }
    (out, wasl)
}

/// Back a / aː next to an emphatic, q, or after x ɣ r.
fn emphasis(seq: &[String]) -> Vec<String> {
    let mut out = seq.to_vec();
    for k in 0..out.len() {
        if out[k] != "a" && out[k] != "aː" {
            continue;
        }
        let prev = if k > 0 { out[k - 1].as_str() } else { "" };
        let nxt = out.get(k + 1).map(|s| s.as_str()).unwrap_or("");
        if EMPHATIC.contains(&prev) || BACKING_BEFORE.contains(&prev) || EMPHATIC.contains(&nxt) {
            out[k] = if out[k] == "a" {
                "ɑ".into()
            } else {
                "ɑː".into()
            };
        }
    }
    out
}

/// Index of the stressed vowel of one word, by MSA syllable weight.
fn syllable_stress(phones: &[String]) -> Option<usize> {
    let vidx: Vec<usize> = phones
        .iter()
        .enumerate()
        .filter(|(_, p)| is_vowel(p))
        .map(|(k, _)| k)
        .collect();
    if vidx.is_empty() {
        return None;
    }
    let mut syl: Vec<(usize, u8)> = Vec::new();
    for (j, &k) in vidx.iter().enumerate() {
        let coda = if j + 1 < vidx.len() {
            vidx[j + 1] as isize - k as isize - 2
        } else {
            phones.len() as isize - k as isize - 1
        }
        .max(0);
        let long = is_long(&phones[k]);
        let w = if !long && coda == 0 {
            1
        } else if (long as isize) + coda == 1 {
            2
        } else {
            3
        };
        syl.push((k, w));
    }
    let n = syl.len();
    if n == 1 {
        return Some(syl[0].0);
    }
    if syl[n - 1].1 == 3 {
        return Some(syl[n - 1].0);
    }
    if syl[n - 2].1 >= 2 || n == 2 {
        return Some(syl[n - 2].0);
    }
    Some(syl[n - 3].0)
}

/// One token for the model: a phone, `<sp>`, `<bos>`/`<eos>` or punctuation,
/// with its stress flag.
#[derive(Debug, Clone, PartialEq)]
pub struct Token {
    pub symbol: String,
    pub stress: bool,
}

/// Phonemize diacritized phrases (from `split_phrases` + CATT) into the
/// model's token sequence, as `text.phonemize` does.
pub fn phonemize(phrases: &[(String, Option<char>)], diacritized: &[String]) -> Vec<Token> {
    // Raw stream, as arabic_frontend.phonemize builds it.
    struct Raw {
        p: String,
        word: bool,
        stress: bool,
    }
    let mut raw: Vec<Raw> = vec![Raw {
        p: "^".into(),
        word: false,
        stress: false,
    }];
    for ((_, punct), dphrase) in phrases.iter().zip(diacritized) {
        let words: Vec<&str> = dphrase.split_whitespace().collect();
        let mut pw: Vec<(Vec<String>, bool)> = words
            .iter()
            .enumerate()
            .map(|(j, w)| word_phones(w, j == 0, j == words.len() - 1))
            .collect();
        // Elision across words: wasl after a long vowel shortens it; after a
        // consonant, a helping vowel.
        for j in 1..pw.len() {
            if pw[j].1 && !pw[j - 1].0.is_empty() {
                let prev_bare = strip_marks(words[j - 1]);
                let prev = &mut pw[j - 1].0;
                let last = prev.last().unwrap().clone();
                if is_long(&last) {
                    *prev.last_mut().unwrap() = match last.as_str() {
                        "aː" => "a",
                        "iː" => "i",
                        "uː" => "u",
                        _ => "ɑ",
                    }
                    .into();
                } else if !is_vowel(&last) {
                    let helper = if ["هم", "أنتم", "لكم", "عليهم", "بكم", "منهم"]
                        .contains(&prev_bare.as_str())
                    {
                        "u"
                    } else if prev_bare == "من" {
                        "a"
                    } else {
                        "i"
                    };
                    prev.push(helper.into());
                }
            }
        }
        for j in 1..pw.len() {
            if strip_marks(words[j]) == "الله" && pw[j - 1].0.last().is_some_and(|p| p == "i") {
                for p in pw[j].0.iter_mut() {
                    if p == "lˤ" {
                        *p = "l".into();
                    }
                }
            }
        }
        for (j, (seq, _)) in pw.iter().enumerate() {
            if seq.is_empty() {
                continue;
            }
            let ps = emphasis(seq);
            let st = syllable_stress(&ps);
            if j > 0 {
                raw.push(Raw {
                    p: " ".into(),
                    word: false,
                    stress: false,
                });
            }
            for (k, p) in ps.into_iter().enumerate() {
                raw.push(Raw {
                    p,
                    word: true,
                    stress: st == Some(k),
                });
            }
        }
        raw.push(Raw {
            p: punct.map(|c| c.to_string()).unwrap_or_else(|| " ".into()),
            word: false,
            stress: false,
        });
    }
    if raw.last().is_some_and(|r| r.p == " ") {
        raw.pop();
    }
    raw.push(Raw {
        p: "$".into(),
        word: false,
        stress: false,
    });

    // text.py: map to model symbols, merge punctuation.
    let punct_map = |p: &str| -> &'static str {
        match p {
            "،" | "," => ",",
            "." => ".",
            "؟" | "?" => "?",
            "!" => "!",
            "؛" | ";" => ";",
            ":" => ":",
            "…" => "…",
            _ => ",",
        }
    };
    let is_punct = |s: &str| [",", ".", "?", "!", ";", ":", "…"].contains(&s);
    let mut out: Vec<Token> = Vec::new();
    for r in raw {
        let s: String = match r.p.as_str() {
            "^" if !r.word => "<bos>".into(),
            "$" if !r.word => "<eos>".into(),
            " " if !r.word => "<sp>".into(),
            p if !r.word => punct_map(p).into(),
            p => p.into(),
        };
        if is_punct(&s) && out.last().is_some_and(|t| is_punct(&t.symbol)) {
            continue;
        }
        if is_punct(&s) && out.last().is_some_and(|t| t.symbol == "<sp>") {
            out.pop();
        }
        out.push(Token {
            symbol: s,
            stress: r.stress,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn show(tokens: &[Token]) -> String {
        tokens
            .iter()
            .map(|t| format!("{}{}", if t.stress { "ˈ" } else { "" }, t.symbol))
            .collect::<Vec<_>>()
            .join(" ")
    }

    #[test]
    fn splits_at_punctuation_runs() {
        let p = split_phrases("قال: \"نعم\"، ثم مضى.");
        assert_eq!(
            p,
            vec![
                ("قال".into(), Some(':')),
                ("نعم".into(), Some('،')),
                ("ثم مضى".into(), Some('.'))
            ]
        );
    }

    /// Expected strings produced by the Python frontend
    /// (tests/fixtures/ar_phonemes.tsv: text, diacritized, tokens).
    #[test]
    fn matches_the_python_frontend() {
        let fixtures = include_str!("../../tests/fixtures/ar_phonemes.tsv");
        let mut n = 0;
        for line in fixtures.lines().filter(|l| !l.trim().is_empty()) {
            let cols: Vec<&str> = line.split('\t').collect();
            let (text, dia, expected) = (cols[0], cols[1], cols[2]);
            let phrases = split_phrases(text);
            let dia: Vec<String> = dia.split(" | ").map(|s| s.to_string()).collect();
            assert_eq!(phrases.len(), dia.len(), "{text}");
            assert_eq!(show(&phonemize(&phrases, &dia)), expected, "{text}");
            n += 1;
        }
        assert!(n >= 10);
    }
}
