// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { coverFor, flyOpen } from "./bookFlight";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function cover(key: string, x: number, y: number, w: number): HTMLElement {
  const el = document.createElement("div");
  el.dataset.cover = key;
  el.getBoundingClientRect = () => new DOMRect(x, y, w, w * 1.5);
  document.body.append(el);
  return el;
}

it("takes the cover that was tapped when a book is shown twice", () => {
  const hero = cover("a", 10, 10, 120);
  const card = cover("a", 10, 400, 80);
  expect(coverFor("a", { x: 50, y: 450 })).toBe(card);
  expect(coverFor("a", null)).toBe(hero);
});

it("ignores other books, covers off screen, and a page on its way out", () => {
  cover("b", 10, 10, 100);
  cover("a", 10, 5000, 100);
  const gone = document.createElement("div");
  gone.setAttribute("aria-hidden", "true");
  document.body.append(gone);
  gone.append(cover("a", 10, 10, 100));
  expect(coverFor("a", null)).toBeNull();
});

it("a book nobody just tapped opens the plain way", () => {
  cover("a", 10, 10, 100);
  expect(flyOpen("a", "#fff")).toBeNull();
  expect(document.body.children.length).toBe(1);
});
