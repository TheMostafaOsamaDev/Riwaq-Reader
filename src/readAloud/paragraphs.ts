import type { EpubChapter } from "../epub/types";
import { isImageItem } from "../epub/types";
import { visibleParagraphs } from "../epub/visibleParagraphs";
import { detectParagraphLang, type ReadAloudLang } from "./language";

/** One unit of speech: a paragraph the reader shows, the voice that reads
 *  it, and where it lives in the book. `(chapter, index)` is the same
 *  coordinate highlights use, so the spoken paragraph can be found, scrolled
 *  to and saved as the reading position without a lookup table. */
export interface ParagraphJob {
  chapter: number;
  /** Index into `chapter.paragraphs` (the original index, not the filtered
   *  position). */
  index: number;
  text: string;
  lang: ReadAloudLang;
  /** Headings get a longer pause after them. */
  heading: boolean;
}

/** The chapter's speakable paragraphs, in reading order: what BookBody
 *  shows, minus images and blank text. */
export function chapterJobs(
  chapter: EpubChapter,
  chapterIndex: number,
  bookLang: ReadAloudLang,
): ParagraphJob[] {
  const jobs: ParagraphJob[] = [];
  for (const { p, originalIndex } of visibleParagraphs(chapter)) {
    if (isImageItem(p)) continue;
    const text = p.text.trim();
    if (!text) continue;
    jobs.push({
      chapter: chapterIndex,
      index: originalIndex,
      text,
      lang: detectParagraphLang(text, bookLang),
      heading: p.level !== undefined,
    });
  }
  return jobs;
}
