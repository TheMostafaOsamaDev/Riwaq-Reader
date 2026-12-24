// The reading log on disk (riwaq/reading.json) and in memory.

import { deleteBook, getEntry } from "../store/library";
import { createStore } from "../store/updateStore";
import {
  type ActivityLog,
  addTime,
  dayKey,
  emptyLog,
  mergeLogs,
  parseLog,
} from "./activity";
import { jsonFile } from "./jsonFile";
import type { Credit } from "./readingClock";

export const activity = createStore<{ loaded: boolean; log: ActivityLog }>(
  () => ({ loaded: false, log: emptyLog() }),
);

const file = jsonFile<ActivityLog>("reading", parseLog);
let loading: Promise<void> | null = null;
let dirty = false;

/** Read the log once. Time recorded before it arrives is added to it. */
export function loadActivity(): Promise<void> {
  loading ??= file
    .read()
    .then((saved) => {
      const { log } = activity.state;
      activity.set({ loaded: true, log: saved ? mergeLogs(saved, log) : log });
    })
    .catch((e) => {
      // Not loaded, so nothing is written over it; the next call tries again.
      loading = null;
      console.error("[profile] could not read the reading log:", e);
    });
  return loading;
}

function change(log: ActivityLog): void {
  if (log === activity.state.log) return;
  dirty = true;
  activity.set({ log });
}

export function recordTime(credit: Credit, now = new Date()): void {
  const { target, kind, seconds } = credit;
  change(
    addTime(activity.state.log, {
      day: dayKey(now),
      id: target.id,
      kind,
      seconds,
      title: target.title,
      author: target.author,
      progress: target.progress?.(),
    }),
  );
}

/** Write what has changed, if anything has. */
export async function flushActivity(): Promise<void> {
  if (!dirty) return;
  await loadActivity();
  if (!activity.state.loaded) return;
  dirty = false;
  try {
    await file.write(activity.state.log);
  } catch (e) {
    dirty = true;
    console.error("[profile] could not save the reading log:", e);
  }
}

/** Delete a book from the library, keeping what the year's count needs. */
export async function removeBook(id: string): Promise<void> {
  const entry = await getEntry(id);
  await deleteBook(id);
  if (entry) await keepFinished(entry);
}

/** Keep a finished book's date and name once the book itself is deleted. */
async function keepFinished(book: {
  id: string;
  title: string;
  author: string;
  finishedAt?: number;
}): Promise<void> {
  if (!book.finishedAt) return;
  await loadActivity();
  const { log } = activity.state;
  change({
    ...log,
    books: {
      ...log.books,
      [book.id]: {
        ...log.books[book.id],
        title: book.title,
        author: book.author,
      },
    },
    finished: { ...log.finished, [book.id]: book.finishedAt },
  });
  await flushActivity();
}

/** Forget all reading time. Finish dates stay, with the names they need. */
export async function clearActivity(): Promise<void> {
  await loadActivity();
  const { finished, books } = activity.state.log;
  change({
    ...emptyLog(),
    finished,
    books: Object.fromEntries(
      Object.entries(books)
        .filter(([id]) => id in finished)
        .map(([id, b]) => [id, { title: b.title, author: b.author }]),
    ),
  });
  await flushActivity();
  if (dirty) throw new Error("The reading log could not be cleared.");
}

/** Test-only. */
export function resetActivityForTests(): void {
  loading = null;
  dirty = false;
  activity.reset();
}
