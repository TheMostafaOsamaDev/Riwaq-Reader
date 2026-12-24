// @vitest-environment happy-dom
//
// The library's long-press book menu on a touch screen: the shared bottom
// sheet (MobileSheet), so it drags, springs and closes on Back like every
// other sheet in the app, instead of the old pair of floating cards that did
// none of that. An action runs once the sheet has slid away, as before.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../i18n/en";
import { I18nProvider } from "../i18n/I18nProvider";
import { MOTION, setReduceMotionOverride } from "../styles/motion";
import { THEMES } from "../styles/tokens";
import { ContextMenu } from "./ContextMenu";

let host: HTMLDivElement;
let root: Root;
let calls: string[];
const handlers = () => ({
  onPickStatus: vi.fn(() => calls.push("status")),
  onEdit: vi.fn(() => calls.push("edit")),
  onDelete: vi.fn(() => calls.push("delete")),
  onClose: vi.fn(() => calls.push("close")),
});

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  // The touch path: ContextMenu falls back to maxTouchPoints when the media
  // query reports a hover-capable pointer.
  Object.defineProperty(navigator, "maxTouchPoints", {
    configurable: true,
    value: 5,
  });
  setReduceMotionOverride("on");
  calls = [];
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setReduceMotionOverride("auto");
  Object.defineProperty(navigator, "maxTouchPoints", {
    configurable: true,
    value: 0,
  });
});

function render(h: ReturnType<typeof handlers>) {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <ContextMenu
          theme={THEMES.sepia}
          x={10}
          y={10}
          title="A Book"
          author="An Author"
          status="reading"
          favorite={false}
          onToggleFavorite={() => {}}
          onStats={() => {}}
          {...h}
        />
      </I18nProvider>,
    );
  });
}

const buttonWith = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find(
    (b) => b.textContent?.includes(label),
  );

describe("ContextMenu on touch", () => {
  it("opens as the shared bottom sheet", () => {
    render(handlers());
    expect(document.querySelector("[data-sheet-box]")).not.toBeNull();
    expect(buttonWith("Cancel")).toBeUndefined();
    expect(document.body.textContent).toContain("A Book");
    expect(buttonWith("Edit book info")).toBeDefined();
  });

  it("Edit runs after the sheet has closed", () => {
    const h = handlers();
    render(h);
    act(() => buttonWith("Edit book info")?.click());
    expect(calls).toEqual(["edit", "close"]);
    expect(h.onEdit).toHaveBeenCalledOnce();
    expect(h.onClose).toHaveBeenCalledOnce();
  });

  it("Back closes it without running an action", () => {
    const h = handlers();
    render(h);
    act(() => window.history.back());
    expect(h.onClose).toHaveBeenCalledOnce();
    expect(h.onEdit).not.toHaveBeenCalled();
    expect(h.onDelete).not.toHaveBeenCalled();
  });

  it("tapping the dimmed library closes it", () => {
    const h = handlers();
    render(h);
    const scrim = document.querySelector<HTMLElement>("[data-sheet-scrim]");
    act(() => {
      scrim?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      scrim?.click();
    });
    expect(h.onClose).toHaveBeenCalledOnce();
    expect(h.onDelete).not.toHaveBeenCalled();
  });

  it("the long-press's own lift does not close it", () => {
    // The click after the lift lands on the scrim now covering the book.
    const h = handlers();
    render(h);
    act(() =>
      document.querySelector<HTMLElement>("[data-sheet-scrim]")?.click(),
    );
    expect(h.onClose).not.toHaveBeenCalled();
  });

  it("the first row makes the book a favorite", async () => {
    const h = { ...handlers(), onToggleFavorite: vi.fn(), onStats: vi.fn() };
    render(h);
    const rows = [
      ...document.querySelectorAll<HTMLElement>("button, [role=menuitem]"),
    ].filter((b) =>
      /Favorites|favorites|Status|Edit/.test(b.textContent ?? ""),
    );
    expect(rows[0].textContent).toContain(en["favorites.add"]);
    act(() => rows[0].click());
    await act(() => new Promise((r) => setTimeout(r, MOTION.fast + 50)));
    expect(h.onToggleFavorite).toHaveBeenCalledOnce();
    expect(h.onEdit).not.toHaveBeenCalled();
  });
});

describe("the desktop book menu's keyboard", () => {
  const key = (k: string) =>
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: k,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  beforeEach(() => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
  });

  // Each row by its place: an index that drifted would run its neighbour.
  it.each([
    [0, "favorite"],
    [2, "stats"],
    [3, "edit"],
    [4, "delete"],
  ])("row %i runs %s", async (steps, name) => {
    const h = {
      ...handlers(),
      onToggleFavorite: vi.fn(() => calls.push("favorite")),
      onStats: vi.fn(() => calls.push("stats")),
    };
    render(h);
    // The first arrow lands on the first row.
    for (let i = 0; i <= steps; i++) key("ArrowDown");
    key("Enter");
    await act(() => new Promise((r) => setTimeout(r, MOTION.fast + 50)));
    expect(calls.filter((c) => c !== "close")).toEqual([name]);
  });
});
