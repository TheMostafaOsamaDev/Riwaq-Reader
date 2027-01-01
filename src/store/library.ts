// Local library — persists books + per-book reading state under
// Tauri's app-data dir. Each book ships as up to four files:
//
//   books/<id>/book.json   the parsed EpubBook (chapters + metadata)
//   books/<id>/book.epub   the original zip, kept so covers can be re-scanned
//                          without asking the user to re-pick the file
//   books/<id>/state.json  per-book reading state (chapter index, timestamps)
//   books/<id>/cover.<ext> the extracted cover image (when one exists)
//
// A single library.json indexes the set so the Library view can render a
// list without opening every book.json. This also lets us cheaply show
// `lastReadAt`, `progress`, etc. without reloading chapters.

import { ZOOM_MAX, ZOOM_MIN } from "../reader/fixed/fixedZoom";
import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  stat,
} from "@tauri-apps/plugin-fs";
import { open } from "@tauri-apps/plugin-dialog";
import { appDataDir, join } from "@tauri-apps/api/path";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { FixedImportDraft } from "./fixedImportStage";
import { draftDefaultCover } from "./draftDefaults";
import {
  type BookFolder,
  hasFolderBridge,
  pickFolderNatively,
} from "./bookFolder";
import { importName } from "./importName";
import type { HighlightColor } from "../styles/tokens";
import {
  type ReaderThemeSelection,
  sanitizeReaderTheme,
} from "../styles/readerThemes";
import type { BookFormat } from "./bookFormat";
import { parseEpubFromSource, readEpubCover } from "../epub/parser";
import { openNativeZip } from "../epub/zipSource";
import { writeImageManifest } from "./epubImages";
import { readKept, writeKept } from "../lib/keptFile";
import { writeText } from "../lib/writeText";
import { BOOKS, bookDir, INDEX, ROOT, STAGING } from "./paths";
import { migrateLegacyRoot } from "./legacyRoot";
// Re-exported because callers across the app import `bookDir` from here.
export { bookDir };
import {
  deleteStaged,
  newStagingToken,
  onStageProgress,
  renameStaged,
  stageImportFile,
  cancelStage,
  writeBytes,
  writeBytesChunked,
  type StageProgress,
} from "./nativeStaging";
import type { EpubBook } from "../epub/types";
import { withIndexLock } from "./indexLock";
import {
  type Bookmark,
  bridgeDocxBookmarks,
  parseBookmarks,
} from "../reader/bookmarks";
import { recolorHighlight } from "../reader/recolorHighlight";
import { bookProgress } from "../reader/bookProgress";
import { clamp01 } from "../components/readerProgress";
import { writeCoverThumb } from "./coverThumb";
import type { TocEntry } from "../types/reader";
import { makeTr, type Locale } from "../i18n";
import { findByHash, requiredFilesFor } from "./dedupe";
import type { SourceNovel } from "../sources/types";

/** Best-effort current UI locale. This module runs outside the component
 *  tree (plain store functions, no React context available), so it reads
 *  `document.documentElement.lang` instead of `useI18n()` — App.tsx keeps
 *  that attribute in sync with the user's UI-language preference. Same
 *  pattern as `currentUiLocale()` in kolnovel-theme.ts / cenele.ts /
 *  downloadNotifier.ts. */
function currentUiLocale(): Locale {
  if (
    typeof document !== "undefined" &&
    document.documentElement.lang === "ar"
  ) {
    return "ar";
  }
  return "en";
}

const BASE = BaseDirectory.AppData;
// Storage layout lives in ./paths so nothing has to re-type the root folder
// name. STAGING is kept out of books/ so a cancelled PDF/DOCX import never
// leaves a half-built book directory behind.

export type BookStatus = "reading" | "finished" | "wishlist";

export interface BookIndexEntry {
  id: string;
  title: string;
  author: string;
  language: string;
  chapterCount: number;
  addedAt: number;
  lastReadAt?: number;
  /** 0..1, derived from currentChapter / chapterCount. */
  progress: number;
  /** Filename of the cover under `books/<id>/`, when the EPUB shipped one. */
  coverFile?: string;
  /** Grid-sized WebP derived from `coverFile` at save time. Every surface in
   *  the app renders this; the original is kept but never loaded. Absent for
   *  books imported before thumbnails, until the backfill catches them. */
  thumbFile?: string;
  /**
   * Timestamp set whenever the cover file is rewritten — appended to the
   * asset URL so the webview's cache doesn't hide the new image.
   */
  coverBust?: number;
  /** Free-form description shown in the library's edit dialog. */
  description?: string;
  /** User-managed reading status. Drives the top-tabs filter and is set
      via the right-click menu on a shelf card. Undefined for older books
      that predate this field. */
  status?: BookStatus;
  /** When the book was marked finished. Counts it toward that year's goal on
   *  the Profile page. Absent on books finished before this was recorded. */
  finishedAt?: number;
  /** When the book was added to the favorites; absent when it is not one. */
  favoriteAt?: number;
  /** Ids of the shelves this book is on (see store/shelves.ts). Absent on
   *  older entries → treated as []. A book can be on multiple shelves. */
  shelfIds?: string[];
  /** Lowercase hex SHA-256 of the file this book was imported from. Absent
   *  on books imported before dedup existed, and on books that never came
   *  from a file at all (source bookmarks). Lets a repeat "Open with" of
   *  the same file reuse this entry — reading position and highlights
   *  intact — instead of adding a second copy. Not backfilled. */
  sourceHash?: string;
  /** What kind of library entry this is. Older entries (and any EPUB
   *  import) don't carry the field — they're treated as "epub" by callers.
   *  "source" entries are lightweight bookmarks: no book.json, no book.epub
   *  on disk; the chapter list and content live on the source website and are
   *  fetched on demand. "pdf" / "docx" are fixed-layout books read as rendered
   *  pages — page-based progress/resume, not chapters. */
  kind?: "epub" | "source" | "pdf" | "docx";
  /** Total fixed pages. Present only on kind "pdf" | "docx"; drives page-based
   *  progress and the page counter. */
  pageCount?: number;
  /** Source extension id (e.g. "kolnovel"). Present only on
   *  kind === "source" entries. */
  sourceId?: string;
  /** Novel index page URL — the canonical handle this source uses to
   *  identify the novel. Present only on kind === "source" entries. */
  novelUrl?: string;
}

export interface BookState {
  bookId: string;
  currentChapter: number;
  /** Index of the topmost-visible paragraph within currentChapter. Lets the
      reader resume from the same scroll position, not just the chapter. */
  paragraphIndex: number;
  /** 0..1 — how far the viewport top sits INTO the topmost-visible paragraph,
      so resume lands at the exact scroll position, not just the paragraph top.
      Absent on older saves and on paginated captures → treated as 0. */
  paragraphOffset?: number;
  /** Fixed-page (PDF/DOCX) resume: current page (0-based). Absent on reflow. */
  currentPage?: number;
  /** 0..1 scroll offset within `currentPage` (scroll flow only). */
  pageOffset?: number;
  /** DOCX only — a reflow-stable content anchor (nearest block id + intra-block
      fraction) so resume survives re-pagination when the page box changes. */
  fixedAnchor?: { blockId: string; frac: number };
  /** DOCX only — how this book is rendered. Absent means "pages", so every
      DOCX imported before reading modes existed keeps its behaviour with no
      migration pass. A user preference about reading, which is why it lives
      in state rather than in book.json's document description. */
  readingMode?: "pages" | "flow";
  /** Fixed-page (PDF/DOCX) only — the zoom the reader last read this book at,
      as the multiplier on the fit scale. Absent means 1. Per book, because
      one PDF wants 125% and the next is fine at 100%. */
  fixedZoom?: number;
  /** This book's reader theme — category + concrete theme id (see
      styles/readerThemes). Per book, and independent of the app's global
      appearance (`Tweaks.theme`): changing one never touches the other, and
      two books keep different reader themes. Absent on a book that has never
      had one chosen; the reader seeds it from the app appearance on first
      open (see defaultReaderThemeFor). */
  readerTheme?: ReaderThemeSelection;
  /** Mutable over time — drives the Highlights panel. Empty on a freshly
      imported book. */
  highlights: Highlight[];
  /** One per chapter (per page in a PDF); see reader/bookmarks.ts. */
  bookmarks?: Bookmark[];
}

/** Fixed-layout (DOCX) highlight anchor: a stable block id + intra-block char
 *  range. Block ids are assigned once at parse (before pagination), so the
 *  anchor survives re-pagination when the page box changes. */
export interface DocxHighlightAnchor {
  fmt: "docx";
  blockId: string;
  /** Inclusive char offset within the block's text content. */
  charStart: number;
  /** Exclusive char offset. */
  charEnd: number;
}

/** A rectangle expressed as fractions (0..1) of the page box, so it survives
 *  zoom/fit changes — multiply by the current display size to draw it. */
export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Fixed-layout (PDF) highlight anchor: a page plus the page-normalized
 *  rectangles covering the selected text (PDF pages don't reflow, so the page
 *  index is stable and rects only need scaling). */
