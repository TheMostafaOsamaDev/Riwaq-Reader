// Following the voice down the page: which line is being spoken, whether it
// can be read where it is, and how far to move the page when it can't.

/** Top and bottom edges on screen, in CSS pixels. */
export interface Span {
  top: number;
  bottom: number;
}

/** Past this share of the room the line is about to run out of page. */
const LOWEST = 0.72;
/** Where a line is put when the page moves: near the top, with a little of
 *  what was just read above it. */
const LAND = 0.2;

/** How far to scroll so `line` can be read comfortably in `view`; 0 when it
 *  already can. */
export function followScroll(line: Span, view: Span): number {
  const room = view.bottom - view.top;
  if (room <= 0) return 0;
  const lowest = Math.max(view.top + room * LOWEST, view.top + 1);
  if (line.top >= view.top && line.bottom <= lowest) return 0;
  return Math.round(line.top - (view.top + room * LAND));
}

/** The character being spoken. A recorded clip's `progress` runs through the
 *  paragraph's text; the system voice only says which sentence it is on. */
export function spokenOffset(
  sentence: { start: number; end: number } | null,
  progress: number,
  length: number,
  system: boolean,
): number {
  if (!sentence) return 0;
  if (system) return sentence.start;
  const at = Math.floor(progress * length);
  return Math.min(Math.max(at, sentence.start), Math.max(0, sentence.end - 1));
}

/** The part of `box` not under the bars: `bars` are the rects of whatever
 *  floats over the page, each taken off the edge it is pinned to. */
export function clearOfBars(box: Span, bars: readonly Span[]): Span {
  const middle = (box.top + box.bottom) / 2;
  let { top, bottom } = box;
  for (const b of bars) {
    if (b.bottom <= box.top || b.top >= box.bottom) continue;
    if (b.bottom < middle) top = Math.max(top, b.bottom);
    else if (b.top > middle) bottom = Math.min(bottom, b.top);
  }
  return { top, bottom };
}

/** Pages between the one on screen and the one `left..right` is on, in a
 *  view of pages laid side by side. */
export function pagesAway(
  rect: { left: number; right: number },
  page: { left: number; right: number },
  stride: number,
  rtl: boolean,
): number {
  if (stride <= 0) return 0;
  const into = rtl ? page.right - rect.right : rect.left - page.left;
  return Math.floor((into + 1) / stride);
}

/** The paged reader on screen, when that is the layout: turns to the page
 *  holding a rect. */
export const pagedReader: {
  current: ((rect: { left: number; right: number }) => void) | null;
} = { current: null };

// ------------------------------------------------- the reader's own scrolling

/** A page the reader has just moved is left where they put it this long. */
const HOLD_MS = 5000;
let heldUntil = 0;

export function followHeld(now = performance.now()): boolean {
  return now < heldUntil;
}

/** Notice the reader scrolling by hand. Returns the teardown. */
export function watchHandScroll(target: Window = window): () => void {
  const hold = () => {
    heldUntil = performance.now() + HOLD_MS;
  };
  const opts = { capture: true, passive: true } as const;
  target.addEventListener("wheel", hold, opts);
  target.addEventListener("touchmove", hold, opts);
  return () => {
    heldUntil = 0;
    target.removeEventListener("wheel", hold, opts);
    target.removeEventListener("touchmove", hold, opts);
  };
}
