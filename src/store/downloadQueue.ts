// Per-chapter download queue for source-backed library entries.
//
// Two public surfaces:
//
//   downloadChapter(entryId, chapterId)
//       Fetch one chapter's content + inline images, write to disk,
//       and mark it downloaded in source.json. Throws on error; the
//       caller is responsible for surfacing it. Used directly by
//       "Download chapter" buttons; used internally by the queue
//       worker for batched downloads.
//
//   enqueue / cancel / subscribe / getState
//       Module-scoped queue with workers. Jobs progress through
//       "queued → running → done | error | cancelled | interrupted".
//       UIs subscribe for state updates and pump the queue indirectly
//       by enqueuing.
//
// Workers run with bounded concurrency. Cancellation is cooperative:
// a job already started keeps going until its current fetch resolves
// (we can't yank a Tauri command mid-flight), but its result is
// discarded if the user cancelled before completion. Queued-but-not-
// started jobs are removed immediately.
//
// Persistence. The queue state is mirrored to
// $APPDATA/riwaq/downloadQueue.json on every transition (debounced)
// so jobs survive an app kill. On load, anything that was queued or
// running is reclassified as "interrupted" so the user can decide
// whether to resume (Retry button) — we don't auto-pump on load
// because a source that's gone offline would otherwise hammer the
// network as soon as the app launched.
//
// The state list is bounded — the oldest finished jobs are dropped past a
// high-water mark so the queue page doesn't grow forever. Anything the user
// may still want to retry stays until they retry or clear it.
// The bookkeeping isn't a long-term audit log; it's an
// in-session view (plus enough to recover from a crash).

import {
  isSessionExpiredError,
  notifySessionExpired,
  resetSessionExpiredNotices,
} from "./sessionExpiry";
import {
  BaseDirectory,
  exists,
  mkdir,
  readTextFile,
} from "@tauri-apps/plugin-fs";
import {
  discardStagedImages,
  markChapterDownloaded,
  readSnapshot,
  stageChapterImage,
  writeChapterContent,
  type ChapterImageFile,
  type SourceSnapshot,
} from "./sourceLibrary";
import { createHost } from "../sources/host";
import { ROOT } from "./paths";
import { migrateLegacyRoot } from "./legacyRoot";
import { ensureExtensions, getSource } from "../sources/registry";
import { sleep } from "../lib/sleep";
import { writeText } from "../lib/writeText";
import type { SourceChapter, SourceLine } from "../sources/types";

const BASE = BaseDirectory.AppData;
const QUEUE_FILE = `${ROOT}/downloadQueue.json`;

// ── public job shape ───────────────────────────────────────────────────────

export type DownloadJobStatus =
  | "queued"
  | "running"
  | "done"
  | "error"
  | "cancelled"
  /** Assigned at boot to jobs that were queued or running when the
   *  app last died. Visible in the queue UI with a Retry button —
   *  the user decides whether to resume. We don't auto-resume so a
   *  source that's gone offline can't loop on launch. */
  | "interrupted";

/** Fields every queue entry carries regardless of what kind of work
 *  it represents. Kept on a base interface so the discriminated union
 *  below stays tidy. */
interface JobBase {
  /** Synthetic job id; only meaningful inside the queue. */
  id: string;
  libraryEntryId: string;
  novelTitle: string;
  status: DownloadJobStatus;
  /** 0..1. For chapter downloads, this is fraction-of-one-chapter
   *  done; for conversions it's fraction-of-novel-converted. */
  progress: number;
  error?: string;
  enqueuedAt: number;
  updatedAt: number;
}

/** A single-chapter download: fetch content + inline images, persist
 *  to `chapters/<id>/`, flip `downloadedAt`. The original queue shape. */
export interface ChapterDownloadJob extends JobBase {
  kind: "chapter";
  chapterId: number;
  chapterTitle: string;
}

/** A "convert to offline book" job: pulls every chapter (downloaded or
 *  not), bakes one or more EPUBs, lands them in the library as regular
 *  entries. One job per user-initiated conversion regardless of how
 *  many EPUBs it produces. */
export interface ConversionJob extends JobBase {
  kind: "conversion";
  /** Whether to assemble one EPUB containing every volume as a
   *  section, or one EPUB per volume (each with chapters flat). */
  mode: "single" | "per-volume";
  /** Free-form label updated by the worker as it advances through
   *  fetch → build → save phases. Surfaced in the queue UI body so
   *  the user sees what's happening beyond a percentage. */
  phase: string;
  /** Library entry ids of the EPUBs produced so far. Single-mode
   *  lands one; per-volume lands many. */
  producedEntryIds: string[];
}

/** Fetching and storing a novel's cover after `addNovelToLibrary` has
 *  already written the entry and its chapter listing. The entry is usable
 *  the moment the tap returns; this is the part that needs the network.
 *
 *  The payload is deliberately three strings and an id — no parsed novel,
 *  no in-memory handle — so a job reloaded as "interrupted" after an app
 *  kill can resume without refetching anything. */
export interface LibraryAddJob extends JobBase {
  kind: "library-add";
  sourceId: string;
  novelUrl: string;
  coverUrl: string;
}

export type DownloadJob = ChapterDownloadJob | ConversionJob | LibraryAddJob;

/** The jobs the user is told about. A cover fetch is the app's own business:
 *  the novel was added the moment they tapped, so no page, badge or
 *  notification mentions it, and one that fails is tried again on the next
 *  launch (see loadPersistedQueue). */
export type UserJob = ChapterDownloadJob | ConversionJob;
export function isUserJob(job: DownloadJob): job is UserJob {
  return job.kind !== "library-add";
}

interface QueueState {
  jobs: DownloadJob[];
}

type Listener = (state: QueueState) => void;

// ── module-scoped state ────────────────────────────────────────────────────