export interface PdfHighlightAnchor {
  fmt: "pdf";
  page: number;
  rects: NormRect[];
}

export interface Highlight {
  id: string;
  chapter: number;
  /** The chapter's name when it was made, for lists outside the book.
   *  Absent on older highlights, and in a PDF. */
  chapterTitle?: string;
  /** Paragraph index within the chapter — matches the `data-p-index` we
      render on each paragraph element so highlights can be re-anchored
      when the same chapter is re-rendered, and so the sidebar can jump
      back to the exact spot. */
  paragraphIndex: number;
  /** Inclusive char offset of the first highlighted character within the
      paragraph's plain text. */
  charStart: number;
  /** Exclusive char offset — the first character after the highlight. */
  charEnd: number;
  text: string;
  note?: string;
  /** One of the palette's keys. Kept as the shared type rather than a
   *  second copy of the union, so adding a hue cannot leave the store
   *  and the picker disagreeing. */
  color: HighlightColor;
  ts: number;
  /** Fixed-layout anchor. Present ONLY on PDF/DOCX highlights — when set, the
   *  reflow fields above (chapter/paragraphIndex/charStart/charEnd) are unused
   *  (0) and this drives jump + render instead. Absent on every EPUB
   *  highlight, so the reflow pipeline is unaffected. */
  fixed?: DocxHighlightAnchor | PdfHighlightAnchor;
  /** When a selection spans multiple paragraphs, every highlight created
   *  from that one user gesture shares the same groupId. Tap-to-delete
   *  on any member deletes the whole group so the user sees a single
   *  logical highlight (even though storage is per-paragraph). Absent
   *  on single-paragraph highlights and on legacy saves that pre-date
   *  this field. */
  groupId?: string;
}

interface LibraryFile {
  version: 1;
  books: BookIndexEntry[];
}

// ── low-level fs helpers ──────────────────────────────────────────────────

let rootReady: Promise<void> | null = null;

/** Make sure the library's folders exist. Checked once per session: every
 *  read and write of the index comes through here, and three round trips
 *  each time was most of the wait when opening a book on a phone. A failed
 *  check is forgotten, so the next call tries again. */
export function ensureRoot(): Promise<void> {
  rootReady ??= (async () => {
    await migrateLegacyRoot();
    for (const dir of [ROOT, BOOKS, STAGING]) {
      if (!(await exists(dir, { baseDir: BASE }))) {
        await mkdir(dir, { baseDir: BASE, recursive: true });
      }
    }
  })().catch((e) => {
    rootReady = null;
    throw e;
  });
  return rootReady;
}

async function readIndex(): Promise<LibraryFile> {
  await ensureRoot();
  const books = await readKept(INDEX, (raw) => {
    const list = (raw as LibraryFile | null)?.books;
    return Array.isArray(list) ? list : null;
  });
  return { version: 1, books: books ?? [] };
}

async function writeIndex(idx: LibraryFile) {
  await ensureRoot();
  await writeKept(INDEX, idx);
}

async function readBookJson(id: string): Promise<EpubBook> {
  const raw = await readTextFile(`${bookDir(id)}/book.json`, { baseDir: BASE });
  return JSON.parse(raw);
}

/**
 * Read a book's saved state.
 *
 * Every field is rebuilt and validated rather than trusting the parsed JSON,
 * because state on disk can be older than this code. The cost of that choice:
 * **a field added to `BookState` is silently dropped on read until it is also
 * added here.** `readingMode` shipped that way — written on every switch,
 * discarded on every read, so the reading-mode toggle appeared to do nothing
 * at all. If you add a field to `BookState`, add it here too.
 */
async function readState(id: string): Promise<BookState> {
  const parsed = await readKept<any>(`${bookDir(id)}/state.json`, (raw) =>
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null,
  );
  if (!parsed) {
    return {
      bookId: id,
      currentChapter: 0,
      paragraphIndex: 0,
      paragraphOffset: 0,
      highlights: [],
    };
  }
  return {
    bookId: id,
    currentChapter:
      typeof parsed.currentChapter === "number" ? parsed.currentChapter : 0,
    paragraphIndex:
      typeof parsed.paragraphIndex === "number" ? parsed.paragraphIndex : 0,
    paragraphOffset:
      typeof parsed.paragraphOffset === "number" ? parsed.paragraphOffset : 0,
    currentPage:
      typeof parsed.currentPage === "number" ? parsed.currentPage : undefined,
    pageOffset:
      typeof parsed.pageOffset === "number" ? parsed.pageOffset : undefined,
    fixedAnchor:
      parsed.fixedAnchor && typeof parsed.fixedAnchor.blockId === "string"
        ? {
            blockId: parsed.fixedAnchor.blockId,
            frac: Number(parsed.fixedAnchor.frac) || 0,
          }
        : undefined,
    // Validated rather than copied: anything else on disk (an older
    // format, a hand-edited file) reads as "no preference", which is the
    // pages default.
    readingMode:
      parsed.readingMode === "flow" || parsed.readingMode === "pages"
        ? parsed.readingMode
        : undefined,
    // Validated like the rest: a number in the range the zoom control can
    // produce, or nothing.
    fixedZoom:
      typeof parsed.fixedZoom === "number" &&
      parsed.fixedZoom >= ZOOM_MIN &&
      parsed.fixedZoom <= ZOOM_MAX
        ? parsed.fixedZoom
        : undefined,
    // Only a valid {category, theme} survives; anything else (older save,
    // hand edit, a theme removed in a later build) reads as "no preference"
    // so the reader seeds it from the app appearance on open. Absent stays
    // absent — sanitizeReaderTheme would otherwise invent a default and make
    // every pre-feature book look like it had explicitly chosen one.
    readerTheme:
      parsed.readerTheme && typeof parsed.readerTheme === "object"
        ? sanitizeReaderTheme(parsed.readerTheme)
        : undefined,
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    bookmarks: parseBookmarks(parsed.bookmarks),
  };
}

/**
 * Serialises every read-modify-write of one book's `state.json`.
 *
 * Each writer reads the whole file, changes one field and writes the whole
 * file back, so two that overlap lose whichever landed first. That is not
 * hypothetical: a selection across several paragraphs (or PDF pages) saves one
 * highlight per part, all at once, and only the last part survived a reopen;
 * and the debounced position save that follows every scroll could land between
 * a highlight's read and its write and put the old list back. Chained per book,
 * so two books never wait on each other.
 */
const stateLocks = new Map<string, Promise<unknown>>();
function withStateLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = stateLocks.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  stateLocks.set(id, tail);
  void tail.then(() => {
    if (stateLocks.get(id) === tail) stateLocks.delete(id);
  });
  return run;
}

async function writeState(state: BookState) {
  await writeKept(`${bookDir(state.bookId)}/state.json`, state);
}

// ── public API ────────────────────────────────────────────────────────────

export async function listBooks(): Promise<BookIndexEntry[]> {
  const idx = await readIndex();
  const sorted = idx.books.slice().sort((a, b) => {
    const aTs = a.lastReadAt ?? a.addedAt;
    const bTs = b.lastReadAt ?? b.addedAt;
    return bTs - aTs;
  });

  // Kick off a background backfill pass — anything missing a cover that has
  // its EPUB bytes on disk will get re-scanned and the next listBooks() call
  // will return it populated. We intentionally don't await this; the current
  // list returns immediately.
  void backfillMissingCovers(sorted);

  return sorted;
}

export async function loadBook(
  id: string,
): Promise<{ book: EpubBook; state: BookState }> {
  const [book, state] = await Promise.all([readBookJson(id), readState(id)]);
  return { book, state };
}

/** Result of a pick: EPUBs import immediately (they ship their own cover);
 *  PDF/DOCX come back as drafts the caller shows the import dialog for. */
export interface StagedPick {
  autoImported: BookIndexEntry[];
  drafts: FixedImportDraft[];
  /** `name` is the display name when it was resolved before the failure,
   *  else the path's last segment (on Android often a bare provider row id).
   *  `retryable` is false when trying the same file again cannot help — it
   *  is not a book — and is decided here, where the failure is known, rather
   *  than by whoever later displays it. */
  errors: {
    path: string;
    name: string;
    message: string;
    retryable: boolean;
  }[];
  /** True only for folder picks that found no importable files. */
  empty?: boolean;
  /** Books already in the library that the picked files turned out to be
   *  copies of. Nothing was imported for these; the caller opens them as-is. */
  reused?: BookIndexEntry[];
  /** Ids of entries dropped from the index because their files were gone (see
   *  the hash-match branch in `stagePaths`). The library view has to re-read
   *  on these: a run that pruned and then failed to import reports nothing
   *  else, and the dead book's card would stay on screen. */
  pruned?: string[];
}

/** Progress sink for an import run. Supplied by the caller (the library
 *  view) so the same pipeline can drive the desktop button spinner and the
 *  Android notification without knowing about either. */
