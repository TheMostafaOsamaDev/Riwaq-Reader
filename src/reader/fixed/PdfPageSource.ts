// PDF-backed FixedPageSource: opens books/<id>/book.pdf with pdf.js and
// renders pages to <canvas> on demand. Page bitmaps are expensive, so mounted
// canvases are LRU-evicted to keep memory bounded on long books.
//
// The file is streamed, not read: pdf.js pulls byte ranges through Rust (see
// pdf/rangeSource.ts). Reading the whole thing meant opening a 200 MB book
// cost ~400 MB of webview heap before the first page was drawn.

import { BaseDirectory, stat } from "@tauri-apps/plugin-fs";
import { openPdfDocument, type PdfDoc, type PdfLink } from "../../pdf/pdfjs";
import {
  attachTextLayerSelection,
  detachTextLayerSelection,
} from "../../pdf/textLayerSelection";
import { orderTextLayer, storedTextNodes } from "../../pdf/textLayerOrder";
import { bookDir, type Highlight, type PdfBook } from "../../store/library";
import { hlBg, hlMark, Z_LOCAL, type ThemeKey } from "../../styles/tokens";

import type { FixedPageSource, SelectMode } from "./FixedPageSource";
import {
  edgeKeys,
  pdfParagraphs,
  speechRange,
  type SpeechParagraph,
} from "./speechText";

const BASE = BaseDirectory.AppData;
// Never evict below this: the page on screen, the one sliding in, and one
// neighbour. Dropping any of those guarantees a rasterization mid-turn.
/** Where the note bar sits in the page margin, as a share of the page
 *  width. A page's own margin is part of its bitmap and is proportional
 *  to it — typically 5-10% — so 1.6% in lands on paper rather than on
 *  the words, at any page size or zoom. */
const MARGIN_BAR_INSET = 1.6;
const MARGIN_BAR_WIDTH = 0.45;

/** While the size keeps changing (a window being resized, a held zoom), pages
 *  are stretched, and redrawn once it has held still this long. */
const RESCALE_SETTLE_MS = 150;

const MIN_MOUNTED = 3;
// Hard ceiling on the number of live canvases, independent of their size —
// a backstop for pages small enough that the byte budget alone wouldn't bite.
const MAX_MOUNTED = 14;

/** How many bytes of canvas we're willing to hold.
 *
 *  Counting canvases is the wrong unit: a page at 100% on a phone is ~3MB
 *  while the same page zoomed to 250% is ~20MB, so a fixed count either wastes
 *  memory at low zoom or blows past a safe footprint at high zoom. Budget the
 *  bytes instead and let the count fall out of it.
 *
 *  `deviceMemory` is coarse (rounded to a power of two, capped at 8) and absent
 *  outside Chromium, which is fine — it only has to separate a 2GB phone from
 *  an 8GB one. The clamp keeps both ends sane when it's missing or lying.
 *
 *  A Mac is WebKit too, so it was given a phone's 48MB: three Retina pages,
 *  which is only what is on screen, and scrolling back redrew every page. No
 *  touch points is what tells it from an iPhone or an iPad. */
function canvasBudgetBytes(): number {
  const gb = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const unknown = navigator.maxTouchPoints === 0 ? 96 : 48;
  const guess = typeof gb === "number" && gb > 0 ? gb * 8 : unknown; // MB
  return Math.min(96, Math.max(24, guess)) * 1024 * 1024;
}

/** A page we have already rasterized, plus the scale its pixels were drawn at.
 *  Keeping the scale lets `renderPage` re-mount a page somewhere else without
 *  redrawing it — see the note there.
 *
 *  The three layers, bottom to top:
 *
 *    wrap      shrink-wraps the canvas, so its box IS the page box. Highlight
 *              rects are stored normalized (0..1), so they are positioned in
 *              percentages against this and need no repaint on zoom or resize.
 *    marks     painted highlights. `pointer-events: none` — see `pdfHighlightAt`.
 *    links     the page's link areas, invisible and `pointer-events: none` too,
 *              found by hit test on a tap (see `pdfLinkAt`) for the same reason
 *              as the marks: a link that took the pointer would be text you
 *              could not select.
 *    text      pdf.js's transparent, selectable text layer, on top so a drag
 *              across the page selects text rather than the marks under it.
 */
