// What the Profile page shows, worked out from the library and the log. No
// JSX, so it is testable without rendering.

import {
  type ActivityLog,
  type BookTime,
  timeByBook,
} from "../../profile/activity";
import type { BookIndexEntry } from "../../store/library";

export interface FinishedBook {
  id: string;
  title: string;
  author: string;
  at: number;
  /** Absent once the book has been deleted. */
  entry?: BookIndexEntry;
}

/** The books finished in `year`, first to last. */
export function finishedIn(
  year: number,
  books: readonly BookIndexEntry[],
  log: ActivityLog,
): FinishedBook[] {
  const here = new Set(books.map((b) => b.id));
  const all: FinishedBook[] = books.flatMap((b) =>
    b.finishedAt
      ? [
          {
            id: b.id,
            title: b.title,
            author: b.author,
            at: b.finishedAt,
            entry: b,
          },
        ]
      : [],
  );
  for (const [id, at] of Object.entries(log.finished)) {
    if (here.has(id)) continue;
    const b = log.books[id];
    all.push({ id, title: b?.title ?? "", author: b?.author ?? "", at });
  }
  return all
    .filter((b) => new Date(b.at).getFullYear() === year)
    .sort((a, b) => a.at - b.at);
}

/** Every finished book, those from before finish dates were kept included. */
export function finishedCount(
  books: readonly BookIndexEntry[],
  log: ActivityLog,
): number {
  const here = new Set(books.map((b) => b.id));
  return (
    books.filter((b) => b.status === "finished").length +
    Object.keys(log.finished).filter((id) => !here.has(id)).length
  );
}

/** Favorites, latest first. */
export function favoritesOf(
  books: readonly BookIndexEntry[],
): BookIndexEntry[] {
  return books
    .filter((b) => b.favoriteAt !== undefined)
    .sort((a, b) => (b.favoriteAt ?? 0) - (a.favoriteAt ?? 0));
}

/** The book to carry on with: the last one opened that isn't finished. */
export function currentBook(
  books: readonly BookIndexEntry[],
): BookIndexEntry | undefined {
  let best: BookIndexEntry | undefined;
  for (const b of books) {
    if (b.lastReadAt === undefined || b.status === "finished") continue;
    if (!best || b.lastReadAt > (best.lastReadAt ?? 0)) best = b;
  }
  return best;
}

export interface BookRow extends BookTime {
  entry?: BookIndexEntry;
}

/** Books with time on them; names come from the library while they are in it. */
export function bookRows(
  log: ActivityLog,
  books: readonly BookIndexEntry[],
  sort: "time" | "recent",
): BookRow[] {
  const byId = new Map(books.map((b) => [b.id, b]));
  const rows = timeByBook(log).map((t) => {
    const entry = byId.get(t.id);
    return entry
      ? { ...t, title: entry.title, author: entry.author, entry }
      : t;
  });
  if (sort === "recent") {
    rows.sort(
      (a: BookRow, b: BookRow) =>
        b.last.getTime() - a.last.getTime() ||
        (b.entry?.lastReadAt ?? 0) - (a.entry?.lastReadAt ?? 0),
    );
  }
  return rows;
}

/** When the reader started with Riwaq: the profile's own date, or anything
 *  older the library or the log still shows. */
export function readingSince(
  since: number,
  books: readonly BookIndexEntry[],
  first: Date | null,
): Date {
  let at = Math.min(since, first?.getTime() ?? since);
  for (const b of books) if (b.addedAt > 0) at = Math.min(at, b.addedAt);
  return new Date(at);
}

/** Axis ticks in minutes, 0 first, for bars reaching `maxMinutes`. */
export function axisTicks(maxMinutes: number): number[] {
  const step =
    maxMinutes > 240 ? 120 : maxMinutes > 90 ? 60 : maxMinutes > 45 ? 30 : 15;
  const top = Math.max(2, Math.ceil((maxMinutes * 1.05) / step));
  return Array.from({ length: top + 1 }, (_, i) => i * step);
}

/** How strongly a day is coloured in the year chart, 0..4, against the goal. */
export function heatLevel(seconds: number, goalMinutes: number): number {
  if (seconds < 60) return 0;
  const f = seconds / 60 / goalMinutes;
  return f < 0.5 ? 1 : f < 1 ? 2 : f < 1.5 ? 3 : 4;
}