export interface ImportReporter {
  /** Starting on file `index` of `total`. */
  file(index: number, total: number, name: string): void;
  /** Coarse stage change: copying bytes, parsing, or writing the book out. */
  phase(phase: "copy" | "parse" | "write"): void;
  /** Fine-grained progress within the current phase. */
  progress(p: StageProgress): void;
  /** Fine-grained progress *within* the parse phase. Separate from
   *  `progress`, which carries Rust's `StageProgress` — whose phases are
   *  copy and extract, neither of which parsing has a counterpart in. */
  parseProgress(ratio: number): void;
}

/** Thrown when a picked file's bytes aren't any format we can read.
 *  Localized at the display site via `errorLabel` (see i18n/statusLabels.ts). */
export const UNSUPPORTED_FILE = "Unsupported file — not an EPUB, PDF or DOCX.";

/** Resolve a staged file's format to the fixed-layout kind we should stage
 *  for the import dialog, or null when it's an EPUB (imported directly).
 *
 *  The format comes from the bytes, sniffed natively while the file was being
 *  copied: Android's picker returns a Storage Access Framework URI with no
 *  extension, so the path alone used to send every Android import into the
 *  EPUB parser. Extension only breaks ties for bytes we can't identify,
 *  keeping the previous desktop behaviour intact. */
function fixedKindFor(format: BookFormat, path: string): "pdf" | "docx" | null {
  if (format === "pdf" || format === "docx") return format;
  if (format === "epub") return null;
  if (/\.pdf$/i.test(path)) return "pdf";
  if (/\.docx$/i.test(path)) return "docx";
  return null;
}

/** True when every file this entry needs in order to open is on disk.
 *
 *  Which files those are is `requiredFilesFor`'s decision (see ./dedupe) —
 *  it differs by kind, and a book missing one of them can't be read no
 *  matter what the index says about it. */
async function bookFilesPresent(entry: BookIndexEntry): Promise<boolean> {
  for (const file of requiredFilesFor(entry)) {
    if (!(await exists(file, { baseDir: BASE }))) return false;
  }
  return true;
}

/** What the files of one import run share, so a batch holding the same book
 *  twice ends up with it once. */
export interface ImportRun {
  /** The library as this run sees it: read once, then kept up to date. */
  known: BookIndexEntry[];
  /** See `StagedPick.pruned`. */
  pruned: string[];
  /** Files being imported right now, by content hash. Two files run at once
   *  on the phone, so the copy a second one duplicates may not be in `known`
   *  yet; it waits for that one instead. */
  landing: Map<string, Promise<void>>;
}

export async function newImportRun(): Promise<ImportRun> {
  await ensureRoot();
  // Copied, because the run appends to it and removes from it, and
  // `listBooks` hands the array it returns to a fire-and-forget cover
  // backfill that is still filtering it.
  return {
    known: (await listBooks()).slice(),
    pruned: [],
    landing: new Map(),
  };
}

export type ImportedFile =
  | { kind: "added"; entry: BookIndexEntry }
  /** Already in the library; nothing was imported. */
  | { kind: "reused"; entry: BookIndexEntry }
  /** A PDF/DOCX still to be committed. */
  | { kind: "draft"; draft: FixedImportDraft };

interface ImportFileOptions {
  report?: ImportReporter;
  /** The file's display name, when the caller knows it already. */
  name?: string;
  /** Stops the import. It rejects, leaving nothing behind; once the book is
   *  in the library's index it is too late and the import just succeeds. */
  signal?: AbortSignal;
  /** Add a PDF/DOCX with its default title and cover, instead of handing
   *  back a draft. */
  commitDrafts?: boolean;
}

/**
 * Import one file.
 *
 * It is first streamed to disk natively. That is what makes a 200 MB
 * book importable at all: the picked bytes never enter the webview, so they
 * never hit Tauri's Android IPC serializer, which would otherwise expand them
 * to one JSON array element per byte and throw `RangeError: Invalid array
 * length` past ~128 MB. See `nativeStaging.ts`.
 */
export async function importFile(
  path: string,
  run: ImportRun,
  { report, name, signal, commitDrafts = false }: ImportFileOptions = {},
): Promise<ImportedFile> {
  const { known, pruned, landing } = run;
  const token = newStagingToken();
  const stagedPath = `${STAGING}/${token}`;
  let unlisten: (() => void) | undefined;
  let landed: (() => void) | undefined;
  let hash: string | undefined;
  const stopCopy = () => void cancelStage(token);
  try {
    signal?.throwIfAborted();
    signal?.addEventListener("abort", stopCopy);
    // Once per file: all three consumers below want the same answer, and
    // on Android resolving it can cost an IPC round trip.
    const title = name ?? (await importName(path));
    unlisten = await onStageProgress(token, (p) => report?.progress(p));

    // The dialog selection itself grants per-path read permission on Tauri
    // v2, so we don't need $HOME / $DOCUMENT in the fs scope.
    const staged = await stageImportFile(path, stagedPath, token);
    signal?.throwIfAborted();

    // The same bytes are on their way in right now: let them land first.
    // Re-checked after each wait, as another waiter may have gone ahead.
    for (let p = landing.get(staged.hash); p; p = landing.get(staged.hash)) {
      await p;
    }
    signal?.throwIfAborted();
    hash = staged.hash;
    landing.set(
      hash,
      new Promise<void>((resolve) => {
        landed = resolve;
      }),
    );

    // Already have this exact file? Drop the staged copy and hand back
    // the existing book, so its reading position and highlights survive.
    const existingId = findByHash(known, staged.hash);
    if (existingId) {
      const entry = known.find((e) => e.id === existingId);
      if (entry && (await bookFilesPresent(entry))) {
        await deleteStaged(stagedPath);
        return { kind: "reused", entry };
      }
      // The match points at a book whose files are gone — an interrupted
      // delete, a half-finished legacy-root migration, storage cleared
      // under us. Re-importing the file is the user's only repair gesture,
      // so honour it: drop the dead entry and import the staged copy as a
      // new book. Trusting the index here would strand them for good,
      // because the same stale entry would shadow every future import of
      // the same file. Nothing is lost by dropping it — the reading state
      // it pointed at lived in the directory that went missing.
      //
      // For a PDF/DOCX the import that follows is a draft, not a book, so a
      // cancelled dialog leaves the entry dropped with nothing in its
      // place. Deliberate: it could not open either way, and `pruned` tells
      // the view to stop showing it.
      await deleteBook(existingId);
      pruned.push(existingId);
      const dead = known.findIndex((e) => e.id === existingId);
      if (dead >= 0) known.splice(dead, 1);
    }

    const fixed = fixedKindFor(staged.format, path);

    if (fixed) {
      report?.phase("parse");
      // Dynamic import avoids a static library ↔ staging cycle and keeps the
      // pdf.js / mammoth toolchains out of the initial bundle.
      const { stageFixedImport } = await import("./fixedImportStage");
      // A PDF is read in slices straight off disk (pdf/rangeSource.ts), so
      // its bytes never enter the webview — reading a 200 MB book in, then
      // copying it again for pdf.js, is what made the app crawl. DOCX does
      // still cross the bridge because mammoth needs the whole buffer, but
      // Rust→JS responses travel as an octet-stream rather than a JSON
      // number array, so there's no expansion. Either way the staged file
      // stays put and `commit` renames it into place instead of writing a
      // second copy.
      const source =
        fixed === "pdf"
          ? { path: stagedPath, length: staged.size }
          : { bytes: await readFile(stagedPath, { baseDir: BASE }) };
      const draft = await stageFixedImport(
        source,
        path,
        fixed,
        { stagedPath, sourceHash: staged.hash },
        title,
      );
      if (!commitDrafts) return { kind: "draft", draft };
      try {
        signal?.throwIfAborted();
        report?.phase("write");
        const entry = await draft.commit({
          title: draft.title,
          cover: draftDefaultCover(draft),
        });
        known.push(entry);
        return { kind: "added", entry };
      } finally {
        draft.dispose();
      }
    }
    if (staged.format !== "epub") throw new Error(UNSUPPORTED_FILE);
    const entry = await importStagedEpub(
      stagedPath,
      token,
      report,
      staged.hash,
      title,
      signal,
    );
    // A batch containing the same book twice dedupes against itself.
    known.push(entry);
    return { kind: "added", entry };
  } catch (err) {
    await deleteStaged(stagedPath);
    throw err;
  } finally {
    signal?.removeEventListener("abort", stopCopy);
    unlisten?.();
    if (landed && hash) {
      landing.delete(hash);
      landed();
    }
  }
}

/** Read + classify a list of picked paths, one after another: EPUBs import
 *  directly, PDF/DOCX are staged (cover candidates ready) for the import
 *  dialog. */
