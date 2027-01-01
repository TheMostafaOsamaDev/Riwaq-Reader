// Pure helpers for the reader's within-chapter progress bar (Feature A) and
// exact sub-paragraph resume (Feature B). No DOM / React access — keeping the
// math side-effect-free makes it easy to reason about (and to unit-test later,
// if this repo ever grows a test runner).

/** Into 0..1; NaN (a 0/0 from an empty or unlaid-out element) is 0. */
export function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** Fraction (0..1) of the way the viewport top sits INTO a paragraph.
 *  0 = the paragraph's top is at the viewport top; 1 = its bottom. Normalized
 *  to the paragraph, so it survives reflow (font size / column width changes)
 *  unlike an absolute scrollTop. */
export function paragraphScrollOffset(
  scrollTop: number,
  paragraphTop: number,
  paragraphHeight: number,
): number {
  if (paragraphHeight <= 0) return 0;
  return clamp01((scrollTop - paragraphTop) / paragraphHeight);
}

/** Inverse of paragraphScrollOffset: the scrollTop that lands the viewport at
 *  the saved offset within a paragraph. */
export function restoreScrollTop(
  paragraphTop: number,
  paragraphHeight: number,
  offset: number,
): number {
  return paragraphTop + clamp01(offset) * paragraphHeight;
}

/** Where to scroll for a place in the chapter. A saved one goes back to
 *  exactly where it was measured. A jump to the start of a paragraph (a
 *  highlight, a bookmark) stops short by the room kept for the top bar, which
 *  would otherwise cover the lines asked for. That is measured as part of the
 *  paragraph before, so it is not shifted again when it is saved. */
export function placeScrollTop(
  scroller: HTMLElement,
  paragraph: HTMLElement,
  offset: number,
): number {
  const { offsetTop, offsetHeight } = paragraph;
  if (offset > 0) return restoreScrollTop(offsetTop, offsetHeight, offset);
  const bar = Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  return Math.max(0, offsetTop - bar);
}

/** Fraction (0..1) of the chapter consumed in paginated mode; last page = 1. */
export function paginatedFraction(page: number, totalPages: number): number {
  if (totalPages <= 0) return 0;
  return clamp01((page + 1) / totalPages);
}

/** Format a 0..1 fraction as a CSS width percentage string. */
export function fractionToWidth(fraction: number): string {
  return `${clamp01(fraction) * 100}%`;
}

/**
 * Whether a pending landing request belongs to the chapter now on screen.
 *
 * Stepping back a chapter is a jump to a specific place in it (its start —
 * see ChapterStartLink), not just a chapter change, so the destination has to
 * outlive the render that asked for it: a streamed chapter arrives empty and
 * its content lands over the network, and the mount effect cannot position
 * anything until the paragraphs exist.
 *
 * It must NOT survive a change of destination. Naming the chapter it was made
 * for is the whole point: a bare boolean, left set while an empty chapter was
 * still fetching, would silently be spent on whatever chapter the reader moved
 * to next — overriding the saved position of a chapter they had just turned
 * FORWARD into, which is the bug this replaced.
 */
export function landingAppliesTo(
  pending: number | null,
  currentChapter: number,
): boolean {
  return pending !== null && pending === currentChapter;
}