/** Number of chapter downloads that may run concurrently. Two strikes
 *  a balance: faster than serial, and on the typical "scrape a hundred
 *  chapters" path the bottleneck is each chapter's per-page fetch +
 *  image download, not the local I/O. Runtime-adjustable via
 *  setDownloadConcurrency (clamped 1-5); defaults to 2. */
let concurrency = 2;

/** Cap on how many finished (done / cancelled) jobs we keep around for the
 *  queue UI. New ones push older ones off. */
const FINISHED_LIMIT = 500;

/** Lifetime tally of resolved jobs by kind + outcome, incremented on each
 *  terminal transition and NEVER evicted. The jobs array caps finished jobs
 *  at FINISHED_LIMIT and the user can clear it, so scanning it undercounts
 *  large bursts. The notifier reads these counters instead to show true progress. Not persisted — a fresh process starts
 *  at zero, which is fine since the notifier rebases per burst. */
const resolvedCounters = {
  chDone: 0,
  chFailed: 0,
  chCancelled: 0,
  cvDone: 0,
  cvFailed: 0,
};

/** Snapshot of the lifetime resolved counters (see `resolvedCounters`).
 *  Consumed by the download notifier for accurate, eviction-proof burst
 *  progress and completion summaries. */
export function getResolvedCounters(): {
  chDone: number;
  chFailed: number;
  chCancelled: number;
  cvDone: number;
  cvFailed: number;
} {
  return { ...resolvedCounters };
}

function isTerminalStatus(s: DownloadJobStatus): boolean {
  return s === "done" || s === "error" || s === "cancelled";
}

/** Adjust the lifetime counters for one job's terminal outcome by `delta`
 *  (+1 on entering a terminal state, -1 on leaving it). Conversions
 *  lump error/cancelled together; only chapters distinguish them, because
 *  only chapters get bulk-cancelled. Cover fetches are not counted. */
function bumpResolved(
  job: DownloadJob,
  status: DownloadJobStatus,
  delta: number,
) {
  switch (job.kind) {
    case "chapter":
      if (status === "done") resolvedCounters.chDone += delta;
      else if (status === "error") resolvedCounters.chFailed += delta;
      else if (status === "cancelled") resolvedCounters.chCancelled += delta;
      return;
    case "conversion":
      if (status === "done") resolvedCounters.cvDone += delta;
      else resolvedCounters.cvFailed += delta; // error or cancelled
      return;
    case "library-add":
      return;
    default: {
      // A void-returning switch does NOT get exhaustiveness checking from
      // a missing case alone — TypeScript only flags it here, at this
      // assignment, because `job` is narrowed to `never` once every real
      // kind above has its own case. Add a case above for any new kind
      // instead of touching this branch. Bookkeeping-only: a missed bump
      // just under-counts a stat, so this stays a no-op rather than
      // throwing out of what's often a synchronous, uncaught call site
      // (cancel/retry call setStatus directly, with no try/catch).
      const exhaustiveCheck: never = job;
      void exhaustiveCheck;
      return;
    }
  }
}

const state: QueueState = { jobs: [] };
const listeners = new Set<Listener>();
const cancelled = new Set<string>();
let runningCount = 0;
let nextId = 1;

/** When true, hold downloads while the link looks metered (cellular /
 *  Data Saver). Toggled at runtime via setWifiOnlyDownloads. */
let wifiOnly = false;

/** Should the pump hold rather than start new jobs right now? Off
 *  entirely unless the user opted into wifi-only. When on, we sniff
 *  navigator.connection defensively: hold on Data Saver or a cellular
 *  link; otherwise proceed. If the API is absent we fail open (don't
 *  hold) — better to download than to strand the queue on a browser
 *  that doesn't expose connection info. */
function meteredHold(): boolean {
  if (!wifiOnly) return false;
  const conn = (navigator as any).connection;
  if (!conn) return false; // fail open — no connection info to gate on
  if (conn.saveData === true) return true;
  if (conn.type === "cellular") return true;
  return false;
}

/** How long a change waits to be saved, so several share one write. The file
 *  holds every job, so while downloads run it is written far less often: all
 *  a lost write costs is a finished chapter offered again as interrupted. */
const PERSIST_MS = 250;
const PERSIST_BUSY_MS = 3000;
let pendingPersistTimer: ReturnType<typeof setTimeout> | null = null;
let persistDueAt = 0;
/** Bumped each time we kick off a save so a stale debounced
 *  callback doesn't overwrite a newer state if writes serialize
 *  out of order. */
let persistSequence = 0;
let persistLoaded = false;

/** While above zero, a change only marks the queue dirty; the outermost
 *  batch() tells everyone once, at its end. */
let batchDepth = 0;
let pendingEmit = false;
let pendingPersist = false;
let pendingEvict = false;

/** The least time between two redraws that only move a progress bar. */
const PROGRESS_MS = 200;
let progressTimer: ReturnType<typeof setTimeout> | null = null;

/** A running job got further. Every listener walks the whole queue, so these
 *  are gathered; and a restart throws them away, so none are saved. */
function emitProgress() {
  progressTimer ??= setTimeout(() => {
    progressTimer = null;
    emit(false);
  }, PROGRESS_MS);
}

/** Tell every listener, and save unless `save` is false. */
function emit(save = true) {
  pendingEmit = true;
  if (save) pendingPersist = true;
  if (batchDepth === 0) flush();
}

function flush() {
  if (pendingEvict) {
    pendingEvict = false;
    evictFinished();
  }
  if (!pendingEmit) return;
  pendingEmit = false;
  if (progressTimer !== null) {
    clearTimeout(progressTimer);
    progressTimer = null;
  }
  const save = pendingPersist;
  pendingPersist = false;
  for (const l of listeners) l(state);
  if (save) schedulePersist();
}

