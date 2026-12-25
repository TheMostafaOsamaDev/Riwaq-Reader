// Adding books on the phone: what the import sheet shows, and the run
// behind it.
//
// The run lives here rather than in a component, so it carries on when the
// sheet is hidden and while a book is being read. Two files go at a time —
// one can be copying while another is parsed — and each book is on the shelf
// as soon as it is done, instead of all of them after the last. Nothing is
// asked on the way: a PDF or DOCX is added under its file name with its first
// page as the cover, and its row offers to change them.
//
// It holds the import lock (./importProgress) for as long as it runs, and
// feeds the same progress store as every other import, so the + button's
// ring and the Android notification need to know nothing about it.

import { useSyncExternalStore } from "react";
import { notifyLibraryChanged, showImportResult } from "./backgroundImport";
import type { BookFolder } from "./bookFolder";
import { filenameTitle, importName } from "./importName";
import {
  acquireImportLock,
  finishImport,
  reportAdded,
  setFiles,
  setMinimized,
  setOverall,
  startImport,
  subscribe as subscribeProgress,
} from "./importProgress";
import { fileFraction } from "./importReporter";
import {
  addBookToShelf,
  type BookIndexEntry,
  coverSrcFor,
  getEntry,
  type ImportReporter,
  type ImportRun,
  importFile,
  newImportRun,
  UNSUPPORTED_FILE,
} from "./library";

/** Files imported at once. The copy is disk and the parse is the page's one
 *  thread, so two overlap well; more would only queue for the same thread
 *  and hold more books in memory. */
const LANES = 2;

/** At most one re-read of the shelf in this long, however fast books land. */
const REFRESH_MS = 500;

export type RowStatus =
  | "waiting"
  | "copying"
  | "reading"
  | "added"
  | "reused"
  | "failed"
  | "stopped";

export interface ImportRow {
  readonly id: number;
  readonly path: string;
  /** The file's name until the book is in, then the book's title. */
  readonly title: string;
  readonly status: RowStatus;
  /** 0..1 */
  readonly progress: number;
  readonly entry?: BookIndexEntry;
  readonly cover?: string | null;
  readonly error?: string;
  /** False when trying the same file again cannot help. */
  readonly retryable?: boolean;
}

export type SheetView = "choose" | "folder" | "books";

export interface ImportSheetState {
  readonly open: boolean;
  readonly view: SheetView;
  readonly folder: BookFolder | null;
  readonly rows: readonly ImportRow[];
  readonly running: boolean;
}

const IDLE: ImportSheetState = {
  open: false,
  view: "choose",
  folder: null,
  rows: [],
  running: false,
};

let state = IDLE;
let nextId = 1;
/** The shelf these books go on, when adding was started from one. */
let shelfId: string | null = null;
const stops = new Map<number, AbortController>();
const listeners = new Set<() => void>();

