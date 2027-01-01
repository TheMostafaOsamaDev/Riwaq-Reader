// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Overlay } from "./Dialog";

let host: HTMLDivElement;
let root: Root;
const close = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() =>
    root.render(
      <Overlay zIndex={1} onScrimClick={close}>
        <button type="button">inside</button>
      </Overlay>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  close.mockClear();
  vi.unstubAllGlobals();
});

const fire = (sel: string, type: string) =>
  act(() => {
    host
      .querySelector(sel)
      ?.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  });

it("closes on a click on the backdrop", () => {
  fire("[data-scrim]", "pointerdown");
  fire("[data-scrim]", "click");
  expect(close).toHaveBeenCalledOnce();
});

it("stays open when a drag from inside ends on the backdrop", () => {
  fire("button", "pointerdown");
  fire("[data-scrim]", "click");
  expect(close).not.toHaveBeenCalled();
  // Only that once.
  fire("[data-scrim]", "pointerdown");
  fire("[data-scrim]", "click");
  expect(close).toHaveBeenCalledOnce();
});
