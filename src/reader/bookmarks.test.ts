import { expect, test } from "vitest";
import {
  type Bookmark,
  bridgeDocxBookmarks,
  lineFrom,
  parseBookmarks,
  toggleBookmark,
} from "./bookmarks";

const mark = (over: Partial<Bookmark> = {}): Bookmark => ({
  id: "a",
  chapter: 0,
  paragraphIndex: 0,
  line: "",
  ts: 1,
  ...over,
});

test("only bookmarks that make sense are read back", () => {
  expect(parseBookmarks(undefined)).toEqual([]);
  expect(
    parseBookmarks([null, "x", { id: "b" }, { id: "c", chapter: -1 }]),
  ).toEqual([]);
  const [b] = parseBookmarks([{ id: "b", chapter: 3, page: "no", ts: 5 }]);
  expect(b).toEqual(mark({ id: "b", chapter: 3, ts: 5, page: undefined }));
});

test("a second press takes the bookmark away, whatever line it was on", () => {
  const spot = { chapter: 2, paragraphIndex: 7, line: "x" };
  const first = toggleBookmark(
    [],
    (b) => b.chapter === 2,
    () => spot,
  );
  expect(first.added).toBe(true);
  expect(first.list[0]).toMatchObject(spot);
  const second = toggleBookmark(
    [...first.list, mark({ chapter: 5 })],
    (b) => b.chapter === 2,
    () => ({ ...spot, paragraphIndex: 30 }),
  );
  expect(second.added).toBe(false);
  expect(second.list.map((b) => b.chapter)).toEqual([5]);
});

test("the line is the first text from there, cut at a word", () => {
  const items = [
    { src: "a.jpg" },
    { text: "  " },
    { text: "Call me Ishmael." },
  ];
  expect(lineFrom(items, 0)).toBe("Call me Ishmael.");
  expect(lineFrom(items, 3)).toBe("");
  const long = lineFrom([{ text: "word ".repeat(60) }], 0);
  expect(long).toMatch(/word…$/);
  expect(long.length).toBeLessThanOrEqual(141);
  // A language with no spaces still shows something.
  expect(lineFrom([{ text: "字".repeat(300) }], 0).length).toBe(141);
});

test("a document's bookmarks are found in both of its reading modes", () => {
  const blockMap = [
    [0, 1, 2],
    [3, 4],
  ];
  const [fromPages, fromFlow] = bridgeDocxBookmarks(
    [
      mark({ page: 6, blockId: "b4" }),
      mark({ id: "b", chapter: 1, paragraphIndex: 0 }),
    ],
    blockMap,
  );
  expect(fromPages).toMatchObject({ chapter: 1, paragraphIndex: 1, page: 6 });
  expect(fromFlow).toMatchObject({ blockId: "b3", chapter: 1 });
});
