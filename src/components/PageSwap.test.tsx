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

it("main pages swell, and less on the desktop", () => {
  show("library", "library", "none");
  show("store", "store", "push");
  expect(slot("store").style.transform).toBe("scale(0.94)");
  act(() => vi.advanceTimersByTime(1000));
  show("library", "library", "push", "desktop");
  expect(slot("library").style.transform).toBe("scale(0.985)");
});

it("lands at rest with only the new page, frames or no frames", () => {
  show("library", "library", "none");
  show("store", "store", "push");
  act(() => vi.advanceTimersByTime(1000));
  expect(host.textContent).toBe("store");
  expect(slot("store").style.transform).toBe("");
});
