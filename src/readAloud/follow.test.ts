import { describe, expect, it } from "vitest";
import { clearOfBars, followScroll, pagesAway, spokenOffset } from "./follow";

const view = { top: 100, bottom: 700 };

describe("following the voice", () => {
  it("leaves the page alone while the line can be read", () => {
    expect(followScroll({ top: 100, bottom: 130 }, view)).toBe(0);
    expect(followScroll({ top: 490, bottom: 520 }, view)).toBe(0);
  });

  it("moves a line near the bottom up to near the top", () => {
    expect(followScroll({ top: 520, bottom: 550 }, view)).toBe(300);
  });

  it("comes back up to a line above the page", () => {
    expect(followScroll({ top: -80, bottom: -50 }, view)).toBe(-300);
  });

  it("settles: after the move the same line needs no other", () => {
    const line = { top: 900, bottom: 930 };
    const by = followScroll(line, view);
    expect(
      followScroll({ top: line.top - by, bottom: line.bottom - by }, view),
    ).toBe(0);
  });

  it("tracks a clip inside a long sentence, and stays inside it", () => {
    const s = { start: 100, end: 400 };
    expect(spokenOffset(s, 0.5, 600, false)).toBe(300);
    expect(spokenOffset(s, 0, 600, false)).toBe(100);
    expect(spokenOffset(s, 1, 600, false)).toBe(399);
  });

  it("goes by sentence for the system voice, whose progress counts them", () => {
    expect(spokenOffset({ start: 10, end: 90 }, 0.5, 600, true)).toBe(10);
    expect(spokenOffset(null, 0.5, 600, true)).toBe(0);
  });

  it("keeps clear of the bars that are up, not the ones that are away", () => {
    const box = { top: 0, bottom: 800 };
    const bars = [
      { top: 0, bottom: 90 },
      { top: 680, bottom: 800 },
      { top: -90, bottom: 0 },
      { top: 800, bottom: 920 },
    ];
    expect(clearOfBars(box, bars)).toEqual({ top: 90, bottom: 680 });
  });

  it("finds the page a line is on, in both directions of reading", () => {
    const page = { left: 0, right: 600 };
    expect(pagesAway({ left: 40, right: 500 }, page, 656, false)).toBe(0);
    expect(pagesAway({ left: 700, right: 900 }, page, 656, false)).toBe(1);
    expect(pagesAway({ left: -600, right: -100 }, page, 656, true)).toBe(1);
    expect(pagesAway({ left: 700, right: 1200 }, page, 656, true)).toBe(-1);
  });
});
