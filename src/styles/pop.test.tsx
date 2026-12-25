// @vitest-environment happy-dom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "../components/Dialog";
import { setReduceMotionOverride } from "./motion";
import { THEMES } from "./tokens";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface Played {
  el: Element;
  frames: Keyframe[];
  onfinish: (() => void) | null;
  cancel: () => void;
}

let played: Played[];
let host: HTMLElement;
let root: Root;
const proto = HTMLElement.prototype as unknown as { animate?: unknown };

beforeEach(() => {
  vi.useFakeTimers();
  played = [];
  proto.animate = function (this: Element, frames: Keyframe[]) {
    const a: Played = { el: this, frames, onfinish: null, cancel: vi.fn() };
    played.push(a);
    return a;
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  // Awaited: what closes here fades out in a microtask.
  await act(async () => root.unmount());
  vi.runAllTimers();
  host.remove();
  delete proto.animate;
  setReduceMotionOverride("auto");
  vi.useRealTimers();
});

const dialogs = () => [...document.querySelectorAll('[role="dialog"]')];

function One({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <Dialog
      theme={THEMES.light}
      zIndex={1}
      width={300}
      label={name}
      onClose={onClose}
    >
      <button>{name}</button>
    </Dialog>
  );
}

const show = async (node: React.ReactNode) =>
  act(async () => root.render(node));

const esc = () =>
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    );
  });

describe("Dialog motion", () => {
  it("fades the backdrop in and pops the card up from its centre, wherever the press was", async () => {
    window.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 900, clientY: 20 }),
    );
    await show(<One name="a" onClose={() => {}} />);
    expect(played.map((p) => p.frames[0])).toEqual([
      { opacity: 0 },
      { transform: "scale(0.86)" },
    ]);
    expect(played[1].el).toBe(dialogs()[0]);
  });

  it("a closed dialog fades out in its place, out of reach, then goes", async () => {
    await show(<One name="a" onClose={() => {}} />);
    const overlay = dialogs()[0].parentElement as HTMLElement;
    await show(null);
    expect(overlay.parentElement).toBe(host);
    expect(overlay.inert).toBe(true);
    expect(overlay.getAttribute("aria-hidden")).toBe("true");
    const out = played[played.length - 2];
    expect(out.el).toBe(overlay);
    expect(out.frames[1]).toEqual({ opacity: 0 });
    out.onfinish?.();
    expect(overlay.isConnected).toBe(false);
  });

  it("goes even if the animation never reports its end", async () => {
    await show(<One name="a" onClose={() => {}} />);
    await show(null);
    expect(dialogs()).toHaveLength(1);
    vi.runAllTimers();
    expect(dialogs()).toHaveLength(0);
  });

  it("opens again at once while the last one is still leaving", async () => {
    await show(<One name="a" onClose={() => {}} />);
    await show(null);
    await show(<One name="b" onClose={() => {}} />);
    vi.runAllTimers();
    expect(dialogs().map((d) => d.textContent)).toEqual(["b"]);
  });

  it("StrictMode's second mount is not a close", async () => {
    await show(
      <StrictMode>
        <One name="a" onClose={() => {}} />
      </StrictMode>,
    );
    vi.runAllTimers();
    expect(dialogs()).toHaveLength(1);
    expect((dialogs()[0].parentElement as HTMLElement).inert).toBeFalsy();
  });

  it("with reduced motion nothing plays and nothing lingers", async () => {
    setReduceMotionOverride("on");
    await show(<One name="a" onClose={() => {}} />);
    await show(null);
    expect(played).toHaveLength(0);
    expect(dialogs()).toHaveLength(0);
  });

  it("Escape closes only the dialog on top", async () => {
    const first = vi.fn();
    const second = vi.fn();
    await show(<One name="a" onClose={first} />);
    await show(
      <>
        <One name="a" onClose={first} />
        <One name="b" onClose={second} />
      </>,
    );
    esc();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    await show(<One name="a" onClose={first} />);
    esc();
    expect(first).toHaveBeenCalledTimes(1);
  });
});