interface Mounted {
  wrap: HTMLDivElement;
  canvas: HTMLCanvasElement;
  marks: HTMLDivElement;
  links: HTMLDivElement;
  text: HTMLDivElement;
  scale: number;
  /** When the scale last changed, to tell a drag from a single step. */
  rescaledAt: number;
  /** Backing-store bytes, so eviction can budget by memory rather than count. */
  bytes: number;
  /** A render is in flight — its canvas is blank on purpose (see `heal`). */
  drawing?: boolean;
  /** The browser said this canvas lost its contents (`contextlost`). */
  lost?: boolean;
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/** RGBA backing store of a canvas, in bytes. */
function canvasBytes(c: HTMLCanvasElement): number {
  return c.width * c.height * 4;
}

/** Scale comparisons go through the same rounding the viewer uses, so a float
 *  that differs in the 4th decimal doesn't force a pointless re-render. */
function quantize(scale: number): number {
  return Math.round(scale * 1000) / 1000;
}

export async function createPdfPageSource(
  book: PdfBook,
): Promise<FixedPageSource> {
  const path = `${bookDir(book.id)}/book.pdf`;
  const info = await stat(path, { baseDir: BASE });
  return createPdfPageSourceFrom(
    await openPdfDocument(
      { path, length: info.size },
      { outline: book.outline },
    ),
  );
}

/** Exported for tests: lets a fake `PdfDoc` drive the mount table without a
 *  real file, a worker, or Tauri. */
export async function createPdfPageSourceFrom(
  doc: PdfDoc,
): Promise<FixedPageSource> {
  const sizeCache = new Map<number, { w: number; h: number }>();
  // Insertion-ordered so the first key is the oldest — cheap LRU.
  const mounted = new Map<number, Mounted>();
  const budget = canvasBudgetBytes();
  // Pages the viewer has mounted right now (see FixedPageSource.retain).
  // Off-limits to the evictor at any budget: a page whose canvas is pulled out
  // from under a live host renders as a blank sheet, and the viewer's own
  // "already drawn at this scale" cache means it is never asked for again.
  //
  // This is what MIN_MOUNTED could not do. Three was the right floor for PAGED
  // mode (the page, the one sliding in, one neighbour) but scroll mode keeps a
  // window of three viewport heights on screen — five pages or more on a tall
  // desktop window — so the floor sat below the working set and eviction ate
  // pages the reader was looking at.
  let retained: ReadonlySet<number> = new Set<number>();
  // Current highlights + theme, pushed in by the viewer via setHighlights.
  let curHighlights: Highlight[] = [];
  let curThemeKey: ThemeKey = "light";
  // How the text layer takes the pointer — see SelectMode. The spans are
  // built in every mode: building them costs one getTextContent() per page,
  // and keeping the layer identical across modes means a switch never has to
  // rebuild it.
  let selectMode: SelectMode = "native";
  // Each page's links, fetched once — they never change with scale, being
  // normalized to the page box like the marks.
  const linkCache = new Map<number, Promise<PdfLink[]>>();

  // Read aloud's text, by page: rebuilt paragraphs, and how many characters
  // the page's text layer must hold before they can be found in it.
  const speech = new Map<
    number,
    { paragraphs: SpeechParagraph[]; chars: number }
  >();
  const pageEdges = new Map<number, string[]>();

  async function edgesOf(i: number): Promise<string[]> {
    if (i < 0 || i >= doc.pageCount) return [];
    let keys = pageEdges.get(i);
    if (!keys) {
      keys = edgeKeys((await doc.pageText(i)).runs);
      pageEdges.set(i, keys);
    }
    return keys;
  }

  function makeCanvas(i: number): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.style.display = "block";
    // The browser's own word that the pixels went (where it gives one): the
    // next render redraws the page rather than trusting the scale record.
    canvas.addEventListener("contextlost", () => {
      const m = mounted.get(i);
      if (m && m.canvas === canvas) m.lost = true;
    });
    return canvas;
  }