async function stagePaths(
  paths: string[],
  report?: ImportReporter,
): Promise<StagedPick> {
  const run = await newImportRun();
  const pick = {
    autoImported: [] as BookIndexEntry[],
    drafts: [] as FixedImportDraft[],
    errors: [] as StagedPick["errors"],
    reused: [] as BookIndexEntry[],
    pruned: run.pruned,
  };
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    let name: string | undefined;
    try {
      name = await importName(path);
      report?.file(i, paths.length, name);
      const file = await importFile(path, run, { report, name });
      if (file.kind === "draft") pick.drafts.push(file.draft);
      else if (file.kind === "reused") pick.reused.push(file.entry);
      else pick.autoImported.push(file.entry);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      pick.errors.push({
        path,
        name: name || (path.split(/[\\/]/).pop() ?? path),
        message,
        retryable: message !== UNSUPPORTED_FILE,
      });
    }
  }
  return pick;
}

/**
 * Import a list of already-chosen files. EPUBs import immediately; PDF/DOCX
 * come back as drafts for the title/cover dialog; files the library already
 * holds come back under `reused`.
 *
 * Split out from `pickBooksForImport` so files that arrive from outside the
 * app — an "Open with" launch, an Android share, a drag-and-drop — take the
 * exact same path as picked ones, including the native staging that keeps a
 * 200 MB book off the Android IPC bridge.
 */
export async function importPaths(
  paths: string[],
  report?: ImportReporter,
): Promise<StagedPick> {
  return stagePaths(paths, report);
}

/**
 * Delete staged copies an earlier process left behind.
 *
 * A file is copied into STAGING before anything knows what it is, and only a
 * finished or cancelled import moves or deletes it. An import the OS killed
 * part-way through (Android reclaiming a backgrounded app, a force-quit, a
 * crash) did neither, so its copy, often a whole 200 MB book, stayed on disk
 * with nothing that would ever touch it again.
 *
 * "Earlier process" is decided by modification time, not by a list of live
 * tokens: anything this process staged was written after `before` (the
 * moment this JS context started), and a copy still being written keeps
 * moving its mtime forward. So the sweep cannot take a file out from under an
 * import that is running now, whatever the timing. An entry with no mtime is
 * left alone. Never throws: this is housekeeping, and the next launch retries.
 */
export async function sweepStaleStaging(before: number): Promise<number> {
  let entries: { name: string }[];
  try {
    // No exists() first: a missing folder throws here just the same, and
    // on Android every check is an IPC round trip.
    entries = await readDir(STAGING, { baseDir: BASE });
  } catch {
    return 0; // absent or unreadable this launch; try again next time
  }
  // Each entry's stat (and remove) is independent of every other's.
  const removed = await Promise.all(
    entries.map(async ({ name }) => {
      const path = `${STAGING}/${name}`;
      try {
        const info = await stat(path, { baseDir: BASE });
        if (!info.mtime || info.mtime.getTime() >= before) return false;
        await remove(path, { baseDir: BASE, recursive: true });
        return true;
      } catch {
        return false; // gone already, or unreadable: not worth failing over
      }
    }),
  );
  return removed.filter(Boolean).length;
}

/** Prompt for one or more books. Null if the user cancelled. */
export async function chooseBookFiles(): Promise<string[] | null> {
  const picked = await open({
    multiple: true,
    directory: false,
    filters: [{ name: "Books", extensions: ["epub", "pdf", "docx"] }],
  });
  if (!picked) return null;
  return Array.isArray(picked) ? picked : [picked];
}

/**
 * Prompt for one or more books, then import them. Null if the user
 * cancelled.
 */
export async function pickBooksForImport(
  report?: ImportReporter,
): Promise<StagedPick | null> {
  const paths = await chooseBookFiles();
  return paths && importPaths(paths, report);
}

/** Write the default (empty) reading state for a freshly imported book. */
export async function writeInitialState(id: string): Promise<void> {
  await writeState({
    bookId: id,
    currentChapter: 0,
    paragraphIndex: 0,
    highlights: [],
  });
}

/** Append an entry to the library index and return it. Shared by every importer. */
export async function appendIndexEntry(
  entry: BookIndexEntry,
): Promise<BookIndexEntry> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    idx.books.push(entry);
    await writeIndex(idx);
    return entry;
  });
}

/** Read a single index entry (used for open-time routing on `kind`). */
export async function getEntry(id: string): Promise<BookIndexEntry | null> {
  const idx = await readIndex();
  return idx.books.find((b) => b.id === id) ?? null;
}

// ── fixed-layout books (PDF / DOCX) ─────────────────────────────────────────

export interface PdfBook {
  id: string;
  kind: "pdf";
  title: string;
  author: string;
  pageCount: number;
  outline: TocEntry[];
}

export interface DocxBook {
  id: string;
  kind: "docx";
  title: string;
  author: string;
  dir: "ltr" | "rtl";
  /** Headings with injected anchor ids. Pages are viewport-dependent and don't
   *  exist until read time, so DocxPageSource maps each anchor to a page then. */
  outline: { title: string; level: number; anchorId: string }[];
}

export type FixedBook = PdfBook | DocxBook;

/** Load a fixed-layout book descriptor + its reading state — the page-based
 *  analogue of loadBook. The descriptor is a PdfBook/DocxBook, not an EpubBook. */
export async function loadFixedBook(
  id: string,
): Promise<{ book: FixedBook; state: BookState }> {
  const [raw, state] = await Promise.all([
    readTextFile(`${bookDir(id)}/book.json`, { baseDir: BASE }),
    readState(id),
  ]);
  return { book: JSON.parse(raw) as FixedBook, state };
}

/** A DOCX loaded for the reflowable reader.
 *
 *  The same `content.html` the fixed reader paginates, turned into chapters.
 *  Nothing is converted on disk and no image is copied: the reflow reader
 *  consumes inline chapters and resolves `images/img-NNN.ext` through
 *  `chapterImageSrcFor`, which is exactly where the DOCX importer already
 *  put them. */
export interface DocxFlowBook {
  book: EpubBook;
  state: BookState;
  /** Item -> top-level block, for carrying a position across a mode switch. */
  blockMap: number[][];
  dir: "ltr" | "rtl";
}

/**
 * Load a stored DOCX as reflowing chapters.
 *
 * `chapterFallback` names a chapter that has no heading of its own. It is
 * passed in rather than defaulted here because only the caller has the
 * translator — a name baked in at this layer would be frozen in whatever
 * locale happened to be active.
 */
export async function loadDocxFlowBook(
  id: string,
  chapterFallback: (n: number) => string,
): Promise<DocxFlowBook> {
  const raw = await readTextFile(`${bookDir(id)}/book.json`, { baseDir: BASE });
  const docx = JSON.parse(raw) as DocxBook;
  const html = await readTextFile(`${bookDir(id)}/content.html`, {
    baseDir: BASE,
  });
  const { docxHtmlToFlowDoc } = await import("../docx/flowDoc");
  const { chapters, blockMap } = docxHtmlToFlowDoc(html, docx.outline, {
    chapterFallback,
  });
  const state = await readState(id);
  const { bridgeDocxHighlights } = await import("../docx/highlightBridge");
  return {
    book: {
      id,
      title: docx.title,
      author: docx.author,
      // The reader auto-enables RTL from the language tag; the DOCX importer
      // already detected direction, so map it back rather than re-sniffing.
      language: docx.dir === "rtl" ? "ar" : "",
      chapters,
    },
    // Highlights made in pages mode carry only a block anchor, which this
    // reader cannot render or jump to. Bridging on load means a highlight is
    // visible in whichever mode it is read in, not just the one it was made
    // in.
    state: {
      ...state,
      highlights: bridgeDocxHighlights(state.highlights, blockMap),
      bookmarks: bridgeDocxBookmarks(state.bookmarks ?? [], blockMap),
    },
    blockMap,
    dir: docx.dir,
  };
}

/**
 * A DOCX's block map, without building the chapters.
 *
 * The pages reader needs it only to bridge highlights made in flowing text,
 * so this exists to make that need explicit at the call site rather than
 * looking like a stray flow-mode load.
 */
export async function docxBlockMap(id: string): Promise<number[][]> {
  const raw = await readTextFile(`${bookDir(id)}/book.json`, { baseDir: BASE });
  const docx = JSON.parse(raw) as DocxBook;
  const html = await readTextFile(`${bookDir(id)}/content.html`, {
    baseDir: BASE,
  });
  const { docxHtmlToFlowDoc } = await import("../docx/flowDoc");
  return docxHtmlToFlowDoc(html, docx.outline).blockMap;
}

/**
 * Switch a DOCX between fixed pages and reflowing text, carrying the reading
 * position across.
 *
 * Writes only the fields the destination mode reads, so the other mode's
 * saved position survives untouched — switch away and back without reading
 * anything in between and you land exactly where you were.
 */
export async function setDocxReadingMode(
  id: string,
  to: "pages" | "flow",
  blockMap: number[][],
): Promise<void> {
  const { positionForMode } = await import("../docx/modeSwitch");
  await withStateLock(id, async () => {
    const state = await readState(id);
    const patch = positionForMode(to, blockMap, {
      currentChapter: state.currentChapter,
      paragraphIndex: state.paragraphIndex,
      paragraphOffset: state.paragraphOffset,
      fixedAnchor: state.fixedAnchor,
    });
    await writeState({ ...state, ...patch, readingMode: to });
  });
}

