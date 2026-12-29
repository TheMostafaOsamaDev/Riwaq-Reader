// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { coverFor } from "./bookFlight";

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

it("takes the larger cover when a book is shown twice", () => {
  const hero = cover("a", 10, 10, 120);
  cover("a", 10, 400, 80);
  expect(coverFor("a")).toBe(hero);
});

it("ignores other books, covers off screen, and a page on its way out", () => {
  cover("b", 10, 10, 100);
  cover("a", 10, 5000, 100);
  const gone = document.createElement("div");
  gone.setAttribute("aria-hidden", "true");
  document.body.append(gone);
  gone.append(cover("a", 10, 10, 100));
  expect(coverFor("a")).toBeNull();
});