  /** Show an already drawn page at another scale.
   *
   *  What is there is stretched at once — the text layer with it, whose every
   *  size is a multiple of one property, so it keeps its spans and any
   *  selection in them — and the sharp drawing replaces it when it is
   *  finished. Drawing on the canvas in view would blank the page first. */
  async function rescale(i: number, m: Mounted, scale: number) {
    const want = quantize(scale);
    const now = performance.now();
    const settle = now - m.rescaledAt < RESCALE_SETTLE_MS;
    m.rescaledAt = now;
    m.scale = want;
    const current = () => mounted.get(i) === m && m.scale === want;
    const size = await doc.pageViewport(i, scale);
    if (!current()) return;
    m.canvas.style.width = `${Math.floor(size.width)}px`;
    m.canvas.style.height = `${Math.floor(size.height)}px`;
    m.text.style.setProperty("--scale-factor", String(scale));
    if (settle) {
      await new Promise((r) => setTimeout(r, RESCALE_SETTLE_MS));
      if (!current()) return;
    }
    const fresh = makeCanvas(i);
    m.drawing = true;
    try {
      await doc.renderPage(i, fresh, scale);
    } finally {
      m.drawing = false;
    }
    const old = current() ? m.canvas : fresh;
    if (old !== fresh) {
      m.canvas = fresh;
      old.replaceWith(fresh);
      m.bytes = canvasBytes(fresh);
    }
    // Whichever canvas is not in use gives its pixels back now.
    old.width = 0;
    old.height = 0;
    // Dropped while drawing, when pdf.js won't let go of the page.
    if (!mounted.has(i)) doc.releasePage(i);
  }

  /** Build the three-layer page element. Empty until renderPage fills it. */
  function makeMount(i: number): Mounted {
    const wrap = document.createElement("div");
    // A PDF carries its own text positions; an RTL ancestor would otherwise
    // scramble both the canvas draw and the text layer's span placement.
    wrap.dir = "ltr";
    wrap.setAttribute("data-page-index", String(i));
    // line-height:0 so the wrap shrink-wraps the canvas exactly, with no
    // inline-descender strip under it throwing the normalized rects off.
    // `font-size-adjust:none` for the same reason the direction is pinned: it
    // is inherited from `body` (global.css normalizes the UI font's apparent
    // size with it), and under it the engine rescales glyph rendering while
    // pdf.js positions from the font's real metrics. Set on the wrap so the
    // text layer's spans are measured unscaled too — their boxes are what a
    // selection's rects are built from.
    wrap.style.cssText =
      "position:relative; line-height:0; direction:ltr; font-size-adjust:none;";
    const canvas = makeCanvas(i);
    const marks = document.createElement("div");
    marks.style.cssText =
      "position:absolute; inset:0; pointer-events:none; overflow:hidden;";
    const links = document.createElement("div");
    links.style.cssText =
      "position:absolute; inset:0; pointer-events:none; overflow:hidden;";
    const text = document.createElement("div");
    // `.textLayer` in global.css styles the SPANS pdf.js creates (it owns their
    // creation, so they can only be reached from a stylesheet). The container's
    // own geometry is set here instead: it is structural — the layer has to sit
    // exactly over the canvas for a selection's rects to mean anything — and
    // leaving it to a global stylesheet meant anything rendering a page
    // without importing global.css laid the layer out in flow BELOW the page,
    // doubling the wrap's height and putting every glyph elsewhere.
    text.className = "textLayer";
    // The layer sits over the canvas inside the page wrap's own stacking
    // context — a local ordering, not an app layer.
    text.style.cssText =
      "position:absolute; inset:0; overflow:clip; line-height:1; " +
      `text-align:initial; transform-origin:0 0; z-index:${Z_LOCAL.base};`;
    wrap.append(canvas, marks, links, text);
    applySelectable(text);
    void paintLinks(i, links);
    return {
      wrap,
      canvas,
      marks,
      links,
      text,
      scale: 0,
      rescaledAt: 0,
      bytes: 0,
    };
  }

