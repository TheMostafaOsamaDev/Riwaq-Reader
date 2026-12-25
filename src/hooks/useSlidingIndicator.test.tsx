// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSlidingIndicator } from "./useSlidingIndicator";

const LEFT = { a: 0, b: 100 };
type Key = keyof typeof LEFT;

function Switch({ on }: { on: Key }) {
  const slide = useSlidingIndicator<Key, HTMLDivElement>(on, "glide");
  return (
    <div ref={slide.containerRef}>
      <div ref={slide.indicatorRef} data-thumb />
      <button type="button" data-at={LEFT.a} ref={slide.register("a")} />
      <button type="button" data-at={LEFT.b} ref={slide.register("b")} />
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
/** Where the thumb is on screen, which only a real browser works out. */
let seen: number;
let reduced: boolean;
const cancel = vi.fn();
const animate = vi.fn((_frames: Keyframe[], _options: object) => ({ cancel }));

const thumb = () => host.querySelector<HTMLElement>("[data-thumb]");
const show = (on: Key) => act(() => root.render(<Switch on={on} />));
const startedAt = () => animate.mock.lastCall?.[0][0].transform;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  seen = 0;
  reduced = false;
  vi.spyOn(window, "matchMedia").mockImplementation(
    () => ({ matches: reduced }) as MediaQueryList,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const left =
        "thumb" in this.dataset ? seen : Number(this.dataset.at ?? 0);
      return new DOMRect(left, 0, 100, 40);
    },
  );
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: animate,
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
  vi.restoreAllMocks();
  animate.mockClear();
  cancel.mockClear();
});

it("is in place at once on mount, then glides from the old item", () => {
  show("a");
  expect(animate).not.toHaveBeenCalled();
  show("b");
  expect(thumb()?.style.left).toBe("100px");
  expect(startedAt()).toBe("translate(-100px, 0px)");
});

it("turns round from where it is when changed midway", () => {
  show("a");
  show("b");
  seen = 40;
  show("a");
  expect(cancel).toHaveBeenCalledOnce();
  expect(startedAt()).toBe("translate(40px, 0px)");
});

it("does not move under reduced motion", () => {
  reduced = true;
  show("a");
  show("b");
  expect(thumb()?.style.left).toBe("100px");
  expect(animate).not.toHaveBeenCalled();
});