/**
 * Parse an EPUB that already sits at `books/<id>/book.epub` and commit it to
 * the library.
 *
 * Everything bulky stays native. The parser reads only the text entries it
 * needs (OPF, nav/NCX, chapter XHTML) through `openNativeZip`, and images +
 * cover are copied archive → disk by Rust, so a 200 MB picture book costs the
 * webview a few hundred KB instead of holding the whole archive, a JSZip
 * mirror of it, and every decoded image at once.
 */
async function commitEpubAt(
  id: string,
  token: string,
  report?: ImportReporter,
  sourceHash?: string,
  /** Used when the EPUB's own metadata carries no title. The PDF and DOCX
   *  paths already fall back to the filename; this one did not, so a
   *  title-less EPUB landed in the library as "untitled" even when the file
   *  it came from was named perfectly well. */
  fallbackTitle?: string,
  signal?: AbortSignal,
): Promise<BookIndexEntry> {
  const dir = bookDir(id);
  report?.phase("parse");
  const src = await openNativeZip(`${dir}/book.epub`, token);
  try {
    const { book, cover, images } = await parseEpubFromSource(src, id, {
      onChapter: (done, total) => {
        signal?.throwIfAborted();
        report?.parseProgress(total > 0 ? done / total : 1);
      },
    });

    report?.phase("write");
    // The whole book's text: the fs plugin's write froze a phone for seconds.
    await writeText(`${dir}/book.json`, JSON.stringify(book));
    await writeInitialState(id);

    // In-flow images stay in the archive. Record where each one lives and
    // let the reader pull it on first view (see store/epubImages.ts) — for
    // an illustrated book, extracting here means writing the entire book a
    // second time and then keeping both copies forever.
    if (images.length > 0) {
      await writeImageManifest(id, images);
    }

    let coverFile: string | undefined;
    if (cover) {
      const name = `cover.${cover.extension}`;
      const [ok] = await src.extract([
        { entry: cover.entry, dest: `${dir}/${name}` },
      ]);
      if (ok) coverFile = name;
    }
    // Derive the grid thumbnail once, here, instead of decoding a multi-MB
    // cover on every library paint. A failure is not fatal: coverSrcFor falls
    // back to the original and the backfill retries on a later launch.
    const thumbFile = coverFile ? await writeCoverThumb(id, coverFile) : null;

    // The last moment to stop: from here it is a book in the library.
    signal?.throwIfAborted();
    return appendIndexEntry({
      id: book.id,
      title: book.title.trim() || (fallbackTitle ?? ""),
      author: book.author,
      language: book.language,
      chapterCount: book.chapters.length,
      addedAt: Date.now(),
      progress: 0,
      ...(coverFile ? { coverFile } : {}),
      ...(thumbFile ? { thumbFile } : {}),
      ...(sourceHash ? { sourceHash } : {}),
    });
  } finally {
    src.dispose();
  }
}

/** Move a staged EPUB into a fresh book directory and import it. The staged
 *  copy becomes `book.epub` by rename, so the bytes are only ever written
 *  once. */
async function importStagedEpub(
  stagedPath: string,
  token: string,
  report?: ImportReporter,
  sourceHash?: string,
  fallbackTitle?: string,
  signal?: AbortSignal,
): Promise<BookIndexEntry> {
  const id = crypto.randomUUID();
  const dir = bookDir(id);
  await mkdir(dir, { baseDir: BASE, recursive: true });
  try {
    // Keeping the original zip lets us re-extract the cover later when the
    // parser improves, without re-asking the user for the file.
    await renameStaged(stagedPath, `${dir}/book.epub`);
    return await commitEpubAt(
      id,
      token,
      report,
      sourceHash,
      fallbackTitle,
      signal,
    );
  } catch (err) {
    // A failed parse shouldn't leave a partial book (or a 200 MB orphan)
    // behind.
    await deleteStaged(dir);
    throw err;
  }
}

/**
 * Import an EPUB the app itself produced in memory — a Sources download, a
 * DOCX conversion, a store conversion.
 *
 * The buffer is written to disk in bounded slices first (see
 * `writeBytesChunked`), then parsed through the same native path as a picked
 * file. Chunking matters even here: Android's IPC serializer would otherwise
 * expand the whole buffer into one JS array element per byte.
 */
export async function importEpubBytes(
  bytes: Uint8Array,
): Promise<BookIndexEntry> {
  await ensureRoot();
  const id = crypto.randomUUID();
  const token = newStagingToken();
  const dir = bookDir(id);
  await mkdir(dir, { baseDir: BASE, recursive: true });
  try {
    await writeBytesChunked(`${dir}/book.epub`, bytes);
    return await commitEpubAt(id, token);
  } catch (err) {
    await deleteStaged(dir);
    throw err;
  }
}

/** Mint a fresh book id. `crypto.randomUUID` is present in both webviews we
 *  ship; the fallback is for the test environment and any host that hides it
 *  outside a secure context. */
function newBookId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The identity of a source-backed entry: which source, and which novel on
 *  it. Shared so the in-lock lookup in addNovelToLibrary and findSourceEntry
 *  can't drift apart on what "already in the library" means. */
function matchesSource(
  b: BookIndexEntry,
  sourceId: string,
  novelUrl: string,
): boolean {
  return (
    b.kind === "source" && b.sourceId === sourceId && b.novelUrl === novelUrl
  );
}

/**
 * Put a source-backed novel in the library.
 *
 * `novel` is passed in rather than fetched: the caller is the novel detail
 * view, which cannot render the Add button at all until `source.getNovel`
 * has resolved. Refetching it here meant paying for a full page fetch and a
 * DOM parse of every chapter anchor twice — on a 2372-chapter novel that was
 * the whole of the wait.
 *
 * Nothing here touches the network, so the index lock covers only the
 * read-modify-write it exists for. The cover is a separate, queued job
 * (`saveNovelCover`) — see store/downloadQueue.ts.
 */
export async function addNovelToLibrary(
  sourceId: string,
  novelUrl: string,
  novel: SourceNovel,
): Promise<BookIndexEntry> {
  const { writeSnapshotFromSourceNovel } = await import("./sourceLibrary");

  const chapterCount = novel.volumes.reduce((a, v) => a + v.chapters.length, 0);

  // The existing-entry lookup lives INSIDE the lock. Outside it, two taps
  // landing together both read "not in library" and both insert.
  const entry = await withIndexLock(async () => {
    const idx = await readIndex();
    const existing =
      idx.books.find((b) => matchesSource(b, sourceId, novelUrl)) ?? null;
    const id = existing?.id ?? newBookId();
    // Spreading `existing` first carries forward everything the entry has
    // accumulated that this call knows nothing about — shelfIds, progress,
    // coverFile, coverBust — and then the fresh listing overrides what the
    // source is authoritative for.
    const next: BookIndexEntry = {
      ...(existing ?? {}),
      id,
      title: novel.title,
      author: novel.author,
      language: novel.language,
      chapterCount,
      addedAt: existing?.addedAt ?? Date.now(),
      progress: existing?.progress ?? 0,
      kind: "source",
      sourceId,
      novelUrl,
      ...(novel.description ? { description: novel.description } : {}),
    };
    const at = idx.books.findIndex((b) => b.id === id);
    if (at === -1) idx.books.push(next);
    else idx.books[at] = next;
    await writeIndex(idx);
    return next;
  });

  // Outside the lock: doesn't read or write library.json, and
  // writeSnapshotFromSourceNovel takes its own per-entry lock. It also
  // does its own exists/mkdir on this same dir, so doing it here too
  // would just be two extra IPC round-trips on the tap path this branch
  // exists to shorten.
  await writeSnapshotFromSourceNovel(entry.id, sourceId, novelUrl, novel);

  return entry;
}

/**
 * Fetch a novel's cover, store it, derive its thumbnail, and point the index
 * entry at both. Run from the download queue's `library-add` job, not from
 * the tap — it is the only part of adding a novel that needs the network.
 *
 * Throws on a failed fetch so the queue can mark the job errored and offer
 * Retry. The library entry is already usable without it.
 */
export async function saveNovelCover(
  entryId: string,
  coverUrl: string,
): Promise<void> {
  // Cheap common-case bail: skip the fetch entirely when the book was
  // already removed before this job got to run. This is NOT a guarantee —
  // the entry can still be deleted between this check and the write below
  // — so the post-fetch guard further down stays in place too. A full
  // transactional fix (e.g. locking across the whole fetch) isn't worth it
  // for a job whose worst case is one orphaned cover file.
  const preflightIdx = await readIndex();
  if (!preflightIdx.books.some((b) => b.id === entryId)) return;

  // Straight to disk: some sites serve covers of many megabytes, and passing
  // those through the page freezes a phone (src-tauri/src/downloads.rs).
  const coverFile = `cover.${extensionFromCoverUrl(coverUrl)}`;
  await invoke("save_url", {
    url: coverUrl,
    path: `${bookDir(entryId)}/${coverFile}`,
  });
  const thumbFile = await writeCoverThumb(entryId, coverFile);

  await withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === entryId);
    // The user may have removed the book while the cover was in flight.
    if (!entry) return;
    entry.coverFile = coverFile;
    if (thumbFile) entry.thumbFile = thumbFile;
    // Bumps the cache-buster so a cover re-fetched to the same filename
    // (e.g. Retry after a failed attempt) isn't served stale from the
    // webview's asset cache — coverSrcFor keys the URL off this.
    entry.coverBust = Date.now();
    await writeIndex(idx);
  });
}

