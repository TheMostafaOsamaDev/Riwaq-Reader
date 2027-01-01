// The profile's files: what is written, what survives, and what is never lost.
import { beforeEach, describe, expect, it, vi } from "vitest";

let files: Record<string, string> = {};
let failReads = false;
let failWrites = false;
const slow = () => new Promise((r) => setTimeout(r, 1));

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async (p: string) => p in files,
  mkdir: async () => {},
  readTextFile: async (p: string) => {
    await slow();
    if (failReads) throw new Error("EIO");
    if (!(p in files)) throw new Error(`ENOENT ${p}`);
    return files[p];
  },
  writeTextFile: async (p: string, data: string) => {
    await slow();
    if (failWrites) throw new Error("ENOSPC");
    files[p] = data;
  },
  rename: async (a: string, b: string) => {
    files[b] = files[a];
    delete files[a];
  },
  remove: async (p: string) => {
    for (const f of Object.keys(files)) {
      if (f === p || f.startsWith(`${p}/`)) delete files[f];
    }
  },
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
vi.mock("../store/legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

import {
  type BookIndexEntry,
  listBooks,
  setBookFavorite,
  updateBookStatus,
} from "../store/library";
import {
  activity,
  clearActivity,
  flushActivity,
  loadActivity,
  recordTime,
  removeBook,
  resetActivityForTests,
} from "./activityStore";
import { historyDocument } from "./exportHistory";
import {
  IMAGE_CENTER,
  loadProfile,
  parseProfile,
  profile,
  resetProfileForTests,
  updateProfile,
} from "./profileStore";

const LOG = "riwaq/reading.json";
const target = { id: "a", title: "A", author: "Au" };
const NOON = new Date(2026, 11, 24, 12);
const read = (seconds: number) =>
  recordTime({ kind: "read", seconds, target }, NOON);
const book = (over: Partial<BookIndexEntry>) =>
  ({
    id: "a",
    title: "A",
    author: "Au",
    addedAt: 1,
    progress: 0,
    ...over,
  }) as BookIndexEntry;
const library = (...books: BookIndexEntry[]) => {
  files["riwaq/library.json"] = JSON.stringify({ version: 1, books });
};

beforeEach(() => {
  files = {};
  failReads = false;
  failWrites = false;
  resetActivityForTests();
  resetProfileForTests();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the reading log", () => {
  it("adds time recorded before the file was read to what is in it", async () => {
    read(60);
    await flushActivity();
    resetActivityForTests();
    read(30);
    await loadActivity();
    expect(activity.state.log.days["2026-12-24"].a).toEqual([90, 0]);
  });

  it("never writes over a log it could not read", async () => {
    read(60);
    await flushActivity();
    const before = files[LOG];
    resetActivityForTests();
    failReads = true;
    read(30);
    await flushActivity();
    expect(files[LOG]).toBe(before);
    // Once it can be read, nothing has been lost.
    failReads = false;
    await flushActivity();
    expect(JSON.parse(files[LOG]).days["2026-12-24"].a).toEqual([90, 0]);
  });

  it("sets a damaged file aside instead of replacing it", async () => {
    files[LOG] = "{ not json";
    read(60);
    await flushActivity();
    const aside = Object.keys(files).find((f) => f.includes("damaged"));
    expect(aside && files[aside]).toBe("{ not json");
    expect(JSON.parse(files[LOG]).days["2026-12-24"].a).toEqual([60, 0]);
  });

  it("keeps time to save again after a failed write", async () => {
    read(60);
    failWrites = true;
    await flushActivity();
    failWrites = false;
    await flushActivity();
    expect(JSON.parse(files[LOG]).days["2026-12-24"].a).toEqual([60, 0]);
  });
});

describe("finished books", () => {
  it("dates a finish once, and forgets it when the mark is taken off", async () => {
    library(book({}));
    await updateBookStatus("a", "finished");
    const at = (await listBooks())[0].finishedAt;
    expect(at).toBeGreaterThan(0);
    await updateBookStatus("a", "finished");
    expect((await listBooks())[0].finishedAt).toBe(at);
    await updateBookStatus("a", "reading");
    expect((await listBooks())[0].finishedAt).toBeUndefined();
  });

  it("deleting one keeps it in the year's count, through a clear too", async () => {
    library(book({ status: "finished", finishedAt: 5000 }), book({ id: "b" }));
    await removeBook("a");
    await removeBook("b");
    expect(await listBooks()).toEqual([]);
    read(60);
    await clearActivity();
    const saved = JSON.parse(files[LOG]);
    expect(saved.days).toEqual({});
    expect(saved.finished).toEqual({ a: 5000 });
    expect(saved.books.a.title).toBe("A");
  });

  it("shows a new picture before it is written, and keeps it after", async () => {
    await loadProfile();
    const picture = { blob: new Blob(["x"]), ext: "jpg" };
    const saving = updateProfile({ name: "Mona" }, { picture });
    await Promise.resolve();
    await vi.waitFor(() => expect(profile.state.pictureSrc).toMatch(/^blob:/));
    const shown = profile.state.pictureSrc;
    await saving;
    expect(profile.state.pictureSrc).toBe(shown);
    expect(profile.state.data.picture).toMatch(/^picture-\d+\.jpg$/);
    // Another change leaves the picture on screen alone.
    await updateProfile({ goalBooks: 20 });
    expect(profile.state.pictureSrc).toBe(shown);
  });

  it("keeps the picture's position, and starts a new picture centred", async () => {
    await loadProfile();
    const picture = { blob: new Blob(["x"]), ext: "jpg" };
    const pictureAt = { x: 12.34, y: 80, zoom: 1.5 };
    await updateProfile({ pictureAt }, { picture });
    expect(profile.state.data.pictureAt).toEqual({ x: 12.3, y: 80, zoom: 1.5 });
    await updateProfile({ name: "Mona" });
    expect(profile.state.data.pictureAt.y).toBe(80);
    await updateProfile({}, { picture });
    expect(profile.state.data.pictureAt).toEqual(IMAGE_CENTER);
  });

  it("reads a cover saved with only its height, and damaged positions", () => {
    const cover = { kind: "image", file: "cover-1.jpg", y: 20 };
    const p = parseProfile({ cover, pictureAt: { x: "a", y: 900, zoom: -1 } });
    expect(p?.cover).toEqual({ ...cover, x: 50, zoom: 1 });
    expect(p?.pictureAt).toEqual({ x: 50, y: 100, zoom: 1 });
  });

  it("puts the old picture back when the new one can't be saved", async () => {
    await loadProfile();
    const before = profile.state;
    failWrites = true;
    const picture = { blob: new Blob(["x"]), ext: "jpg" };
    await expect(updateProfile({}, { picture })).rejects.toThrow();
    expect(profile.state.pictureSrc).toBe(before.pictureSrc);
    expect(profile.state.data).toEqual(before.data);
  });

  it("says so when the history could not be cleared", async () => {
    read(60);
    await flushActivity();
    failWrites = true;
    await expect(clearActivity()).rejects.toThrow();
  });
});

it("a favorite is dated, and taking it off leaves no trace", async () => {
  library(book({}));
  await setBookFavorite("a", true);
  expect((await listBooks())[0].favoriteAt).toBeGreaterThan(0);
  await setBookFavorite("a", false);
  expect("favoriteAt" in (await listBooks())[0]).toBe(false);
});

it("the profile is saved and read back", async () => {
  await updateProfile({ name: "Mona", goalBooks: 20 });
  resetProfileForTests();
  await loadProfile();
  expect(profile.state.data).toMatchObject({ name: "Mona", goalBooks: 20 });
});

it("the export names books, deleted ones included", async () => {
  await loadProfile();
  read(90);
  const doc = historyDocument(activity.state.log, profile.state.data, [
    book({ id: "b", title: "B", finishedAt: NOON.getTime() }),
  ]);
  expect(doc.readingTime).toEqual([
    {
      date: "2026-12-24",
      title: "A",
      author: "Au",
      readingSeconds: 90,
      listeningSeconds: 0,
    },
  ]);
  expect(doc.finished).toEqual([
    { title: "B", author: "Au", date: "2026-12-24" },
  ]);
});
