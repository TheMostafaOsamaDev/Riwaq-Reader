// Setting words on a canvas: breaking lines, evening them out, and finding
// the size that fills a box.

import type { Face } from "./types";

interface FaceSpec {
  family: string;
  weight: number;
  /** Line height, for Latin and for Arabic. */
  lh: readonly [latin: number, arabic: number];
}

export const FACE: Record<Face, FaceSpec> = {
  markazi: { family: "Markazi Text", weight: 500, lh: [1.04, 1.26] },
  messiri: { family: "El Messiri", weight: 600, lh: [1.38, 1.6] },
  lalezar: { family: "Lalezar", weight: 400, lh: [1.2, 1.38] },
  scheherazade: { family: "Scheherazade New", weight: 400, lh: [1.45, 1.6] },
  changa: { family: "Changa", weight: 600, lh: [1.36, 1.5] },
  readex: { family: "Readex Pro", weight: 400, lh: [1.42, 1.65] },
};

/** The face small print is set in. */
export const UI_FAMILY = "Readex Pro";

export const fontOf = (family: string, weight: number, size: number) =>
  `${weight} ${size}px "${family}", "${UI_FAMILY}", serif`;

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const LETTER = /\p{L}/u;

/** Which way the passage runs, by its first letter. */
export function isRtl(text: string): boolean {
  const first = LETTER.exec(text)?.[0];
  return first !== undefined && RTL.test(first);
}

/** Which way its words follow each other when the reader asks for `rtl`. Words
 *  that have no letters going that way keep their own, or only their commas
 *  and quotation marks would move, to the wrong end. */
export function flowOf(text: string, rtl: boolean): boolean {
  const has = (text.match(/\p{L}/gu) ?? []).some((c) => RTL.test(c) === rtl);
  return has ? rtl : !rtl;
}

type Measure = (s: string) => number;

/** Words broken into lines no wider than `width`. A word that is wider by
 *  itself is cut. */
export function wrap(text: string, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      while (measure(line) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > width) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** The same number of lines, as even as they go without cutting a word. */
export function balance(
  text: string,
  width: number,
  measure: Measure,
): string[] {
  const best = wrap(text, width, measure);
  if (best.length < 2) return best;
  const longest = Math.max(...text.split(/\s+/).map(measure));
  let lo = Math.min(width, Math.max(width * 0.5, longest));
  let hi = width;
  let lines = best;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    const tried = wrap(text, mid, measure);
    if (tried.length <= best.length) {
      hi = mid;
      lines = tried;
    } else lo = mid;
  }
  return lines;
}

export interface SetText {
  lines: string[];
  size: number;
  /** Height of one line. */
  line: number;
}

/** The largest size up to `max` at which `text` fits, times `scale`, and
 *  never past what fits. `unit` measures at size 1. */
export function fitText(
  text: string,
  box: { w: number; h: number },
  opts: { lh: number; max: number; scale: number; unit: Measure },
): SetText {
  const { lh, max, scale, unit } = opts;
  const words = text.split(/\s+/);
  const longest = Math.max(1e-6, ...words.map(unit));
  const fits = (size: number) =>
    wrap(text, box.w / size, unit).length * lh * size <= box.h;
  let lo = 4;
  let hi = Math.min(max / 0.86, box.w / longest);
  if (hi < lo) lo = hi;
  if (!fits(hi)) {
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    hi = lo;
  }
  // A little air at 1, so there is room to go up as well as down.
  const size = Math.floor(Math.min(hi, hi * 0.86 * scale) * 10) / 10;
  return {
    lines: balance(text, box.w / size, unit),
    size,
    line: size * lh,
  };
}

/** One line cut to `width`, with an ellipsis. */
export function clip(text: string, width: number, measure: Measure): string {
  if (measure(text) <= width) return text;
  let cut = text.length;
  while (cut > 1 && measure(`${text.slice(0, cut).trimEnd()}…`) > width) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** At most `max` lines; what is left over ends in an ellipsis. */
export function wrapTo(
  text: string,
  width: number,
  max: number,
  measure: Measure,
): string[] {
  const lines = wrap(text, width, measure);
  if (lines.length <= max) return lines;
  return [
    ...lines.slice(0, max - 1),
    clip(lines.slice(max - 1).join(" "), width, measure),
  ];
}

export interface Run {
  text: string;
  marked: boolean;
}

/** Paragraphs of plain and marked runs, broken into lines of runs. */
export function wrapRuns(
  paragraphs: Run[][],
  width: number,
  measure: Measure,
): Run[][] {
  const lines: Run[][] = [];
  for (const runs of paragraphs) {
    let line: { word: string; marked: boolean }[] = [];
    const flush = () => {
      if (line.length === 0) return;
      const out: Run[] = [];
      for (const { word, marked } of line) {
        const last = out[out.length - 1];
        if (last?.marked === marked) last.text += ` ${word}`;
        else out.push({ text: word, marked });
      }
      lines.push(out);
      line = [];
    };
    for (const { text, marked } of runs) {
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const wide = [...line.map((t) => t.word), word].join(" ");
        if (line.length > 0 && measure(wide) > width) flush();
        line.push({ word, marked });
      }
    }
    flush();
  }
  return lines;
}
