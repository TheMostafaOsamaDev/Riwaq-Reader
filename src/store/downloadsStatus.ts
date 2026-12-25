// What the sidebar's Downloads row says: nothing, starting, how many are in,
// done, or that some need another try.
//
// Module-scoped because the sidebar unmounts whenever a book is open, and the
// count has to carry on. The ring's percentage is not here: it comes from
// downloadProgress.ts, so it always agrees with the system notification. That
// reading also counts a running import, which would make "3 of 28" wrong.

import { useSyncExternalStore } from "react";
import {
  getResolvedCounters,
  getState as getQueue,
  isActive,
  isUserJob,
  subscribe as subscribeQueue,
} from "./downloadQueue";

export type DownloadsStatus =
  | { kind: "idle" }
  | { kind: "active"; resolved: number; total: number }
  | { kind: "done" }
  /** Stays until the reader retries or clears them. `stopped` were cut off
   *  when the app closed; `failed` tried and could not. */
  | { kind: "attention"; failed: number; stopped: number };

/** How long "Done" stays up. */
export const DONE_MS = 3200;

const IDLE: DownloadsStatus = { kind: "idle" };
let status: DownloadsStatus = IDLE;
/** Counters as the current run of downloads began; null between runs. */
let base: { ok: number; bad: number } | null = null;
let doneTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** Cancelled jobs are left out: the reader took them off the list. */
function tally() {
  const c = getResolvedCounters();
  return { ok: c.chDone + c.cvDone, bad: c.chFailed + c.cvFailed };
}

function set(next: DownloadsStatus) {
  if (JSON.stringify(next) === JSON.stringify(status)) return;
  status = next;
  for (const l of listeners) l();
}

function update() {
  let active = 0;
  let failed = 0;
  let stopped = 0;
  for (const j of getQueue().jobs) {
    if (!isUserJob(j)) continue;
    if (isActive(j)) active++;
    else if (j.status === "error") failed++;
    else if (j.status === "interrupted") stopped++;
  }
  const now = tally();
  if (active > 0) {
    clearTimeout(doneTimer);
    doneTimer = undefined;
    base ??= now;
    // Retrying takes a failure back out of the counters.
    const resolved = Math.max(0, now.ok + now.bad - base.ok - base.bad);
    set({ kind: "active", resolved, total: active + resolved });
    return;
  }
  const finished = base !== null && now.ok > base.ok;
  base = null;
  if (failed + stopped > 0) {
    clearTimeout(doneTimer);
    doneTimer = undefined;
    set({ kind: "attention", failed, stopped });
  } else if (finished) {
    set({ kind: "done" });
    doneTimer = setTimeout(() => {
      doneTimer = undefined;
      set(IDLE);
    }, DONE_MS);
  } else if (doneTimer === undefined) set(IDLE);
}

subscribeQueue(update);
update();

export const getDownloadsStatus = (): DownloadsStatus => status;

export function useDownloadsStatus(): DownloadsStatus {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getDownloadsStatus);
}
