// Shared pdf.js glue for the PDF reading mode: a lazy-loaded worker plus a thin
// document facade (page count, metadata, outline, per-page size + canvas
// render). Mirrors the worker-load pattern already used by the web-novel PDF
// text extractor (src/sources/pdf/pdfChapter.ts) so the bundled offline worker
// is reused. pdf.js is heavy, so it is dynamically imported on first use.

import type { TocEntry } from "../types/reader";
import {
  createFileRangeTransport,
  RANGE_CHUNK,
  readFileRange,
} from "./rangeSource";
import type { PdfTextRun } from "../reader/fixed/speechText";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/** Lazy-load pdf.js and point it at the locally-bundled worker (offline-safe). */
export async function loadPdfjs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import("pdfjs-dist");
      // Vite returns the bundled worker URL via the ?url suffix (offline-safe).
      const workerUrl = (
        await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
      ).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

/** A link on a page: where it sits, normalized to the page box (0..1 on each
 *  axis, origin top-left), and where it goes — a page in this document, or a
 *  web address. */
export interface PdfLink {
  x: number;
  y: number;
  w: number;
  h: number;
  page?: number;
  url?: string;
}

export interface PdfMeta {
  title?: string;
  author?: string;
}

/** A thin handle over one open PDF document. Pages are 0-based here (pdf.js is
 *  1-based internally — the facade converts). */
export interface PdfDoc {
  pageCount: number;
  meta: PdfMeta;
  outline: TocEntry[];
  /** True when page 1 carries an extractable text layer (selection/search). */
  hasTextLayer: boolean;
  /** Intrinsic CSS-pixel size of page `i` at the given scale. */
  pageViewport(
    i: number,
    scale: number,
  ): Promise<{ width: number; height: number }>;
  /** Render page `i` into `canvas` at `scale` (handles devicePixelRatio). */
  renderPage(
    i: number,
    canvas: HTMLCanvasElement,
    scale: number,
  ): Promise<void>;
  /** Render page `i`'s selectable text into `container` at `scale`.
   *
   *  A rendered PDF page is pixels, so selection and highlighting need pdf.js's
   *  text layer: transparent, absolutely-positioned spans laid over the canvas
   *  at the glyph positions the file declares. Styling lives in global.css
   *  (`.textLayer`) — pdf.js positions the spans against a `--scale-factor`
   *  custom property it expects the stylesheet to honour. */
  renderTextLayer(
    i: number,
    container: HTMLElement,
    scale: number,
  ): Promise<void>;
  /** Page `i`'s links — a contents page's entries, a footnote marker, a URL.
   *
   *  pdf.js parses these as Link annotations; drawing them is the job of its
   *  annotation layer, which this app does not use, so without this every
   *  link in a book was dead print. Internal destinations are resolved to a
   *  page index here so the caller never sees pdf.js's dest shapes. */
  pageLinks(i: number): Promise<PdfLink[]>;
  /** Page `i`'s text runs with their places on the page, for read aloud. The
   *  same runs, in the same order, the text layer is built from. */
  pageText(i: number): Promise<{ runs: PdfTextRun[]; height: number }>;
  /** Let go of page `i`'s cached resources.
   *
   *  pdf.js holds on to every page it has handed out until the document is
   *  destroyed — the operator list, the decoded images, the fonts — so a
   *  reader that visits 200 pages ends the session holding all 200. Nothing
   *  else ever drops one. Call this when a page leaves the working set. */
  releasePage(i: number): void;
  destroy(): void;
}

/** Where a PDF's bytes come from.
 *
 *  The path form never materializes the file in JS — pdf.js pulls the ranges
 *  it needs through Rust (see rangeSource.ts), which is what keeps a 200 MB
 *  book from costing ~400 MB of webview heap. The bytes form is for tests,
 *  which hold a buffer and no Tauri. */
export type PdfSource = Uint8Array | { path: string; length: number };

/** `outline` is the table of contents saved with the book at import. Without
 *  it every entry is looked up here, and finding which page one points at
 *  means reading that page's object: on a long book, most of the file before
 *  the first page is drawn. */
