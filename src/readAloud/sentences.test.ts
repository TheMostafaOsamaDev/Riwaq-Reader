import { describe, expect, it } from "vitest";
import { groupSentences, type SentenceSpan } from "./sentences";

const spans = (...lens: number[]): SentenceSpan[] => {
  let at = 0;
  return lens.map((n) => ({ start: at, end: (at += n) }));
};

describe("groupSentences", () => {
  it("starts with a short clip and keeps sentences whole", () => {
    const g = groupSentences(spans(60, 70, 200, 200, 90));
    expect(g[0]).toEqual({ from: 0, to: 2 });
    expect(g[1]).toEqual({ from: 2, to: 4 });
    expect(g[g.length - 1].to).toBe(5);
  });
  it("tiles every sentence exactly once", () => {
    const s = spans(30, 500, 10, 10, 400, 5);
    const g = groupSentences(s);
    expect(g[0].from).toBe(0);
    expect(g[g.length - 1].to).toBe(s.length);
    g.slice(1).forEach((x, i) => expect(x.from).toBe(g[i].to));
  });
  it("leaves a short paragraph as one clip", () => {
    expect(groupSentences(spans(40, 30))).toEqual([{ from: 0, to: 2 }]);
    expect(groupSentences([])).toEqual([]);
  });
});
