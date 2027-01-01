// Where a web novel was left, with its highlights, bookmarks and theme. A
// novel read from its site has no folder of its own, so these are in
// localStorage, by source and address.

import { type Bookmark, parseBookmarks } from "../reader/bookmarks";
import {
  type ReaderThemeSelection,
  sanitizeReaderTheme,
} from "../styles/readerThemes";
import type { Highlight } from "./library";

export interface StreamState {
  currentChapter: number;
  paragraphIndex: number;
  paragraphOffset?: number;
  highlights: Highlight[];
  bookmarks: Bookmark[];
  /** This novel's reader theme. Absent on older saves → the reader seeds one
   *  from the app appearance on open. */
  readerTheme?: ReaderThemeSelection;
}

export function streamStateKey(sourceId: string, novelUrl: string): string {
  return `riwaq:stream-state:${sourceId}:${novelUrl}`;
}

export function readStreamState(key: string): StreamState | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.currentChapter !== "number") return null;
    return {
      currentChapter: parsed.currentChapter,
      paragraphIndex:
        typeof parsed.paragraphIndex === "number" ? parsed.paragraphIndex : 0,
      paragraphOffset:
        typeof parsed.paragraphOffset === "number" ? parsed.paragraphOffset : 0,
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
      bookmarks: parseBookmarks(parsed.bookmarks),
      readerTheme:
        parsed.readerTheme && typeof parsed.readerTheme === "object"
          ? sanitizeReaderTheme(parsed.readerTheme)
          : undefined,
    };
  } catch {
    return null;
  }
}

export function writeStreamState(key: string, state: StreamState): void {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // out of space or unavailable — skip silently
  }
}