function set(patch: Partial<ImportSheetState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function patchRow(id: number, patch: Partial<ImportRow>): void {
  set({ rows: state.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
}

const row = (id: number) => state.rows.find((r) => r.id === id);

export const getImportSheet = (): ImportSheetState => state;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useImportSheet(): ImportSheetState {
  return useSyncExternalStore(subscribe, getImportSheet, getImportSheet);
}

export const isSettled = (r: ImportRow): boolean =>
  r.status !== "waiting" && r.status !== "copying" && r.status !== "reading";

// ── opening and closing ───────────────────────────────────────────────────

/** The + button: what is being added, or else the choice of what to add. */
export function openImportSheet(toShelf: string | null = null): void {
  if (state.running) {
    set({ open: true, view: "books" });
    return;
  }
  shelfId = toShelf;
  set({ open: true, view: "choose", folder: null, rows: [] });
}

/** "Add more", from a finished list. */
export function chooseMore(): void {
  if (!state.running) set({ view: "choose", folder: null });
}

export function closeImportSheet(): void {
  set({ open: false });
}

export function showFolder(folder: BookFolder): void {
  set({ open: true, view: "folder", folder });
}

// ── the run ───────────────────────────────────────────────────────────────

export interface FileToImport {
  path: string;
  /** Its file name, when known. */
  name?: string;
}

export function addFiles(files: FileToImport[]): void {
  if (files.length === 0 || state.running) return;
  const rows = files.map(
    ({ path, name }): ImportRow => ({
      id: nextId++,
      path,
      title: filenameTitle(name ?? path),
      status: "waiting",
      progress: 0,
    }),
  );
  set({ open: true, view: "books", folder: null, rows });
  void nameRows(rows);
  void run();
}

/** Ask Android for the names its picker left out, so that no row waits
 *  nameless for its turn. */
async function nameRows(rows: ImportRow[]): Promise<void> {
  for (const { id, path, title } of rows) {
    if (title) continue;
    const name = await importName(path);
    if (name && !row(id)?.entry) patchRow(id, { title: name });
  }
}

export function stopRow(id: number): void {
  const r = row(id);
  if (!r || isSettled(r)) return;
  // A file being imported settles itself, once what it wrote is gone.
  const stop = stops.get(id);
  if (stop) stop.abort();
  else patchRow(id, { status: "stopped", progress: 0 });
}

export function retryRow(id: number): void {
  const r = row(id);
  if (!r || (r.status !== "failed" && r.status !== "stopped")) return;
  patchRow(id, { status: "waiting", progress: 0, error: undefined });
  void run();
}

function lock(): Promise<() => void> {
  const now = acquireImportLock();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const off = subscribeProgress(() => {
      const release = acquireImportLock();
      if (!release) return;
      off();
      resolve(release);
    });
  });
}

const nextWaiting = () => state.rows.find((r) => r.status === "waiting");

async function run(): Promise<void> {
  if (state.running) return;
  set({ running: true });
  const before = new Set(state.rows.filter(isSettled).map((r) => r.id));
  const release = await lock();
  try {
    // The label is never shown: a tap on the ring opens the sheet instead of
    // the stepper that would print it.
    startImport([{ id: "phone-import", label: "" }]);
    setMinimized(true);
    report();
    const shared = await newImportRun();
    // Again until nothing waits: a row can be retried as the lanes run dry.
    while (nextWaiting()) {
      await Promise.all(Array.from({ length: LANES }, () => lane(shared)));
    }
  } catch (e) {
    // The library itself could not be read; no file can be imported.
    const error = message(e);
    set({
      rows: state.rows.map((r) =>
        isSettled(r) ? r : { ...r, status: "failed", error, retryable: true },
      ),
    });
  } finally {
    finishImport("");
    release();
    set({ running: false });
    refreshShelf.now();
    const done = state.rows.filter((r) => !before.has(r.id));
    reportAdded(done.filter((r) => r.status === "added").length);
    // Nobody is looking at the list: say how it went.
    if (!state.open && done.some((r) => r.status !== "stopped")) tell(done);
  }
}

async function lane(shared: ImportRun): Promise<void> {
  for (let r = nextWaiting(); r; r = nextWaiting()) {
    await importRow(r, shared);
  }
}

async function importRow(r: ImportRow, shared: ImportRun): Promise<void> {
  const { id, path } = r;
  const stop = new AbortController();
  stops.set(id, stop);
  patchRow(id, { status: "copying" });
  try {
    const file = await importFile(path, shared, {
      report: rowReporter(id),
      name: r.title || undefined,
      signal: stop.signal,
      commitDrafts: true,
    });
    if (file.kind === "draft") throw new Error("a draft was not committed");
    const { entry } = file;
    if (shelfId) await addBookToShelf(entry.id, shelfId);
    patchRow(id, {
      status: file.kind,
      progress: 1,
      entry,
      title: entry.title,
      cover: await coverSrcFor(entry),
    });
    refreshShelf.soon();
  } catch (e) {
    const error = message(e);
    if (stop.signal.aborted) {
      patchRow(id, { status: "stopped", progress: 0 });
    } else {
      // eslint-disable-next-line no-console
      console.warn("[importSheet] import failed:", path, error);
      patchRow(id, {
        status: "failed",
        progress: 0,
        error,
        retryable: error !== UNSUPPORTED_FILE,
      });
    }
  } finally {
    stops.delete(id);
    report();
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One file's progress, onto its row. It only ever goes up. */
function rowReporter(id: number): ImportReporter {
  const at = (status: "copying" | "reading", progress: number) => {
    const r = row(id);
    if (!r || isSettled(r) || progress < r.progress) return;
    patchRow(id, { status, progress });
    report();
  };
  return {
    file() {},
    phase: (p) => at(p === "copy" ? "copying" : "reading", fileFraction(p, 0)),
    parseProgress: (ratio) => at("reading", fileFraction("parse", ratio)),
    progress: ({ phase, ratio }) =>
      phase === "extract"
        ? at("reading", fileFraction("write", ratio))
        : at("copying", fileFraction("copy", ratio)),
  };
}

/** The whole run's progress, for the ring and the notification. */
function report(): void {
  const { rows } = state;
  if (rows.length === 0) return;
  const settled = rows.filter(isSettled).length;
  setFiles(Math.min(settled + 1, rows.length), rows.length);
  setOverall(
    rows.reduce((sum, r) => sum + (isSettled(r) ? 1 : r.progress), 0) /
      rows.length,
  );
}

function tell(rows: ImportRow[]): void {
  const books = (status: RowStatus) =>
    rows.flatMap((r) =>
      r.status === status && r.entry
        ? [{ id: r.entry.id, title: r.entry.title }]
        : [],
    );
  showImportResult({
    added: books("added"),
    reused: books("reused"),
    failed: rows
      .filter((r) => r.status === "failed")
      .map((r) => ({
        name: r.title,
        message: r.error ?? "",
        path: r.path,
        retryable: r.retryable ?? true,
      })),
    opened: null,
  });
}

/** The first book shows at once; the rest at most every REFRESH_MS. */
const refreshShelf = (() => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let again = false;
  const now = () => {
    clearTimeout(timer);
    again = false;
    notifyLibraryChanged();
    timer = setTimeout(() => {
      timer = undefined;
      if (again) now();
    }, REFRESH_MS);
  };
  const soon = () => {
    if (timer) again = true;
    else now();
  };
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    again = false;
  };
  return { now, soon, cancel };
})();

/** A book was edited or removed, perhaps from its row: show it as it is now,
 *  and drop the row of one that is gone. */
export async function bookChanged(bookId: string): Promise<void> {
  if (!state.rows.some((r) => r.entry?.id === bookId)) return;
  const entry = await getEntry(bookId);
  if (!entry) {
    set({ rows: state.rows.filter((r) => r.entry?.id !== bookId) });
    return;
  }
  const cover = await coverSrcFor(entry);
  set({
    rows: state.rows.map((r) =>
      r.entry?.id === bookId ? { ...r, entry, title: entry.title, cover } : r,
    ),
  });
}

/** Test-only: forget everything between cases. */
export function __resetImportSheetForTests(): void {
  state = IDLE;
  shelfId = null;
  stops.clear();
  listeners.clear();
  refreshShelf.cancel();
}