  /** Draw a mounted page at `scale`, marked as drawing while it runs. */
  async function draw(i: number, m: Mounted, scale: number) {
    m.drawing = true;
    try {
      await doc.renderPage(i, m.canvas, scale);
    } finally {
      m.drawing = false;
    }
  }

  function applySelectable(text: HTMLDivElement) {
    // "caret": hit-testable, so the phone's own selection can ask which
    // character is under a finger, but never natively selectable — a native
    // selection is what raises the system's copy/share toolbar.
    text.style.pointerEvents = selectMode === "off" ? "none" : "auto";
    const user = selectMode === "native" ? "text" : "none";
    text.style.userSelect = user;
    text.style.webkitUserSelect = user;
  }

  /** Lay a page's link areas out as percentages of the page box. */
  async function paintLinks(i: number, layer: HTMLDivElement) {
    let pending = linkCache.get(i);
    if (!pending) {
      pending = doc.pageLinks(i).catch(() => []);
      linkCache.set(i, pending);
    }
    const links = await pending;
    layer.textContent = "";
    for (const l of links) {
      const el = document.createElement("div");
      el.setAttribute("data-pdf-link", "");
      if (l.page != null) el.setAttribute("data-link-page", String(l.page));
      if (l.url) el.setAttribute("data-link-url", l.url);
      el.style.cssText =
        `position:absolute; left:${l.x * 100}%; top:${l.y * 100}%; ` +
        `width:${l.w * 100}%; height:${l.h * 100}%;`;
      layer.appendChild(el);
    }
  }

  /** Repaint one page's marks from the current highlight set. Positions are
   *  percentages of the page box, so this never needs redoing on a scale
   *  change — only when the highlights or the theme change. */
  function paintMarks(i: number, m: Mounted) {
    m.marks.textContent = "";
    for (const hl of curHighlights) {
      if (hl.fixed?.fmt !== "pdf" || hl.fixed.page !== i) continue;
      for (const r of hl.fixed.rects) {
        const el = document.createElement("div");
        el.setAttribute("data-h-id", hl.id);
        el.style.cssText =
          `position:absolute; left:${r.x * 100}%; top:${r.y * 100}%; ` +
          `width:${r.w * 100}%; height:${r.h * 100}%; ` +
          // Multiply, not a flat fill: the page is a bitmap underneath, and an
          // opaque block would bury the very words being highlighted.
          `background:${hlBg(hl.color, curThemeKey)}; mix-blend-mode:multiply; ` +
          `border-radius:2px;`;
        m.marks.appendChild(el);
      }
      // A bar in the page margin saying this highlight has a note, the
      // same mark the reflowable reader puts there. Nothing needs
      // measuring: the rects are already normalized to the page, so the
      // run's extent is arithmetic, and everything stays correct through
      // a zoom because it is all percentages.
      if (hl.note?.trim() && hl.fixed.rects.length > 0) {
        let top = Infinity;
        let bottom = -Infinity;
        for (const r of hl.fixed.rects) {
          if (r.y < top) top = r.y;
          if (r.y + r.h > bottom) bottom = r.y + r.h;
        }
        const bar = document.createElement("div");
        bar.setAttribute("aria-hidden", "true");
        bar.style.cssText =
          // Logical, so an RTL book puts it in the right-hand margin.
          // The inset is a share of the page, not pixels: a PDF page's
          // own margin is part of the bitmap and is proportional to it.
          `position:absolute; inset-inline-start:${MARGIN_BAR_INSET}%; ` +
          `top:${top * 100}%; height:${(bottom - top) * 100}%; ` +
          `width:${MARGIN_BAR_WIDTH}%; border-radius:1px; pointer-events:none; ` +
          `background:${hlMark(hl.color, curThemeKey)};`;
        m.marks.appendChild(bar);
      }
    }
  }

  function heldBytes(): number {
    let n = 0;
    for (const m of mounted.values()) n += m.bytes;
    return n;
  }

