// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { readingOrder } from "./textLayerOrder";

const line = (top: number, left = 0, right = 100) => ({
  top,
  bottom: top + 10,
  left,
  right,
});

it("leaves a page stored in reading order alone", () => {
  expect(readingOrder([line(0), line(12), line(24), line(36)])).toEqual([
    0, 1, 2, 3,
  ]);
});

it("puts a caption stored last where it sits on the page", () => {
  expect(readingOrder([line(0), line(60), line(72), line(40, 20, 60)])).toEqual(
    [0, 3, 1, 2],
  );
});

it("does not mix side-by-side columns", () => {
  const left = [line(0, 0, 45), line(12, 0, 45), line(24, 0, 45)];
  const right = [line(0, 55, 100), line(12, 55, 100), line(24, 55, 100)];
  expect(readingOrder([...left, ...right])).toEqual([0, 1, 2, 3, 4, 5]);
});

it("keeps a line's runs together, in the order stored", () => {
  // Stored: two lines, then a two-run heading that belongs above them.
  expect(
    readingOrder([line(20), line(32), line(0, 0, 40), line(0, 43, 80)]),
  ).toEqual([2, 3, 0, 1]);
  // A right-to-left line's runs go leftwards.
  expect(readingOrder([line(0, 60, 100), line(0, 0, 57)])).toEqual([0, 1]);
});

it("works on rects whose sides are getters, as the browser's are", () => {
  const rect = (y: number) => new DOMRectReadOnly(0, y, 100, 10);
  expect(readingOrder([rect(20), rect(32), rect(0)])).toEqual([2, 0, 1]);
});
