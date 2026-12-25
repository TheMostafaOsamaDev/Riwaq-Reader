import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SourceSearchResult } from "./types";

type Answer = { ok: (r: Partial<SourceSearchResult>) => void; no: () => void };
let asked: { id: string; query: string; page: number; answer: Answer }[] = [];
vi.mock("./registry", () => ({
  getSource: (id: string) => ({
    search: (query: string, page = 1) =>
      new Promise((resolve, reject) => {
        asked.push({
          id,
          query,
          page,
          answer: {
            ok: (r) =>
              resolve({ cards: [], hasMore: false, query, page, ...r }),
            no: () => reject(new Error("down")),
          },
        });
      }),
  }),
}));

const {
  __resetForTests,
  clearSites,
  getGlobalSearch,
  groupFound,
  loadMore,
  retrySites,
  selectAllSites,
  startSearch,
  titleKey,
  toggleSite,
} = await import("./globalSearch");

const card = (title: string, url = `/${title}`) => ({ title, url });
const settle = () => new Promise((r) => setTimeout(r));
const ids = ["a", "b", "c"];
const last = (id: string) => {
  const hit = [...asked].reverse().find((x) => x.id === id);
  if (!hit) throw new Error(`${id} was not asked`);
  return hit.answer;
};
const titles = () => getGlobalSearch().found.map((f) => f.card.title);

beforeEach(() => {
  __resetForTests();
  asked = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("searching every website", () => {
  it("keeps results in the order the websites answered", async () => {
    startSearch("x", ids);
    last("c").ok({ cards: [card("from c")] });
    await settle();
    last("a").ok({ cards: [card("from a")] });
    await settle();
    expect(titles()).toEqual(["from c", "from a"]);
    expect(getGlobalSearch().sites.b.status).toBe("waiting");
  });

  it("asks nobody again when the same search comes back on screen", () => {
    startSearch("x", ids);
    startSearch("x", ids);
    expect(asked).toHaveLength(3);
    startSearch("x", [...ids, "new"]);
    expect(asked[asked.length - 1]?.id).toBe("new");
    startSearch("x", ids, { fresh: true });
    expect(asked).toHaveLength(7);
  });

  it("drops an answer to an earlier search", async () => {
    startSearch("old", ["a"]);
    const old = last("a");
    startSearch("new", ["a"]);
    old.ok({ cards: [card("stale")] });
    await settle();
    expect(titles()).toEqual([]);
  });

  it("keeps the others when one website fails, and can ask it again", async () => {
    startSearch("x", ["a", "b"]);
    last("a").no();
    last("b").ok({ cards: [card("n")] });
    await settle();
    expect(getGlobalSearch().sites.a.status).toBe("failed");
    expect(titles()).toEqual(["n"]);
    retrySites(["a"]);
    last("a").ok({ cards: [card("m")] });
    await settle();
    expect(titles()).toEqual(["n", "m"]);
  });

  it("gives up on a silent website but still takes its late answer, once", async () => {
    vi.useFakeTimers();
    try {
      startSearch("x", ["a"]);
      const first = last("a");
      vi.advanceTimersByTime(46_000);
      expect(getGlobalSearch().sites.a.status).toBe("failed");
      retrySites(["a"]);
      const second = last("a");
      vi.useRealTimers();
      first.ok({ cards: [card("n")] });
      await settle();
      second.ok({ cards: [card("n")] });
      await settle();
      expect(titles()).toEqual(["n"]);
      expect(getGlobalSearch().sites.a.status).toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds the next page, without what it already had", async () => {
    startSearch("x", ["a", "b"]);
    last("a").ok({ cards: [card("1")], hasMore: true });
    last("b").ok({ cards: [card("z")] });
    await settle();
    void loadMore(["a", "b"]);
    expect(asked[asked.length - 1]).toMatchObject({ id: "a", page: 2 });
    last("a").ok({ cards: [card("1"), card("2")], page: 2 });
    await settle();
    expect(titles()).toEqual(["1", "z", "2"]);
  });

  it("lets a failed next page be asked for again", async () => {
    startSearch("x", ["a"]);
    last("a").ok({ cards: [card("1")], hasMore: true });
    await settle();
    void loadMore(["a"]);
    last("a").no();
    await settle();
    expect(getGlobalSearch().sites.a).toMatchObject({
      status: "done",
      loadingMore: false,
      page: { hasMore: true },
    });
  });
});

describe("choosing websites", () => {
  it("does not ask a website that is off until it is turned on", () => {
    toggleSite("b");
    startSearch("x", ids);
    expect(asked.map((x) => x.id)).toEqual(["a", "c"]);
    toggleSite("b");
    expect(asked.map((x) => x.id)).toEqual(["a", "c", "b"]);
  });

  it("does not ask again for a website turned off and back on", () => {
    startSearch("x", ids);
    toggleSite("b");
    toggleSite("b");
    expect(asked).toHaveLength(3);
  });

  it("clears all, then picks two together, then all again", () => {
    startSearch("x", ids);
    clearSites(ids);
    toggleSite("a");
    toggleSite("c");
    expect([...getGlobalSearch().off]).toEqual(["b"]);
    selectAllSites(ids);
    expect(getGlobalSearch().off.size).toBe(0);
  });

  it("keeps the choice for the next search, unless nothing is on", () => {
    startSearch("x", ids);
    toggleSite("b");
    startSearch("y", ids);
    expect([...getGlobalSearch().off]).toEqual(["b"]);
    clearSites(ids);
    startSearch("z", ids);
    expect(getGlobalSearch().off.size).toBe(0);
  });
});

describe("one language's websites", () => {
  // The page passes only the ids the chosen language leaves.
  it("asks the others once the language lets them back in", () => {
    startSearch("x", ["a", "b"]);
    startSearch("x", ids);
    expect(asked.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("leaves other languages' switches alone in All and Clear all", () => {
    startSearch("x", ids);
    toggleSite("c");
    clearSites(["a", "b"]);
    expect([...getGlobalSearch().off].sort()).toEqual(["a", "b", "c"]);
    selectAllSites(["a", "b"]);
    expect([...getGlobalSearch().off]).toEqual(["c"]);
  });
});

describe("joining the same novel", () => {
  const from = (sourceId: string, title: string, url?: string) => ({
    sourceId,
    card: card(title, url),
  });

  it("reads the same title through the ways websites write it", () => {
    expect(titleKey("Shadow  Slave!")).toBe(titleKey("shadow slave"));
    expect(titleKey("رواية إمبراطور الظلال")).toBe(titleKey("امبراطور الظلال"));
    expect(titleKey("القسّ المجنون")).toBe(titleKey("القس المجنون"));
    expect(titleKey("رواية")).not.toBe("");
    expect(titleKey("Shadow Slave")).not.toBe(titleKey("Shadow Slave 2"));
  });

  it("makes one cover of a title several websites have", () => {
    const groups = groupFound([
      from("a", "Shadow Slave"),
      from("b", "Other"),
      from("b", "shadow slave"),
    ]);
    expect(groups.map((g) => g.offers.map((o) => o.sourceId))).toEqual([
      ["a", "b"],
      ["b"],
    ]);
  });

  it("keeps two novels of one website apart, even under one title", () => {
    const groups = groupFound([from("a", "X", "/1"), from("a", "X", "/2")]);
    expect(groups).toHaveLength(2);
    expect(new Set(groups.map((g) => g.key)).size).toBe(2);
  });

  it("does not join titles that are only punctuation", () => {
    expect(
      groupFound([from("a", "???", "/1"), from("b", "!!!", "/2")]),
    ).toHaveLength(2);
  });
});