  /** Hand one page's memory back.
   *
   *  Detaching the wrap is not enough, and the reason is worth keeping.
   *  Measured in a standalone WKWebView, 60 detached 2000x2000 canvases that
   *  nothing references are collected within about two seconds — but if
   *  anything still points at them the process holds all 935MB flat,
   *  indefinitely. Something does point at them: pdf.js keeps every page it
   *  has handed out, a page keeps its render task, and the task keeps the
   *  canvas context, so an evicted page stayed reachable and its bitmap
   *  stayed allocated. A desktop session ended up 1.3GB deep in 82 of them
   *  against a 96MB budget, because the accounting below only ever described
   *  this map.
   *
   *  Zeroing the dimensions frees the backing store whoever is holding the
   *  element, which is why it happens here rather than being left to the
   *  collector — it does not depend on having found every referrer. The text
   *  layer goes the same way: a span per glyph run, an inline style on each.
   *
   *  A render still in flight for this page draws into a 0x0 canvas and throws
   *  inside pdf.js, which already treats that as a supersede and swallows it —
   *  the same outcome as before, when the draw landed on a detached canvas. */
  function release(i: number, m: Mounted) {
    m.wrap.remove();
    detachTextLayerSelection(m.text);
    m.text.textContent = "";
    m.marks.textContent = "";
    m.links.textContent = "";
    m.canvas.width = 0;
    m.canvas.height = 0;
    m.bytes = 0;
    // The bitmap is ours; the page behind it belongs to pdf.js, which holds
    // every page it has handed out until the document closes.
    doc.releasePage(i);
  }

  /** Drop least-recently-used canvases until we're inside both the byte budget
   *  and the count ceiling, never touching `keep` or anything the viewer has
   *  retained, and never going below MIN_MOUNTED — a turn's working set
   *  outranks the budget. */
  function evict(keep: number) {
    let bytes = heldBytes();
    while (
      mounted.size > MIN_MOUNTED &&
      (mounted.size > MAX_MOUNTED || bytes > budget)
    ) {
      // Oldest first, but step over the page we were just asked to keep
      // instead of giving up on it — otherwise one pinned entry at the head
      // stalls eviction entirely and the budget is never enforced.
      let victim: number | undefined;
      for (const key of mounted.keys()) {
        if (key !== keep && !retained.has(key)) {
          victim = key;
          break;
        }
      }
      // Everything left is on screen. Hold the extra bytes rather than blank a
      // page the reader is looking at — the working set is bounded by the
      // viewport, so this cannot grow without limit.
      if (victim === undefined) break;
      const m = mounted.get(victim)!;
      bytes -= m.bytes;
      release(victim, m);
      mounted.delete(victim);
    }
  }

  return {
    kind: "pdf",
    pageCount: doc.pageCount,
    outline: doc.outline,
    hasTextLayer: doc.hasTextLayer,

    heal() {
      // A drawn page whose pixels are gone. The browser may discard a
      // canvas's GPU-backed contents while the app sits in the background —
      // the element, its size and our "drawn at this scale" record all
      // survive, so nothing ever redraws it: a white page (black, inverted)
      // with no words. pdf.js paints an opaque background, so a drawn page
      // never has a transparent pixel; three of them in a row is a page that
      // lost its contents. A zeroed scale makes the next renderPage redraw.
      let lost = false;
      // Only the pages the viewer has on screen: each check is a GPU readback,
      // and a page off screen is redrawn on its way back anyway.
      for (const [i, m] of mounted) {
        if (!retained.has(i) || m.drawing) continue;
        if (m.scale === 0 && !m.lost) continue; // never drawn — not "lost"
        const { width: w, height: h } = m.canvas;
        let gone = !!m.lost || w === 0 || h === 0;
        if (!gone) {
          try {
            const ctx = m.canvas.getContext("2d");
            gone =
              !!ctx &&
              [
                [w >> 1, h >> 1],
                [w >> 2, h >> 2],
                [w - (w >> 2), h - (h >> 2)],
              ].every(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] === 0);
          } catch {
            gone = false;
          }
        }
        if (gone) {
          m.scale = 0;
          m.lost = false;
          lost = true;
        }
      }
      return lost;
    },

    retain(pages) {
      retained = new Set(pages);
    },

