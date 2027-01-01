import { beforeEach, expect, it, vi } from "vitest";
import type { BookIndexEntry, Highlight } from "../store/library";
import {
  deletePassage,
  loadPassages,
  openPassage,
  passages,
  passagesDocument,
} from "./passages";

const files: Record<string, Highlight[]> = {};
const calls = vi.hoisted(() => ({
  deleted: [] as unknown[],
  opened: [] as unknown[],
}));
vi.mock("../store/library", () => ({
  readHighlights: async (id: string) => {
    if (!files[id]) throw new Error("damaged");
    return files[id];
  },
  deleteHighlights: async (...a: unknown[]) => calls.deleted.push(a),
  openAtHighlight: async (...a: unknown[]) => calls.opened.push(a),
}));
vi.mock("../store/navigation", () => ({
  goReader: (id: string) => calls.opened.push(id),
  openOverlay: (o: unknown) => calls.opened.push(o),
}));
const streams = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../store/streamState", () => ({
  streamStateKey: (a: string, b: string) => `${a}|${b}`,
  readStreamState: (k: string) => streams.get(k) ?? null,
  writeStreamState: (k: string, v: unknown) => streams.set(k, v),
}));

const h = (id: string, ts: number, more: Partial<Highlight> = {}) =>
  ({
    id,
    ts,
    text: `text ${id}`,
    chapter: 0,
    paragraphIndex: 0,
    charStart: 0,
    charEnd: 5,
    color: "yellow",
    ...more,
  }) as Highlight;
const book = (id: string, more = {}) =>
  ({ id, title: `Book ${id}`, author: "A", ...more }) as BookIndexEntry;
const web = book("w", { kind: "source", sourceId: "s", novelUrl: "u" });

beforeEach(() => {
  passages.reset();
  streams.clear();
  calls.deleted.length = calls.opened.length = 0;
  files.a = [
    h("1", 10, { groupId: "g", paragraphIndex: 3, note: " why " }),
    h("2", 10, { groupId: "g", paragraphIndex: 4 }),
    h("3", 30),
  ];
  streams.set("s|u", { currentChapter: 0, highlights: [h("4", 20)] });
});

it("collects every book's, newest first, and survives one it can't read", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await loadPassages([book("a"), book("gone"), web]);
  const { loaded, list } = passages.state;
  expect(loaded).toBe(true);
  expect(list.map((p) => p.text)).toEqual([
    "text 3",
    "text 4",
    "text 1\ntext 2",
  ]);
  expect(list[2]).toMatchObject({ note: "why", ids: ["1", "2"] });
});

it("deletes all of a highlight, from its book or its web novel", async () => {
  await loadPassages([book("a"), web]);
  const [, fromWeb, grouped] = passages.state.list;
  await deletePassage(grouped);
  expect(calls.deleted).toEqual([["a", ["1", "2"]]]);
  await deletePassage(fromWeb);
  expect(streams.get("s|u")).toMatchObject({ highlights: [] });
  expect(passages.state.list.map((p) => p.text)).toEqual(["text 3"]);
});

it("opens a web novel where the highlight is", async () => {
  streams.set("s|u", {
    currentChapter: 0,
    highlights: [h("4", 20, { chapter: 7, paragraphIndex: 2 })],
  });
  await loadPassages([web]);
  await openPassage(passages.state.list[0]);
  expect(streams.get("s|u")).toMatchObject({
    currentChapter: 7,
    paragraphIndex: 2,
  });
  expect(calls.opened).toEqual([
    { kind: "stream", sourceId: "s", novelUrl: "u" },
  ]);
});

it("exports them book by book, in reading order", async () => {
  files.a = [h("2", 9, { chapter: 2, note: "n" }), h("1", 1, { chapter: 1 })];
  await loadPassages([book("a")]);
  expect(
    passagesDocument(passages.state.list, (p) => `ch ${p.first.chapter}`),
  ).toBe("# Book a — A\n\n> text 1\n\n— ch 1\n\n> text 2\n\nn\n\n— ch 2\n");
});
