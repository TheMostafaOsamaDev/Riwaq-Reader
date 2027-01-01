// Bookmarks: one per chapter (one per page in a PDF or a document), each
// remembering where in it the reader was. Kept with the book's highlights.

import {
  blockForFlowPosition,
  flowPositionForBlock,
} from "../docx/flowPosition";
import { blockIdFor, blockIndexOf } from "../docx/modeSwitch";
import { type ChapterItem, isImageItem } from "../epub/types";

export interface Bookmark {
  id: string;
  /** Chapter and paragraph, as a highlight stores them. 0 in a PDF. */
  chapter: number;
  paragraphIndex: number;
  /** PDF and DOCX pages: the page it was put on, 0-based. */
  page?: number;
  /** DOCX pages: the block at the top of that page, which outlives a new
   *  pagination where the page number does not. */
  blockId?: string;
  /** The first words from there on; empty when there are none to show. */
  line: string;
  ts: number;
}

const LINE_MAX = 140;

/** The bookmarks from a saved file, each checked; [] for anything else. */
export function parseBookmarks(raw: unknown): Bookmark[] {
  if (!Array.isArray(raw)) return [];
  const index = (v: unknown) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
  return raw.flatMap((r): Bookmark[] => {
    const chapter = index(r?.chapter);
    if (chapter === undefined || typeof r.id !== "string") return [];
    return [
      {
        id: r.id,
        chapter,
        paragraphIndex: index(r.paragraphIndex) ?? 0,
        page: index(r.page),
        blockId: typeof r.blockId === "string" ? r.blockId : undefined,
        line: typeof r.line === "string" ? r.line : "",
        ts: typeof r.ts === "number" ? r.ts : 0,
      },
    ];
  });
}

/** The words a bookmark shows: the first text at or after `from`. */
export function lineFrom(items: readonly ChapterItem[], from: number): string {
  for (let i = from; i < items.length; i++) {
    const item = items[i];
    const text = isImageItem(item) ? "" : item.text.trim();
    if (!text) continue;
    if (text.length <= LINE_MAX) return text;
    const cut = text.slice(0, LINE_MAX);
    return `${cut.slice(0, cut.lastIndexOf(" ") + 1 || LINE_MAX).trimEnd()}…`;
  }
  return "";
}

/** Add a bookmark, or take away the ones already at that place. `same` says
 *  whether a saved one is at the place. */
export function toggleBookmark(
  list: readonly Bookmark[],
  same: (b: Bookmark) => boolean,
  spot: () => Omit<Bookmark, "id" | "ts">,
): { list: Bookmark[]; added: boolean } {
  const rest = list.filter((b) => !same(b));
  if (rest.length < list.length) return { list: rest, added: false };
  return {
    list: [...rest, { ...spot(), id: crypto.randomUUID(), ts: Date.now() }],
    added: true,
  };
}

/** A DOCX opens as pages or as flowing text, and each finds a place its own
 *  way. Give every bookmark both (see docx/highlightBridge.ts). */
export function bridgeDocxBookmarks(
  list: Bookmark[],
  blockMap: number[][],
): Bookmark[] {
  if (blockMap.length === 0) return list;
  return list.map((b) =>
    b.page !== undefined && b.blockId
      ? { ...b, ...flowPositionForBlock(blockMap, blockIndexOf(b.blockId)) }
      : b.page === undefined && !b.blockId
        ? { ...b, blockId: blockIdFor(blockForFlowPosition(blockMap, b)) }
        : b,
  );
}
