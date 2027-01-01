// The pictures and faces a quote image is drawn with. Files are read through
// the fs plugin, never by their asset:// URL: a canvas that has drawn one of
// those can't be saved.

import { BaseDirectory, readFile } from "@tauri-apps/plugin-fs";
import { getEntry, listBooks } from "../store/library";
import { paletteForId } from "../store/palette";
import { bookDir } from "../store/paths";
import { FACE, fontOf, isRtl, UI_FAMILY, wrapTo } from "./text";
import { mix, toneFromPixels } from "./tones";
import type { Pic, QuoteSource, Tone } from "./types";

/** `read`: kept out of the graphics card, for its pixels to be read fast. */
function canvas(w: number, h: number, read = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: read });
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

async function decode(src: string, cors = false): Promise<HTMLImageElement> {
  const img = new Image();
  if (cors) img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}

/** Longest side a cover is drawn from. */
const COVER_BOX = 1440;

/** Shrunk once here, in place of on every redraw. */
function picOf(img: HTMLImageElement, box: number): Pic {
  const { naturalWidth: w, naturalHeight: h } = img;
  const s = Math.min(1, box / Math.max(w, h));
  const { c, ctx } = canvas(
    Math.max(1, Math.round(w * s)),
    Math.max(1, Math.round(h * s)),
  );
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { img: c, w: c.width, h: c.height };
}

export async function picFromBytes(
  bytes: Uint8Array,
  box = 1920,
): Promise<Pic> {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer]));
  try {
    return picOf(await decode(url), box);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The book in the library. The reader of a web novel knows it by its address
 *  (see buildVirtualBook), not by the library's id. */
async function entryOf(bookId: string) {
  if (!bookId.startsWith("stream:")) return getEntry(bookId);
  return (await listBooks()).find(
    (b) => b.sourceId && `stream:${b.sourceId}:${b.novelUrl}` === bookId,
  );
}

async function findCover(source: QuoteSource): Promise<Pic | null> {
  const entry = await entryOf(source.bookId).catch(() => null);
  for (const file of [entry?.coverFile, entry?.thumbFile]) {
    if (!file) continue;
    try {
      const path = `${bookDir(entry?.id ?? source.bookId)}/${file}`;
      const bytes = await readFile(path, { baseDir: BaseDirectory.AppData });
      return await picFromBytes(bytes, COVER_BOX);
    } catch {
      // Missing or not a picture; the next one may be.
    }
  }
  // A novel read from a website: only its server can say yes.
  if (source.coverSrc && /^https?:/.test(source.coverSrc)) {
    try {
      const pic = picOf(await decode(source.coverSrc, true), COVER_BOX);
      // Throws here rather than when saving, if it may not be read.
      (pic.img as HTMLCanvasElement).getContext("2d")?.getImageData(0, 0, 1, 1);
      return pic;
    } catch {
      return null;
    }
  }
  return null;
}

/** A cover for a book without one: its colours, its title, its author. */
function drawCover(source: QuoteSource): Pic {
  const [W, H] = [480, 720];
  const { c, ctx } = canvas(W, H);
  const [deep, mid, light] = paletteForId(source.bookId);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, mix(deep, mid, 0.35));
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = mid;
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.fillStyle = light;
  ctx.textAlign = "center";
  ctx.direction = isRtl(source.title) ? "rtl" : "ltr";
  ctx.font = fontOf("Markazi Text", 600, 62);
  const measure = (s: string) => ctx.measureText(s).width;
  const lines = wrapTo(source.title, W - 110, 5, measure);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 190 + i * 66));
  ctx.font = fontOf(UI_FAMILY, 400, 26);
  const author = wrapTo(source.author, W - 110, 1, measure)[0];
  if (author) ctx.fillText(author, W / 2, H - 80);
  return { img: c, w: W, h: H };
}

/** `pic` at `w` wide. Down in halves, or it picks up single pixels instead of
 *  averages. */
function shrunk(pic: Pic, w: number): Pic {
  let from = pic;
  while (from.w > w) {
    const next = Math.max(w, Math.round(from.w / 2));
    const h = Math.max(1, Math.round((next * pic.h) / pic.w));
    const { c, ctx } = canvas(next, h, next <= SMALL);
    ctx.drawImage(from.img, 0, 0, next, h);
    from = { img: c, w: next, h };
  }
  return from;
}

