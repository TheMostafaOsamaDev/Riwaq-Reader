// The words of a fixed page, as paragraphs a voice can read.
//
// A PDF has no paragraphs: only runs of text placed on a page. This rebuilds
// lines and paragraphs from where the runs sit, leaves out page numbers and
// running heads, and joins words hyphenated across lines. A DOCX page has
// real blocks and only needs them split at their innermost level.
//
// Every character keeps the offset it came from (`map`), counted over the
// text nodes of the drawn page, so a spoken sentence can be found again on
// the page and highlighted there.

export interface SpeechParagraph {
  /** Stable within the page, in reading order; not necessarily contiguous. */
  index: number;
  text: string;
  heading: boolean;
  /** For each character of `text`, its offset in the page's raw text. */
  map: number[];
}

/** One run of text on a PDF page, in page px at scale 1, origin top-left. */
export interface PdfTextRun {
  str: string;
  x: number;
  /** Baseline. */
  y: number;
  w: number;
  /** Font height. */
  h: number;
  /** The file ends the line here. */
  eol: boolean;
  /** Set sideways: a margin stamp, an axis label. */
  sideways: boolean;
}

/** Arabic presentation forms and Latin ligatures: shapes, not letters. */
const SHAPES = /[\uFB00-\uFDFF\uFE70-\uFEFC]/;
const SPACE = /\s/;
const ARABIC = /\p{Script=Arabic}/gu;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Text gathered with the raw offset of each character, whitespace
 *  collapsed. */
class Gathered {
  text = "";
  map: number[] = [];

  add(str: string, raw: number) {
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "\u00AD") continue; // a soft hyphen is not said
      if (SPACE.test(ch)) {
        this.space(raw + i);
        continue;
      }
      const out = SHAPES.test(ch) ? ch.normalize("NFKC") : ch;
      this.text += out;
      for (let k = 0; k < out.length; k++) this.map.push(raw + i);
    }
  }

  space(raw: number) {
    if (this.text === "" || this.text.endsWith(" ")) return;
    this.text += " ";
    this.map.push(raw);
  }

  dropLast() {
    this.text = this.text.slice(0, -1);
    this.map.pop();
  }

  paragraph(index: number, heading: boolean): SpeechParagraph | null {
    if (this.text.endsWith(" ")) this.dropLast();
    if (!this.text) return null;
    return { index, text: this.text, heading, map: this.map };
  }
}

// --------------------------------------------------------------------- PDF

interface Line {
  runs: { run: PdfTextRun; raw: number }[];
  text: string;
  x0: number;
  x1: number;
  y: number;
  h: number;
  rtl: boolean;
}

function toLines(runs: readonly PdfTextRun[]): Line[] {
  const lines: Line[] = [];
  let line: Line | null = null;
  let raw = 0;
  let ended = false;
  for (const run of runs) {
    const at = raw;
    raw += run.str.length;
    if (run.sideways) continue;
    if (run.str.trim() === "") {
      if (line && run.str) line.runs.push({ run, raw: at });
      if (run.eol) ended = true;
      continue;
    }
    const sameLine =
      line !== null &&
      Math.abs(run.y - line.y) < 0.5 * Math.max(run.h, line.h) &&
      // Two columns can share a baseline; text goes on, it doesn't leap.
      !(ended && Math.min(run.x, line.x0) < Math.max(run.x, line.x0) - 200);
    if (!line || !sameLine) {
      line = {
        runs: [],
        text: "",
        x0: run.x,
        x1: run.x + run.w,
        y: run.y,
        h: run.h,
        rtl: false,
      };
      lines.push(line);
    }
    line.runs.push({ run, raw: at });
    line.x0 = Math.min(line.x0, run.x);
    line.x1 = Math.max(line.x1, run.x + run.w);
    if (run.h > line.h) {
      line.h = run.h;
      line.y = run.y;
    }
    ended = run.eol;
  }
  for (const l of lines) {
    l.text = l.runs
      .map((r) => r.run.str)
      .join("")
      .trim();
    const arabic = l.text.match(ARABIC)?.length ?? 0;
    l.rtl = arabic * 2 > l.text.replace(/[^\p{L}]/gu, "").length;
  }
  return lines;
}

