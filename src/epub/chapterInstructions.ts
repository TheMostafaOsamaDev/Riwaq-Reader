// What counts as a block-level item, and how one is read.
//
// Shared deliberately: the EPUB reader (parser.ts) and the DOCX flow
// adapter (docx/flowDoc.ts) both walk content through here, so the two
// reading modes agree on what a paragraph is. Two copies of these rules
// would drift, and a drift here moves every reading position.

const BLOCK_SELECTOR =
  "p, blockquote, h1, h2, h3, h4, h5, h6, li, figcaption, div.para";
/** Boxes that hold blocks. Text straight inside one is still a paragraph:
 *  plenty of books are written in bare `<div>`s, and Arabic poetry often is. */
const BOX_SELECTOR =
  "div, section, article, main, aside, header, footer, nav, address, center, figure, details, summary, form, table, caption, thead, tbody, tfoot, tr, td, th, ul, ol, dl, dt, dd, pre, hr";
const BREAKS_RUN = `${BLOCK_SELECTOR}, ${BOX_SELECTOR}, img, br`;
/** Never reading text. */
const SKIP = /^(head|script|style|template|noscript|svg|math)$/i;

const clean = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

/** A flat document-order list of text spans + image references. The image
 *  step is deferred so a zip-read can run async without scattering awaits
 *  inside the DOM walk. */
export type ChapterInstruction =
  | {
      kind: "text";
      text: string;
      /** 1-6 when the block was a heading, absent for body text. Absent is
       *  the common case and the backward-compatible one: chapters saved
       *  before this existed simply have no level and read as paragraphs. */
      level?: number;
    }
  | { kind: "image"; src: string; alt?: string };

/** `h1`-`h6` -> 1-6; anything else -> undefined. */
function headingLevel(tagName: string): number | undefined {
  const m = /^h([1-6])$/i.exec(tagName);
  return m ? Number(m[1]) : undefined;
}

/** One instruction plus the element that produced it. The EPUB path
 *  discards `node`; the DOCX flow adapter uses it to attribute each item
 *  back to the top-level block it came from, which is the coordinate
 *  DocxPageSource paginates by. */
export interface LocatedInstruction {
  inst: ChapterInstruction;
  node: Element;
}

export function collectInstructions(
  container: Element | null | undefined,
): LocatedInstruction[] {
  // Guard carried over from parser.ts: a spine item with no body must skip,
  // not throw out of the whole import.
  if (!container) return [];
  const out: LocatedInstruction[] = [];

  const image = (img: Element, node: Element) => {
    const src = img.getAttribute("src");
    if (!src) return;
    const alt = img.getAttribute("alt") || undefined;
    out.push({ inst: { kind: "image", src, alt }, node });
  };

  // One item for the whole block, nested blocks included.
  const block = (node: Element) => {
    const text = clean(node.textContent);
    if (text) {
      const level = headingLevel(node.tagName);
      out.push({
        inst: level ? { kind: "text", text, level } : { kind: "text", text },
        node,
      });
      return;
    }
    // No text: EPUB content routinely wraps a picture in its own paragraph.
    node.querySelectorAll("img").forEach((img, i) => {
      image(img, i === 0 ? node : img);
    });
  };

  const walk = (box: Element) => {
    // Loose text, with its inline tags, up to the next block or line break.
    let run = "";
    const flush = () => {
      const text = clean(run);
      run = "";
      if (text) out.push({ inst: { kind: "text", text }, node: box });
    };
    for (const child of box.childNodes) {
      if (child.nodeType === 3 || child.nodeType === 4) {
        run += child.textContent ?? "";
        continue;
      }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      if (SKIP.test(el.tagName)) continue;
      if (!el.matches(BREAKS_RUN) && !el.querySelector(BREAKS_RUN)) {
        run += el.textContent ?? "";
        continue;
      }
      flush();
      if (el.matches(BLOCK_SELECTOR)) block(el);
      else if (/^img$/i.test(el.tagName)) image(el, el);
      else walk(el);
    }
    flush();
  };
  walk(container);

  return out;
}
