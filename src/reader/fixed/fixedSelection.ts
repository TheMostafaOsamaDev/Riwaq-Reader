// A text selection on fixed-layout pages (PDF / DOCX), turned into the
// highlights it should become — and, on the phone, where a finger is in the
// text.
//
// Both readers' selections end up here as a plain DOM Range: the desktop's
// comes from `window.getSelection()`, the phone's is built by hand from a
// long-press (see FixedPageViewer). A Range may cross page and block
// boundaries freely, so it is cut into one part per PDF page or DOCX block,
// each anchored the way that format stores a highlight. The parts are saved as
// one group, exactly as a multi-paragraph EPUB selection is, and delete
// together. Selecting across a page break used to produce nothing at all.

import type {
  DocxHighlightAnchor,
  PdfHighlightAnchor,
} from "../../store/library";
import { charOffsetInBlock } from "./docxHighlight";
import { mergeRects } from "./pdfHighlight";
import {
  caretFromPoint,
  pointInside,
  type Box,
  type TextEndpoint,
} from "../selection/textCaret";

export interface FixedSelectionPart {
  text: string;
  fixed: DocxHighlightAnchor | PdfHighlightAnchor;
}

/** A pending selection: what to copy, where to put the toolbar, and the
 *  highlights it becomes. */
export interface FixedSelection {
  text: string;
  /** Viewport-coordinate box of the whole selection. */
  rect: DOMRect;
  parts: FixedSelectionPart[];
}

/** The part of `range` inside `el`, or null when they do not overlap. */
export function clipRange(range: Range, el: Node): Range | null {
  if (!range.intersectsNode(el)) return null;
  const r = document.createRange();
  r.selectNodeContents(el);
  if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0)
    r.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0)
    r.setEnd(range.endContainer, range.endOffset);
  return r.collapsed ? null : r;
}

/** One part per PDF page the range touches: the page plus the rectangles it
 *  covers, normalized to the page box. */
function pdfParts(range: Range, root: HTMLElement): FixedSelectionPart[] {
  const parts: FixedSelectionPart[] = [];
  for (const wrap of root.querySelectorAll<HTMLElement>("[data-page-index]")) {
    // Clipped to the TEXT layer: the marks layer beside it holds no text,
    // and the canvas none either.
    const layer = wrap.querySelector(".textLayer");
    const sub = layer ? clipRange(range, layer) : null;
    if (!sub) continue;
    const text = sub.toString();
    if (!text.trim()) continue;
    const page = Number(wrap.getAttribute("data-page-index"));
    const box = wrap.getBoundingClientRect();
    if (!Number.isFinite(page) || box.width <= 0 || box.height <= 0) continue;
    const rects = mergeRects(
      Array.from(sub.getClientRects(), (r) => ({
        x: (r.left - box.left) / box.width,
        y: (r.top - box.top) / box.height,
        w: r.width / box.width,
        h: r.height / box.height,
      })),
    );
    if (rects.length === 0) continue;
    parts.push({ text, fixed: { fmt: "pdf", page, rects } });
  }
  return parts;
}

/** One part per DOCX block the range touches: the block id plus a char range
 *  into its text. */
function docxParts(range: Range, root: HTMLElement): FixedSelectionPart[] {
  const parts: FixedSelectionPart[] = [];
  for (const block of root.querySelectorAll<HTMLElement>("[data-block-id]")) {
    const sub = clipRange(range, block);
    if (!sub) continue;
    const text = sub.toString();
    if (!text.trim()) continue;
    const blockId = block.getAttribute("data-block-id");
    if (!blockId) continue;
    const a = charOffsetInBlock(block, sub.startContainer, sub.startOffset);
    const b = charOffsetInBlock(block, sub.endContainer, sub.endOffset);
    const charStart = Math.min(a, b);
    const charEnd = Math.max(a, b);
    if (charEnd <= charStart) continue;
    parts.push({ text, fixed: { fmt: "docx", blockId, charStart, charEnd } });
  }
  return parts;
}

