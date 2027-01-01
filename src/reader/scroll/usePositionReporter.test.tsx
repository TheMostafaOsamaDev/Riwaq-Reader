// @vitest-environment happy-dom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ReadPosition, usePositionReporter } from "./usePositionReporter";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Report = { anchor: ReadPosition; final: boolean; attached: boolean };

function Reader({
  onReport,
  enabled = true,
}: {
  onReport: (a: ReadPosition, final: boolean) => void;
  enabled?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  usePositionReporter({ scrollRef, enabled, onReport });
  return (
    <div ref={scrollRef} data-scroller>
      <p data-p-index="0">one</p>
      <p data-p-index="1">two</p>
    </div>
  );
}

/** DesktopReader's shape: switching to a paginated mode turns the hook off
 *  and swaps the scroller out in the same commit. `reuse` is the real case —
 *  both containers are plain <div>s, so React keeps the DOM node and swaps
 *  its children for the paginated view's own paragraphs. */
function ModeSwitchReader({
  onReport,
  scrolling,
  reuse,
}: {
  onReport: (a: ReadPosition, final: boolean) => void;
  scrolling: boolean;
  reuse: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  usePositionReporter({ scrollRef, enabled: scrolling, onReport });
  if (scrolling) {
    return (
      <div ref={scrollRef} data-scroller>
        <p data-p-index="0">one</p>
        <p data-p-index="1">two</p>
      </div>
    );
  }
  const pages = (
    <>
      <p data-p-index="7">page</p>
      <p data-p-index="8">page</p>
    </>
  );
  return reuse ? (
    <div ref={pagesRef}>{pages}</div>
  ) : (
    <section ref={pagesRef}>{pages}</section>
  );
}

let host: HTMLDivElement;
let root: Root;
let reports: Report[];

function mount(enabled = true) {
  act(() => {
    root.render(
      <Reader
        enabled={enabled}
        onReport={(anchor, final) => {
          const el = host.querySelector("[data-scroller]");
          reports.push({ anchor, final, attached: !!el && el.isConnected });
        }}
      />,
    );
  });
}

const scroller = () => host.querySelector<HTMLElement>("[data-scroller]")!;
const scroll = () => scroller().dispatchEvent(new Event("scroll"));

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("usePositionReporter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    reports = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    vi.spyOn(
      window.HTMLElement.prototype,
      "getBoundingClientRect",
    ).mockImplementation(() => new DOMRect(0, 0, 400, 800));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    setVisibility("visible");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reports a scroll once the 250ms throttle has run", () => {
    mount();
    scroll();
    scroll();
    vi.advanceTimersByTime(249);
    expect(reports).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(reports).toHaveLength(1);
    expect(reports[0].final).toBe(false);
  });

  it("sends a final report when the app is backgrounded", () => {
    // Android can freeze or kill a backgrounded app at any moment after
    // this, so the position has to go now rather than after the throttle.
    mount();
    scroll();
    setVisibility("hidden");
    expect(reports.map((r) => r.final)).toEqual([true]);
  });

  it("sends a final report when the window is closing", () => {
    // Closing the desktop window can tear the webview down with a pagehide
    // and no visibilitychange.
    mount();
    scroll();
    window.dispatchEvent(new Event("pagehide"));
    expect(reports.map((r) => r.final)).toEqual([true]);
  });

  it("sends a final report on unmount, measured before the page is torn down", () => {
    mount();
    scroll();
    act(() => root.unmount());
    expect(reports).toHaveLength(1);
    expect(reports[0].final).toBe(true);
    expect(reports[0].attached).toBe(true);
    root = createRoot(host); // for afterEach
  });

  it("does not report from a pending throttle after unmount", () => {
    // The timer used to outlive the reader and measure a detached tree,
    // where every rect is zero and the LAST paragraph wins.
    mount();
    scroll();
    act(() => root.unmount());
    const before = reports.length;
    vi.advanceTimersByTime(1000);
    expect(reports).toHaveLength(before);
    root = createRoot(host);
  });

  it("sends a final report when it is switched off", () => {
    // Desktop: leaving scroll mode for a paginated one.
    mount(true);
    scroll();
    mount(false);
    expect(reports.map((r) => r.final)).toEqual([true]);
    scroll();
    vi.advanceTimersByTime(1000);
    expect(reports).toHaveLength(1);
  });

  it.each([
    ["reused for the paginated view", true],
    ["replaced outright", false],
  ])("never measures a scroller that has been %s", (_label, reuse) => {
    // React finishes a component's child mutations BEFORE running its own
    // layout cleanup, so by then the scroller is either detached (every rect
    // zero: the LAST paragraph wins) or holds the paginated view's columns.
    // Either measurement, sent as final, would be saved as the position.
    const seen: number[] = [];
    const onReport = (a: ReadPosition) => {
      seen.push(a.idx);
    };
    act(() =>
      root.render(
        <ModeSwitchReader scrolling reuse={reuse} onReport={onReport} />,
      ),
    );
    scroll();
    act(() =>
      root.render(
        <ModeSwitchReader
          scrolling={false}
          reuse={reuse}
          onReport={onReport}
        />,
      ),
    );
    expect(seen).toEqual([]);
  });

  it("says it is leaving even when the last scroll was already reported", () => {
    // A web novel writes its card's progress only on the final report.
    mount();
    scroll();
    vi.advanceTimersByTime(250);
    act(() => root.unmount());
    expect(reports.map((r) => r.final)).toEqual([false, true]);
    root = createRoot(host);
  });

  it("does not measure a hidden scroller", () => {
    mount();
    scroll();
    vi.spyOn(
      window.HTMLElement.prototype,
      "getBoundingClientRect",
    ).mockImplementation(() => new DOMRect());
    vi.advanceTimersByTime(250);
    expect(reports).toHaveLength(0);
  });

  it("stays quiet while the chapter has no paragraphs", () => {
    mount();
    for (const p of scroller().querySelectorAll("p")) p.remove();
    scroll();
    vi.advanceTimersByTime(1000);
    setVisibility("hidden");
    expect(reports).toHaveLength(0);
  });
});
