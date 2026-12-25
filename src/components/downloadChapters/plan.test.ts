import { describe, expect, it } from "vitest";
import {
  buildPlan,
  chosen,
  countNeeded,
  firstRange,
  gotStretches,
  type PlanVolume,
  positionOf,
  snapToVolume,
} from "./plan";

/** `sizes` chapters per volume, numbered from 1 across the novel. */
function novel(sizes: number[], got: number[] = [], read: number[] = []) {
  let id = 0;
  return sizes.map<PlanVolume>((size, i) => ({
    title: `Volume ${i + 1}`,
    chapters: Array.from({ length: size }, () => {
      id++;
      return {
        id,
        title: `Chapter ${id}`,
        ...(got.includes(id) ? { downloadedAt: 1 } : {}),
        ...(read.includes(id) ? { readAt: 1 } : {}),
      };
    }),
  }));
}
const none = new Set<number>();
const ids = (l: { id: number }[]) => l.map((c) => c.id);
const base = { count: 3, volumes: none, from: 0, to: 0 };

describe("the choices", () => {
  const plan = buildPlan(novel([5, 5], [2, 7], [1, 2, 3]), new Set([6]));

  it("the whole novel is all but what is downloaded or queued", () => {
    expect(ids(chosen(plan, { ...base, choice: "all" }))).toEqual([
      1, 3, 4, 5, 8, 9, 10,
    ]);
  });
  it("unread leaves out what was read", () => {
    expect(ids(chosen(plan, { ...base, choice: "unread" }))).toEqual([
      4, 5, 8, 9, 10,
    ]);
  });
  it("the next few start after the reader's place and count only new ones", () => {
    expect(ids(chosen(plan, { ...base, choice: "next" }))).toEqual([4, 5, 8]);
  });
  it("volumes need not be next to each other", () => {
    const three = buildPlan(novel([2, 2, 2], [5]), none);
    const volumes = new Set([2, 0]);
    expect(ids(chosen(three, { ...base, choice: "volumes", volumes }))).toEqual(
      [1, 2, 6],
    );
    expect(three.volumes.map((v) => [v.got, v.need])).toEqual([
      [0, 2],
      [0, 2],
      [1, 1],
    ]);
  });
  it("a range includes both ends", () => {
    const range = { ...base, from: 4, to: 7 };
    expect(ids(chosen(plan, { ...range, choice: "range" }))).toEqual([5, 8]);
    expect(countNeeded(plan, 4, 7)).toBe(2);
  });
  it("a range starts at the first chapter left past the reader's place", () => {
    expect(firstRange(plan)).toEqual({ from: 3, to: 9 });
    expect(firstRange(buildPlan(novel([3], [1, 2, 3]), none))).toEqual({
      from: 0,
      to: 2,
    });
  });
});

it("a typed number finds its chapter, or the one before a gap", () => {
  const volumes = novel([5, 5, 5]);
  volumes.splice(1, 1);
  const plan = buildPlan(volumes, none);
  expect(positionOf(plan, 12)).toBe(6);
  expect(positionOf(plan, 8)).toBe(4);
  expect(positionOf(plan, 999)).toBe(9);
  expect(positionOf(plan, 0)).toBe(0);
});

it("a dragged end is pulled onto the edge of a volume, but not everywhere", () => {
  const plan = buildPlan(novel([100, 100, 100]), none);
  expect(snapToVolume(plan, 103, "from", 10)).toBe(100);
  expect(snapToVolume(plan, 195, "to", 10)).toBe(199);
  expect(snapToVolume(plan, 150, "from", 10)).toBe(150);
  // Volumes of four chapters under a reach of ten can still be entered.
  const short = buildPlan(novel(Array(50).fill(4)), none);
  expect(snapToVolume(short, 6, "from", 10)).toBe(6);
});

it("scattered downloads in a huge novel stay a few marks", () => {
  const got = Array.from({ length: 2500 }, (_, i) => i * 2 + 1);
  const volumes = novel([5000]);
  const set = new Set(got);
  for (const c of volumes[0].chapters) if (set.has(c.id)) c.downloadedAt = 1;
  expect(gotStretches(buildPlan(volumes, none)).length).toBeLessThanOrEqual(80);
  expect(gotStretches(buildPlan(novel([4], [1, 2]), none))).toEqual([
    { start: 0, end: 0.5 },
  ]);
});