/** The selection `range` makes inside `root`, or null if it selects nothing
 *  that can be highlighted. */
export function selectionFromRange(
  range: Range,
  root: HTMLElement,
  kind: "pdf" | "docx",
): FixedSelection | null {
  if (range.collapsed) return null;
  if (!root.contains(range.commonAncestorContainer)) return null;
  const parts = kind === "pdf" ? pdfParts(range, root) : docxParts(range, root);
  if (parts.length === 0) return null;
  return {
    text: range.toString(),
    rect: range.getBoundingClientRect(),
    parts,
  };
}

/** The live window selection as a FixedSelection — the desktop path. */
export function selectionFromWindow(
  root: HTMLElement,
  kind: "pdf" | "docx",
): FixedSelection | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  return selectionFromRange(sel.getRangeAt(0), root, kind);
}

// ── Where a finger is in the text (phone) ──────────────────────────────────

/** The pieces of text a caret can land in: pdf.js's text-run spans, or a
 *  DOCX page's blocks. Only those in a page the viewer has on screen — the
 *  warm and peek hosts hold pages too, and none of their text is touchable. */
function textUnits(page: HTMLElement, kind: "pdf" | "docx"): HTMLElement[] {
  const sel =
    kind === "pdf"
      ? ".textLayer span:not(.markedContent):not([role='img'])"
      : "[data-block-id]";
  return Array.from(page.querySelectorAll<HTMLElement>(sel)).filter(
    (el) => (el.textContent ?? "").trim().length > 0,
  );
}

/** Squared distance from a point to a box, with vertical distance counting
 *  double — a finger between two lines belongs to the nearer LINE far more
 *  than to whatever is nearest sideways. */
function distanceTo(r: Box, x: number, y: number): number {
  const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
  const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
  return dx * dx + 4 * dy * dy;
}

const sameRow = (a: Box, b: Box) =>
  Math.abs(a.top + a.bottom - b.top - b.bottom) / 2 <
  0.5 * Math.max(a.bottom - a.top, b.bottom - b.top);

/** Indexes of the boxes on the same line of text as `boxes[from]`, left to
 *  right: its row, up to the first gap too wide for a space (a column gutter). */
function lineOf(boxes: readonly Box[], from: number): number[] {
  const at = boxes[from];
  const gap = 1.5 * (at.bottom - at.top);
  const row = boxes
    .map((_, i) => i)
    .filter((i) => sameRow(boxes[i], at))
    .sort((a, b) => boxes[a].left - boxes[b].left);
  let line: number[] = [];
  let right = -Infinity;
  for (const i of row) {
    if (boxes[i].left - right > gap) {
      if (line.includes(from)) break;
      line = [];
      right = -Infinity;
    }
    line.push(i);
    right = Math.max(right, boxes[i].right);
  }
  return line;
}

/** Which run of a PDF page a point belongs to, or -1.
 *
 *  The nearest one, except past the end of a short line: there the long line
 *  above is nearer than the short one's last word, but the point is on the
 *  short one. So the nearest run only says which COLUMN the point is in, and
 *  the run is then picked by height first. Exported for tests. */
