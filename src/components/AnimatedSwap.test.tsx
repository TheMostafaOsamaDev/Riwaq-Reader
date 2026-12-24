// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { AnimatedSwap } from "./AnimatedSwap";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

const show = (key: string, instant: boolean) =>
  act(() =>
    root.render(
      <AnimatedSwap viewKey={key} instant={instant}>
        <p>{key}</p>
      </AnimatedSwap>,
    ),
  );

it("cross-fades by default: both views are there, one leaving", () => {
  show("library", false);
  show("reader", false);
  expect(host.textContent).toBe("libraryreader");
  expect(host.querySelector(".riwaq-view-exit")?.textContent).toBe("library");
});

it("swaps at once when covered, with nothing left behind", () => {
  show("library", false);
  show("reader", true);
  expect(host.textContent).toBe("reader");
  expect(host.querySelector(".riwaq-view-enter, .riwaq-view-exit")).toBeNull();
});
