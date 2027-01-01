// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { placeScrollTop } from "./readerProgress";

const at = (offsetTop: number) => {
  const p = document.createElement("p");
  Object.defineProperties(p, {
    offsetTop: { value: offsetTop },
    offsetHeight: { value: 200 },
  });
  return p;
};
const scroller = document.createElement("div");
scroller.style.paddingTop = "64px";
document.body.append(scroller);

it("shows a paragraph jumped to below the top bar", () => {
  expect(placeScrollTop(scroller, at(1000), 0)).toBe(936);
  expect(placeScrollTop(scroller, at(40), 0)).toBe(0);
});

it("puts a saved place back exactly where it was", () =>
  expect(placeScrollTop(scroller, at(1000), 0.25)).toBe(1050));