/** As wide as a copy to blur gets, and those copies. */
const SMALL = 400;
const copies = new WeakMap<Pic, Pic>();
function smallCopy(pic: Pic): Pic {
  const copy = copies.get(pic) ?? shrunk(pic, SMALL);
  copies.set(pic, copy);
  return copy;
}

const done = new WeakMap<Pic, Map<string, Pic>>();

/** A background blurred (0 to 1) and with its colour taken out. By hand, on a
 *  smaller copy that a canvas then enlarges smoothly: a canvas filter does
 *  nothing in WebKit. The last few are kept, for the thumbnails. */
export function treated(pic: Pic, blur: number, mono: boolean): Pic {
  if (blur === 0 && !mono) return pic;
  const key = `${blur} ${mono}`;
  const kept = done.get(pic) ?? new Map<string, Pic>();
  done.set(pic, kept);
  const old = kept.get(key);
  if (old) return old;
  // How far it spreads, in the 360 units a post is wide; the copy is as small
  // as a three-pixel radius makes up that distance on.
  const spread = 34 * blur ** 1.5;
  const perUnit = 1 / Math.max(360 / pic.w, 450 / pic.h);
  const s =
    blur === 0
      ? Math.min(1, 1080 / pic.w)
      : Math.min(1, SMALL / pic.w, 3.5 / (spread * perUnit));
  const want = Math.max(1, Math.round(pic.w * s));
  const from = shrunk(blur === 0 ? pic : smallCopy(pic), want);
  const { w, h } = from;
  const { c, ctx } = canvas(w, h, true);
  ctx.drawImage(from.img, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  if (mono) grey(image.data);
  if (blur > 0) {
    const radius = Math.max(1, Math.round(spread * perUnit * s - 0.5));
    boxBlur(image.data, w, h, radius);
  }
  ctx.putImageData(image, 0, 0);
  const made = { img: c, w, h };
  if (kept.size > 5) kept.delete([...kept.keys()][0]);
  kept.set(key, made);
  return made;
}

function grey(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = v;
  }
}

/** Three box blurs each way come out as good as a Gaussian one. */
export function boxBlur(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number,
): void {
  // A row or column with its ends drawn out, so nothing has to ask whether it
  // is still inside.
  const old = new Uint8ClampedArray(Math.max(w, h) + 2 * radius + 1);
  const size = 2 * radius + 1;
  // One colour of one row or column: its first byte, and how far to the next.
  const line = (from: number, step: number, n: number) => {
    for (let i = 0; i < n; i++) old[i + radius] = data[from + i * step];
    old.fill(old[radius], 0, radius);
    old.fill(old[n - 1 + radius], n + radius, n + size);
    let sum = 0;
    for (let i = 0; i < size; i++) sum += old[i];
    for (let i = 0; i < n; i++) {
      data[from + i * step] = sum / size;
      sum += old[i + size] - old[i];
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < h; y++) line(y * w * 4 + c, 4, w);
      for (let x = 0; x < w; x++) line(x * 4 + c, w * 4, h);
    }
  }
}

function toneOf(pic: Pic): Tone {
  const { ctx } = canvas(48, 72);
  ctx.drawImage(pic.img, 0, 0, 48, 72);
  return toneFromPixels(ctx.getImageData(0, 0, 48, 72).data);
}

export interface BookPictures {
  cover: Pic;
  tone: Tone;
}

export async function loadBookPictures(
  source: QuoteSource,
): Promise<BookPictures> {
  const cover = (await findCover(source)) ?? drawCover(source);
  return { cover, tone: toneOf(cover) };
}

/** Every face, for the letters of this passage. A face that won't load falls
 *  back to another. */
export async function loadFaces(source: QuoteSource): Promise<void> {
  const text = `${source.text}“«»${source.title}${source.author}رواق Riwaq`;
  const fonts = [
    ...Object.values(FACE).map((f) => fontOf(f.family, f.weight, 20)),
    fontOf("Markazi Text", 600, 20),
    fontOf("Markazi Text", 700, 20),
    ...[400, 500, 600].map((w) => fontOf(UI_FAMILY, w, 20)),
  ];
  await Promise.allSettled(fonts.map((f) => document.fonts?.load(f, text)));
}
