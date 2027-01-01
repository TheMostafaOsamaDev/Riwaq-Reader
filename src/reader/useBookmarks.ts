// The reader's side of bookmarks: what the ribbon and the Contents panel ask
// for, with the notice that says what happened. The list itself belongs to
// whoever holds the book's state.

import { useI18n } from "../i18n/useI18n";
import { showNotice } from "../store/notices";
import { type Bookmark, lineFrom, toggleBookmark } from "./bookmarks";
import type { EpubChapter } from "../epub/types";

const NONE: Bookmark[] = [];

export interface Bookmarks {
  list: readonly Bookmark[];
  /** Is the place being read bookmarked? */
  here: boolean;
  toggleHere: () => void;
}

/** Change the list and say so; a removal can be undone. */
export function useToggleBookmark(
  list: readonly Bookmark[],
  onChange: (next: Bookmark[]) => void,
  addedTitle: string,
) {
  const { tr } = useI18n();
  return (
    same: (b: Bookmark) => boolean,
    spot: () => Omit<Bookmark, "id" | "ts">,
  ) => {
    const { list: next, added } = toggleBookmark(list, same, spot);
    onChange(next);
    showNotice({
      key: "bookmark",
      tone: added ? "success" : "removed",
      title: added ? addedTitle : tr("bookmarks.removed"),
      ttl: 2500,
    });
  };
}

/** Chapter bookmarks, for books that flow. */
export function useChapterBookmarks({
  bookmarks = NONE,
  onChange,
  chapters,
  current,
  paragraphHere,
}: {
  bookmarks?: Bookmark[];
  onChange?: (next: Bookmark[]) => void;
  chapters: readonly EpubChapter[];
  current: number;
  /** The first paragraph on screen. */
  paragraphHere: () => number;
}): (Bookmarks & { toggleChapter: (order: number) => void }) | null {
  const { tr } = useI18n();
  const toggle = useToggleBookmark(
    bookmarks,
    onChange ?? (() => {}),
    tr("bookmarks.added"),
  );
  if (!onChange) return null;
  const toggleChapter = (order: number) =>
    toggle(
      (b) => b.chapter === order,
      () => {
        const paragraphIndex = order === current ? paragraphHere() : 0;
        return {
          chapter: order,
          paragraphIndex,
          line: lineFrom(chapters[order]?.paragraphs ?? [], paragraphIndex),
        };
      },
    );
  return {
    list: bookmarks,
    here: bookmarks.some((b) => b.chapter === current),
    toggleHere: () => toggleChapter(current),
    toggleChapter,
  };
}
