// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NavMove } from "../store/navigation";
import { PageSwap } from "./PageSwap";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

let seq = 0;
let keep: string | undefined;
const show = (
  key: string,
  group: string,
  move: NavMove,
  layout: "mobile" | "desktop" = "mobile",
) =>
  act(() =>
    root.render(
      <PageSwap
        layout={layout}
        viewKey={key}
        group={group}
        move={move}
        seq={++seq}
        background="#fff"
        keep={keep}
      >
        <p>{key}</p>
      </PageSwap>,
    ),
  );
const slot = (text: string) =>
  [...host.querySelectorAll("p")].find((p) => p.textContent === text)
    ?.parentElement as HTMLElement;

it("a sub page starts below, over the page it came from", () => {
  show("profile", "profile", "none");
  show("settings", "profile", "push");
  expect(slot("settings").style.transform).toBe("translateY(14%)");
  expect(Number(slot("settings").style.zIndex)).toBeGreaterThan(
    Number(slot("profile").style.zIndex),
  );
});

it("going back lifts the leaving page off the one underneath", () => {
  show("settings", "profile", "none");
  show("profile", "profile", "pop");
  expect(slot("profile").style.transform).toBe("scale(0.93)");
  expect(Number(slot("settings").style.zIndex)).toBeGreaterThan(
    Number(slot("profile").style.zIndex),
  );
});

it("main pages swell on the phone, and only fade in on the desktop", () => {
  show("library", "library", "none");
  show("store", "store", "push");
  expect(slot("store").style.transform).toBe("scale(0.94)");
  act(() => vi.advanceTimersByTime(1000));
  show("library", "library", "push", "desktop");
  expect(slot("library").style.transform).toBe("");
  expect(slot("library").style.opacity).toBe("0");
  // The old one stays whole beneath it, so the window never shows through.
  expect(slot("store").style.opacity).toBe("");
});

it("lands at rest with only the new page, frames or no frames", () => {
  show("library", "library", "none");
  show("store", "store", "push");
  act(() => vi.advanceTimersByTime(1000));
  expect(host.textContent).toBe("store");
  expect(slot("store").style.transform).toBe("");
});

it("holds on to the kept page, the same one, out of sight", () => {
  keep = "library";
  show("library", "library", "none");
  const library = slot("library");
  // Each way the order of the keys can fall, and two pages deep.
  for (const other of ["store", "downloads"]) {
    show(other, other, "push");
    // Seen leaving, the first time; already away, the second.
    expect(library.style.visibility).toBe(other === "store" ? "" : "hidden");
    act(() => vi.advanceTimersByTime(1000));
    expect(library.style.visibility).toBe("hidden");
    expect(library.hasAttribute("inert")).toBe(true);
    expect(library.getAttribute("aria-hidden")).toBe("true");
  }
  expect(host.querySelectorAll("p").length).toBe(2);
  const moved = vi.spyOn(Node.prototype, "insertBefore");
  show("library", "library", "push");
  expect(moved.mock.calls.some(([n]) => n === library)).toBe(false);
  moved.mockRestore();
  act(() => vi.advanceTimersByTime(1000));
  expect(slot("library")).toBe(library);
  expect(library.style.visibility).toBe("");
  expect(library.hasAttribute("inert")).toBe(false);
  expect(library.hasAttribute("aria-hidden")).toBe(false);
  expect(host.textContent).toBe("library");
  keep = undefined;
});
