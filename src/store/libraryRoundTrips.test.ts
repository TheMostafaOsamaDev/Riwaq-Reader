// Each Tauri call is a round trip, and on a phone they are what opening the
// library or a book spends its time on. These pin the ones that must not
// grow with the number of books or be repeated on every read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let dataDir = "/app";
let sep = "/";
let failExists = false;
const files = new Map<string, string>();

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => `asset:${p}`,
  invoke: async () => null,
}));
vi.mock("@tauri-apps/api/path", () => ({
  appDataDir: async () => {
    calls.push("appDataDir");
    return dataDir;
  },
  join: async (...p: string[]) => {
    calls.push("join");
    return p.join(sep);
  },
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async (p: string) => {
    calls.push(`exists ${p}`);
    if (failExists) throw new Error("bridge");
    return true;
  },
  readTextFile: async (p: string) => {
    const v = files.get(p);
    if (v === undefined) throw new Error(`missing ${p}`);
    return v;
  },
  writeTextFile: async (p: string, v: string) => void files.set(p, v),
}));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

const entry = (i: number) => ({
  id: `b${i}`,
  title: "T",
  author: "A",
  language: "en",
  chapterCount: 1,
  addedAt: i,
  progress: 0,
  coverFile: "cover.jpg",
  thumbFile: "cover-thumb.webp",
});

beforeEach(() => {
  vi.resetModules();
  calls.length = 0;
  files.clear();
  dataDir = "/app";
  sep = "/";
  failExists = false;
  files.set("riwaq/library.json", JSON.stringify({ books: [entry(1)] }));
});

describe("cover paths", () => {
  it("looks the folder up once, however many books there are", async () => {
    const { coverSrcFor } = await import("./library");
    const urls = await Promise.all(
      Array.from({ length: 50 }, (_, i) => coverSrcFor(entry(i))),
    );
    expect(urls[7]).toBe("asset:/app/riwaq/books/b7/cover-thumb.webp?v=7");
    expect(calls).toEqual(["appDataDir", "join"]);
  });

  it("keeps the platform's separator", async () => {
    dataDir = "C:\\Users\\x";
    sep = "\\";
    const { coverPathFor } = await import("./library");
    expect(await coverPathFor("b1")).toBe(
      "C:\\Users\\x\\riwaq\\books\\b1\\cover-thumb.webp",
    );
  });
});

describe("the library's folders", () => {
  it("are checked once per session, not on every read", async () => {
    const { listBooks, getEntry } = await import("./library");
    await listBooks();
    await getEntry("b1");
    await getEntry("b1");
    expect(calls.filter((c) => c === "exists riwaq")).toHaveLength(1);
  });

  it("are checked again after a check that failed", async () => {
    const { getEntry } = await import("./library");
    failExists = true;
    await expect(getEntry("b1")).rejects.toThrow("bridge");
    failExists = false;
    expect((await getEntry("b1"))?.id).toBe("b1");
  });
});