/** Run several queue changes as one. Queueing or cancelling a few hundred
 *  chapters otherwise redraws every listener once per chapter. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) flush();
  }
}

function schedulePersist() {
  if (!persistLoaded) return; // never overwrite the disk before load
  const due = Date.now() + (runningCount > 0 ? PERSIST_BUSY_MS : PERSIST_MS);
  if (pendingPersistTimer) {
    if (persistDueAt <= due) return;
    clearTimeout(pendingPersistTimer);
  }
  persistDueAt = due;
  pendingPersistTimer = setTimeout(persistNow, due - Date.now());
}

function persistNow() {
  if (pendingPersistTimer) clearTimeout(pendingPersistTimer);
  pendingPersistTimer = null;
  void persist();
}

// Android may end the app any time after it is hidden.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && pendingPersistTimer)
      persistNow();
  });
}

async function persist(): Promise<void> {
  const mySeq = ++persistSequence;
  // Take a structural snapshot so a concurrent setStatus mutation
  // doesn't corrupt mid-stringify. We drop `running` jobs back to
  // `queued` for the persisted view because a process that died
  // mid-write leaves disk in a state where "running" doesn't make
  // sense — the worker is gone.
  const persisted = {
    version: 1 as const,
    jobs: state.jobs.map((j) => ({
      ...j,
      status: j.status === "running" ? "queued" : j.status,
    })),
  };
  const text = JSON.stringify(persisted);
  try {
    await migrateLegacyRoot();
    if (!(await exists(ROOT, { baseDir: BASE }))) {
      await mkdir(ROOT, { baseDir: BASE, recursive: true });
    }
    if (mySeq !== persistSequence) return; // a newer save started
    await writeText(QUEUE_FILE, text);
  } catch (e) {
    // Persistence failure shouldn't crash the queue — the user
    // just loses crash-recovery for the current job set.
    // eslint-disable-next-line no-console
    console.warn("[downloadQueue] persist failed:", e);
  }
}

/** Read the persisted queue (if any) and merge it into the in-memory
 *  state. Should be called once on app start before any subscribers
 *  attach. Jobs that were `queued` or `running` at last shutdown are
 *  reclassified as `interrupted` so the user explicitly opts back in
 *  via Retry. Cover fetches are the exception: nobody sees them, so an
 *  unfinished or failed one simply goes again. Idempotent. */
export async function loadPersistedQueue(): Promise<void> {
  // Same ordering trap as shelves: reading before the move gives an empty
  // queue, and the next persist() would write that over the real file.
  await migrateLegacyRoot();
  if (persistLoaded) return;
  persistLoaded = true;
  try {
    if (!(await exists(QUEUE_FILE, { baseDir: BASE }))) return;
    const raw = await readTextFile(QUEUE_FILE, { baseDir: BASE });
    const parsed = JSON.parse(raw) as { version: number; jobs: DownloadJob[] };
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.jobs)) return;
    for (const j of parsed.jobs) {
      if (j.kind === "library-add") {
        if (j.status === "done" || j.status === "cancelled") continue;
        j.status = "queued";
        delete (j as { error?: string }).error;
      }
      // Reclassify in-flight statuses as interrupted. Terminal
      // statuses (done / error / cancelled) carry forward as-is so
      // the user keeps their burst history.
      else if (j.status === "queued" || j.status === "running") {
        j.status = "interrupted";
        // Wipe any stale error from a prior interrupted load.
        delete (j as { error?: string }).error;
      }
      state.jobs.push(j);
      // Bump the id counter past anything we loaded so new jobs
      // don't collide with restored ones.
      const m = j.id.match(/^dl-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n >= nextId) nextId = n + 1;
      }
    }
    emit();
    // Only the covers are queued at this point.
    pump();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[downloadQueue] load failed:", e);
  }
}

function genId(): string {
  // Cheap monotonic ids — the queue lifetime is one session, no
  // collision risk worth carrying a crypto.randomUUID call for.
  return `dl-${nextId++}-${Date.now().toString(36)}`;
}

export function isActive(job: DownloadJob): boolean {
  return job.status === "queued" || job.status === "running";
}

function findJob(id: string): DownloadJob | undefined {
  return state.jobs.find((j) => j.id === id);
}

function evictFinished() {
  const finished = state.jobs.filter(
    (j) => j.status === "done" || j.status === "cancelled",
  );
  if (finished.length <= FINISHED_LIMIT) return;
  finished.sort((a, b) => b.updatedAt - a.updatedAt);
  const drop = new Set(finished.slice(FINISHED_LIMIT));
  state.jobs = state.jobs.filter((j) => !drop.has(j));
}

function setStatus(
  job: DownloadJob,
  status: DownloadJobStatus,
  patch?: Partial<DownloadJob>,
) {
  const prev = job.status;
  job.status = status;
  job.updatedAt = Date.now();
  if (patch) Object.assign(job, patch);
  // Keep the lifetime counters reconciled to each job's CURRENT terminal
  // outcome: increment when a job enters a terminal state, decrement when
  // it leaves one (e.g. retry re-arms a failed job back to "queued").
  // Without the decrement a fail-then-retry-succeed would be counted as
  // BOTH a failure and a success. Guarded on an actual status change so
  // repeated running-progress updates don't touch the counters.
  if (prev !== status) {
    if (isTerminalStatus(prev)) bumpResolved(job, prev, -1);
    if (isTerminalStatus(status)) bumpResolved(job, status, 1);
  }
  if (isTerminalStatus(status)) pendingEvict = true;
  emit();
}

// ── enqueue / cancel / subscribe ───────────────────────────────────────────

export interface EnqueueDescriptor {
  libraryEntryId: string;
  chapterId: number;
  novelTitle: string;
  chapterTitle: string;
}

/** Add one chapter to the queue. Returns the job id (useful for
 *  targeted cancel). If the same (entryId, chapterId) is already
 *  queued or running, returns the existing job id without creating
 *  a duplicate. An earlier finished, failed or interrupted job for the
 *  chapter is replaced: the new one is the only one still worth listing. */
