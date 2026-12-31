import { useLayoutEffect, useState } from "react";

/** Anything pinned along the bottom that a notice must sit above: the phone's
 *  home bar, the readers' bars, the update pill, an open sheet. A new bar
 *  only has to carry the attribute. */
const AVOID = "[data-notice-avoid],[data-sheet-box]";
/** Taller than this (of the window) and there is no room left above it. */
const TALL = 0.6;
/** Things this close above the last one are part of the same pile. */
const REACH_PX = 40;

export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** How far up from the window's bottom edge a notice has to start, given the
 *  boxes under it. 0 when nothing is in the way. */
export function liftOver(
  boxes: readonly Box[],
  view: { width: number; height: number },
  span: { left: number; right: number },
): number {
  let lift = 0;
  // Lowest first, so a pill floating over a bar is met after the bar.
  for (const b of [...boxes].sort((x, y) => y.bottom - x.bottom)) {
    if (b.right <= span.left || b.left >= span.right) continue;
    if (b.bottom <= b.top || b.top >= view.height) continue;
    if (b.bottom < view.height - lift - REACH_PX) continue;
    if (view.height - b.top > view.height * TALL) continue;
    lift = Math.max(lift, view.height - b.top);
  }
  return lift;
}

/** Measured, not told: the bars slide, resize and swap with the screen, and
 *  each knowing about notices is how the old toasts ended up on top of them.
 *  Only while a notice is up. */
export function useNoticeLift(
  active: boolean,
  host: React.RefObject<HTMLElement | null>,
): number {
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    if (!active) return;
    const measure = () => {
      const span = host.current?.getBoundingClientRect();
      if (!span) return;
      const boxes = Array.from(document.querySelectorAll(AVOID), (el) =>
        el.getBoundingClientRect(),
      );
      setLift(
        Math.round(
          liftOver(
            boxes,
            { width: window.innerWidth, height: window.innerHeight },
            span,
          ),
        ),
      );
    };
    measure();
    const t = window.setInterval(measure, 150);
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("resize", measure);
    };
  }, [active, host]);
  return lift;
}
