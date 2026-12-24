// @vitest-environment happy-dom
//
// A picture well past is let go of, and its place in the text is not.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChapterImage } from "./ChapterImage";

let report: (near: boolean) => void = () => {};
let observed = 0;

beforeEach(() => {
  observed = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
        report = (near) => act(() => cb([{ isIntersecting: near }]));
      }
      observe() {
        observed++;
      }
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function mount(releasable: boolean, overflowY = "auto") {
  const host = document.createElement("div");
  host.style.overflowY = overflowY;
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <ChapterImage
        src="asset://a.png"
        alt=""
        background="#eee"
        releasable={releasable}
      />,
    ),
  );
  const img = host.querySelector("img")!;
  Object.defineProperty(img, "naturalWidth", { value: 1200 });
  Object.defineProperty(img, "naturalHeight", { value: 1800 });
  act(() => {
    img.dispatchEvent(new Event("load"));
  });
  return img;
}

it("is let go of when far, with its box kept, and comes back when near", () => {
  const img = mount(true);
  expect(img.getAttribute("src")).toBe("asset://a.png");
  report(false);
  expect(img.getAttribute("src")).toMatch(/^data:image\/gif/);
  expect(img.style.width).toBe("1200px");
  expect(img.style.aspectRatio.replace(/\s/g, "")).toBe("1200/1800");
  report(true);
  expect(img.getAttribute("src")).toBe("asset://a.png");
});

it("off the network, is never let go of", () => {
  mount(false);
  expect(observed).toBe(0);
});

it("in pages rather than a scroll, is left alone", () => {
  const img = mount(true, "hidden");
  expect(observed).toBe(0);
  expect(img.style.width).toBe("");
});
