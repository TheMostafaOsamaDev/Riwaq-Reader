import { useLayoutEffect, useRef, type RefObject } from "react";
import { paragraphScrollOffset } from "../../components/readerProgress";

/** Scroll events arrive every frame; the position is read at most this often. */
const THROTTLE_MS = 250;
/** A paragraph this close below the top edge already counts as the one there. */
const TOP_SLACK_PX = 8;

export interface ReadingPosition {
  /** `data-p-index` of the paragraph at the top edge. */
  paragraph: number;
  /** 0..1 into that paragraph. */
  offset: number;
}

/** Where the reader is now, or null when the page can't be measured: no
 *  paragraphs yet, or a scroller with no size (hidden), where every rect is
 *  zero and the LAST paragraph would win. */
function readPosition(el: HTMLElement): ReadingPosition | null {
  const box = el.getBoundingClientRect();
  if (box.height === 0) return null;
  const ps = el.querySelectorAll<HTMLElement>("[data-p-index]");
  if (ps.length === 0) return null;
  let at: HTMLElement | null = null;
  for (const p of ps) {
    if (p.getBoundingClientRect().top - box.top > TOP_SLACK_PX) break;
    at = p;
  }
  if (!at) return { paragraph: 0, offset: 0 };
  return {
    paragraph: Number(at.dataset.pIndex),
    offset: paragraphScrollOffset(el.scrollTop, at.offsetTop, at.offsetHeight),
  };
}

interface Options {
  scrollRef: RefObject<HTMLElement | null>;
  /** Desktop passes `mode === "scroll"`; the paginated modes report their own. */
  enabled: boolean;
  /** `final` means the reader is going away (closed, app backgrounded) and the
   *  position must be written now, not debounced. */
  onReport: (at: ReadingPosition, final: boolean) => void;
}

/**
 * Reports where the reader is as they scroll, for both reflow readers.
 *
 * A scroll still waiting out the throttle when the reader goes away is read
 * there and then. Dropping it lost the last thing the reader did before
 * backing out of the book or leaving the app.
 */
export function usePositionReporter({
  scrollRef,
  enabled,
  onReport,
}: Options): void {
  const onReportRef = useRef(onReport);
  onReportRef.current = onReport;

  // Layout effect so the cleanup runs while the page is still attached and
  // laid out. A passive cleanup runs after React has detached the tree.
  useLayoutEffect(() => {
    if (!enabled) return;
    const el = scrollRef.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const report = (final: boolean) => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      // Only while this is still the scroller. When the scroller alone is
      // swapped out (desktop scroll → paginated) React has detached the ref by
      // now, and the node is gone or holds the paginated view's columns.
      if (scrollRef.current !== el || !el.isConnected) return;
      const at = readPosition(el);
      if (at) onReportRef.current(at, final);
    };
    const onScroll = () => {
      if (timer === null) timer = setTimeout(() => report(false), THROTTLE_MS);
    };
    const leave = () => {
      if (timer !== null) report(true);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") leave();
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    // Closing the desktop window can skip visibilitychange entirely.
    window.addEventListener("pagehide", leave);
    return () => {
      el.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [enabled, scrollRef]);
}
