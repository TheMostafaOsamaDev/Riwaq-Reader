import type { ReadAloudLang } from "./language";

/** One sentence of a paragraph, as offsets into the paragraph's ORIGINAL
 *  text (not the normalised text the voice receives), so the reader can
 *  highlight exactly what is on the page. */
export interface SentenceSpan {
  start: number;
  end: number;
}

// The project's lib is ES2020; Intl.Segmenter's types arrive with ES2022.
// Only the slice used here is declared.
type SegmenterCtor = new (
  locale: string,
  opts: { granularity: "sentence" },
) => { segment(text: string): Iterable<{ segment: string; index: number }> };

const FALLBACK_END = /[.!?؟…]+["'”’»)\]]*\s+/g;

function fallbackSplit(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  let start = 0;
  for (const m of text.matchAll(FALLBACK_END)) {
    const end = (m.index ?? 0) + m[0].length;
    spans.push({ start, end });
    start = end;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

/** Split a paragraph into sentences for highlighting and for timing
 *  estimates. Uses `Intl.Segmenter` (ICU knows `؟`, abbreviations and
 *  closing quotes) and falls back to punctuation on webviews without it.
 *
 *  Each span includes its trailing whitespace, so the spans tile the whole
 *  paragraph with no gaps: `spans.at(-1).end === text.length`. */
export function splitSentences(
  text: string,
  lang: ReadAloudLang,
): SentenceSpan[] {
  if (!text) return [];
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterCtor })
    .Segmenter;
  if (!Segmenter) return fallbackSplit(text);
  const spans: SentenceSpan[] = [];
  for (const seg of new Segmenter(lang, { granularity: "sentence" }).segment(
    text,
  )) {
    spans.push({ start: seg.index, end: seg.index + seg.segment.length });
  }
  return spans;
}

/** Which sentence is being spoken at `progress` (0..1 through the clip),
 *  estimated from character counts. Used when a voice can't report sentence
 *  timings itself. Speech rate is close enough to constant per character
 *  within one paragraph for a highlight. */
export function sentenceAtProgress(
  spans: readonly SentenceSpan[],
  progress: number,
): number {
  if (spans.length === 0) return -1;
  const total = spans[spans.length - 1].end;
  const at = Math.min(Math.max(progress, 0), 1) * total;
  const i = spans.findIndex((s) => at < s.end);
  return i === -1 ? spans.length - 1 : i;
}

/** Sentences `[from, to)` of a paragraph that are synthesised as one clip. */
export interface SentenceGroup {
  from: number;
  to: number;
}

/** Cut a paragraph's sentences into clips. The first is short so speech
 *  starts as soon as the voice has said one sentence; the rest are longer,
 *  as a voice has a fixed cost per request. A sentence is never split. */
export function groupSentences(
  spans: readonly SentenceSpan[],
  firstChars = 120,
  restChars = 360,
): SentenceGroup[] {
  const groups: SentenceGroup[] = [];
  let from = 0;
  let chars = 0;
  for (let i = 0; i < spans.length; i++) {
    chars += spans[i].end - spans[i].start;
    const limit = groups.length === 0 ? firstChars : restChars;
    if (chars >= limit) {
      groups.push({ from, to: i + 1 });
      from = i + 1;
      chars = 0;
    }
  }
  if (from < spans.length) {
    // A short tail joins the clip before it rather than being its own.
    if (chars < 40 && groups.length > 1)
      groups[groups.length - 1].to = spans.length;
    else groups.push({ from, to: spans.length });
  }
  return groups;
}
