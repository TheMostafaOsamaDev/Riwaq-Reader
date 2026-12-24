// @vitest-environment happy-dom
import { textNodes } from "../../pdf/textLayerOrder";
import { describe, expect, it } from "vitest";
import {
  BLOCK_STRIDE,
  docxBlockParagraphs,
  edgeKeys,
  pdfParagraphs,
  type PdfTextRun,
  speechRange,
} from "./speechText";

const run = (str: string, y: number, over: Partial<PdfTextRun> = {}) => ({
  str,
  x: 70,
  y,
  w: str.length * 5,
  h: 10,
  eol: true,
  sideways: false,
  ...over,
});
const texts = (runs: PdfTextRun[], repeated?: Set<string>) =>
  pdfParagraphs(runs, 800, repeated).map((p) => p.text);

const PAGE = [
  run("Uniform Interface", 100, { h: 14 }),
  run("Web components interoperate within the four con-", 130),
  run("straints, which Fielding identified as:", 143),
  run("1. Identification of resources", 160),
  run("2. Self-descriptive messages", 173),
  run("The four constraints are summarized below.", 200),
];

describe("pdfParagraphs", () => {
  it("rebuilds headings, wrapped lines, broken words and lists", () => {
    const ps = pdfParagraphs(PAGE, 800);
    expect(ps.map((p) => p.text)).toEqual([
      "Uniform Interface",
      "Web components interoperate within the four constraints, which Fielding identified as:",
      "1. Identification of resources",
      "2. Self-descriptive messages",
      "The four constraints are summarized below.",
    ]);
    expect(ps.map((p) => p.heading)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("leaves out page numbers and running heads, not chapter titles", () => {
    expect(texts([...PAGE, run("12", 770)])).toHaveLength(5);
    expect(
      texts([...PAGE, run("8 | Chapter 1: Introduction", 770)]),
    ).toHaveLength(5);
    const head = run("The Design Rulebook", 40);
    expect(texts([head, ...PAGE])).toHaveLength(6);
    expect(
      texts([head, ...PAGE], new Set(edgeKeys([head, ...PAGE]))),
    ).toHaveLength(5);
    expect(texts([run("Chapter 1", 60, { h: 20 }), ...PAGE])[0]).toBe(
      "Chapter 1",
    );
  });

  it("keeps the hyphen of a compound, and leaves out note marks", () => {
    expect(
      texts([
        run("A web browser runs code-on-", 100),
        run("demand, and so do browser-", 113),
        run("hosted plug-ins of any kind.", 126, { eol: false, w: 140 }),
        run("\u2020", 123, { x: 212, w: 3, h: 6 }),
      ]),
    ).toEqual([
      "A web browser runs code-on-demand, and so do browser-hosted plug-ins of any kind.",
    ]);
  });

  it("reads Arabic shapes as letters", () => {
    expect(texts([run("\uFEFB \uFEE3\uFEAE\uFEA3\uFE92\uFE8E", 100)])).toEqual([
      "لا مرحبا",
    ]);
  });

  it("finds a sentence again across the drawn spans", () => {
    const layer = document.createElement("div");
    for (const r of PAGE) {
      const span = document.createElement("span");
      span.textContent = r.str;
      layer.append(span);
    }
    const p = pdfParagraphs(PAGE, 800)[1];
    const at = p.text.indexOf("four constraints");
    const range = speechRange(
      textNodes(layer),
      p,
      at,
      at + "four constraints".length,
    );
    expect(range?.toString()).toBe("four con-straints");
  });

  it("gives nothing for a page without text", () => {
    expect(texts([])).toEqual([]);
  });
});

describe("docxBlockParagraphs", () => {
  const block = (html: string) => {
    const d = document.createElement("div");
    d.innerHTML = html;
    return d.firstElementChild as HTMLElement;
  };

  it("reads a list an item at a time, and finds each on the page", () => {
    const ul = block("<ul>\n<li>First <b>item</b></li>\n<li>Second</li></ul>");
    const ps = docxBlockParagraphs(ul, 3);
    expect(ps.map((p) => p.text)).toEqual(["First item", "Second"]);
    expect(ps[1].index).toBe(3 * BLOCK_STRIDE + 1);
    expect(speechRange(textNodes(ul), ps[1], 0, 6)?.toString()).toBe("Second");
  });

  it("knows a heading, and skips an empty block", () => {
    expect(docxBlockParagraphs(block("<h2>Title</h2>"), 0)[0].heading).toBe(
      true,
    );
    expect(docxBlockParagraphs(block("<p> </p>"), 0)).toEqual([]);
  });
});