export function runAt(boxes: readonly Box[], x: number, y: number): number {
  let near = -1;
  let nearD = Infinity;
  boxes.forEach((b, i) => {
    const d = distanceTo(b, x, y);
    if (d < nearD) {
      nearD = d;
      near = i;
    }
  });
  if (near < 0 || nearD === 0) return near;
  const line = lineOf(boxes, near).map((i) => boxes[i]);
  const left = Math.min(...line.map((b) => b.left));
  const right = Math.max(...line.map((b) => b.right));
  let best = near;
  let bestD = Infinity;
  boxes.forEach((b, i) => {
    if (b.right <= left || b.left >= right) return;
    const dx = Math.max(b.left - x, x - b.right, 0);
    const dy = Math.max(b.top - y, y - b.bottom, 0);
    const d = dx + 60 * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The whole line of text a position on a PDF page is in. */
export function lineAt(at: TextEndpoint): [TextEndpoint, TextEndpoint] | null {
  const layer =
    at.node.parentElement?.closest<HTMLElement>("[data-page-index]");
  if (!layer) return null;
  const units = textUnits(layer, "pdf");
  const from = units.findIndex((u) => u.contains(at.node));
  if (from < 0) return null;
  const line = lineOf(
    units.map((u) => u.getBoundingClientRect()),
    from,
  );
  // First and last as read, not left and right: a line may run either way.
  const start = edgeOf(units[Math.min(...line)], "first");
  const end = edgeOf(units[Math.max(...line)], "last");
  return start && end ? [start, end] : null;
}

/** The on-screen page host nearest to `y`. */
function pageAt(hosts: HTMLElement[], y: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestD = Infinity;
  for (const h of hosts) {
    const r = h.getBoundingClientRect();
    if (r.height <= 0) continue;
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

/** First or last text position inside `el`. */
function edgeOf(el: HTMLElement, which: "first" | "last"): TextEndpoint | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let first: Text | null = null;
  let last: Text | null = null;
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!(t as Text).data.length) continue;
    if (!first) first = t as Text;
    last = t as Text;
  }
  if (which === "first") return first ? { node: first, offset: 0 } : null;
  return last ? { node: last, offset: last.data.length } : null;
}

/**
 * The text position nearest a viewport point, on the page under it.
 *
 * The fixed-page counterpart of textCaret's `caretInBody`, which assumes one
 * column of paragraphs top to bottom. A PDF page is a scatter of text runs —
 * several to a line, columns, captions — so the nearest run is found by
 * distance instead, and the point moved inside it before the browser is asked
 * which character it is on. A point the browser still resolves outside that
 * run takes the run's nearer end.
 *
 * `reach` caps how far from any text the point may be: a long-press on a
 * margin or a picture is not a request to select the nearest word.
 */
export function caretNear(
  hosts: HTMLElement[],
  kind: "pdf" | "docx",
  x: number,
  y: number,
  reach = Infinity,
): TextEndpoint | null {
  const page = pageAt(hosts, y);
  if (!page) return null;
  const units: HTMLElement[] = [];
  const boxes: DOMRect[] = [];
  for (const el of textUnits(page, kind)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    units.push(el);
    boxes.push(r);
  }
  let i = -1;
  if (kind === "pdf") i = runAt(boxes, x, y);
  else {
    let bestD = Infinity;
    boxes.forEach((b, k) => {
      const d = distanceTo(b, x, y);
      if (d < bestD) {
        bestD = d;
        i = k;
      }
    });
  }
  if (i < 0 || distanceTo(boxes[i], x, y) > reach * reach) return null;
  const unit = units[i];
  const box = boxes[i];
  const p = pointInside(box, x, y);
  const hit = caretFromPoint(p.x, p.y);
  if (hit && unit.contains(hit.node)) return hit;
  // Which end: for a DOCX block (many lines) the half it is in; for a PDF run
  // (one line) the side, mirrored for a right-to-left run.
  let before: boolean;
  if (kind === "docx") before = y < (box.top + box.bottom) / 2;
  else {
    const mid = (box.left + box.right) / 2;
    before = getComputedStyle(unit).direction === "rtl" ? x > mid : x < mid;
  }
  return edgeOf(unit, before ? "first" : "last");
}

/** True if `a` lies strictly before `b` in document order. */
export function comesBefore(a: TextEndpoint, b: TextEndpoint): boolean {
  if (a.node === b.node) return a.offset < b.offset;
  return !!(
    a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING
  );
}

/** A Range between two endpoints, whichever order they come in. */
export function orderedRange(a: TextEndpoint, b: TextEndpoint): Range {
  const range = document.createRange();
  const [s, e] = comesBefore(b, a) ? [b, a] : [a, b];
  range.setStart(s.node, s.offset);
  range.setEnd(e.node, e.offset);
  return range;
}
