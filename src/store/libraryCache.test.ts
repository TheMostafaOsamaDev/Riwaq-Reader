// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  keepUnchanged,
  loadLibrarySnapshot,
  saveLibrarySnapshot,
} from "./libraryCache";
import type { BookIndexEntry } from "./library";

const KEY = "riwaq:library-cache:v1";
const book = (id: string): BookIndexEntry =>
  ({
    id,
    title: `Book ${id}`,
    author: "A",
    language: "ar",
    chapterCount: 3,
    addedAt: 1,
    progress: 0,
  }) as BookIndexEntry;

afterEach(() => localStorage.removeItem(KEY));

describe("library snapshot", () => {
  it("is nothing on a first launch", () => {
    expect(loadLibrarySnapshot()).toBeNull();
  });

  it("gives back the library it was handed", () => {
    saveLibrarySnapshot({ books: [book("a"), book("b")], covers: { a: "x" } });
    const s = loadLibrarySnapshot();
    expect(s?.books.map((b) => b.id)).toEqual(["a", "b"]);
    expect(s?.covers).toEqual({ a: "x" });
  });

  it("ignores a corrupt or foreign entry rather than drawing garbage", () => {
    localStorage.setItem(KEY, "{not json");
    expect(loadLibrarySnapshot()).toBeNull();
    localStorage.setItem(
      KEY,
      JSON.stringify({ books: [{ nope: 1 }], covers: {} }),
    );
    expect(loadLibrarySnapshot()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ books: "x", covers: {} }));
    expect(loadLibrarySnapshot()).toBeNull();
  });

  it("drops itself instead of filling storage with a huge library", () => {
    saveLibrarySnapshot({ books: [book("a")], covers: {} });
    const huge = Array.from({ length: 4000 }, (_, i) => ({
      ...book(String(i)),
      description: "x".repeat(500),
    }));
    saveLibrarySnapshot({ books: huge, covers: {} });
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe("coming back to the library", () => {
  it("hands back the same parsed copy while the stored text is the same", () => {
    saveLibrarySnapshot({ books: [book("a")], covers: {} });
    expect(loadLibrarySnapshot()).toBe(loadLibrarySnapshot());
  });

  it("reads again when the stored text was changed underneath it", () => {
    saveLibrarySnapshot({ books: [book("a")], covers: {} });
    localStorage.setItem(
      KEY,
      JSON.stringify({ books: [book("b")], covers: {} }),
    );
    expect(loadLibrarySnapshot()?.books[0].id).toBe("b");
    // …and a save of the first text again is not skipped as "already there".
    saveLibrarySnapshot({ books: [book("a")], covers: {} });
    expect(loadLibrarySnapshot()?.books[0].id).toBe("a");
  });
});

describe("keepUnchanged", () => {
  const a = book("a");
  const b = book("b");
  const copy = (x: BookIndexEntry) => ({ ...x });

  it("returns the very same list when nothing changed", () => {
    const prev = [a, b];
    expect(keepUnchanged(prev, [copy(a), copy(b)])).toBe(prev);
  });

  it("replaces only the book that changed", () => {
    const read = { ...a, progress: 0.5 };
    const out = keepUnchanged([a, b], [read, copy(b)]);
    expect(out[0]).toBe(read);
    expect(out[1]).toBe(b);
  });

  it("follows a new order, an addition and a removal", () => {
    expect(keepUnchanged([a, b], [copy(b), copy(a)]).map((x) => x.id)).toEqual([
      "b",
      "a",
    ]);
    expect(keepUnchanged([a], [copy(a), b])).toHaveLength(2);
    expect(keepUnchanged([a, b], [copy(b)])).toEqual([b]);
  });
});