/** Find a source-backed entry for the given (sourceId, novelUrl), if
 *  one exists. Returns null when the novel hasn't been added yet. */
export async function findSourceEntry(
  sourceId: string,
  novelUrl: string,
): Promise<BookIndexEntry | null> {
  const idx = await readIndex();
  return idx.books.find((b) => matchesSource(b, sourceId, novelUrl)) ?? null;
}

/** Pluck a sane file extension from a cover URL (`/foo/bar/cover.jpg?x=1`
 *  → `jpg`). Falls back to `jpg` when nothing maps. The cover doesn't
 *  need to round-trip through a MIME detector since the EPUB pipeline
 *  isn't involved for source entries. */
function extensionFromCoverUrl(url: string): string {
  const path = url.split("?")[0].split("#")[0];
  const m = path.match(/\.([a-z0-9]{2,5})$/i);
  if (!m) return "jpg";
  const ext = m[1].toLowerCase();
  if (ext === "jpeg") return "jpg";
  return ext;
}

/**
 * Run a Source (scraper extension) against a URL and add the resulting
 * EPUB to the library. Driven by the existing import-progress store so
 * the modal + minimized dock surface the long scrape automatically.
 *
 * Source lookup is dynamic to avoid eagerly loading every extension file
 * on app start — the registry resolves only the requested id.
 */
export async function importFromSourceUrl(
  sourceId: string,
  url: string,
  options?: {
    /** Inclusive chapter id range. When set, only those chapters are
     *  scraped and the resulting EPUB's title is suffixed with the range. */
    chapterIdRange?: { start: number; end: number };
  },
): Promise<BookIndexEntry> {
  const { getSource } = await import("../sources/registry");
  const { runFullSourceImport } = await import("../sources/importer");

  const source = getSource(sourceId);
  if (!source) {
    throw new Error(`Unknown source: ${sourceId}`);
  }
  return runFullSourceImport(
    sourceId,
    source,
    url,
    importEpubBytes,
    options,
  ) as Promise<BookIndexEntry>;
}

/** Prompt for a folder and list the books in it. Null if the user cancelled.
 *  On Android the folders inside it are listed too, marked `sub`. */
export async function chooseBookFolder(): Promise<BookFolder | null> {
  if (hasFolderBridge()) return pickFolderNatively();
  const picked = await open({ multiple: false, directory: true });
  if (!picked) return null;
  const dir = Array.isArray(picked) ? picked[0] : picked;
  const names = (await readDir(dir))
    .filter((e) => e.isFile && /\.(epub|pdf|docx)$/i.test(e.name))
    .map((e) => e.name);
  return {
    name: dir.split(/[\\/]/).pop() ?? "",
    files: await Promise.all(
      names.map(async (name) => ({
        path: await join(dir, name),
        name,
        sub: false,
      })),
    ),
  };
}

/**
 * Prompt for a folder, then import the books directly in it (no recursion).
 * EPUBs import immediately; PDF/DOCX are staged for the dialog queue. Null if
 * the user cancelled; `empty: true` when the folder held no importable files.
 */
export async function pickFolderForImport(
  report?: ImportReporter,
): Promise<StagedPick | null> {
  const folder = await chooseBookFolder();
  if (!folder) return null;
  const paths = folder.files.filter((f) => !f.sub).map((f) => f.path);
  if (paths.length === 0) {
    return { autoImported: [], drafts: [], errors: [], empty: true };
  }
  return { ...(await stagePaths(paths, report)), empty: false };
}

/** Let the user pick an image from disk and return its bytes (no write). Used
 *  by the import dialog's "choose from device" cover option. Null if
 *  dismissed. */
export async function readImageFile(): Promise<{
  bytes: Uint8Array;
  ext: string;
} | null> {
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: makeTr(currentUiLocale())("picker.filterImage"),
        extensions: ["jpg", "jpeg", "png", "gif", "webp"],
      },
    ],
  });
  if (!picked) return null;
  const path = Array.isArray(picked) ? picked[0] : picked;
  const bytes = await readFile(path);
  const ext = path.match(/\.([A-Za-z0-9]+)$/)?.[1]?.toLowerCase() ?? "jpg";
  const safeExt = ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)
    ? ext === "jpeg"
      ? "jpg"
      : ext
    : "jpg";
  return { bytes, ext: safeExt };
}

/**
 * Look in the book's stored EPUB for a cover. Used to backfill covers on
 * books that were imported by an older parser version that missed them.
 * Silent no-op if the EPUB wasn't saved (pre-0.2 books).
 *
 * `backfillMissingCovers` calls this for every cover-less book at each launch,
 * and opening a book waits for the index lock. So the looking is done outside
 * it, and reads no chapters: it used to parse the whole book while holding the
 * lock, and a long novel kept every book from opening until it was done.
 *
 * Returns the updated index entry, or null if nothing could be done.
 */
export async function rescanCover(
  id: string,
  /** For the backfill: leave a cover the reader has picked meanwhile. */
  onlyIfMissing = false,
): Promise<BookIndexEntry | null> {
  const dir = bookDir(id);
  const epubPath = `${dir}/book.epub`;
  if (!(await exists(epubPath, { baseDir: BASE }))) return null;

  const src = await openNativeZip(epubPath, newStagingToken());
  try {
    const cover = await readEpubCover(src);
    if (!cover) return null;
    const coverFile = `cover.${cover.extension}`;

    return await withIndexLock(async () => {
      const idx = await readIndex();
      // Before anything is written: the book may have been deleted meanwhile.
      const entry = idx.books.find((b) => b.id === id);
      if (!entry || (onlyIfMissing && entry.coverFile)) return null;
      const [ok] = await src.extract([
        { entry: cover.entry, dest: `${dir}/${coverFile}` },
      ]);
      if (!ok) return null;
      await discardSupersededCover(id, entry.coverFile, coverFile);
      entry.coverFile = coverFile;
      entry.thumbFile = (await writeCoverThumb(id, coverFile)) ?? undefined;
      // Bump addedAt-cachebust-friend so the webview re-fetches. We keep the
      // original addedAt for sorting, but append a coverBust tag in the URL.
      (entry as BookIndexEntry & { coverBust?: number }).coverBust = Date.now();
      await writeIndex(idx);
      return entry;
    });
  } finally {
    src.dispose();
  }
}

/** Remove a cover file the book has stopped pointing at.
 *
 *  Covers are named after their source extension, so replacing a `.jpg` with
 *  a `.png` writes a NEW file and repoints the entry — leaving the old one on
 *  disk forever, invisible to the UI and to `deleteBook`'s own bookkeeping.
 *  (The book directory is removed recursively on delete, so this leaks space
 *  for the life of the book rather than past it.) Same-name replacements
 *  overwrite in place and must not be touched. */
async function discardSupersededCover(
  id: string,
  previous: string | undefined,
  next: string,
): Promise<void> {
  if (!previous || previous === next) return;
  try {
    await remove(`${bookDir(id)}/${previous}`, { baseDir: BASE });
  } catch {
    // best-effort — a cover we can't delete must not fail the replacement
  }
}

/**
 * Let the user pick any image file from disk and use it as this book's cover.
 * A useful escape hatch when the EPUB genuinely ships without one. Returns
 * the updated entry, or null if the picker was dismissed.
 */
export async function setCoverFromFile(
  id: string,
): Promise<BookIndexEntry | null> {
  return withIndexLock(async () => {
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [
        {
          name: makeTr(currentUiLocale())("picker.filterImage"),
          extensions: ["jpg", "jpeg", "png", "gif", "webp"],
        },
      ],
    });
    if (!picked) return null;
    const bytes = await readFile(picked);

    const ext = picked.match(/\.([A-Za-z0-9]+)$/)?.[1]?.toLowerCase() ?? "jpg";
    const safeExt = ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)
      ? ext
      : "jpg";
    const coverFile = `cover.${safeExt}`;

    const dir = bookDir(id);
    await writeBytes(`${dir}/${coverFile}`, bytes);

    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return null;
    await discardSupersededCover(id, entry.coverFile, coverFile);
    entry.coverFile = coverFile;
    entry.thumbFile = (await writeCoverThumb(id, coverFile)) ?? undefined;
    (entry as BookIndexEntry & { coverBust?: number }).coverBust = Date.now();
    await writeIndex(idx);
    return entry;
  });
}

/** Books this session has already looked in for a cover. One that has none
 *  still has none on the next read of the library, and an import re-reads it
 *  after every book: without this, each read opened and re-parsed every
 *  coverless book again, while the import was trying to run. */
