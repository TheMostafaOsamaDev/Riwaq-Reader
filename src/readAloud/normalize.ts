// Text clean-up between the book and the voice. Pure string work, so it runs
// in the webview, is shared by every voice (the system voice included), and
// is unit-tested here rather than inside each model's runtime.
//
// Deliberately conservative: it only rewrites what voices demonstrably get
// wrong (tatweel, presentation forms, digits, a few abbreviations). Anything
// cleverer belongs to the model's own front end.

import type { ReadAloudLang } from "./language";
import { numberToWords } from "./numbers";

export interface NormalizeOptions {
  /** Spell numbers out as words. On for voices that read digits badly
   *  (character-input models such as F5/SILMA), off for the system voice,
   *  which has its own number reading and is better at it than we are. */
  numbersAsWords: boolean;
}

const TATWEEL = /ـ/g;
// Zero-width spaces/joiners, LRM/RLM, bidi embeddings and isolates, BOM.
const INVISIBLES = /[​-‏‪-‮⁦-⁩﻿]/g;
// Quranic annotation marks: small high/low signs and pause marks. Harakat
// (U+064B-U+065F) and the superscript alef (U+0670) are kept, since a voice
// that understands tashkeel reads them as pronunciation.
const QURANIC_MARKS = /[ۖ-ۜ۟-۪ۨ-ۭ]/g;
// Arabic presentation forms A and B: legacy shaped glyphs some EPUBs carry.
const PRESENTATION_FORMS = /[ﭐ-﷿ﹰ-﻿]+/g;
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/g;
const NUMERAL = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;

function toAsciiDigits(text: string): string {
  return text.replace(ARABIC_INDIC_DIGITS, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function spellNumbers(text: string, lang: ReadAloudLang): string {
  return text.replace(NUMERAL, (numeral, offset: number, whole: string) => {
    const after = whole.slice(offset + numeral.length);
    const percent = /^\s?[%٪]/.test(after);
    const words = numberToWords(numeral, lang, { asYear: !percent });
    return words ?? numeral;
  });
}

function spellPercent(text: string, lang: ReadAloudLang): string {
  return text.replace(/\s?[%٪]/g, lang === "ar" ? " بالمئة" : " percent");
}

export function normalizeArabic(text: string, opts: NormalizeOptions): string {
  let out = text
    .replace(PRESENTATION_FORMS, (s) => s.normalize("NFKC"))
    .replace(TATWEEL, "")
    .replace(INVISIBLES, "")
    .replace(QURANIC_MARKS, "");
  out = toAsciiDigits(out).replace(/٫/g, ".").replace(/٬/g, ",");
  if (opts.numbersAsWords) out = spellPercent(spellNumbers(out, "ar"), "ar");
  return collapseSpaces(out);
}

const EN_ABBREVIATIONS: [RegExp, string][] = [
  [/\bMr\./g, "Mister"],
  [/\bMrs\./g, "Missus"],
  [/\bMs\./g, "Miz"],
  [/\bDr\./g, "Doctor"],
  [/\bSt\.(?=\s+[A-Z])/g, "Saint"],
  [/\bvs\./g, "versus"],
  [/\betc\./g, "et cetera"],
  [/\be\.g\./g, "for example"],
  [/\bi\.e\./g, "that is"],
];

export function normalizeEnglish(text: string, opts: NormalizeOptions): string {
  let out = text
    .replace(INVISIBLES, "")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/…/g, "...")
    .replace(/\s*[–—]\s*/g, ", ");
  for (const [re, word] of EN_ABBREVIATIONS) out = out.replace(re, word);
  if (opts.numbersAsWords) out = spellPercent(spellNumbers(out, "en"), "en");
  return collapseSpaces(out);
}

export function normalizeForSpeech(
  text: string,
  lang: ReadAloudLang,
  opts: NormalizeOptions,
): string {
  return lang === "ar"
    ? normalizeArabic(text, opts)
    : normalizeEnglish(text, opts);
}