export async function openPdfDocument(
  source: PdfSource,
  { outline: saved }: { outline?: TocEntry[] } = {},
): Promise<PdfDoc> {
  const pdfjs = await loadPdfjs();
  const doc = await loadDocument(pdfjs, source);

  const meta = await readMeta(doc);
  const outline = saved?.length ? saved : await buildOutline(doc);
  const hasTextLayer = await probeTextLayer(doc);

  // pdf.js forbids concurrent render() on the same canvas — cancel a canvas's
  // in-flight render before starting a new one (e.g. on fast scroll / rescale).
  const renderTasks = new WeakMap<
    HTMLCanvasElement,
    { cancel(): void; promise: Promise<void> }
  >();
  // Same idea for text layers: a container being re-laid-out at a new scale
  // must abandon the run already writing spans into it.
  const textTasks = new WeakMap<HTMLElement, { cancel(): void }>();

  return {
    pageCount: doc.numPages,
    meta,
    outline,
    hasTextLayer,
    async pageViewport(i, scale) {
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale });
      return { width: vp.width, height: vp.height };
    },
    async renderPage(i, canvas, scale) {
      const prev = renderTasks.get(canvas);
      if (prev) {
        try {
          prev.cancel();
        } catch {
          // already settled
        }
      }
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale });
      // A 2D context's `direction` defaults to `inherit`, which resolves from
      // the canvas element's computed CSS. Mounted inside the reader's
      // `dir="rtl"` shell that makes it "rtl", and every `fillText` pdf.js
      // issues is then anchored from the opposite edge — glyph runs land in the
      // wrong places, words collide, and runs pushed past the edge disappear
      // entirely. A PDF carries its own text positions and must be drawn in a
      // direction-neutral context, so pin it regardless of where the canvas
      // hangs in the DOM.
      canvas.style.direction = "ltr";
      // `font-size-adjust` is inherited, and global.css sets it on `body` to
      // normalize the UI font's apparent size. A canvas under that inherits
      // it, and then the engine rescales every glyph pdf.js draws to hit that
      // x-height ratio — while pdf.js keeps positioning them from the font's
      // REAL metrics. The glyphs outgrow their advance slots and pile up: a
      // page of Arabic body text collapses into a black smear, while a
      // heading in a font whose natural ratio happens to be near 0.525 looks
      // fine, which is what made it look like a font-loading bug.
      //
      // Measured on the reported file: 15 clean text bands become 7, three of
      // them 122/100/71px tall where a line is 15px. BookBody already resets
      // this for reflowable content; a PDF page needs it for the same reason.
      canvas.style.fontSizeAdjust = "none";
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.direction = "ltr";
      // Render at devicePixelRatio for crisp text, capped at 2× to bound memory.
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(vp.width * outputScale);
      canvas.height = Math.floor(vp.height * outputScale);
      canvas.style.width = `${Math.floor(vp.width)}px`;
      canvas.style.height = `${Math.floor(vp.height)}px`;
      const task = page.render({
        canvasContext: ctx,
        viewport: vp,
        transform:
          outputScale !== 1
            ? [outputScale, 0, 0, outputScale, 0, 0]
            : undefined,
      });
      renderTasks.set(canvas, task);
      try {
        await task.promise;
      } catch {
        // cancelled / superseded by a newer render — ignore
      } finally {
        if (renderTasks.get(canvas) === task) renderTasks.delete(canvas);
      }
    },
    async renderTextLayer(i, container, scale) {
      textTasks.get(container)?.cancel();
      const page = await doc.getPage(i + 1);
      const viewport = page.getViewport({ scale });
      const textContentSource = await page.getTextContent();
      container.textContent = "";
      // pdf.js positions every span from this custom property; without it the
      // whole layer collapses into the top-left corner. The container's own box
      // is owned by whoever mounted it (PdfPageSource pins it over the canvas),
      // so nothing here sets width or height.
      container.style.setProperty("--scale-factor", String(scale));
      const layer = new pdfjs.TextLayer({
        textContentSource,
        container,
        viewport,
      });
      textTasks.set(container, layer);
      try {
        await layer.render();
      } catch {
        // cancelled / superseded — ignore
      } finally {
        if (textTasks.get(container) === layer) textTasks.delete(container);
      }
    },

    async pageLinks(i) {
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale: 1 });
      let annots: any[] = [];
      try {
        annots = await page.getAnnotations({ intent: "display" });
      } catch {
        return [];
      }
      const out: PdfLink[] = [];
      for (const a of annots) {
        if (a?.subtype !== "Link" || !Array.isArray(a.rect)) continue;
        let target: { page?: number; url?: string } | null = null;
        if (a.dest) {
          try {
            target = { page: await destToPageIndex(doc, a.dest) };
          } catch {
            target = null;
          }
        } else if (typeof a.url === "string" && a.url) {
          target = { url: a.url };
        }
        if (!target) continue;
        // PDF user space (origin bottom-left) → page CSS px at scale 1.
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
        const left = Math.min(x1, x2);
        const top = Math.min(y1, y2);
        const w = Math.abs(x2 - x1);
        const h = Math.abs(y2 - y1);
        if (w <= 0 || h <= 0) continue;
        out.push({
          x: left / vp.width,
          y: top / vp.height,
          w: w / vp.width,
          h: h / vp.height,
          ...target,
        });
      }
      return out;
    },

    async pageText(i) {
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale: 1 });
      const [a, b, c, d, e, f] = vp.transform as number[];
      const { items } = await page.getTextContent();
      const runs: PdfTextRun[] = [];
      for (const it of items) {
        if (!("str" in it)) continue;
        const [ta, tb, tc, td, tx, ty] = it.transform as number[];
        // The run's own direction on the page as shown (a page may be
        // stored turned, which the viewport undoes).
        const dx = a * ta + c * tb;
        const dy = b * ta + d * tb;
        runs.push({
          str: it.str,
          x: a * tx + c * ty + e,
          y: b * tx + d * ty + f,
          w: it.width,
          h: Math.hypot(tc, td) || it.height,
          eol: it.hasEOL,
          sideways: Math.abs(dy) > Math.abs(dx),
        });
      }
      return { runs, height: vp.height };
    },

    releasePage(i) {
      // `cleanup` reports failure rather than tearing down a page that is
      // mid-render, so there is no need to coordinate with renderTasks here.
      // The page stays usable either way: pdf.js refetches what it needs if
      // the page is ever drawn again.
      void doc
        .getPage(i + 1)
        .then((page) => {
          page.cleanup();
        })
        .catch(() => {
          // the document is closing, or that page never loaded
        });
    },

    destroy() {
      void doc.destroy();
    },
  };
}

