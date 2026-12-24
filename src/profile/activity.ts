// The reading log and the arithmetic on it. No I/O and no clock of its own, so
// every number on the Profile page can be tested without an app around it.
//
// Time is kept per local calendar day and per book, in whole seconds, split
// into reading (eyes) and listening (read aloud). Everything else — streaks,
// averages, time per book — is worked out from that.

/** A local calendar day, "2026-12-24". Sorts as text. */
export type DayKey = string;
/** [reading, listening], in seconds. */
export type Seconds = readonly [number, number];
export type TimeKind = "read" | "listen";

export interface LoggedBook {
  title: string;
  author: string;
  /** Progress when time was first recorded. The time-left estimate may only
   *  use progress made while the clock was running. */
  from?: number;
}

export interface ActivityLog {
  version: 1;
  days: Record<DayKey, Record<string, Seconds>>;
  /** Names of the books in `days`, kept so a deleted book still has one. */
  books: Record<string, LoggedBook>;
  /** Finish dates of books deleted since, so freeing up space never takes a
   *  book off the year's count. Books still in the library carry their own
   *  (`BookIndexEntry.finishedAt`). */
  finished: Record<string, number>;
}

/** A day keeps the streak from this much reading on. */
export const STREAK_MIN_SECONDS = 5 * 60;

export function emptyLog(): ActivityLog {
  return { version: 1, days: {}, books: {}, finished: {} };
}

// ── days ──────────────────────────────────────────────────────────────────

