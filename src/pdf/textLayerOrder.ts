// Puts a pdf.js text layer's runs in the order they are read on the page.
//
// pdf.js creates its spans in the order the file stores the text, and a DOM
// selection takes everything between its two ends in THAT order. Many files
// store a caption, a heading or a boxed note after the body text around it, so
// selecting from the caption into the next line took the whole page with it.
//
// Only what is out of place moves. Lines are taken in stored order and each
// goes before the first line already placed that sits lower on the page AND
// shares some of its width. Side-by-side columns share none, so they stay in
// the order the file has them — sorting by height would interleave them.

export interface LineBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** How much two stacked lines may overlap and still be one above the other:
 *  glyph boxes are taller than tight leading. */
const OVERLAP = 0.35;

const height = (b: LineBox) => b.bottom - b.top;

function isAbove(a: LineBox, b: LineBox): boolean {
  return a.bottom - b.top <= OVERLAP * Math.min(height(a), height(b));
}

/** True when `b` carries on the line `a` is on (superscripts included). */
function continues(a: LineBox, b: LineBox): boolean {
  const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return shared > 0.5 * Math.min(height(a), height(b));
}

/** The order to read `boxes` in, as indexes into it. Exported for tests. */
export function readingOrder(boxes: readonly LineBox[]): number[] {
  const lines: { box: LineBox; runs: number[] }[] = [];
  boxes.forEach((b, i) => {
    const line = lines[lines.length - 1];
    // Only a run to the side of the line so far: a neighbouring column's line
    // at the same height is one too, but far off, so it starts its own.
    const gap = line
      ? Math.max(b.left - line.box.right, line.box.left - b.right)
      : 0;
    if (line && continues(line.box, b) && gap < 1.5 * height(b)) {
      line.box = {
        top: Math.min(line.box.top, b.top),
        bottom: Math.max(line.box.bottom, b.bottom),
        left: Math.min(line.box.left, b.left),
        right: Math.max(line.box.right, b.right),
      };
      line.runs.push(i);
    } else lines.push({ box: b, runs: [i] });
  });
  const placed: typeof lines = [];
  for (const line of lines) {
    const at = placed.findIndex(
      (p) =>
        isAbove(line.box, p.box) &&
        Math.min(line.box.right, p.box.right) >
          Math.max(line.box.left, p.box.left),
    );
    if (at < 0) placed.push(line);
    else placed.splice(at, 0, line);
  }
  return placed.flatMap((l) => l.runs);
}

const stored = new WeakMap<Element, Text[]>();

/** Every text node under `root`, in document order. */
export function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const out: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

/** The layer's text in the order the FILE has it, which is what read aloud
 *  counts its characters in. */
export function storedTextNodes(layer: Element): Text[] {
  return stored.get(layer) ?? textNodes(layer);
}

/** Reorder a freshly rendered layer. Call after every render of it. */
export function orderTextLayer(layer: HTMLElement): void {
  stored.delete(layer);
  const nodes = textNodes(layer);
  const runs: HTMLElement[] = [];
  const boxes: LineBox[] = [];
  for (const n of nodes) {
    const el = n.parentElement;
    if (!el || !n.data.trim()) continue;
    const box = el.getBoundingClientRect();
    // Not laid out: nothing to go by.
    if (box.height <= 0) continue;
    runs.push(el);
    boxes.push(box);
  }
  const order = readingOrder(boxes);
  if (order.every((run, i) => run === i)) return;
  stored.set(layer, nodes);
  // Each run takes along what follows it (spaces, line breaks). Runs leave any
  // marked-content wrapper; pdf.js positions them against the page either way.
  const isRun = new Set<Element>(runs);
  const trailing = new Map<Element, Element[]>();
  let last: Element | null = null;
  for (const el of layer.querySelectorAll("span:not(.markedContent), br")) {
    if (isRun.has(el)) last = el;
    else if (last) {
      const list = trailing.get(last);
      if (list) list.push(el);
      else trailing.set(last, [el]);
    }
  }
  for (const i of order) {
    layer.append(runs[i], ...(trailing.get(runs[i]) ?? []));
  }
}