const coverSought = new Set<string>();

/**
 * Fire-and-forget cover backfill. Runs in the background after `listBooks`
 * to auto-heal any book whose cover wasn't found the first time. Does
 * nothing for books without saved EPUB bytes (pre-0.2 imports).
 */
async function backfillMissingCovers(entries: BookIndexEntry[]): Promise<void> {
  for (const entry of entries.filter((e) => !e.coverFile)) {
    if (coverSought.has(entry.id)) continue;
    coverSought.add(entry.id);
    try {
      await rescanCover(entry.id, true);
    } catch {
      // best-effort — one bad book shouldn't block the rest
    }
  }
  // Books imported before thumbnails existed have a cover but no thumb, and
  // would otherwise decode the full-size original on every paint forever.
  // One pass fixes a library permanently: once `thumbFile` is set the filter
  // is a field check, so later calls cost nothing.
  for (const entry of entries.filter((e) => e.coverFile && !e.thumbFile)) {
    try {
      await attachCoverThumb(entry.id);
    } catch {
      // best-effort — a cover we can't re-encode just stays full-size
    }
  }
}

/** Derive and record a thumbnail for a book that already has a cover. */
async function attachCoverThumb(id: string): Promise<void> {
  const current = await getEntry(id);
  if (!current?.coverFile || current.thumbFile) return;
  const thumbFile = await writeCoverThumb(id, current.coverFile);
  if (!thumbFile) return;
  await withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    // Re-read inside the lock: the cover may have been replaced while the
    // encode was running, in which case that path wrote its own thumbnail.
    if (!entry || entry.coverFile !== current.coverFile || entry.thumbFile) {
      return;
    }
    entry.thumbFile = thumbFile;
    await writeIndex(idx);
  });
}

// ── cover URLs ────────────────────────────────────────────────────────────
//
// The webview can't open arbitrary paths directly — it has to go through
// Tauri's `asset://` protocol (configured in tauri.conf.json to allow
// `$APPDATA/riwaq/**`). `convertFileSrc` wraps an absolute path into
// that protocol's URL form.

let cachedAppDataDir: string | null = null;
async function getAppDataDir(): Promise<string> {
  if (cachedAppDataDir === null) cachedAppDataDir = await appDataDir();
  return cachedAppDataDir;
}

/** The books folder's absolute path, looked up once. Every cover sits under
 *  it, and asking for each one's full path cost two round trips per book
 *  whenever the library was shown. */
let booksRoot: Promise<string> | null = null;
function getBooksRoot(): Promise<string> {
  booksRoot ??= getAppDataDir()
    .then((root) => join(root, ROOT, "books"))
    .catch((e) => {
      booksRoot = null;
      throw e;
    });
  return booksRoot;
}

async function resolveCoverPath(id: string, file: string): Promise<string> {
  const root = await getBooksRoot();
  // The separator the platform's own join() used, so the path (and the URL
  // made from it) is exactly what joining the whole of it gives.
  const sep = root.includes("\\") ? "\\" : "/";
  return [root, id, ...file.split("/")].join(sep);
}

/** Build a webview-loadable URL for an entry's cover, or null if it has none. */
export async function coverSrcFor(
  entry: BookIndexEntry,
): Promise<string | null> {
  // The thumbnail is what every surface renders. The largest a cover appears
  // anywhere is the library's `lg` card at 200x296 CSS px and the novel-detail
  // hero at 152, both inside the 592px box — so there is nowhere the original
  // would look better, only places it would decode slower. It stays on disk.
  const file = entry.thumbFile ?? entry.coverFile;
  if (!file) return null;
  const abs = await resolveCoverPath(entry.id, file);
  // Cache-bust on coverBust first (bumps when the cover is replaced via
  // rescanCover / setCoverFromFile), else on addedAt.
  const v = entry.coverBust ?? entry.addedAt;
  return `${convertFileSrc(abs)}?v=${v}`;
}

/** The absolute path of a book's cover thumbnail, or null without one: for
 *  read aloud's media notification and lock screen, which load it natively. */
export async function coverPathFor(id: string): Promise<string | null> {
  const entry = await getEntry(id);
  const file = entry?.thumbFile ?? entry?.coverFile;
  if (!file) return null;
  return resolveCoverPath(id, file);
}

/** Resolve a chapter image's storage-relative `src` (e.g. `images/img-001.jpg`)
 *  into an asset-protocol URL the webview can load. The file lives at
 *  `$APPDATA/riwaq/books/<bookId>/<src>`, which is in the Tauri asset scope.
 *
 *  Absolute URLs (http/https/data:) pass through unchanged so the same
 *  resolver works for the streaming reader, which mounts a virtual EpubBook
 *  whose image items reference remote URLs directly without a local copy. */
export async function chapterImageSrcFor(
  bookId: string,
  src: string,
): Promise<string> {
  // Streaming books reference images by their origin URL. Don't try to
  // join them against a non-existent local storage path; the webview can
  // fetch them directly.
  if (/^(https?:|data:|asset:|blob:)/i.test(src)) {
    return src;
  }
  const root = await getAppDataDir();
  // Split on `/` so the path joins are platform-correct (Windows backslashes
  // come from `join`, not from the stored hrefs).
  const parts = src.split("/").filter((p) => p.length > 0);
  const abs = await join(root, ROOT, "books", bookId, ...parts);
  return convertFileSrc(abs);
}

/**
 * Set or clear the user-managed reading status. Pass undefined to clear.
 *
 * Marking a book as "finished" also pins its progress to 100% — otherwise a
 * book the reader hasn't actually scrolled to the end of would still show a
 * partial progress bar in the Finished tab, which reads as a bug.
 */
export async function updateBookStatus(
  id: string,
  status: BookStatus | undefined,
): Promise<BookIndexEntry | null> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return null;
    // Only a change stamps the date: picking "finished" again on a book that
    // already is one must not move it to this year.
    if (status !== "finished") delete entry.finishedAt;
    else if (entry.status !== "finished") entry.finishedAt = Date.now();
    if (status === undefined) delete entry.status;
    else entry.status = status;
    if (status === "finished") entry.progress = 1;
    await writeIndex(idx);
    return entry;
  });
}

/** Add a book to the favorites, or take it off. */
export async function setBookFavorite(
  id: string,
  favorite: boolean,
): Promise<BookIndexEntry | null> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return null;
    if (!favorite) delete entry.favoriteAt;
    else entry.favoriteAt ??= Date.now();
    await writeIndex(idx);
    return entry;
  });
}

/** Set the shelves a book belongs to. Mirrors updateBookStatus. */
export async function updateBookShelfIds(
  id: string,
  shelfIds: string[],
): Promise<BookIndexEntry | null> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return null;
    entry.shelfIds = [...new Set(shelfIds)];
    await writeIndex(idx);
    return entry;
  });
}

// ── shelf membership (delta mutators) ────────────────────────────────────
//
// addBookToShelf / removeBookFromShelf mutate a single id instead of taking
// a caller-computed absolute shelfIds list. A caller that reads the React
// `books` snapshot, computes the full next list, and writes it back
// wholesale (as updateBookShelfIds above requires) can race with itself:
// two rapid toggles both read the same stale snapshot before either
// `refresh()` lands, and the second write silently clobbers the first
// change. These two mutators read the index fresh on every call and only
// touch the one id they're asked about, so a stale caller-side "is this on
// the shelf" check is harmless — the write itself is a safe, idempotent
// add/remove. `serialize` below closes the remaining race where two calls
// could both read the index before either has written it back.
let writeChain: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

/** Add one shelf id to a book's membership, reading the fresh index rather
 *  than trusting a caller-supplied list. No-op if the book is missing or
 *  already on the shelf. */
export async function addBookToShelf(
  bookId: string,
  shelfId: string,
): Promise<void> {
  return withIndexLock(async () => {
    await serialize(async () => {
      const idx = await readIndex();
      const entry = idx.books.find((b) => b.id === bookId);
      if (!entry) return;
      const set = new Set(entry.shelfIds ?? []);
      if (set.has(shelfId)) return;
      set.add(shelfId);
      entry.shelfIds = [...set];
      await writeIndex(idx);
    });
  });
}

/** Remove one shelf id from a book's membership. Mirrors addBookToShelf. */
export async function removeBookFromShelf(
  bookId: string,
  shelfId: string,
): Promise<void> {
  return withIndexLock(async () => {
    await serialize(async () => {
      const idx = await readIndex();
      const entry = idx.books.find((b) => b.id === bookId);
      if (!entry) return;
      if (!entry.shelfIds?.includes(shelfId)) return;
      entry.shelfIds = entry.shelfIds.filter((sid) => sid !== shelfId);
      await writeIndex(idx);
    });
  });
}

/** Strip one shelf id from every book that has it. Called when a shelf is
 *  deleted so no dangling membership remains. */
