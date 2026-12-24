// The reading history as one readable JSON document (Settings ▸ Backup).

import type { BookIndexEntry } from "../store/library";
import { type ActivityLog, dayKey, foldLooseNovels } from "./activity";
import type { Profile } from "./profileStore";

export function historyDocument(
  rawLog: ActivityLog,
  profile: Profile,
  books: readonly BookIndexEntry[],
  now = new Date(),
) {
  const log = foldLooseNovels(rawLog, books);
  const byId = new Map(books.map((b) => [b.id, b]));
  const named = (id: string) => {
    const b = byId.get(id) ?? log.books[id];
    return { title: b?.title ?? "", author: b?.author ?? "" };
  };
  const finished = [
    ...books.flatMap((b) => (b.finishedAt ? [[b.id, b.finishedAt]] : [])),
    ...Object.entries(log.finished).filter(([id]) => !byId.has(id)),
  ] as [string, number][];
  return {
    app: "Riwaq",
    kind: "reading-history",
    exportedOn: dayKey(now),
    name: profile.name,
    goals: {
      minutesADay: profile.goalMinutes,
      booksAYear: profile.goalBooks,
    },
    readingTime: Object.keys(log.days)
      .sort()
      .flatMap((date) =>
        Object.entries(log.days[date]).map(([id, [read, listen]]) => ({
          date,
          ...named(id),
          readingSeconds: Math.round(read),
          listeningSeconds: Math.round(listen),
        })),
      ),
    finished: finished
      .sort((a, b) => a[1] - b[1])
      .map(([id, at]) => ({ ...named(id), date: dayKey(new Date(at)) })),
    favorites: books
      .filter((b) => b.favoriteAt)
      .map((b) => ({
        ...named(b.id),
        addedOn: dayKey(new Date(b.favoriteAt as number)),
      })),
  };
}