export function enqueue(desc: EnqueueDescriptor): string {
  const prior = state.jobs.filter(
    (j) =>
      j.kind === "chapter" &&
      j.libraryEntryId === desc.libraryEntryId &&
      j.chapterId === desc.chapterId,
  );
  const dup = prior.find(isActive);
  if (dup) return dup.id;
  if (prior.length > 0) {
    state.jobs = state.jobs.filter((j) => !prior.includes(j));
  }
  const job: ChapterDownloadJob = {
    id: genId(),
    kind: "chapter",
    libraryEntryId: desc.libraryEntryId,
    chapterId: desc.chapterId,
    novelTitle: desc.novelTitle,
    chapterTitle: desc.chapterTitle,
    status: "queued",
    progress: 0,
    enqueuedAt: Date.now(),
    updatedAt: Date.now(),
  };
  state.jobs.push(job);
  emit();
  pump();
  return job.id;
}

export interface EnqueueConversionDescriptor {
  libraryEntryId: string;
  novelTitle: string;
  mode: "single" | "per-volume";
}

/** Enqueue a "save as offline book" conversion. One job is emitted
 *  regardless of how many EPUBs it ends up producing (per-volume mode
 *  may land many library entries from a single job). Duplicate of
 *  same (entryId, mode) is rejected while another is running so the
 *  user can't accidentally fire two conversions at once. */
export function enqueueConversion(desc: EnqueueConversionDescriptor): string {
  const dup = state.jobs.find(
    (j) =>
      j.kind === "conversion" &&
      j.libraryEntryId === desc.libraryEntryId &&
      j.mode === desc.mode &&
      (j.status === "queued" || j.status === "running"),
  );
  if (dup) return dup.id;
  const job: ConversionJob = {
    id: genId(),
    kind: "conversion",
    libraryEntryId: desc.libraryEntryId,
    novelTitle: desc.novelTitle,
    mode: desc.mode,
    phase: "Queued",
    producedEntryIds: [],
    status: "queued",
    progress: 0,
    enqueuedAt: Date.now(),
    updatedAt: Date.now(),
  };
  state.jobs.push(job);
  emit();
  pump();
  return job.id;
}

export interface EnqueueLibraryAddDescriptor {
  libraryEntryId: string;
  novelTitle: string;
  sourceId: string;
  novelUrl: string;
  coverUrl: string;
}

/** Queue the cover fetch for a novel that is already in the library.
 *  Deduped per entry: re-tapping Add while one is in flight returns the
 *  running job rather than fetching the same cover twice. */
export function enqueueLibraryAdd(desc: EnqueueLibraryAddDescriptor): string {
  const dup = state.jobs.find(
    (j) =>
      j.kind === "library-add" &&
      j.libraryEntryId === desc.libraryEntryId &&
      (j.status === "queued" || j.status === "running"),
  );
  if (dup) return dup.id;
  const job: LibraryAddJob = {
    id: genId(),
    kind: "library-add",
    libraryEntryId: desc.libraryEntryId,
    novelTitle: desc.novelTitle,
    sourceId: desc.sourceId,
    novelUrl: desc.novelUrl,
    coverUrl: desc.coverUrl,
    status: "queued",
    progress: 0,
    enqueuedAt: Date.now(),
    updatedAt: Date.now(),
  };
  state.jobs.push(job);
  emit();
  pump();
  return job.id;
}

/** Cancel a job. If queued, removes it; if running, marks it
 *  cancelled and the worker drops the result once the in-flight
 *  fetch resolves. Idempotent. */
export function cancel(jobId: string) {
  const job = findJob(jobId);
  if (!job) return;
  if (job.status === "queued") {
    setStatus(job, "cancelled");
    return;
  }
  if (job.status === "running") {
    cancelled.add(jobId);
    // Don't flip the status yet — the worker will when its fetch
    // resolves. Until then isCancelling() says so.
    emit(false);
  }
}

/** A running job the user has cancelled, whose fetch has yet to return. */
export function isCancelling(jobId: string): boolean {
  return cancelled.has(jobId);
}

/** Cancel several jobs at once. */
export function cancelMany(jobIds: readonly string[]): void {
  batch(() => jobIds.forEach(cancel));
}

/** Cancel any queued/running chapter job targeting these chapters of
 *  one library entry, and report which were mid-flight.
 *
 *  Cancellation here is cooperative: a job that has already started
 *  runs until its current fetch resolves and only then has its result
 *  discarded. So a caller deleting these chapters MUST await this,
 *  delete, and then re-check — otherwise the worker's write lands
 *  after the delete and the chapter reappears as downloaded.
 *
 *  `wasRunning` exists so the UI can say "Cancelled and deleted"
 *  instead of a bare "Deleted" for a download the user could see
 *  spinning. */
export function cancelJobsForChapters(
  libraryEntryId: string,
  chapterIds: number[],
): { cancelled: number[]; wasRunning: number[] } {
  if (chapterIds.length === 0) return { cancelled: [], wasRunning: [] };
  const wanted = new Set(chapterIds);
  const cancelledIds: number[] = [];
  const wasRunning: number[] = [];
  // Snapshot first: cancel() mutates job status, and mutating while
  // iterating state.jobs risks skipping entries.
  const targets = state.jobs.filter(
    (j) =>
      j.kind === "chapter" &&
      j.libraryEntryId === libraryEntryId &&
      wanted.has(j.chapterId) &&
      (j.status === "queued" || j.status === "running"),
  ) as ChapterDownloadJob[];
  for (const j of targets) {
    if (j.status === "running") wasRunning.push(j.chapterId);
    else cancelledIds.push(j.chapterId);
    cancel(j.id);
  }
  return { cancelled: cancelledIds, wasRunning };
}