    setHighlights(highlights, themeKey) {
      curHighlights = highlights;
      curThemeKey = themeKey;
      // Repaint in place. Unlike DOCX — whose marks are spans woven into the
      // text and so only appear on a re-render — these are an overlay, so a new
      // highlight can show up without touching the rasterized page at all.
      for (const [i, m] of mounted) paintMarks(i, m);
    },

    setSelectable(mode) {
      if (selectMode === mode) return;
      selectMode = mode;
      for (const m of mounted.values()) applySelectable(m.text);
    },

    async speechParagraphs(i) {
      const known = speech.get(i);
      if (known) return known.paragraphs;
      const { runs, height } = await doc.pageText(i);
      // A running head repeats on the next page, or on every other one.
      const around = await Promise.all(
        [i - 2, i - 1, i + 1, i + 2].map((n) => edgesOf(n).catch(() => [])),
      );
      const paragraphs = pdfParagraphs(runs, height, new Set(around.flat()));
      speech.set(i, {
        paragraphs,
        chars: runs.reduce((n, r) => n + r.str.length, 0),
      });
      return paragraphs;
    },

    speechRange(i, index, start, end, host) {
      const known = speech.get(i);
      const p = known?.paragraphs.find((x) => x.index === index);
      const layer = host.querySelector(".textLayer");
      // Fewer characters than the page has: the layer is still being built.
      if (!p || !layer || layer.textContent?.length !== known?.chars)
        return null;
      return speechRange(storedTextNodes(layer), p, start, end);
    },

    async pageSize(i) {
      const cached = sizeCache.get(i);
      if (cached) return cached;
      const vp = await doc.pageViewport(i, 1);
      const size = { w: vp.width, h: vp.height };
      sizeCache.set(i, size);
      return size;
    },

    async renderPage(i, host, scale) {
      const want = quantize(scale);
      const entry = mounted.get(i);
      if (entry) {
        // MOVE the existing page element rather than building a new one. A page
        // turn hands the same page from the overlay host to the base host, and
        // a fresh canvas there meant rasterizing the page a second time — the
        // single most expensive thing a turn did, and it landed mid-animation.
        // Re-parenting keeps the pixels (and the text layer), so the second
        // mount is free.
        if (entry.wrap.parentElement !== host) {
          host.textContent = "";
          host.appendChild(entry.wrap);
        }
        // Refresh LRU order.
        mounted.delete(i);
        mounted.set(i, entry);
        // Same scale → the bitmap is still correct, nothing to redraw.
        if (entry.scale === want) return;
        await rescale(i, entry, scale);
        evict(i);
        return;
      }

      // Fresh host (or recycled by the virtualizer) — reset it. The element is
      // attached BEFORE the awaits below, so the viewer (which reads an empty
      // host as "this page still needs drawing") never asks twice.
      host.textContent = "";
      const created = makeMount(i);
      created.scale = want;
      // A page's first drawing fades in rather than popping onto its blank
      // sheet — most visible on a page that slides in before it is drawn.
      // Only the first: a page moved between hosts keeps its pixels and shows
      // at once.
      const fade = !reducedMotion();
      if (fade) created.canvas.style.opacity = "0";
      host.appendChild(created.wrap);
      mounted.set(i, created);
      paintMarks(i, created);
      try {
        await draw(i, created, scale);
      } finally {
        // In `finally`: a render that throws must not leave the page
        // invisible for good — a later redraw goes down the cached path,
        // which never touches opacity.
        if (fade) {
          created.canvas.style.transition = "opacity 140ms ease-out";
          created.canvas.style.opacity = "1";
        }
      }
      await doc.renderTextLayer(i, created.text, scale);
      // Rescaled while its text was being fetched.
      if (created.scale !== want && created.scale > 0)
        created.text.style.setProperty("--scale-factor", String(created.scale));
      orderTextLayer(created.text);
      attachTextLayerSelection(created.text);
      created.bytes = canvasBytes(created.canvas);
      evict(i);
    },

    destroy() {
      for (const [i, m] of mounted) release(i, m);
      mounted.clear();
      doc.destroy();
    },
  };
}
