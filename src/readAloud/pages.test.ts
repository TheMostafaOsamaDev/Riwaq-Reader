// Read aloud over a PDF or DOCX: page after page, past pictures, and on from
// the same words when the document is laid out again.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const said: string[] = [];
let hold = false;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => undefined),
  convertFileSrc: (p: string) => p,
}));
vi.mock("./systemVoice", () => ({
  stopSystem: () => {},
  speakSystem: (text: string, _l: string, _r: number, signal: AbortSignal) => {
    said.push(text.trim());
    if (!hold) return Promise.resolve();
    return new Promise<void>((r) =>
      signal.addEventListener("abort", () => r(), { once: true }),
    );
  },
}));
vi.mock("../store/voices", async (orig) => ({
  ...(await orig<object>()),
  voices: { state: { snapshot: {} } },
  voiceFor: () => ({ model: "system", voice: "" }),
  isSystemVoice: () => true,
  isEdgeRef: () => false,
}));

import {
  adoptReadAloudPages,
  keepForReadAloud,
  type ReadAloudPages,
  readAloud,
  startReadAloudPages,
  stopReadAloud,
} from "./controller";

const doc = (pages: string[][], over: Partial<ReadAloudPages> = {}) => ({
  id: "doc",
  title: "Doc",
  pageCount: pages.length,
  titleOf: (p: number) => `Page ${p + 1}`,
  paragraphs: async (p: number) =>
    pages[p].map((text, index) => ({ index, text, heading: false })),
  startsChapter: () => true,
  owner: {},
  ...over,
});
const until = (f: () => boolean) => vi.waitFor(() => expect(f()).toBe(true));

beforeEach(() => {
  said.length = 0;
  hold = false;
});
afterEach(() => stopReadAloud());

it("reads on across pages, past one with no text, then stops", async () => {
  await startReadAloudPages(doc([["One."], [], ["Two.", "Three."]]), 0);
  await until(() => !readAloud.state.active);
  expect(said).toEqual(["One.", "Two.", "Three."]);
});

it("starts at the paragraph asked for", async () => {
  await startReadAloudPages(doc([["One.", "Two."]]), 0, 1);
  await until(() => !readAloud.state.active);
  expect(said).toEqual(["Two."]);
});

it("says so when the pages hold no text", async () => {
  await startReadAloudPages(doc([[], []]), 0);
  await until(() => readAloud.state.error === "noText");
  expect(readAloud.state.playing).toBe(false);
});

it("goes on from the same paragraph after a new pagination", async () => {
  hold = true;
  const owner = {};
  const release = vi.fn();
  await startReadAloudPages(doc([["One."], ["Two."]], { owner }), 1);
  await until(() => said.length === 1);
  expect(keepForReadAloud(owner, release)).toBe(true);
  await adoptReadAloudPages(
    doc([["Zero."], ["One."], ["Two."]], { pageOf: () => 2 }),
  );
  expect(release).toHaveBeenCalledOnce();
  await until(() => said.length === 2);
  expect(readAloud.state.chapter).toBe(2);
  expect(said).toEqual(["Two.", "Two."]);
});

it("does not start for a book closed in the meantime", async () => {
  await startReadAloudPages(doc([["One."]], { closed: () => true }), 0);
  expect(readAloud.state.active).toBe(false);
});

it("reads the page it was fetching when the book was opened again", async () => {
  const pages = [["One."], ["Two."]];
  let close = () => {};
  const closed = new Promise<never>((_, reject) => {
    close = () => reject(new Error("file closed"));
  });
  closed.catch(() => {});
  const old = doc(pages);
  const read = old.paragraphs;
  old.paragraphs = (p) => (p === 1 ? closed : read(p));
  await startReadAloudPages(old, 0);
  await until(() => said.length === 1);
  await adoptReadAloudPages(doc(pages));
  close();
  await until(() => !readAloud.state.active);
  expect(said).toEqual(["One.", "Two."]);
});
