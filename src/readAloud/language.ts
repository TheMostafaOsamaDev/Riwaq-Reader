/** The languages read aloud routes between. Each has its own assigned voice
 *  (see the "Who reads" plates on the Read aloud settings page). */
export type ReadAloudLang = "ar" | "en";

export const READ_ALOUD_LANGS: readonly ReadAloudLang[] = ["ar", "en"];

/** Share of letters one script needs before it decides a paragraph's
 *  language on its own. Below it the paragraph is mixed, and the book's
 *  declared language wins. */
const DOMINANT_SHARE = 0.6;

const LETTER = /\p{L}/u;
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
const LATIN_SCRIPT = /\p{Script=Latin}/u;

/** Map an OPF `<dc:language>` tag to a read aloud language.
 *
 *  Only Arabic and English have voices. Any other tag falls back to English,
 *  because a Latin-script book in another language is closer to the English
 *  voice than to the Arabic one. A dedicated voice per language is a later
 *  manifest entry, not a change here. */
export function bookReadAloudLang(tag: string | undefined): ReadAloudLang {
  return tag?.trim().toLowerCase().startsWith("ar") ? "ar" : "en";
}

/** Which voice should read this paragraph.
 *
 *  Counts letters only (not digits, punctuation or spaces), by script. When
 *  one script holds 60% or more of the letters it decides. Otherwise, as
 *  with a short quote embedded in the other language or a paragraph with
 *  no letters at all, the book's language decides.
 *
 *  Whole paragraphs, not runs: a mixed paragraph is read by one voice. Most
 *  books quote across languages a paragraph at a time. */
export function detectParagraphLang(
  text: string,
  bookLang: ReadAloudLang,
): ReadAloudLang {
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    if (!LETTER.test(ch)) continue;
    if (ARABIC_SCRIPT.test(ch)) arabic++;
    else if (LATIN_SCRIPT.test(ch)) latin++;
  }
  const total = arabic + latin;
  if (total === 0) return bookLang;
  if (arabic / total >= DOMINANT_SHARE) return "ar";
  if (latin / total >= DOMINANT_SHARE) return "en";
  return bookLang;
}
