// The passage a quote image is being made of. Light, so every screen that
// offers one can import it; the editor itself is loaded when it opens.

import { type EpubBook, isImageItem } from "../epub/types";
import type { Highlight } from "../store/library";
import { createStore } from "../store/updateStore";
import type { QuoteSource } from "./types";

/** Past this a passage is too small to read on the picture. */
export const QUOTE_MAX = 600;

export const quote = createStore<{ source: QuoteSource | null }>(() => ({
  source: null,
}));

/** `text` cut at a word, with an ellipsis. */
export function quoteText(text: string): string {
  const t = text
    .trim()
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n");
  if (t.length <= QUOTE_MAX) return t;
  const cut = t.slice(0, QUOTE_MAX);
  const space = cut.search(/\s\S*$/);
  return `${(space > QUOTE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function openQuote(source: QuoteSource): void {
  const text = quoteText(source.text);
  if (text) quote.set({ source: { ...source, text } });
}

export const closeQuote = () => quote.set({ source: null });

/** Where a passage starts or ends: a paragraph, and a place in it. */
interface Edge {
  paragraph: number;
  at: number;
}

/** Enough to run past both edges of the picture. */
const AROUND = 700;

/** The words around a passage, for the look that shows it on its page. */
export function quoteAround(
  paragraphs: readonly string[],
  start: Edge,
  end: Edge,
): QuoteSource["around"] {
  const first = paragraphs[start.paragraph] ?? "";
  const last = paragraphs[end.paragraph] ?? "";
  return {
    head: first.slice(0, start.at).slice(-AROUND),
    tail: last.slice(end.at).slice(0, AROUND),
    before: paragraphs
      .slice(Math.max(0, start.paragraph - 4), start.paragraph)
      .join(" ")
      .slice(-AROUND),
    after: paragraphs
      .slice(end.paragraph + 1, end.paragraph + 5)
      .join(" ")
      .slice(0, AROUND),
  };
}

/** One paragraph's part of a passage: a selection's segment or a highlight. */
interface Part {
  paragraphIndex: number;
  charStart: number;
  charEnd: number;
  text: string;
}

/** Quote a passage of a reflowing book. `parts` in reading order. */
export function quoteFromBook(
  book: EpubBook,
  chapterIndex: number,
  parts: readonly Part[],
  percent: number,
): void {
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first || !last) return;
  const chapter = book.chapters[chapterIndex];
  const paragraphs = (chapter?.paragraphs ?? []).map((p) =>
    isImageItem(p) ? "" : p.text,
  );
  openQuote({
    text: parts.map((p) => p.text.trim()).join("\n"),
    bookId: book.id,
    title: book.title,
    author: book.author,
    chapter: chapter?.title,
    percent,
    // A web novel's text may not have arrived yet.
    around: paragraphs[first.paragraphIndex]
      ? quoteAround(
          paragraphs,
          { paragraph: first.paragraphIndex, at: first.charStart },
          { paragraph: last.paragraphIndex, at: last.charEnd },
        )
      : undefined,
  });
}

/** The same, from a highlight: all the paragraphs it was made across. */
export function quoteHighlight(
  book: EpubBook,
  highlight: Highlight,
  all: readonly Highlight[],
  percent: number,
): void {
  const { groupId, chapter } = highlight;
  const parts = groupId
    ? all
        .filter((h) => h.groupId === groupId)
        .sort((a, b) => a.paragraphIndex - b.paragraphIndex)
    : [highlight];
  quoteFromBook(book, chapter, parts, percent);
}
