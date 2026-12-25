// Module-scoped store for the doc-import progress UI.
//
// The import runs in `pickAndImportDocx()` and reports progress here. The
// modal+dock components subscribe via useSyncExternalStore. The store
// outlives the modal so the user can dismiss the modal ("continue in
// background") without aborting the import — the dock keeps reflecting
// state until the run finishes or errors out.

import { useSyncExternalStore } from "react";

export type StepStatus = "pending" | "active" | "done" | "error";

export interface Step {
  id: string;
  label: string;
  status: StepStatus;
}

export interface ProgressState {
  /** True between startImport() and dismiss(). */
  active: boolean;
  /** True when the user clicked "continue in background" — modal hides,
   *  dock shows. */
  minimized: boolean;
  steps: Step[];
  /** 0..1, derived from done-step count + active-step partial. */
  overall: number;
  error: string | null;
  /** Set on success — used by the dock to show a "view" affordance after
   *  import finishes. */
  resultBookId: string | null;
  /** Bumps when the run finishes (success or error) so the dock can flash
   *  the completion state briefly before auto-hiding. */
  finishedAt: number | null;
  /** Which file the run is on, from 1, and of how many. Null until the run
   *  has files to count. */
  files: { at: number; of: number } | null;
}

const initial: ProgressState = {
  active: false,
  minimized: false,
  steps: [],
  overall: 0,
  error: null,
  resultBookId: null,
  finishedAt: null,
  files: null,
};

let state: ProgressState = initial;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(patch: Partial<ProgressState>) {
  state = { ...state, ...patch };
  emit();
}

function recomputeOverall(steps: Step[]): number {
  if (steps.length === 0) return 0;
  let done = 0;
  let active = 0;
  for (const s of steps) {
    if (s.status === "done") done++;
    else if (s.status === "active") active++;
  }
  // Active counts as half-done so the bar advances during long steps.
  return Math.min(1, (done + active * 0.5) / steps.length);
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState(): ProgressState {
  return state;
}

/** True while an import is actively in progress (started, not yet
 *  finished or errored). Used by the background-task coordinator and
 *  the notifier so imports keep the service alive and show progress. */
export function isImportActive(s: ProgressState): boolean {
  return s.active && s.finishedAt === null && s.error === null;
}

// ── the import lock ───────────────────────────────────────────────────────
//
// This store is a singleton: two runs writing it at once would show one run's
// steps with the other's percentage, on the FAB, the stepper and the Android
// notification alike. So one run at a time, and this is where that is decided.
//
// Busy means held OR a run is active in the store. The second half is what
// lets the Sources importer take part without holding anything: its own
// guard checks `isImportBusy()` and then calls `startImport` with no await in
// between, and from then on its active run keeps everyone else out. The
// library's imports and the background importer hold the lock explicitly,
// because each has a stretch where the store is still idle but the run has
// already begun (a file dialog open, a file being identified).

let lockHolder: object | null = null;

/** True when a new import run must not start. */
export function isImportBusy(): boolean {
  return lockHolder !== null || isImportActive(state);
}

/** Take the import lock. Returns its release, or null when busy. Releasing
 *  twice, or after someone else took it, is a no-op. Waiters subscribe to
 *  the store: a release emits, like every other state change. */
export function acquireImportLock(): (() => void) | null {
  if (isImportBusy()) return null;
  const token = {};
  lockHolder = token;
  return () => {
    if (lockHolder !== token) return;
    lockHolder = null;
    emit();
  };
}

export function useImportProgress(): ProgressState {
  return useSyncExternalStore(subscribe, getState, getState);
}

// ── actions ───────────────────────────────────────────────────────────────

export function startImport(steps: { id: string; label: string }[]): void {
  const expanded: Step[] = steps.map((s) => ({ ...s, status: "pending" }));
  state = {
    active: true,
    minimized: false,
    steps: expanded,
    overall: 0,
    error: null,
    resultBookId: null,
    finishedAt: null,
    files: null,
  };
  emit();
}

export function beginStep(id: string): void {
  const steps = state.steps.map((s) => {
    if (s.id === id) return { ...s, status: "active" as const };
    // Anything still "active" when we move on gets implicitly marked done —
    // covers the case where a stage forgot to call completeStep before
    // beginning the next one.
    if (s.status === "active") return { ...s, status: "done" as const };
    return s;
  });
  set({ steps, overall: recomputeOverall(steps) });
}

export function completeStep(id: string): void {
  const steps = state.steps.map((s) =>
    s.id === id ? { ...s, status: "done" as const } : s,
  );
  set({ steps, overall: recomputeOverall(steps) });
}

/**
 * Mutate a step's label without changing its status. Used by long-running
 * steps that fan out into many sub-units (e.g. the Sources importer
 * fetching N chapters) so the stepper can show "Chapter 47 of 213" live
 * without us inflating the step count and over-counting "active * 0.5"
 * in `recomputeOverall`.
 */
export function setStepLabel(id: string, label: string): void {
  const steps = state.steps.map((s) => (s.id === id ? { ...s, label } : s));
  set({ steps });
}

export function failStep(id: string, message: string): void {
  const steps = state.steps.map((s) =>
    s.id === id ? { ...s, status: "error" as const } : s,
  );
  set({
    steps,
    overall: recomputeOverall(steps),
    error: message,
    finishedAt: Date.now(),
  });
}

export function finishImport(resultBookId: string): void {
  // Mark every remaining step done so the bar lands at 100% even if a
  // stage forgot to call completeStep.
  const steps = state.steps.map((s) =>
    s.status === "pending" || s.status === "active"
      ? { ...s, status: "done" as const }
      : s,
  );
  set({
    steps,
    overall: 1,
    resultBookId,
    finishedAt: Date.now(),
  });
}

/**
 * Push an explicit 0..1 overall, for imports that report a continuous ratio
 * rather than discrete steps. Device file imports know exactly how many bytes
 * they've copied, so deriving progress from step *count* (which is what
 * `recomputeOverall` does) would throw that away and stall the bar at 50%
 * for the whole copy.
 */
export function setOverall(ratio: number): void {
  set({ overall: Math.min(1, Math.max(0, ratio)) });
}

export function setFiles(at: number, of: number): void {
  set({ files: { at, of } });
}

// How many books the last import added. Apart from the run above, which is
// over before the reader has confirmed a PDF's title: whoever knows the real
// count says it, once it is true.
let added = { seq: 0, count: 0 };

export function reportAdded(count: number): void {
  if (count <= 0) return;
  added = { seq: added.seq + 1, count };
  emit();
}

const getAdded = () => added;
export function useAdded(): { seq: number; count: number } {
  return useSyncExternalStore(subscribe, getAdded, getAdded);
}

export function setMinimized(minimized: boolean): void {
  set({ minimized });
}

/** Reset to idle. Used after the user dismisses a finished/errored run, or
 *  to clear stale state before starting a new import. */
export function dismiss(): void {
  state = initial;
  emit();
}

/** Test-only: drop the lock, whoever holds it. A test that ends with a run
 *  still pending would otherwise hold it into the next one. */
export function __resetImportLockForTests(): void {
  lockHolder = null;
}
