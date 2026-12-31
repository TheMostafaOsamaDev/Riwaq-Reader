// Regression cover for the per-book state.json read-modify-write race.
//
// Every writer of `books/<id>/state.json` reads the whole file, changes one
// field, and writes the whole file back, with awaits in between. The reader's
// position save runs on a timer while the reader scrolls, so it overlaps
// whatever else the reader does: create a highlight while it is in flight and
// whichever write lands second erases the other — the new highlight is gone
// the next time the book opens, or the chapter the reader just turned to is
// undone.
import { beforeEach, describe, expect, it, vi } from "vitest";

let files: Record<string, string> = {};

/** Every FS call suspends, the way a real one does. Without it the awaits
 *  resolve in lockstep and the losing interleave never happens. */
const slow = (ms = 1) => new Promise((r) => setTimeout(r, ms));

/** Writes whose content matches this take longer — the position save, so it
 *  reads BEFORE the other writer and writes AFTER it: the interleave that
 *  loses an update, made deterministic instead of left to timer order. */
let slowWrite: RegExp | null = null;

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async (p: string) => {
    await slow();
    return p in files;
  },
  mkdir: async () => {},
  readTextFile: async (p: string) => {
    await slow();
    const v = files[p];
    if (v === undefined) throw new Error(`ENOENT ${p}`);
    return v;
  },
  writeTextFile: async (p: string, data: string) => {
    await slow(slowWrite?.test(data) ? 10 : 1);
    files[p] = data;
  },
  remove: async () => {},
  rename: async () => {},
  readFile: async () => new Uint8Array(),
  writeFile: async () => {},
  readDir: async () => [],
  copyFile: async () => {},
  stat: async () => ({ size: 0 }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => null }));
vi.mock("@tauri-apps/api/path", () => ({
  appDataDir: async () => "/app",
  join: async (...p: string[]) => p.join("/"),
}));
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => `asset://${p}`,
  invoke: async () => null,
}));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

import {
  deleteHighlight,
  saveHighlight,
  updateParagraphPosition,
  updateReadingPosition,
} from "./library";
import { bookDir, INDEX } from "./paths";

const ID = "book";
const STATE = `${bookDir(ID)}/state.json`;

const state = () => JSON.parse(files[STATE]);

const mark = {
  chapter: 2,
  paragraphIndex: 7,
  charStart: 0,
  charEnd: 4,
  text: "word",
  color: "yellow" as const,
};

describe("concurrent state.json writes", () => {
  beforeEach(() => {
    files = {
      [STATE]: JSON.stringify({
        bookId: ID,
        currentChapter: 2,
        paragraphIndex: 3,
        paragraphOffset: 0,
        highlights: [{ ...mark, id: "old", ts: 1 }],
      }),
      [INDEX]: JSON.stringify({ version: 1, books: [] }),
    };
    slowWrite = /"paragraphIndex": 40/;
  });

  it("keeps a new highlight when a position save overlaps it", async () => {
    await Promise.all([
      updateParagraphPosition(ID, 40, 0.5),
      saveHighlight(ID, mark),
    ]);

    expect(state().highlights).toHaveLength(2);
    expect(state().paragraphIndex).toBe(40);
  });

  it("keeps a highlight deleted while a position save is in flight", async () => {
    await Promise.all([
      updateParagraphPosition(ID, 40, 0.5),
      deleteHighlight(ID, "old"),
    ]);

    expect(state().highlights).toHaveLength(0);
    expect(state().paragraphIndex).toBe(40);
  });

  it("keeps a chapter change when a position save overlaps it", async () => {
    await Promise.all([
      updateParagraphPosition(ID, 40, 0.5),
      updateReadingPosition(ID, 6, 10),
    ]);

    expect(state().currentChapter).toBe(6);
  });
});