export function dayKey(d: Date): DayKey {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayDate(key: DayKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Calendar days, not 24-hour steps: a clock change makes a day 23 or 25
 *  hours long. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

// ── writing ───────────────────────────────────────────────────────────────

export function addTime(
  log: ActivityLog,
  entry: {
    day: DayKey;
    id: string;
    kind: TimeKind;
    seconds: number;
    title?: string;
    author?: string;
    progress?: number;
  },
): ActivityLog {
  if (!(entry.seconds > 0)) return log;
  const day = log.days[entry.day] ?? {};
  const [r, l] = day[entry.id] ?? [0, 0];
  const next: Seconds =
    entry.kind === "read" ? [r + entry.seconds, l] : [r, l + entry.seconds];
  const known = log.books[entry.id];
  const from = known?.from ?? entry.progress;
  const book: LoggedBook = {
    title: entry.title || known?.title || "",
    author: entry.author || known?.author || "",
    ...(from === undefined ? {} : { from }),
  };
  return {
    ...log,
    days: { ...log.days, [entry.day]: { ...day, [entry.id]: next } },
    books: { ...log.books, [entry.id]: book },
  };
}

/** Two logs added together: what was on disk, and what was recorded before it
 *  had been read. */
export function mergeLogs(a: ActivityLog, b: ActivityLog): ActivityLog {
  const days = { ...a.days };
  for (const [day, books] of Object.entries(b.days)) {
    const into = { ...days[day] };
    for (const [id, [r, l]] of Object.entries(books)) {
      const [r0, l0] = into[id] ?? [0, 0];
      into[id] = [r0 + r, l0 + l];
    }
    days[day] = into;
  }
  return {
    version: 1,
    days,
    books: { ...b.books, ...a.books },
    finished: { ...a.finished, ...b.finished },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const amount = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

/** A log from its file, dropping anything malformed; null when the file is not
 *  a log at all. */
export function parseLog(raw: unknown): ActivityLog | null {
  if (!isRecord(raw) || !isRecord(raw.days)) return null;
  const log = emptyLog();
  for (const [day, books] of Object.entries(raw.days)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !isRecord(books)) continue;
    const kept: Record<string, Seconds> = {};
    for (const [id, s] of Object.entries(books)) {
      if (!Array.isArray(s)) continue;
      const pair: Seconds = [amount(s[0]), amount(s[1])];
      if (pair[0] + pair[1] > 0) kept[id] = pair;
    }
    if (Object.keys(kept).length > 0) log.days[day] = kept;
  }
  if (isRecord(raw.books)) {
    for (const [id, b] of Object.entries(raw.books)) {
      if (!isRecord(b)) continue;
      log.books[id] = {
        title: typeof b.title === "string" ? b.title : "",
        author: typeof b.author === "string" ? b.author : "",
        ...(typeof b.from === "number" ? { from: b.from } : {}),
      };
    }
  }
  if (isRecord(raw.finished)) {
    for (const [id, at] of Object.entries(raw.finished)) {
      if (amount(at) > 0) log.finished[id] = amount(at);
    }
  }
  return log;
}

// ── reading it back ───────────────────────────────────────────────────────

export interface DayStat {
  key: DayKey;
  date: Date;
  /** Seconds: everything, and the listening within it. */
  total: number;
  listen: number;
}

export function dayStat(
  log: ActivityLog,
  date: Date,
  bookId?: string,
): DayStat {
  const key = dayKey(date);
  let total = 0;
  let listen = 0;
  for (const [id, [r, l]] of Object.entries(log.days[key] ?? {})) {
    if (bookId !== undefined && id !== bookId) continue;
    total += r + l;
    listen += l;
  }
  return { key, date, total, listen };
}

/** `count` days from `start`, empty ones included. */
export function dayRange(
  log: ActivityLog,
  start: Date,
  count: number,
  bookId?: string,
): DayStat[] {
  return Array.from({ length: count }, (_, i) =>
    dayStat(log, addDays(start, i), bookId),
  );
}

export const sumTotal = (days: readonly DayStat[]): number =>
  days.reduce((n, d) => n + d.total, 0);
export const sumListen = (days: readonly DayStat[]): number =>
  days.reduce((n, d) => n + d.listen, 0);

export function firstDay(log: ActivityLog): Date | null {
  let first: DayKey | null = null;
  for (const k of Object.keys(log.days)) if (!first || k < first) first = k;
  return first ? dayDate(first) : null;
}

/** Every day from the first recorded one up to and including `today`. */
export function allDays(log: ActivityLog, today: Date): DayStat[] {
  const out: DayStat[] = [];
  const first = firstDay(log);
  if (!first) return out;
  const last = dayKey(today);
  for (let d = first; dayKey(d) <= last; d = addDays(d, 1)) {
    out.push(dayStat(log, d));
  }
  return out;
}

/** The streak now and the longest ever, over consecutive `days` ending today.
 *
 *  Today never breaks a streak: it is not over yet. With `restDays`, one
 *  missed day in any seven is let through; it does not add to the count. */
export function streaks(
  days: readonly { total: number }[],
  restDays: boolean,
): { current: number; longest: number } {
  let run = 0;
  let longest = 0;
  let lastRest = Number.NEGATIVE_INFINITY;
  days.forEach((d, i) => {
    if (d.total >= STREAK_MIN_SECONDS) run += 1;
    else if (i === days.length - 1) return;
    else if (restDays && run > 0 && i - lastRest >= 7) lastRest = i;
    else run = 0;
    longest = Math.max(longest, run);
  });
  return { current: run, longest };
}

export interface BookTime {
  id: string;
  title: string;
  author: string;
  total: number;
  days: number;
  first: Date;
  last: Date;
  from?: number;
}

/** Time per book, most first. */
export function timeByBook(log: ActivityLog): BookTime[] {
  const by = new Map<string, BookTime>();
  for (const key of Object.keys(log.days).sort()) {
    const date = dayDate(key);
    for (const [id, [r, l]] of Object.entries(log.days[key])) {
      const b = by.get(id);
      if (b) {
        b.total += r + l;
        b.days += 1;
        b.last = date;
      } else {
        const meta = log.books[id];
        by.set(id, {
          id,
          title: meta?.title ?? "",
          author: meta?.author ?? "",
          total: r + l,
          days: 1,
          first: date,
          last: date,
          ...(meta?.from === undefined ? {} : { from: meta.from }),
        });
      }
    }
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}

/** The id a source novel is logged under while it is not in the library. */
export const looseNovelId = (novelUrl: string): string => `novel:${novelUrl}`;

/** `log` with time read before a novel was added to the library counted under
 *  its library entry. */
export function foldLooseNovels(
  log: ActivityLog,
  books: readonly { id: string; novelUrl?: string }[],
): ActivityLog {
  const alias = new Map<string, string>();
  for (const b of books) {
    const loose = b.novelUrl ? looseNovelId(b.novelUrl) : "";
    if (loose && log.books[loose]) alias.set(loose, b.id);
  }
  if (alias.size === 0) return log;
  const days: ActivityLog["days"] = {};
  for (const [day, entries] of Object.entries(log.days)) {
    const into: Record<string, Seconds> = {};
    for (const [id, [r, l]] of Object.entries(entries)) {
      const to = alias.get(id) ?? id;
      const [r0, l0] = into[to] ?? [0, 0];
      into[to] = [r0 + r, l0 + l];
    }
    days[day] = into;
  }
  const named = { ...log.books };
  for (const [loose, id] of alias) {
    // The earlier start is the loose one: it came first.
    named[id] = { ...named[loose], ...named[id], from: named[loose].from };
    delete named[loose];
  }
  return { ...log, days, books: named };
}

/** Seconds left in a book at the pace so far, or null when there is too little
 *  to go on. Only progress made while the clock ran counts: a book that was
 *  already half read when tracking began would otherwise look nearly done. */
export function secondsLeft(
  time: Pick<BookTime, "total" | "from">,
  progress: number,
): number | null {
  if (time.from === undefined) return null;
  const made = progress - time.from;
  if (progress >= 1 || made < 0.05 || time.total < 10 * 60) return null;
  return (time.total * (1 - progress)) / made;
}
