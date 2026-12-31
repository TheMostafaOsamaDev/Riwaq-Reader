// @vitest-environment happy-dom
// Opening a book waits for the index lock, and the launch-time cover scan held
// it while it parsed every chapter of each book without a cover. With a
// 2000-chapter novel on the shelf, any book took up to 20 s to open.
import { beforeEach, expect, it, vi } from "vitest";

let files: Record<string, string> = {};
const calls: string[] = [];
/** Set to hold up the scan's reading of the archive. */
let hold: Promise<void> | null = null;
let cover = true;

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  exists: async (p: string) => p in files,
  mkdir: async () => {},
  readTextFile: async (p: string) => files[p],
  writeTextFile: async (p: string, d: string) => {
    files[p] = d;
  },
  readFile: async () => new Uint8Array(),
  writeFile: async () => {},
  remove: async () => {},
  rename: async () => {},
  readDir: async () => [],
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => null }));
vi.mock("@tauri-apps/api/path", () => ({
  appDataDir: async () => "/app",
  join: async (...p: string[]) => p.join("/"),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));

const ENTRIES: Record<string, () => string> = {
  "META-INF/container.xml": () =>
    `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>`,
  "c.opf": () =>
    `<package xmlns="http://www.idpf.org/2007/opf"><metadata/><manifest>${cover ? `<item id="i" href="art.png" media-type="image/png" properties="cover-image"/>` : ""}<item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`,
  "c1.xhtml": () => "<html><body><p>Text</p></body></html>",
  "art.png": () => "",
};
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => p,
  invoke: async (
    cmd: string,
    args: { names?: string[]; entries?: string[]; requests?: unknown[] },
  ) => {
    calls.push(`${cmd} ${JSON.stringify(args)}`);
    if (cmd === "zip_entries") return Object.keys(ENTRIES);
    if (cmd === "zip_read_texts") {
      await hold;
      const names = args.names ?? args.entries ?? [];
      return names.map((n) => ENTRIES[n]?.() ?? null);
    }
    if (cmd === "zip_extract") return [true];
    return null;
  },
}));

import { getEntry, markBookOpened, rescanCover } from "./library";
import { bookDir, INDEX } from "./paths";

const book = (id: string, coverFile?: string) => ({
  id,
  title: id,
  author: "",
  language: "en",
  chapterCount: 1,
  addedAt: 1,
  progress: 0,
  ...(coverFile ? { coverFile } : {}),
});
const shelve = (...books: object[]) => {
  files[INDEX] = JSON.stringify({ version: 1, books });
};

beforeEach(() => {
  files = { [`${bookDir("novel")}/book.epub`]: "zip" };
  shelve(book("novel"), book("other"));
  calls.length = 0;
  hold = null;
  cover = true;
});

it("does not keep another book from opening while it looks", async () => {
  let release = () => {};
  hold = new Promise((r) => {
    release = r;
  });
  const scan = rescanCover("novel", true);
  await markBookOpened("other");
  expect((await getEntry("other"))?.lastReadAt).toBeGreaterThan(1);
  release();
  expect((await scan)?.coverFile).toBe("cover.png");
  // And the scan's own save kept what was written meanwhile.
  expect((await getEntry("other"))?.lastReadAt).toBeGreaterThan(1);
});

it("reads no chapter", async () => {
  await rescanCover("novel", true);
  expect(calls.join("\n")).toContain("c.opf");
  expect(calls.join("\n")).not.toContain("c1.xhtml");
});

it("leaves a cover picked while it was looking", async () => {
  const scan = rescanCover("novel", true);
  shelve(book("novel", "cover.jpg"));
  expect(await scan).toBeNull();
  expect((await getEntry("novel"))?.coverFile).toBe("cover.jpg");
  expect(calls.join()).not.toContain("zip_extract");
});

it("writes nothing for a book deleted while it was looking", async () => {
  const scan = rescanCover("novel", true);
  shelve(book("other"));
  expect(await scan).toBeNull();
  expect(calls.join()).not.toContain("zip_extract");
});

it("changes nothing for a book that has no cover", async () => {
  cover = false;
  const before = files[INDEX];
  expect(await rescanCover("novel", true)).toBeNull();
  expect(files[INDEX]).toBe(before);
});