export async function removeShelfFromAllBooks(shelfId: string): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    let changed = false;
    for (const b of idx.books) {
      if (b.shelfIds?.includes(shelfId)) {
        b.shelfIds = b.shelfIds.filter((sid) => sid !== shelfId);
        changed = true;
      }
    }
    if (changed) await writeIndex(idx);
  });
}

/**
 * Patch one or more user-editable fields on a book's index entry. Used by
 * the library's "Edit book" dialog. Only fields supplied in `patch` are
 * touched — everything else is left as-is.
 */
export async function updateBookMeta(
  id: string,
  patch: { title?: string; author?: string; description?: string },
): Promise<BookIndexEntry | null> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return null;
    if (patch.title !== undefined) entry.title = patch.title;
    if (patch.author !== undefined) entry.author = patch.author;
    if (patch.description !== undefined) entry.description = patch.description;
    await writeIndex(idx);
    return entry;
  });
}

export async function deleteBook(id: string): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    idx.books = idx.books.filter((b) => b.id !== id);
    await writeIndex(idx);
    try {
      // Recursive — books with in-flow images live under an `images/` subdir
      // that a per-file sweep wouldn't reach.
      await remove(bookDir(id), { baseDir: BASE, recursive: true });
    } catch {
      // best-effort — missing files shouldn't block a delete from the index
    }
  });
}

/**
 * Stamp a book's `lastReadAt` to "now" without touching its reading
 * position. Called when the user opens a book, so the Library's
 * "Continue reading" hero picks the most-recently-opened book even when
 * the user exits before a chapter change has run `updateReadingPosition`
 * (e.g. they opened a book, scrolled within the current chapter, and
 * tapped back). Without this, the hero would still point at whichever
 * book the user previously switched chapters in.
 */
export async function markBookOpened(id: string): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return;
    entry.lastReadAt = Date.now();
    await writeIndex(idx);
  });
}

export async function updateReadingPosition(
  id: string,
  currentChapter: number,
  chapterCount: number,
): Promise<void> {
  return withIndexLock(async () => {
    await withStateLock(id, async () => {
      const state = await readState(id);
      state.currentChapter = currentChapter;
      // A chapter switch resets paragraph progress for that chapter — the new
      // chapter starts at the top.
      state.paragraphIndex = 0;
      state.paragraphOffset = 0;
      await writeState(state);
    });

    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (entry) {
      // Where the chapter STARTS — not `(chapter + 1) / count`, which ran a
      // whole chapter ahead of the reader. See reader/bookProgress.ts.
      entry.progress = bookProgress(currentChapter, 0, chapterCount);
      entry.lastReadAt = Date.now();
      await writeIndex(idx);
    }
  });
}

/**
 * Stamp `lastReadAt` + `progress` on a *source* library entry as the user
 * reads it in the streaming reader. The source-novel reader (SourceStreamReader)
 * is the analogue of openBook + changeChapter for the local reader, but it
 * persists its scroll position in localStorage, not in `state.json` — so unlike
 * `updateReadingPosition` this only touches the library index and never writes a
 * `state.json`. Without this, a source entry's `lastReadAt` stays undefined and
 * its `progress` stays 0, so the Library's "Continue reading" hero (which keys
 * off `lastReadAt`) and the auto-"Reading" tab (which keys off `progress`) both
 * skip it even right after the user finished reading it. No-op when the entry
 * is missing.
 */
export async function updateSourceReadingPosition(
  id: string,
  currentChapter: number,
  chapterCount: number,
): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return;
    entry.progress = bookProgress(currentChapter, 0, chapterCount);
    entry.lastReadAt = Date.now();
    await writeIndex(idx);
  });
}

/**
 * Record how far through the book the reader is, as the reader measured it —
 * the chapter plus the fraction of it read (reader/bookProgress.ts). Written
 * alongside the reading position, so the library card shows the number the
 * reader's own bar showed when the reader left. Local books and web-novel
 * entries alike; no-op when the entry is missing.
 */
export async function updateBookProgress(
  id: string,
  progress: number,
): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return;
    entry.progress = clamp01(progress);
    entry.lastReadAt = Date.now();
    await writeIndex(idx);
  });
}

/**
 * Persist the topmost-visible paragraph index within the current chapter.
 * Called as the user scrolls (debounced). Doesn't touch the library index —
 * that's only for chapter-level progress / lastReadAt.
 */
export async function updateParagraphPosition(
  id: string,
  paragraphIndex: number,
  paragraphOffset?: number,
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.paragraphIndex = paragraphIndex;
    state.paragraphOffset = paragraphOffset ?? 0;
    await writeState(state);
  });
}

/**
 * Persist fixed-page (PDF/DOCX) resume position. Called as the user scrolls /
 * flips pages (debounced by the caller). Doesn't touch the library index —
 * page-level progress goes through updatePageProgress.
 */
export async function updatePagePosition(
  id: string,
  currentPage: number,
  pageOffset?: number,
  fixedAnchor?: { blockId: string; frac: number },
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.currentPage = currentPage;
    state.pageOffset = pageOffset ?? 0;
    if (fixedAnchor) state.fixedAnchor = fixedAnchor;
    await writeState(state);
  });
}

/** Persist a book's reader theme (see BookState.readerTheme). Sanitized on the
 *  way in so a drifted selection can't reach disk. */
export async function updateReaderTheme(
  id: string,
  sel: ReaderThemeSelection,
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.readerTheme = sanitizeReaderTheme(sel);
    await writeState(state);
  });
}

/** Persist a fixed-page book's zoom (see BookState.fixedZoom). */
export async function updateFixedZoom(id: string, zoom: number): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.fixedZoom = zoom === 1 ? undefined : zoom;
    await writeState(state);
  });
}

/**
 * Stamp page-based progress + lastReadAt on a fixed book's index entry — the
 * page-based analogue of updateReadingPosition. `currentPage` is 0-based.
 */
export async function updatePageProgress(
  id: string,
  currentPage: number,
  pageCount: number,
): Promise<void> {
  return withIndexLock(async () => {
    const idx = await readIndex();
    const entry = idx.books.find((b) => b.id === id);
    if (!entry) return;
    entry.progress =
      pageCount > 0 ? Math.min(1, (currentPage + 1) / pageCount) : 0;
    entry.lastReadAt = Date.now();
    await writeIndex(idx);
  });
}

/** A book's highlights, without opening it. */
export async function readHighlights(id: string): Promise<Highlight[]> {
  return (await readState(id)).highlights;
}

/** Make `h` the place a book opens at next. */
export async function openAtHighlight(
  entry: BookIndexEntry,
  h: Highlight,
): Promise<void> {
  await withStateLock(entry.id, async () => {
    const state = await readState(entry.id);
    if (h.fixed?.fmt === "pdf") {
      state.currentPage = h.fixed.page;
      state.pageOffset = 0;
    } else if (h.fixed) {
      state.fixedAnchor = { blockId: h.fixed.blockId, frac: 0 };
    }
    // A document's highlight can have both places (docx/highlightBridge.ts).
    if (!h.fixed || h.charEnd > h.charStart) {
      state.currentChapter = h.chapter;
      state.paragraphIndex = h.paragraphIndex;
      state.paragraphOffset = 0;
    }
    await writeState(state);
  });
}

/** Replace a book's bookmarks. The open reader holds the list. */
export async function saveBookmarks(
  id: string,
  bookmarks: Bookmark[],
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.bookmarks = bookmarks;
    await writeState(state);
  });
}

export async function saveHighlight(
  id: string,
  highlight: Omit<Highlight, "id" | "ts">,
): Promise<Highlight> {
  return withStateLock(id, async () => {
    const state = await readState(id);
    const full: Highlight = {
      ...highlight,
      id: crypto.randomUUID(),
      ts: Date.now(),
    };
    state.highlights.push(full);
    await writeState(state);
    return full;
  });
}

export async function deleteHighlight(
  id: string,
  highlightId: string,
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.highlights = state.highlights.filter((h) => h.id !== highlightId);
    await writeState(state);
  });
}

/** Delete several highlights atomically. Used when a multi-paragraph
 *  highlight group is removed via any one of its members. */
export async function deleteHighlights(
  id: string,
  highlightIds: string[],
): Promise<void> {
  if (highlightIds.length === 0) return;
  const ids = new Set(highlightIds);
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.highlights = state.highlights.filter((h) => !ids.has(h.id));
    await writeState(state);
  });
}

/** Recolour a highlight, and the rest of the selection it was made in: one
 *  selection across paragraphs is one highlight to the reader. */
export async function updateHighlightColor(
  id: string,
  highlightId: string,
  color: HighlightColor,
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    state.highlights = recolorHighlight(state.highlights, highlightId, color);
    await writeState(state);
  });
}

export async function updateHighlightNote(
  id: string,
  highlightId: string,
  note: string,
): Promise<void> {
  await withStateLock(id, async () => {
    const state = await readState(id);
    const trimmed = note.trim();
    state.highlights = state.highlights.map((h) =>
      h.id === highlightId
        ? { ...h, note: trimmed.length > 0 ? trimmed : undefined }
        : h,
    );
    await writeState(state);
  });
}
