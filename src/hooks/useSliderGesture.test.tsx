// @vitest-environment happy-dom
//
// A slider in a scrolling list must not move when the finger was scrolling.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { slideIntent, snapToStep, useSliderGesture } from "./useSliderGesture";

let host: HTMLDivElement;
let root: Root;
const onSlide = vi.fn<(n: number) => void>();
const onCommit = vi.fn<(n: number) => void>();
const onCancel = vi.fn<(n: number) => void>();

// Track 222px wide, thumb 22: 200px of run for 100 values, so 2px each.
function Probe({ tapToSet = false }: { tapToSet?: boolean }) {
  const { track } = useSliderGesture({
    min: 0,
    max: 100,
    value: 50,
    thumb: 22,
    tapToSet,
    onSlide,
    onCommit,
    onCancel,
  });
  return (
    <div {...track}>
      <input type="range" readOnly value={50} />
    </div>
  );
}

const track = () => host.querySelector<HTMLElement>("[data-slider-track]")!;

function fire(
  type: string,
  x: number,
  y: number,
  t: number,
  pointerType = "touch",
) {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    pointerType,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(e, "timeStamp", { value: t });
  act(() => {
    track().dispatchEvent(e);
  });
}

function mount(tapToSet = false) {
  act(() => root.render(<Probe tapToSet={tapToSet} />));
  const el = track();
  el.setPointerCapture = () => {};
  el.getBoundingClientRect = () => new DOMRect(0, 0, 222, 44);
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  vi.clearAllMocks();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("slideIntent", () => {
  it("waits, then only a clearly sideways move slides", () => {
    expect(slideIntent(8, 2)).toBe("undecided");
    expect(slideIntent(20, 5)).toBe("slide");
    expect(slideIntent(-20, 5)).toBe("slide");
    expect(slideIntent(20, 15)).toBe("scroll");
    expect(slideIntent(0, -20)).toBe("scroll");
  });
});

describe("snapToStep", () => {
  it("holds to the range and to steps from min", () => {
    expect(snapToStep(99, 14, 42, 1)).toBe(42);
    expect(snapToStep(1.23, 1, 2, 0.05)).toBe(1.25);
    expect(snapToStep(1.21, 1, 2, 0.05)).toBe(1.2);
  });
});

describe("touch", () => {
  it("landing, tapping and scrolling change nothing", () => {
    mount();
    fire("pointerdown", 180, 20, 0);
    fire("pointerup", 180, 20, 80);
    fire("pointerdown", 180, 20, 1000);
    fire("pointermove", 176, 0, 1016);
    fire("pointermove", 100, -60, 1100);
    fire("pointerup", 100, -60, 1200);
    expect(onSlide).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("a slide is relative to the value, never a jump to the finger", () => {
    mount();
    fire("pointerdown", 180, 20, 0);
    fire("pointermove", 192, 20, 50);
    expect(onSlide).not.toHaveBeenCalled();
    fire("pointermove", 202, 20, 100);
    expect(onSlide).toHaveBeenLastCalledWith(55);
    fire("pointerup", 202, 20, 400);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(55);
  });

  // A font-size step re-lays out the whole chapter, so moves arrive late.
  it("loses no travel when a busy page delivers few moves", () => {
    mount();
    fire("pointerdown", 100, 20, 0);
    fire("pointermove", 132, 20, 300);
    expect(onSlide).toHaveBeenLastCalledWith(60);
    fire("pointerup", 152, 20, 600);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(70);
  });

  it("a slide that turns into a scroll puts the value back", () => {
    mount();
    fire("pointerdown", 100, 20, 0);
    fire("pointermove", 114, 20, 30);
    fire("pointermove", 120, 20, 60);
    expect(onSlide).toHaveBeenLastCalledWith(54);
    fire("pointermove", 122, -30, 100);
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(50);
    fire("pointerup", 122, -80, 200);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("puts the value back when the browser takes the touch", () => {
    mount();
    fire("pointerdown", 100, 20, 0);
    fire("pointermove", 114, 20, 30);
    fire("pointermove", 124, 20, 60);
    fire("pointercancel", 124, 20, 70);
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(50);
  });

  it("a tap sets the value only where asked to", () => {
    mount(true);
    fire("pointerdown", 171, 20, 0);
    fire("pointerup", 171, 20, 80);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(80);
  });
});

describe("mouse", () => {
  it("a press goes straight to the pointer", () => {
    mount();
    fire("pointerdown", 171, 20, 0, "mouse");
    expect(onSlide).toHaveBeenLastCalledWith(80);
    fire("pointermove", 111, 90, 20, "mouse");
    fire("pointerup", 111, 90, 40, "mouse");
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(50);
  });
});
