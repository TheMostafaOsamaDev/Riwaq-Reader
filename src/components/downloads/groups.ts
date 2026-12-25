// What the Downloads page lists: the queue's jobs, gathered into one group per
// novel (and one per offline book being made), narrowed by the search and the
// status filter. Pure, so a two-hundred-chapter burst can be tested without a
// page.

import {
  isActive,
  isUserJob,
  type DownloadJob,
  type UserJob,
} from "../../store/downloadQueue";

export type DownloadFilter = "all" | "active" | "failed" | "finished";
type Bucket = Exclude<DownloadFilter, "all">;

/** Interrupted jobs count as failed: both stopped short and want a Retry. */
export function bucketOf(job: DownloadJob): Bucket {
  if (isActive(job)) return "active";
  if (job.status === "error" || job.status === "interrupted") return "failed";
  return "finished";
}

export interface DownloadGroup {
  key: string;
  entryId: string;
  title: string;
  kind: UserJob["kind"];
  /** Every job of the group, whatever the filter: what its summary counts. */
  all: UserJob[];
  /** The jobs the search and the filter leave: its rows, and what its buttons
   *  act on. */
  rows: UserJob[];
  active: number;
  done: number;
  error: number;
  interrupted: number;
  cancelled: number;
  /** 0..1 over the whole group. */
  progress: number;
}

export interface DownloadList {
  groups: DownloadGroup[];
  /** Jobs per filter, after the search. */
  counts: Record<DownloadFilter, number>;
}

const STATUS_ORDER: Record<DownloadJob["status"], number> = {
  running: 0,
  error: 1,
  interrupted: 1,
  queued: 2,
  done: 3,
  cancelled: 3,
};

/** Text as the search compares it: no case, accents, Arabic vowel marks or
 *  hamza seats, and one form of the letters people type either way. */
export function foldText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/\u0649/g, "\u064a")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .toLowerCase()
    .trim();
}

// A job's titles never change, so each is folded once, not on every progress
// tick while a search is open.
const folded = new WeakMap<UserJob, string>();
function searchText(job: UserJob): string {
  let text = folded.get(job);
  if (text === undefined) {
    text = foldText(
      job.kind === "chapter"
        ? `${job.novelTitle}\n${job.chapterTitle}`
        : job.novelTitle,
    );
    folded.set(job, text);
  }
  return text;
}

export function buildDownloads(
  jobs: readonly DownloadJob[],
  query: string,
  filter: DownloadFilter,
): DownloadList {
  const q = foldText(query);
  const counts = { all: 0, active: 0, failed: 0, finished: 0 };
  const byKey = new Map<string, DownloadGroup>();
  for (const job of jobs) {
    if (!isUserJob(job)) continue;
    const key =
      job.kind === "chapter" ? `novel:${job.libraryEntryId}` : `book:${job.id}`;
    let g = byKey.get(key);
    if (!g) {
      g = {
        key,
        entryId: job.libraryEntryId,
        title: job.novelTitle,
        kind: job.kind,
        all: [],
        rows: [],
        active: 0,
        done: 0,
        error: 0,
        interrupted: 0,
        cancelled: 0,
        progress: 0,
      };
      byKey.set(key, g);
    }
    g.all.push(job);
    if (isActive(job)) {
      g.active++;
      if (job.status === "running") g.progress += job.progress;
    } else if (job.status === "done") {
      g.done++;
      g.progress++;
    } else if (job.status === "error") g.error++;
    else if (job.status === "interrupted") g.interrupted++;
    else g.cancelled++;

    if (q && !searchText(job).includes(q)) continue;
    const bucket = bucketOf(job);
    counts.all++;
    counts[bucket]++;
    if (filter === "all" || filter === bucket) g.rows.push(job);
  }

  const groups = [...byKey.values()].filter((g) => g.rows.length > 0);
  for (const g of groups) {
    const wanted = g.all.length - g.cancelled;
    g.progress = wanted > 0 ? Math.min(1, g.progress / wanted) : 0;
    g.rows.sort((a, b) => {
      const order = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (order !== 0) return order;
      // Finished: the latest first. The rest keep the queue's order.
      return STATUS_ORDER[a.status] === 3 ? b.updatedAt - a.updatedAt : 0;
    });
  }
  // Working, then needing a hand, then finished. Among the working ones the
  // first queued stays first, so cards don't trade places as chapters land.
  const rank = (g: DownloadGroup) =>
    g.active > 0 ? 0 : g.error + g.interrupted > 0 ? 1 : 2;
  const firstQueued = (g: DownloadGroup) =>
    Math.min(...g.all.filter(isActive).map((j) => j.enqueuedAt));
  const latest = (g: DownloadGroup) =>
    g.all.reduce((t, j) => Math.max(t, j.updatedAt), 0);
  const sortKey = new Map(
    groups.map((g) => [g, rank(g) === 0 ? firstQueued(g) : -latest(g)]),
  );
  groups.sort((a, b) => rank(a) - rank(b) || sortKey.get(a)! - sortKey.get(b)!);
  return { groups, counts };
}

const ids = (jobs: readonly UserJob[]) => jobs.map((j) => j.id);

/** Which of these a bulk button would act on. */
export const activeIds = (rows: readonly UserJob[]) =>
  ids(rows.filter(isActive));
export const failedIds = (rows: readonly UserJob[]) =>
  ids(rows.filter((j) => bucketOf(j) === "failed"));
export const finishedIds = (rows: readonly UserJob[]) =>
  ids(rows.filter((j) => bucketOf(j) === "finished"));
export const cancelledIds = (rows: readonly UserJob[]) =>
  ids(rows.filter((j) => j.status === "cancelled"));
