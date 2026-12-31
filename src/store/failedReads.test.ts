// A read that failed used to look like a file with nothing in it, and the next
// save made it so: 50 books became the one just imported, and a book's
// highlights went at the next scroll.
import { beforeEach, describe, expect, it, vi } from "vitest";

let files: Record<string, string> = {};
/** How many of the next reads of a path fail. */
let failing: Record<string, number> = {};

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async (p: string) => p in files,
  mkdir: async () => {},
  readTextFile: async (p: string) => {
    if (failing[p]) {
      failing[p]--;
      throw new Error("EIO");
    }
    if (!(p in files)) throw new Error("ENOENT");
    return files[p];
  },
  writeTextFile: async (p: string, d: string) => {
    files[p] = d;
  },
  rename: async (from: string, to: string) => {
    if (!(from in files)) throw new Error("ENOENT");
    files[to] = files[from];
    delete files[from];
  },
  readFile: async () => new Uint8Array(),
  writeFile: async () => {},
  remove: async () => {},
  readDir: async () => [],
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => null }));
vi.mock("@tauri-apps/api/path", () => ({
  appDataDir: async () => "/app",
  join: async (...p: string[]) => p.join("/"),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async () => null,
  convertFileSrc: (p: string) => p,
}));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

import {
  appendIndexEntry,
  type BookIndexEntry,
  getEntry,
  updateParagraphPosition,
} from "./library";
import { bookDir, INDEX, ROOT } from "./paths";
import { createShelf, listShelves } from "./shelves";

const entry = (id: string): BookIndexEntry => ({
  id,
  title: id,
  author: "",
  language: "en",
  chapterCount: 1,
  addedAt: 1,
  progress: 0,
});
const library = JSON.stringify({ version: 1, books: [entry("a"), entry("b")] });
const state = JSON.stringify({
  bookId: "a",
  currentChapter: 7,
  paragraphIndex: 3,
  highlights: [{ id: "h" }],
});
const shelves = JSON.stringify({ shelves: [{ id: "s", name: "S", order: 0 }] });

/** Each file, and a save that reads it first. */
const CASES: [string, string, string, () => Promise<unknown>][] = [
  ["the library", INDEX, library, () => appendIndexEntry(entry("new"))],
  [
    "a book's state",
    `${bookDir("a")}/state.json`,
    state,
    () => updateParagraphPosition("a", 9),
  ],
  ["the shelves", `${ROOT}/shelves.json`, shelves, () => createShelf("New")],
];

beforeEach(() => {
  files = {};
  failing = {};
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe.each(CASES)("%s", (_, path, good, save) => {
  const cut = good.slice(0, -4);
  const set = () => Object.keys(files).filter((p) => p.includes(".damaged-"));

  it("is not written over when it cannot be read", async () => {
    files[path] = good;
    failing[path] = 9;
    await expect(save()).rejects.toThrow("EIO");
    expect(files[path]).toBe(good);
  });

  it("is saved as usual when only the first read failed", async () => {
    files[path] = good;
    failing[path] = 1;
    await save();
    expect(files[path]).not.toBe(good);
    expect(set()).toEqual([]);
  });

  it("comes back from its backup when it is damaged", async () => {
    files[path] = cut;
    files[`${path}.bak`] = good;
    await save();
    const kept = files[path];
    expect(kept).toMatch(/"id": "(a|h|s)"/);
    expect(JSON.parse(kept)).toBeTruthy();
  });

  it("comes back from its backup when it is missing", async () => {
    files[`${path}.bak`] = good;
    await save();
    expect(files[path]).toMatch(/"id": "(a|h|s)"/);
  });

  it("is set aside when it is damaged and has no backup", async () => {
    files[path] = cut;
    await save();
    expect(set()).toHaveLength(1);
    expect(files[set()[0]]).toBe(cut);
  });
});

it("sets a damaged library aside once when two places read it", async () => {
  files[INDEX] = library.slice(0, -4);
  const [, , added] = await Promise.all([
    getEntry("a"),
    getEntry("b"),
    appendIndexEntry(entry("new")),
  ]);
  expect(added.id).toBe("new");
  expect((await getEntry("new"))?.id).toBe("new");
  expect(Object.keys(files).filter((p) => p.includes("damaged"))).toHaveLength(
    1,
  );
});

it("does not seed new shelves over ones that only the backup has", async () => {
  files[`${ROOT}/shelves.json.bak`] = shelves;
  expect((await listShelves()).map((s) => s.id)).toEqual(["s"]);
});

it("starts empty when there is nothing yet", async () => {
  expect(await getEntry("a")).toBeNull();
});