// ── internals (pdf.js's outline/metadata shapes are loosely typed) ──────────

/** Open the document, streaming it when we were handed a path. */
async function loadDocument(
  pdfjs: Awaited<ReturnType<typeof loadPdfjs>>,
  source: PdfSource,
) {
  if (source instanceof Uint8Array) {
    // Hand pdf.js its own copy — it may transfer/detach the buffer.
    return pdfjs.getDocument({ data: source.slice() }).promise;
  }
  try {
    const head = await readFileRange(
      source.path,
      0,
      Math.min(RANGE_CHUNK, source.length),
    );
    const range = createFileRangeTransport(
      pdfjs,
      source.path,
      source.length,
      head,
    );
    return await pdfjs.getDocument({
      range,
      rangeChunkSize: RANGE_CHUNK,
      // Fetch what the rendered pages need and nothing more — pulling the
      // whole file is the thing we are avoiding.
      disableAutoFetch: true,
      disableStream: true,
    }).promise;
  } catch (e) {
    // Correctness beats memory: if ranges don't work on this platform, fall
    // back to the old whole-file path rather than failing the import.
    // eslint-disable-next-line no-console
    console.warn(
      "[pdf] range transport failed, falling back to whole file:",
      e,
    );
    const { BaseDirectory, readFile } = await import("@tauri-apps/plugin-fs");
    const bytes = await readFile(source.path, {
      baseDir: BaseDirectory.AppData,
    });
    return pdfjs.getDocument({ data: bytes.slice() }).promise;
  }
}

async function readMeta(doc: unknown): Promise<PdfMeta> {
  try {
    const { info } = (await (doc as any).getMetadata()) as {
      info?: { Title?: string; Author?: string };
    };
    return {
      title: info?.Title || undefined,
      author: info?.Author || undefined,
    };
  } catch {
    return {};
  }
}

async function probeTextLayer(doc: unknown): Promise<boolean> {
  try {
    const page = await (doc as any).getPage(1);
    const tc = await page.getTextContent();
    return Array.isArray(tc.items) && tc.items.length > 0;
  } catch {
    return false;
  }
}

async function buildOutline(doc: unknown): Promise<TocEntry[]> {
  let raw: any[] | null = null;
  try {
    raw = await (doc as any).getOutline();
  } catch {
    raw = null;
  }
  if (!raw || raw.length === 0) return [];
  const out: TocEntry[] = [];
  const walk = async (items: any[], level: number) => {
    for (const it of items) {
      let page = 0;
      try {
        page = await destToPageIndex(doc, it.dest);
      } catch {
        page = 0;
      }
      out.push({
        title: String(it.title ?? "").trim(),
        dest: { fmt: "page", page },
        level,
      });
      if (Array.isArray(it.items) && it.items.length > 0) {
        await walk(it.items, level + 1);
      }
    }
  };
  await walk(raw, 0);
  return out;
}

async function destToPageIndex(doc: unknown, dest: unknown): Promise<number> {
  const explicit =
    typeof dest === "string" ? await (doc as any).getDestination(dest) : dest;
  if (!Array.isArray(explicit) || explicit.length === 0) return 0;
  const idx = await (doc as any).getPageIndex(explicit[0]); // 0-based
  return typeof idx === "number" ? idx : 0;
}