/** Take jobs off the list: the given ones, or every one. Nothing on disk is
 *  touched, and a queued or running job always stays. */
export function clearJobs(jobIds?: readonly string[]): void {
  const ids = jobIds && new Set(jobIds);
  state.jobs = state.jobs.filter((j) => isActive(j) || (ids && !ids.has(j.id)));
  emit();
}

/** Re-queue an interrupted, failed or cancelled job. The worker decides what to skip via
 *  the kind-specific resume hooks (e.g. ConversionJob's
 *  producedEntryIds tells the conversion worker which volumes are
 *  already on disk). Idempotent — calling on an active or finished
 *  job is a no-op. */
export function retry(jobId: string): void {
  const job = findJob(jobId);
  if (!job) return;
  if (isActive(job) || job.status === "done") return;
  // Reset error message; the worker will set a fresh one if it
  // fails again.
  delete (job as { error?: string }).error;
  // Don't reset progress to 0 — conversion jobs use producedEntryIds
  // to skip work, so the bar should resume near where it was.
  // Chapter jobs are atomic, so progress will start fresh once
  // setStatus → running fires inside pump.
  setStatus(job, "queued");
  pump();
}

/** Retry several jobs at once. */
export function retryMany(jobIds: readonly string[]): void {
  batch(() => jobIds.forEach(retry));
}

/** Test-only: force pacing + retry to deterministic values and clear any
 *  pending pump timer, so one test's spacing/cooldown/backoff can't sleep
 *  the suite or leak into the next case. Defaults disable the throttle
 *  (requestSpacingMs 0 → synchronous pump) and zero the backoff. Does not
 *  touch `state.jobs` — callers reset those themselves. */
