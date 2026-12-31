// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import {
  getNotices,
  type NoticeInput,
  resetNotices,
  showNotice,
  withdrawNotice,
} from "../../store/notices";
import { THEMES } from "../../styles/tokens";
import { NoticeHost } from "./NoticeHost";
import { type Box, liftOver } from "./useNoticeLift";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const mount = (layout: "mobile" | "desktop" = "mobile") =>
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <NoticeHost theme={THEMES.sepia} layout={layout} />
      </I18nProvider>,
    ),
  );
const show = (n: Partial<NoticeInput> = {}) =>
  act(() => showNotice({ tone: "success", title: "Added", ...n }));
const cards = () => [...host.querySelectorAll<HTMLElement>("[data-notice]")];
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const press = (label: string) =>
  act(() =>
    [...host.querySelectorAll("button")]
      .find(
        (b) =>
          b.textContent === label || b.getAttribute("aria-label") === label,
      )
      ?.click(),
  );

beforeEach(() => {
  vi.useFakeTimers();
  resetNotices();
  vi.spyOn(window.HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(
    300,
  );
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("how long a notice stays", () => {
  it("a plain one goes after 4.5s, one with an action after 7s", () => {
    mount();
    show();
    show({ title: "Removed", actions: [{ label: "Undo", onClick: vi.fn() }] });
    tick(4600);
    expect(cards().map((c) => c.textContent)).toEqual(["RemovedUndo"]);
    tick(2500);
    expect(cards()).toHaveLength(0);
  });

  it("a failure stays until it is closed", () => {
    mount();
    show({ tone: "error", title: "Couldn't import" });
    tick(60_000);
    expect(cards()).toHaveLength(1);
    press("Close");
    expect(cards()).toHaveLength(0);
  });

  it("waits while focus is inside", () => {
    mount();
    show();
    act(() => host.querySelector("button")?.focus());
    tick(10_000);
    expect(cards()).toHaveLength(1);
  });
});

describe("several at once", () => {
  it("a phone shows the newest two and counts the rest", () => {
    mount("mobile");
    for (const title of ["one", "two", "three"]) {
      show({ title, tone: "error" });
    }
    expect(cards()).toHaveLength(2);
    expect(host.textContent).toContain("+1 more");
    press("Close");
    expect(cards().map((c) => c.textContent)).toEqual(["one", "three"]);
  });

  it("the same key updates one card in place", () => {
    mount();
    show({ key: "import", tone: "working", title: "Importing" });
    const card = cards()[0];
    show({ key: "import", title: "Added" });
    expect(cards()).toEqual([card]);
    expect(card.textContent).toBe("Added");
    tick(4600);
    expect(cards()).toHaveLength(0);
  });

  it("the same plain message twice is one card", () => {
    mount();
    show();
    show();
    expect(cards()).toHaveLength(1);
  });

  it("never pushes a failure out to make room", () => {
    show({ tone: "error", title: "failed" });
    for (let i = 0; i < 20; i++) show({ title: `ok ${i}` });
    expect(getNotices().some((n) => n.title === "failed")).toBe(true);
  });
});

describe("closing", () => {
  it("an action closes the card, tells the sender, then runs", () => {
    const calls: string[] = [];
    mount();
    show({
      actions: [{ label: "Undo", onClick: () => calls.push("undo") }],
      onClose: () => calls.push("closed"),
    });
    press("Undo");
    expect(calls).toEqual(["closed", "undo"]);
    expect(cards()).toHaveLength(0);
  });

  it("withdrawing does not report a close", () => {
    const onClose = vi.fn();
    show({ key: "k", onClose });
    act(() => withdrawNotice("k"));
    expect(getNotices()).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("swiping", () => {
  const swipe = (
    dx: number,
    ms: number,
    { dy = 0, end = "pointerup", pointerType = "touch" } = {},
  ) => {
    const el = cards()[0];
    const fire = (type: string, x: number, y: number, t: number) => {
      const e = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType,
        clientX: x,
        clientY: y,
      });
      Object.defineProperty(e, "timeStamp", { value: 1000 + t });
      act(() => {
        el.dispatchEvent(e);
      });
    };
    fire("pointerdown", 100, 10, 0);
    fire("pointermove", 100 + dx, 10 + dy, ms);
    fire(end, 100 + dx, 10 + dy, ms);
    tick(400);
  };

  it.each([
    ["right, past a third", 120, 900, 0],
    ["left, past a third", -120, 900, 0],
    ["a quick flick", 40, 60, 0],
  ])("%s: gone", (_l, dx, ms, left) => {
    mount();
    show({ tone: "error" });
    swipe(dx, ms);
    expect(cards()).toHaveLength(left);
  });

  it.each([
    ["a short slow drag", 40, 900, {}],
    ["mostly vertical", 60, 100, { dy: 200 }],
    ["taken over by the system", 200, 100, { end: "pointercancel" }],
    ["a mouse, which may be selecting", 200, 100, { pointerType: "mouse" }],
  ])("%s: stays", (_l, dx, ms, how) => {
    mount();
    show({ tone: "error" });
    swipe(dx, ms, how);
    expect(cards()).toHaveLength(1);
  });

  it("does not press the button it ends on, and the next tap works", () => {
    const onClick = vi.fn();
    mount();
    show({ tone: "error", actions: [{ label: "Retry", onClick }] });
    swipe(40, 900);
    press("Retry"); // the click the browser sends after the swipe
    expect(onClick).not.toHaveBeenCalled();
    press("Retry");
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("liftOver", () => {
  const view = { width: 400, height: 800 };
  const span = { left: 12, right: 388 };
  const box = (top: number, bottom: number, left = 0, right = 400): Box => ({
    top,
    bottom,
    left,
    right,
  });

  it("sits on the floor when nothing is there, or the bar has slid away", () => {
    expect(liftOver([], view, span)).toBe(0);
    expect(liftOver([box(800, 875)], view, span)).toBe(0);
  });

  it("clears a bar, and a pill floating over it, in either order", () => {
    const bar = box(725, 800);
    const pill = box(665, 709, 120, 280);
    expect(liftOver([bar], view, span)).toBe(75);
    expect(liftOver([pill, bar], view, span)).toBe(135);
  });

  it("clears a short sheet but not one that fills the screen", () => {
    expect(liftOver([box(500, 860)], view, span)).toBe(300);
    expect(liftOver([box(60, 860)], view, span)).toBe(0);
  });

  it("ignores what it doesn't overlap", () => {
    expect(liftOver([box(700, 800, 0, 10)], view, span)).toBe(0);
    expect(liftOver([box(0, 60)], view, span)).toBe(0);
  });
});