function median(xs: number[], fallback: number): number {
  if (xs.length === 0) return fallback;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/** The height most of the page's characters are set in. */
function bodyHeight(lines: Line[]): number {
  const chars = new Map<number, number>();
  for (const l of lines) {
    const h = Math.round(l.h * 2) / 2;
    chars.set(h, (chars.get(h) ?? 0) + l.text.length);
  }
  let best = 10;
  let most = 0;
  for (const [h, n] of chars)
    if (n > most) {
      most = n;
      best = h;
    }
  return best;
}

/** A line with its numbers taken out, to recognise a running head. */
const furnitureKey = (text: string) =>
  text.replace(/[\d\u0660-\u0669\u06F0-\u06F9]+/g, "#").replace(/\s+/g, " ");

/** What a page's first and last lines look like: compared between pages,
 *  a line that repeats is a running head or foot. */
export function edgeKeys(runs: readonly PdfTextRun[]): string[] {
  const lines = toLines(runs);
  if (lines.length < 3) return [];
  const byY = [...lines].sort((a, b) => a.y - b.y);
  return [byY[0], byY[byY.length - 1]].map((l) => furnitureKey(l.text));
}

const PAGE_NUMBER =
  /^[\s\-–—|.[\]()]*(?:[\d\u0660-\u0669\u06F0-\u06F9]+|[ivxlc]+)[\s\-–—|.[\]()]*$/i;
const NUMBER_AT_EDGE =
  /^[\d\u0660-\u0669\u06F0-\u06F9]+\s|\s[\d\u0660-\u0669\u06F0-\u06F9]+$/;
/** A footnote's mark on its own: not a word. */
const NOTE_MARK = /^\s*[*\u2020\u2021\u00A7]+\s*$/;
const LIST_MARK = /^(?:[•▪◦‣●■–—-]|\(?[\d\u0660-\u0669]{1,3}[.)])\s/;
const SENTENCE_END = /[.!?؟…:]["'”’»)\]]*$/;

function isFurniture(
  line: Line,
  neighbour: Line | undefined,
  pageH: number,
  body: number,
  pitch: number,
  repeated: ReadonlySet<string>,
): boolean {
  if (line.y > pageH * 0.13 && line.y < pageH * 0.88) return false;
  if (PAGE_NUMBER.test(line.text)) return true;
  if (repeated.has(furnitureKey(line.text))) return true;
  if (line.h > body * 1.15) return false; // "Chapter 1" is a title
  const apart =
    !neighbour || Math.abs(neighbour.y - line.y) > Math.max(pitch * 1.5, body);
  return apart && NUMBER_AT_EDGE.test(line.text);
}

/** Rebuild a PDF page's paragraphs. `repeated` holds the edge lines of the
 *  pages around it (see edgeKeys). */
export function pdfParagraphs(
  runs: readonly PdfTextRun[],
  pageH: number,
  repeated: ReadonlySet<string> = new Set(),
): SpeechParagraph[] {
  let lines = toLines(runs);
  if (lines.length === 0) return [];
  const body = bodyHeight(lines);
  const pitch = median(
    lines
      .slice(1)
      .map((l, i) => l.y - lines[i].y)
      .filter((d) => d > body * 0.8 && d < body * 3),
    body * 1.25,
  );

  const byY = [...lines].sort((a, b) => a.y - b.y);
  const drop = new Set<Line>();
  if (isFurniture(byY[0], byY[1], pageH, body, pitch, repeated))
    drop.add(byY[0]);
  const last = byY[byY.length - 1];
  if (isFurniture(last, byY[byY.length - 2], pageH, body, pitch, repeated))
    drop.add(last);
  lines = lines.filter((l) => !drop.has(l));

  const groups: Line[][] = [];
  for (const l of lines) {
    const group = groups[groups.length - 1];
    if (group && !breaksBefore(group[group.length - 1], l, body, pitch))
      group.push(l);
    else groups.push([l]);
  }

  // The page's whole words, to tell a compound from a broken word.
  const words = new Set(
    lines.flatMap((l) => l.text.toLowerCase().match(/[\p{L}\p{M}-]+/gu) ?? []),
  );
  const out: SpeechParagraph[] = [];
  groups.forEach((group, index) => {
    const g = new Gathered();
    group.forEach((line, n) => {
      if (n > 0) joinLine(g, line, words);
      let prev: PdfTextRun | null = null;
      for (const { run, raw } of line.runs) {
        // A gap the file left as distance rather than as a space.
        if (NOTE_MARK.test(run.str)) continue;
        if (prev && gapBetween(prev, run) > 0.25 * run.h) g.space(raw);
        g.add(run.str, raw);
        if (run.str.trim()) prev = run;
      }
    });
    const chars = group.reduce((c, l) => c + l.text.length, 0);
    const p = g.paragraph(index, group[0].h > body * 1.15 && chars < 200);
    if (p && LETTER_OR_DIGIT.test(p.text)) out.push(p);
  });
  return out;
}

function gapBetween(a: PdfTextRun, b: PdfTextRun): number {
  return Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
}

/** Does `b` start a new paragraph after `a`? */
function breaksBefore(a: Line, b: Line, body: number, pitch: number): boolean {
  if (LIST_MARK.test(b.text)) return true;
  if (Math.abs(a.h - b.h) > 0.12 * Math.max(a.h, b.h)) return true;
  const dy = b.y - a.y;
  // Up the page: the next column. The sentence may run on into it.
  if (dy <= 0) return SENTENCE_END.test(a.text) || !/^\p{Ll}/u.test(b.text);
  if (dy > Math.max(pitch, a.h) * 1.35) return true;
  // The first line of a paragraph, set in from the one above.
  const indent = b.rtl ? a.x1 - b.x1 : b.x0 - a.x0;
  if (indent > 0.8 * body && !LIST_MARK.test(a.text)) return true;
  // A last line: it ends its sentence well short of the edge.
  const short = b.rtl ? a.x0 - b.x0 : b.x1 - a.x1;
  return short > 0.2 * (b.x1 - b.x0) && SENTENCE_END.test(a.text);
}

/** Between two lines: a space, or nothing where a word was broken. The hyphen
 *  stays in a compound: "code-on-" + "demand", or "browser-" + "hosted" on a
 *  page that also has "browser" by itself. */
function joinLine(g: Gathered, next: Line, words: ReadonlySet<string>) {
  const first = next.runs[0];
  const broken = /([\p{L}\p{M}-]*\p{L}\p{M}*)[-\u2010]\s?$/u.exec(g.text)?.[1];
  if (broken && /^\p{Ll}/u.test(next.text)) {
    if (g.text.endsWith(" ")) g.dropLast();
    const compound =
      broken.includes("-") ||
      (broken.length > 3 && words.has(broken.toLowerCase()));
    if (!compound) g.dropLast();
    return;
  }
  g.space(first.raw);
}

// -------------------------------------------------------------------- DOCX

/** A DOCX paragraph's index is its block number times this, plus its place
 *  in the block, so it survives the document being laid out again. */
export const BLOCK_STRIDE = 10_000;

const BLOCK_TAGS = new Set(
  "P LI TD TH H1 H2 H3 H4 H5 H6 DT DD PRE BLOCKQUOTE DIV FIGCAPTION UL OL TABLE TR CAPTION".split(
    " ",
  ),
);

/** The paragraphs of one top-level DOCX block: a list gives one per item,
 *  a table one per cell. */
export function docxBlockParagraphs(
  block: Element,
  blockNumber: number,
): SpeechParagraph[] {
  const out: SpeechParagraph[] = [];
  let holder: Element | null = null;
  let g = new Gathered();
  let raw = 0;
  let n = 0;
  const flush = () => {
    const p = g.paragraph(
      blockNumber * BLOCK_STRIDE + n,
      !!holder && /^H[1-6]$/.test(holder.tagName),
    );
    if (p && LETTER_OR_DIGIT.test(p.text)) {
      out.push(p);
      n++;
    }
    g = new Gathered();
  };
  const walk = (el: Element, owner: Element) => {
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) {
        const text = node.textContent ?? "";
        if (owner !== holder) {
          // The whitespace between tags belongs to no paragraph.
          if (text.trim()) {
            flush();
            holder = owner;
          }
        }
        if (owner === holder) g.add(text, raw);
        raw += text.length;
      } else if (node.nodeType === 1) {
        const child = node as Element;
        if (child.tagName === "BR") g.space(raw);
        else walk(child, BLOCK_TAGS.has(child.tagName) ? child : owner);
      }
    }
  };
  walk(block, block);
  flush();
  return out;
}

// ------------------------------------------------------------ on the page

/** The DOM range of characters [start, end) of a paragraph, over the text
 *  nodes its `map` counts through, in that order. */
export function speechRange(
  nodes: Iterable<Text>,
  p: SpeechParagraph,
  start: number,
  end: number,
): Range | null {
  // A sentence's span takes in the space after it; the mark shouldn't.
  let to = Math.min(end, p.text.length);
  while (to > start && p.text[to - 1] === " ") to--;
  if (start < 0 || to <= start) return null;
  const from = p.map[start];
  const until = p.map[to - 1] + 1;
  const range = document.createRange();
  let offset = 0;
  let started = false;
  for (const n of nodes) {
    const len = n.data.length;
    if (!started && from < offset + len) {
      range.setStart(n, from - offset);
      started = true;
    }
    if (started && until <= offset + len) {
      range.setEnd(n, until - offset);
      return range;
    }
    offset += len;
  }
  return null;
}