export function __resetQueueForTests(opts?: {
  requestSpacingMs?: number;
  retryBaseMs?: number;
  rateLimitCooldownMs?: number;
}): void {
  requestSpacingMs = opts?.requestSpacingMs ?? 0;
  retryBaseMs = opts?.retryBaseMs ?? 0;
  rateLimitCooldownMs = opts?.rateLimitCooldownMs ?? 15_000;
  nextDispatchAt = 0;
  concurrency = 2;
  wifiOnly = false;
  wake++;
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getState(): QueueState {
  return state;
}

/** Snapshot of (entryId, chapterId) pairs whose job is currently
 *  active (queued or running). Used by the chapter-row icon to
 *  render a "queued"/"downloading" indicator alongside the
 *  persisted downloadedAt flag. Conversion jobs are excluded — they
 *  aren't per-chapter even though they read every chapter. */
export function activeChapterSet(
  libraryEntryId: string,
): Map<number, ChapterDownloadJob> {
  const out = new Map<number, ChapterDownloadJob>();
  for (const j of state.jobs) {
    if (j.kind !== "chapter") continue;
    if (j.libraryEntryId !== libraryEntryId) continue;
    if (j.status === "queued" || j.status === "running") {
      out.set(j.chapterId, j);
    }
  }
  return out;
}

// ── pacing + retry ───────────────────────────────────────────────────────

/** Automatic-retry budget for an atomic network job (chapter / cover): the
 *  first attempt plus up to this-many-minus-one retries. Most "failed" rows
 *  in a big batch are one-off network blips, so a couple of backed-off
 *  retries clear them without the user touching anything. */
const MAX_DOWNLOAD_ATTEMPTS = 3;

/** Backoff base, test-overridable via __resetQueueForTests so the suite
 *  doesn't actually sleep. */
let retryBaseMs = 800;

/** Full-jittered exponential backoff for retry `attempt` (1 = first retry).
 *  Jitter so a batch that all trip at once doesn't retry in lockstep and
 *  re-hammer the source on the same tick. Capped so a late attempt can't
 *  strand the queue for long. */
function retryBackoffMs(attempt: number): number {
  const capped = Math.min(retryBaseMs * 2 ** (attempt - 1), 8_000);
  return Math.round(capped * (0.5 + Math.random() * 0.5));
}

/** Minimum gap between starting one job's network work and the next's — a
 *  politeness throttle so bounded concurrency doesn't translate into
 *  back-to-back bursts that trip a source's rate limiter or soft-ban.
 *  Test-overridable to 0 for synchronous, deterministic pumping. */
let requestSpacingMs = 300;

/** How long to hold ALL dispatch after a source answers with a rate-limit
 *  (HTTP 429 / "too many requests"), so we back off instead of digging the
 *  hole deeper. One shared cooldown — a 429 from any source means the
 *  network (or a shared proxy) wants us to slow down. Test-overridable so a
 *  cooldown test needn't wait the real 15s. */
let rateLimitCooldownMs = 15_000;

/** Earliest wall-clock time pump() may start the next job. Advanced by
 *  `requestSpacingMs` on each dispatch and jumped forward by a rate-limit
 *  cooldown. 0 (the default, and the test value) means "no wait", which
 *  keeps pump() fully synchronous. */
let nextDispatchAt = 0;

/** Which wait may re-run pump() when dispatch is held for spacing or a
 *  cooldown. Raising it calls off the one under way. */
let wake = 0;

/** A failure worth an automatic retry: a server-side 5xx, a 408 (request
 *  timeout) or 429 (rate-limited), or a connection-level error (timeout,
 *  DNS, reset, refused) that carries no HTTP status. NOT transient: a lapsed
 *  session (the user must re-verify), any other 4xx (the server won't change
 *  its mind), or a message we don't recognise — retrying those just burns
 *  requests and delays an error the user has to act on. Mirrors the error
 *  shapes the Rust fetch layer and host.ts produce ("HTTP <code> for …" and
 *  reqwest's connection strings). */
export function isTransientDownloadError(message: string): boolean {
  if (isSessionExpiredError(message)) return false;
  const m = message.toLowerCase();
  const http = m.match(/\bhttp (\d{3})\b/);
  if (http) {
    const code = Number(http[1]);
    if (code === 408 || code === 429) return true;
    return code >= 500 && code <= 599;
  }
  return /timed out|timeout|connection|connect error|dns error|error sending request|network error|reset by peer|broken pipe|temporarily unavailable/.test(
    m,
  );
}

/** A rate-limit signal specifically — triggers the shared dispatch cooldown
 *  on top of the ordinary retry. */
export function isRateLimitError(message: string): boolean {
  return /\bhttp 429\b|too many requests/i.test(message);
}

// ── worker pump ────────────────────────────────────────────────────────────

/** Set how many chapter downloads may run at once. Clamped to 1-5 and
 *  floored to an int. Pumps immediately so a bump takes effect without
 *  waiting for the next enqueue. No-op if unchanged. */
export function setDownloadConcurrency(n: number): void {
  // Guard against a non-finite value (e.g. NaN from a corrupt imported
  // setting): Math.floor(NaN) is NaN, which would make the pump's
  // `runningCount < concurrency` always false and stall every download.
  if (!Number.isFinite(n)) return;
  const next = Math.max(1, Math.min(5, Math.floor(n)));
  if (next === concurrency) return;
  concurrency = next;
  pump();
}

/** Toggle the wifi-only download gate. Turning it off pumps so any
 *  jobs that were held on a metered link resume right away. */
export function setWifiOnlyDownloads(on: boolean): void {
  wifiOnly = on;
  if (!on) pump();
}

function pump() {
  // Any synchronous progress here supersedes a pending timer; a fresh one is
  // re-armed below if we still need to wait.
  const mine = ++wake;
  while (runningCount < concurrency) {
    const job = state.jobs.find((j) => j.status === "queued");
    if (!job) return;
    // Hold on a metered link when wifi-only is on. Return (not
    // continue) so the while loop doesn't spin on the same queued job.
    if (meteredHold()) return;
    // Politeness throttle / rate-limit cooldown: if it isn't time to start
    // another job yet, come back exactly when it is. Return (not continue)
    // so the loop doesn't spin. With no spacing and no cooldown (the test
    // config) nextDispatchAt stays in the past and this never fires, so the
    // pump keeps its original synchronous behaviour.
    const now = Date.now();
    if (now < nextDispatchAt) {
      void sleep(nextDispatchAt - now).then(() => {
        if (mine === wake) pump();
      });
      return;
    }
    nextDispatchAt = now + requestSpacingMs;
    runningCount++;
    setStatus(job, "running", { progress: 0.02 });
    runJob(job)
      .catch(() => {
        // runJob already mapped its error to job.status. Swallow.
      })
      .finally(() => {
        runningCount--;
        pump();
      });
  }
}

async function runJob(job: DownloadJob): Promise<void> {
  // Atomic network jobs (one chapter, one cover) are safe to re-run whole on
  // a transient failure — writeChapterContent / saveNovelCover overwrite, so
  // a retry is idempotent. Conversions are excluded: they are long and
  // composite with their own resume (producedEntryIds), so a blanket restart
  // here would redo already-saved volumes; they stay single-shot + manual
  // Retry.
  const retriable = job.kind === "chapter" || job.kind === "library-add";
  let attempt = 1;
  for (;;) {
    try {
      if (cancelled.has(job.id)) {
        cancelled.delete(job.id);
        setStatus(job, "cancelled");
        return;
      }
      switch (job.kind) {
        case "chapter":
          await runChapterJob(job);
          break;
        case "conversion":
          await runConversionJob(job);
          break;
        case "library-add":
          await runLibraryAddJob(job);
          break;
        default: {
          // Unlike bumpResolved, an unhandled kind here must not fall
          // through to the "done" path below — that would report a job
          // that never ran as finished, which is trusted output. Throwing
          // is caught by this function's own try/catch and lands the job
          // as "error" instead. The `never` assignment is what makes a
          // future kind missing a case a compile error rather than a
          // silent fall-through: TypeScript only checks exhaustiveness at
          // an assignment target, not merely from an absent case in a
          // void-returning switch.
          const exhaustiveCheck: never = job;
          throw new Error(
            `runJob: unhandled job kind "${(exhaustiveCheck as DownloadJob).kind}"`,
          );
        }
      }
      if (cancelled.has(job.id)) {
        cancelled.delete(job.id);
        setStatus(job, "cancelled");
        return;
      }
      // A job got through, so the session is healthy again — let a later
      // lapse raise a fresh notification.
      resetSessionExpiredNotices();
      setStatus(job, "done", { progress: 1 });
      return;
    } catch (e) {
      if (e instanceof CancelledError) {
        cancelled.delete(job.id);
        setStatus(job, "cancelled");
        return;
      }
      const message = e instanceof Error ? e.message : String(e);
      // A lapsed browser session isn't a normal failure: nothing retries
      // its way out of it, the user has to complete the check. Tell them,
      // since downloads usually run with the app in the background.
      // (Not for a cover: they never asked for one.)
      if (isUserJob(job) && isSessionExpiredError(message)) {
        void notifySessionExpired(message);
      }
      // A rate-limit answer backs off ALL dispatch, not just this job —
      // retrying faster is exactly what a 429 is asking us not to do.
      if (isRateLimitError(message)) {
        nextDispatchAt = Math.max(
          nextDispatchAt,
          Date.now() + rateLimitCooldownMs,
        );
      }
      // Automatic retry for a transient blip. The job stays "running" (no
      // error surfaced) through the backoff so the row and the notification
      // keep reading as in-progress rather than flashing failed-then-busy.
      if (
        retriable &&
        !cancelled.has(job.id) &&
        attempt < MAX_DOWNLOAD_ATTEMPTS &&
        isTransientDownloadError(message)
      ) {
        attempt++;
        job.progress = 0.02;
        job.updatedAt = Date.now();
        emit();
        // Honour the dispatch gate on retries too. A 429 just pushed
        // nextDispatchAt out by the rate-limit cooldown; re-fetching the same
        // source before then would compound the very 429 this backoff exists
        // to defuse (and pump()'s gate only holds NEW jobs, not this in-worker
        // loop). Wait for whichever is longer — the job's own backoff or the
        // shared spacing/cooldown.
        await sleep(
          Math.max(retryBackoffMs(attempt - 1), nextDispatchAt - Date.now()),
        );
        if (cancelled.has(job.id)) {
          cancelled.delete(job.id);
          setStatus(job, "cancelled");
          return;
        }
        // Claim the next dispatch slot so other jobs stay spaced behind this
        // retry's fetch, exactly as a fresh dispatch through pump() would.
        nextDispatchAt = Date.now() + requestSpacingMs;
        continue;
      }
      // Terminal failure. `cancelled.delete` both clears the flag and tells
      // us whether the user had cancelled this job: if its fetch rejected
      // with a NON-CancelledError before the next cooperative poll could
      // throw one, honour the cancel (land it "cancelled", not a spurious
      // "error") — and either way the id can't dangle in the set for the
      // life of the process.
      if (cancelled.delete(job.id)) {
        setStatus(job, "cancelled");
        return;
      }
      setStatus(job, "error", { error: message });
      return;
    }
  }
}

async function runChapterJob(job: ChapterDownloadJob): Promise<void> {
  await downloadChapter(job.libraryEntryId, job.chapterId, (p) => {
    // Cooperatively poll for cancellation between phases. If the
    // user cancelled, abandon — the persisted side effects
    // already-written stay on disk (writes are mid-step), but
    // the snapshot's downloadedAt only flips after success, so
    // a cancelled chapter is consistently "not downloaded".
    if (cancelled.has(job.id)) {
      throw new CancelledError();
    }
    if (typeof p === "number") {
      job.progress = p;
      job.updatedAt = Date.now();
      emitProgress();
    }
  });
}

async function runConversionJob(job: ConversionJob): Promise<void> {
  // Dynamic import keeps the conversion module (which pulls in the
  // EPUB builder + a fair chunk of importer code) off the main
  // bundle's hot path. Queue users that only download chapters never
  // load it.
  const { runConversion } = await import("./storeConversion");
  await runConversion(
    job,
    () => cancelled.has(job.id),
    (p, phase) => {
      if (cancelled.has(job.id)) {
        throw new CancelledError();
      }
      if (typeof p === "number") {
        job.progress = p;
      }
      if (typeof phase === "string") {
        job.phase = phase;
      }
      job.updatedAt = Date.now();
      emitProgress();
    },
  );
}

async function runLibraryAddJob(job: LibraryAddJob): Promise<void> {
  // Dynamic import for the same reason runConversionJob uses one: library.ts
  // pulls in the EPUB pipeline, and the queue module is loaded at boot.
  const { saveNovelCover } = await import("./library");
  if (cancelled.has(job.id)) throw new CancelledError();
  // One network fetch with no sub-steps to report, so the bar just shows
  // motion rather than a fake breakdown.
  job.progress = 0.15;
  job.updatedAt = Date.now();
  emit();
  await saveNovelCover(job.libraryEntryId, job.coverUrl);
}

class CancelledError extends Error {
  constructor() {
    super("download cancelled");
    this.name = "CancelledError";
  }
}

// ── one-shot download (public) ─────────────────────────────────────────────

/**
 * Fetch one chapter's content + inline images, persist to disk, and
 * mark it downloaded in source.json. Throws on error.
 *
 * Image rewrite. Source extensions emit chapter lines as
 * `{type: "image", content: <ABSOLUTE_URL>}`. We download every
 * unique image URL, save it as `img-NNN.<ext>` inside the chapter's
 * directory, then rewrite the line's `content` to the bare basename.
 * The reader resolves basenames to asset:// URLs at render time via
 * `chapterImageSrc`. This keeps the persisted shape device-independent
 * (no absolute paths burned into JSON) and survives Tauri's per-OS
 * AppData differences.
 */
export async function downloadChapter(
  libraryEntryId: string,
  chapterId: number,
  onProgress?: (p: number) => void,
): Promise<void> {
  const snap = await readSnapshot(libraryEntryId);
  if (!snap) {
    throw new Error(
      "Library entry isn't a source-backed novel (no source.json on disk).",
    );
  }
  const chapter = findChapterInSnapshot(snap, chapterId);
  if (!chapter) {
    throw new Error(`Chapter ${chapterId} isn't in this novel's listing.`);
  }
  // A retry on the Downloads page can be the first thing to need them.
  await ensureExtensions();
  const source = getSource(snap.sourceId);
  if (!source) {
    throw new Error(
      `Source "${snap.sourceId}" isn't installed — can't download this chapter.`,
    );
  }
  onProgress?.(0.05);

  // Fetch the chapter body. Pass a SourceChapter shape; the host is
  // only consulted for the URL, but the type annotation needs the
  // empty lines + id.
  const stub: SourceChapter = {
    id: chapterId,
    title: chapter.title,
    url: chapter.url,
    lines: [],
  };
  const lines = await source.getChapterContent(stub);
  onProgress?.(0.35);

  // Collect unique image URLs in document order — we want stable
  // basenames so re-downloading doesn't shuffle indexes.
  const imageUrls: string[] = [];
  const seen = new Set<string>();
  for (const ln of lines) {
    if (ln.type !== "image") continue;
    if (seen.has(ln.content)) continue;
    seen.add(ln.content);
    imageUrls.push(ln.content);
  }

  const host = createHost(snap.sourceId);
  const imageFiles: ChapterImageFile[] = [];
  const urlToBasename = new Map<string, string>();
  try {
    for (let i = 0; i < imageUrls.length; i++) {
      const url = imageUrls[i];
      const idx = String(i + 1).padStart(3, "0");
      try {
        // Source-resolved images (e.g. extracted from a PDF) come back as
        // bytes; everything else is a real URL, which goes to disk without
        // passing through the page.
        const resolved = await source.resolveImage?.(url);
        const ext = resolved ? resolved.extension : extensionFromImageUrl(url);
        const basename = `img-${idx}.${ext}`;
        imageFiles.push(
          resolved
            ? { basename, bytes: resolved.bytes }
            : {
                basename,
                staged: await stageChapterImage(
                  libraryEntryId,
                  chapterId,
                  basename,
                  url,
                ),
              },
        );
        urlToBasename.set(url, basename);
      } catch (e) {
        host.log(
          "warn",
          `chapter ${chapterId}: image fetch failed (${url}): ${
            e instanceof Error ? e.message : String(e)
          }`,
        );
        // Skip this image — the line keeps its original URL so the
        // reader can still try to fetch it on display.
      }
      onProgress?.(0.35 + 0.55 * ((i + 1) / Math.max(1, imageUrls.length)));
    }

    // Rewrite image lines to local basenames where we have one.
    const rewritten: SourceLine[] = lines.map((ln) => {
      if (ln.type !== "image") return ln;
      const local = urlToBasename.get(ln.content);
      return local ? { type: "image", content: local } : ln;
    });

    // Last cooperative cancellation check before anything is persisted.
    //
    // The mechanism, because the line below does not look like one:
    // runChapterJob's onProgress throws CancelledError when the job has
    // been cancelled, so `onProgress?.(0.9)` IS the poll. It is not a
    // progress report that happens to sit here, and removing it as a
    // redundant tick reopens the race it closes.
    //
    // The poll right after writeChapterContent guards
    // markChapterDownloaded. This one is narrower: it stops
    // writeChapterContent itself from recreating content.json and the
    // image files once cancellation is already known, which would
    // otherwise leave orphaned files behind in a chapter directory a
    // concurrent delete just removed — files on disk with the flag
    // clear, which nothing would ever reclaim.
    //
    // Both polls are covered in downloadQueue.test.ts.
    onProgress?.(0.9);
    await writeChapterContent(libraryEntryId, chapterId, rewritten, imageFiles);
    onProgress?.(0.95);
    await markChapterDownloaded(libraryEntryId, chapterId);
    onProgress?.(1);
  } finally {
    // Whatever a failure or a cancel left behind.
    if (imageFiles.some((f) => "staged" in f))
      await discardStagedImages(libraryEntryId, chapterId);
  }
}

function findChapterInSnapshot(snapshot: SourceSnapshot, chapterId: number) {
  for (const v of snapshot.volumes) {
    for (const c of v.chapters) {
      if (c.id === chapterId) return c;
    }
  }
  return null;
}

/** Best-effort extension picker — mirrors the importer's logic. */
function extensionFromImageUrl(url: string): string {
  const lower = url.toLowerCase().split("?")[0].split("#")[0];
  if (lower.endsWith(".png")) return "png";
  if (lower.endsWith(".gif")) return "gif";
  if (lower.endsWith(".webp")) return "webp";
  if (lower.endsWith(".svg")) return "svg";
  if (lower.endsWith(".jpeg")) return "jpg";
  if (lower.endsWith(".jpg")) return "jpg";
  // Defaulting to .jpg is OK — the reader resolves images by manifest
  // path, not content sniffing, so the actual MIME of the bytes
  // doesn't have to match the extension for the picture to render.
  return "jpg";
}

// ── batch enqueue helpers ──────────────────────────────────────────────────

/** The parts of a novel's listing that queueing its chapters needs. */
interface ChapterListing {
  title: string;
  volumes: {
    chapters: { id: number; title: string; downloadedAt?: number }[];
  }[];
}

/** Queue the chapters of `novel` whose ids are in `wanted`, in reading
 *  order. Those on the device already, or in the queue already, are left as
 *  they are. The queue is searched once, not once per chapter as `enqueue`
 *  does: a whole novel can be thousands of chapters. Returns how many were
 *  added. */
export function enqueueChapters(
  novel: ChapterListing,
  wanted: ReadonlySet<number>,
  libraryEntryId: string,
): number {
  const active = activeChapterSet(libraryEntryId);
  const now = Date.now();
  const added: ChapterDownloadJob[] = [];
  for (const v of novel.volumes) {
    for (const c of v.chapters) {
      if (!wanted.has(c.id) || c.downloadedAt || active.has(c.id)) continue;
      added.push({
        id: genId(),
        kind: "chapter",
        libraryEntryId,
        chapterId: c.id,
        novelTitle: novel.title,
        chapterTitle: c.title,
        status: "queued",
        progress: 0,
        enqueuedAt: now,
        updatedAt: now,
      });
    }
  }
  if (added.length === 0) return 0;
  const ids = new Set(added.map((j) => j.chapterId));
  // An earlier finished, failed or interrupted job for a chapter gives way.
  state.jobs = state.jobs.filter(
    (j) =>
      j.kind !== "chapter" ||
      j.libraryEntryId !== libraryEntryId ||
      !ids.has(j.chapterId),
  );
  state.jobs.push(...added);
  emit();
  pump();
  return added.length;
}

// Auto-resume when the link changes back to Wi-Fi (or any non-metered
// state). Defensive: navigator.connection isn't universal, so guard
// with optional chaining + try/catch so a missing API can't throw at
// module init.
try {
  (navigator as any).connection?.addEventListener?.("change", () => pump());
} catch {
  // No connection API — nothing to listen on. Wifi-only jobs simply
  // won't auto-resume; a manual retry or setWifiOnlyDownloads(false)
  // still pumps.
}
