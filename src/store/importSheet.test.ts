import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lib = vi.hoisted(() => ({
  importFile: vi.fn(),
  newImportRun: vi.fn(),
  addBookToShelf: vi.fn(async () => {}),
  getEntry: vi.fn(),
  coverSrcFor: vi.fn(async () => null),
  UNSUPPORTED_FILE: "unsupported",
}));
vi.mock("./library", () => lib);

import {
  __resetBackgroundImportForTests,
  getView,
  onLibraryChanged,
} from "./backgroundImport";
import {
  __resetImportLockForTests,
  acquireImportLock,
  dismiss,
  getState as getProgress,
  isImportBusy,
} from "./importProgress";
import {
  __resetImportSheetForTests,
  addFiles,
  bookChanged,
  closeImportSheet,
  getImportSheet,
  openImportSheet,
  retryRow,
  stopRow,
} from "./importSheet";
import type { ImportReporter } from "./library";

interface Call {
  path: string;
  opts: {
    report: ImportReporter;
    signal: AbortSignal;
    name?: string;
    commitDrafts: boolean;
  };
  added(title?: string): void;
  reused(): void;
  fail(message: string): void;
}
let calls: Call[];

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};
const rows = () => getImportSheet().rows;
const statuses = () => rows().map((r) => r.status);
const files = (...names: string[]) =>
  names.map((n) => ({ path: `/b/${n}.epub` }));

beforeEach(() => {
  __resetBackgroundImportForTests();
  __resetImportSheetForTests();
  dismiss();
  __resetImportLockForTests();
  vi.clearAllMocks();
  calls = [];
  lib.newImportRun.mockResolvedValue({});
  lib.importFile.mockImplementation(
    (path: string, _run: unknown, opts: Call["opts"]) =>
      new Promise((resolve, reject) => {
        const entry = (title: string) => ({ id: `id:${path}`, title });
        opts.signal.addEventListener("abort", () => reject(opts.signal.reason));
        calls.push({
          path,
          opts,
          added: (title = "T") =>
            resolve({ kind: "added", entry: entry(title) }),
          reused: () => resolve({ kind: "reused", entry: entry("Old") }),
          fail: (m) => reject(new Error(m)),
        });
      }),
  );
});
afterEach(() => {
  __resetImportSheetForTests();
  vi.restoreAllMocks();
});

describe("import sheet", () => {
  it("imports two at a time and starts the next as one lands", async () => {
    addFiles(files("a", "b", "c"));
    await flush();
    expect(statuses()).toEqual(["copying", "copying", "waiting"]);
    calls[1].added("Bee");
    await flush();
    expect(statuses()).toEqual(["copying", "added", "copying"]);
    expect(rows()[1].title).toBe("Bee");
    calls[0].added();
    calls[2].added();
    await flush();
    expect(getImportSheet().running).toBe(false);
    expect(isImportBusy()).toBe(false);
  });

  it("puts a book on the shelf before the run is over", async () => {
    const changed = vi.fn();
    onLibraryChanged(changed);
    addFiles(files("a", "b"));
    await flush();
    calls[0].added();
    await flush();
    expect(getImportSheet().running).toBe(true);
    expect(changed).toHaveBeenCalled();
  });

  it("never asks about a PDF", async () => {
    addFiles([{ path: "/b/x.pdf" }]);
    await flush();
    expect(calls[0].opts.commitDrafts).toBe(true);
  });

  it("drives the ring from every file, and never backwards", async () => {
    addFiles(files("a", "b"));
    await flush();
    calls[0].opts.report.progress({ phase: "copy", ratio: 1 });
    const half = getProgress().overall;
    expect(half).toBeGreaterThan(0.2);
    calls[0].opts.report.progress({ phase: "copy", ratio: 0.1 });
    expect(getProgress().overall).toBe(half);
    calls[1].added();
    await flush();
    expect(getProgress().overall).toBeGreaterThan(0.5);
  });

  it("stops a waiting file and a running one, and can retry both", async () => {
    addFiles(files("a", "b", "c"));
    await flush();
    stopRow(rows()[2].id);
    stopRow(rows()[0].id);
    await flush();
    expect(statuses()).toEqual(["stopped", "copying", "stopped"]);
    expect(calls).toHaveLength(2);
    retryRow(rows()[2].id);
    calls[1].added();
    await flush();
    expect(statuses()).toEqual(["stopped", "added", "copying"]);
    calls[2].added();
    await flush();
    retryRow(rows()[0].id);
    await flush();
    calls[3].added();
    await flush();
    expect(statuses()).toEqual(["added", "added", "added"]);
  });

  it("keeps going past a failure, and knows a retry can't fix a non-book", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    addFiles(files("a", "b", "c"));
    await flush();
    calls[0].fail("unsupported");
    calls[1].fail("disk");
    await flush();
    calls[2].reused();
    await flush();
    expect(rows().map((r) => [r.status, r.retryable])).toEqual([
      ["failed", false],
      ["failed", true],
      ["reused", undefined],
    ]);
  });

  it("says how it went when the sheet was hidden, and not otherwise", async () => {
    addFiles(files("a"));
    await flush();
    calls[0].added();
    await flush();
    expect(getView().kind).toBe("idle");

    openImportSheet();
    addFiles(files("b"));
    closeImportSheet();
    await flush();
    calls[1].added("Bee");
    await flush();
    expect(getView()).toMatchObject({
      kind: "result",
      result: { added: [{ title: "Bee" }], failed: [] },
    });
  });

  it("waits for another import, then runs", async () => {
    const release = acquireImportLock();
    addFiles(files("a"));
    await flush();
    expect(statuses()).toEqual(["waiting"]);
    release?.();
    await flush();
    expect(statuses()).toEqual(["copying"]);
  });

  it("brings the running list back instead of offering a new choice", async () => {
    addFiles(files("a"));
    await flush();
    closeImportSheet();
    openImportSheet();
    expect(getImportSheet()).toMatchObject({ open: true, view: "books" });
    calls[0].added();
    await flush();
    openImportSheet();
    expect(getImportSheet()).toMatchObject({ view: "choose", rows: [] });
  });

  it("puts new and already-owned books on the shelf it was opened from", async () => {
    openImportSheet("shelf-1");
    addFiles(files("a", "b"));
    await flush();
    calls[0].added();
    calls[1].reused();
    await flush();
    expect(lib.addBookToShelf.mock.calls).toEqual([
      ["id:/b/a.epub", "shelf-1"],
      ["id:/b/b.epub", "shelf-1"],
    ]);
  });

  it("fails every file when the library can't be read, and lets go", async () => {
    lib.newImportRun.mockRejectedValue(new Error("no index"));
    addFiles(files("a", "b"));
    await flush();
    expect(statuses()).toEqual(["failed", "failed"]);
    expect(isImportBusy()).toBe(false);
  });

  it("shows a title changed from its row", async () => {
    addFiles(files("a"));
    await flush();
    calls[0].added("Draft");
    await flush();
    lib.getEntry.mockResolvedValue({ id: "id:/b/a.epub", title: "Final" });
    await bookChanged("id:/b/a.epub");
    expect(rows()[0].title).toBe("Final");
  });

  it("drops the row of a book removed from its edit screen", async () => {
    addFiles(files("a", "b"));
    await flush();
    calls[0].added();
    calls[1].added();
    await flush();
    lib.getEntry.mockResolvedValue(null);
    await bookChanged("id:/b/a.epub");
    expect(rows().map((r) => r.path)).toEqual(["/b/b.epub"]);
  });
});
