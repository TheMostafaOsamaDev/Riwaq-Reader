import { expect, it } from "vitest";
import { runAt } from "./fixedSelection";

const run = (top: number, left: number, right: number) => ({
  top,
  bottom: top + 10,
  left,
  right,
});

it("beside a line, takes that line", () => {
  const page = [run(0, 20, 200), run(14, 20, 200), run(28, 20, 200)];
  expect(runAt(page, 5, 19)).toBe(1);
  expect(runAt(page, 230, 33)).toBe(2);
});

it("past the end of a short last line, stays on it", () => {
  // The line above is in two runs, as justified text is.
  const page = [run(0, 20, 100), run(0, 104, 300), run(14, 20, 60)];
  expect(runAt(page, 250, 19)).toBe(2);
});

it("does not jump to the next column from a short line", () => {
  const page = [run(0, 0, 100), run(14, 0, 20), run(14, 120, 220)];
  expect(runAt(page, 90, 19)).toBe(1);
  expect(runAt(page, 118, 19)).toBe(2);
});

it("a page with no text has no run", () => {
  expect(runAt([], 5, 5)).toBe(-1);
});
