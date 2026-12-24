import { type ChapterItem, type EpubChapter, isImageItem } from "./types";

export interface VisibleParagraph {
  p: ChapterItem;
  /** Index into `chapter.paragraphs`. Highlights and read aloud both anchor
   *  here, so it survives the filtering below. */
  originalIndex: number;
}

/** The paragraphs the reader actually shows, each with its original index.
 *
 *  Drops the first paragraph when it only repeats the chapter title: many
 *  EPUBs open each chapter with an <h1>/<h2> holding the title, and the
 *  reader already renders the title itself. An image at index 0 always
 *  stays, since a figure is never a duplicate title.
 *
 *  Shared by BookBody and read aloud so the voice can never read a paragraph
 *  the page doesn't show, or skip one it does. */
export function visibleParagraphs(chapter: EpubChapter): VisibleParagraph[] {
  const normalizedTitle = chapter.title.trim().toLowerCase();
  return chapter.paragraphs
    .map((p, originalIndex) => ({ p, originalIndex }))
    .filter(({ p, originalIndex }) => {
      if (originalIndex !== 0) return true;
      if (isImageItem(p)) return true;
      return p.text.trim().toLowerCase() !== normalizedTitle;
    });
}
