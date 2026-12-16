import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Source, SourceNovel, SourceSection } from "./types";

// The cache subscribes to the registry on first write to auto-invalidate.
// Mock it so this test controls what "installed" looks like, and so importing
// the cache never reaches the real (Tauri-backed) registry.
let installed: Array<{ id: string; version: string }> = [];
let commit: (() => void) | null = null;
vi.mock("./registry", () => ({
  listSources: () => installed,
  subscribeExtensions: (fn: () => void) => {
    commit = fn;
    return () => {
      commit = null;
    };
  },
}));

const {
  peekHomeSections,
  loadHomeSections,
  peekNovel,
  loadNovel,
  setNovel,
  invalidateSource,
  __resetForTests,
} = await import("./sessionCache");

const SECTIONS: SourceSection[] = [{ id: "s1", title: "Hot", cards: [] }];

function novel(title: string): SourceNovel {
  return {
    title,
    author: "",
    language: "en",
    direction: "ltr",
    tags: [],
    meta: [],
    volumes: [],
  };
}

function fakeSource(
  id: string,
  calls: { sections?: () => number; novel?: () => number } = {},
): Source {
  return {
    id,
    getHomeSections: vi.fn(async () => {
      calls.sections?.();
      return SECTIONS;
    }),
    getNovel: vi.fn(async (url: string) => {
      calls.novel?.();
      return novel(`novel for ${url}`);
    }),
  } as unknown as Source;
}

beforeEach(() => {
  installed = [{ id: "src", version: "1.0.0" }];
  __resetForTests();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sessionCache", () => {
  it("peek is null until something is loaded, then serves it fresh", async () => {
    expect(peekHomeSections("src")).toBeNull();
    const src = fakeSource("src");
    const got = await loadHomeSections(src, "src");
    expect(got).toEqual(SECTIONS);
    const peeked = peekHomeSections("src");
    expect(peeked).toEqual({ value: SECTIONS, stale: false });
  });

  it("de-duplicates concurrent loads of the same key", async () => {
    let n = 0;
    const src = fakeSource("src", { novel: () => n++ });
    const [a, b] = await Promise.all([
      loadNovel(src, "src", "/x"),
      loadNovel(src, "src", "/x"),
    ]);
    expect(a).toBe(b);
    expect(n).toBe(1);
  });

  it("keys novels by source AND url", async () => {
    const src = fakeSource("src");
    await loadNovel(src, "src", "/a");
    expect(peekNovel("src", "/a")).not.toBeNull();
    expect(peekNovel("src", "/b")).toBeNull();
  });

  it("marks a value stale past the TTL and keeps serving it", async () => {
    vi.useFakeTimers();
    const src = fakeSource("src");
    await loadHomeSections(src, "src");
    expect(peekHomeSections("src")?.stale).toBe(false);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    const peeked = peekHomeSections("src");
    expect(peeked?.stale).toBe(true);
    expect(peeked?.value).toEqual(SECTIONS); // still available for instant paint
  });

  it("setNovel writes a value through without a fetch", () => {
    setNovel("src", "/p", novel("patched"));
    expect(peekNovel("src", "/p")?.value.title).toBe("patched");
  });

  it("does not cache a rejected load", async () => {
    const src = {
      id: "src",
      getNovel: vi.fn(async () => {
        throw new Error("boom");
      }),
    } as unknown as Source;
    await expect(loadNovel(src, "src", "/e")).rejects.toThrow("boom");
    expect(peekNovel("src", "/e")).toBeNull();
  });

  it("invalidateSource drops only that source's entries", async () => {
    const a = fakeSource("a");
    const b = fakeSource("b");
    await loadNovel(a, "a", "/1");
    await loadNovel(b, "b", "/1");
    invalidateSource("a");
    expect(peekNovel("a", "/1")).toBeNull();
    expect(peekNovel("b", "/1")).not.toBeNull();
  });

  it("invalidates a source whose installed version changed on a registry commit", async () => {
    const src = fakeSource("src");
    await loadNovel(src, "src", "/1"); // first write arms the subscription
    expect(peekNovel("src", "/1")).not.toBeNull();
    expect(commit).toBeTypeOf("function");

    // A plain re-list with the same identity keeps the cache.
    commit?.();
    expect(peekNovel("src", "/1")).not.toBeNull();

    // A version bump (reinstall/update) drops it.
    installed = [{ id: "src", version: "2.0.0" }];
    commit?.();
    expect(peekNovel("src", "/1")).toBeNull();
  });

  it("invalidates a source that was removed", async () => {
    const src = fakeSource("src");
    await loadNovel(src, "src", "/1");
    installed = [];
    commit?.();
    expect(peekNovel("src", "/1")).toBeNull();
  });

  it("evicts the least-recently-used novel once past the cap", () => {
    // The novels cache is bounded at 60. Write 61 distinct novels: the very
    // first one written must have been evicted, the most recent retained.
    for (let i = 0; i < 61; i++) setNovel("src", `/n${i}`, novel(`n${i}`));
    expect(peekNovel("src", "/n0")).toBeNull(); // oldest, evicted
    expect(peekNovel("src", "/n60")).not.toBeNull(); // newest, kept
    expect(peekNovel("src", "/n1")).not.toBeNull(); // still within the window
  });

  it("peek promotes a novel so an active reader's entry survives eviction", () => {
    // Fill the cache exactly to the cap, then read /n0 (promoting it to
    // most-recently-used) before one more write pushes past the cap. The
    // promoted /n0 must stay; the now-oldest /n1 is the one evicted.
    for (let i = 0; i < 60; i++) setNovel("src", `/n${i}`, novel(`n${i}`));
    expect(peekNovel("src", "/n0")).not.toBeNull(); // read = promote
    setNovel("src", "/n60", novel("n60")); // 61st write triggers one eviction
    expect(peekNovel("src", "/n0")).not.toBeNull(); // survived, was promoted
    expect(peekNovel("src", "/n1")).toBeNull(); // new LRU, evicted
  });
});
