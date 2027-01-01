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

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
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

/** Blurred by hand on a small copy, which a canvas then enlarges smoothly: a
 *  canvas filter does nothing in WebKit. */
function blur(pic: Pic): Pic {
  const w = 72;
  const h = Math.max(1, Math.round((w * pic.h) / pic.w));
  // Down in halves, or it picks up single pixels instead of averages.
  let from: CanvasImageSource = pic.img;
  for (let s = Math.round(pic.w / 2); s > w; s = Math.round(s / 2)) {
    const step = canvas(s, Math.max(1, Math.round((s * pic.h) / pic.w)));
    step.ctx.drawImage(from, 0, 0, step.c.width, step.c.height);
    from = step.c;
  }
  const { c, ctx } = canvas(w, h);
  ctx.drawImage(from, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  boxBlur(image.data, w, h, 7);
  ctx.putImageData(image, 0, 0);
  return { img: c, w, h };
}

/** Three box blurs each way come out as good as a Gaussian one. */
export function boxBlur(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number,
): void {
  const line = (at: (i: number) => number, n: number) => {
    const old = Array.from({ length: n }, (_, i) => data[at(i)]);
    const px = (i: number) => old[Math.min(n - 1, Math.max(0, i))];
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += px(i);
    for (let i = 0; i < n; i++) {
      data[at(i)] = sum / (2 * radius + 1);
      sum += px(i + radius + 1) - px(i - radius);
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < h; y++) line((x) => (y * w + x) * 4 + c, w);
      for (let x = 0; x < w; x++) line((y) => (y * w + x) * 4 + c, h);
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
  blurred: Pic;
  tone: Tone;
}

export async function loadBookPictures(
  source: QuoteSource,
): Promise<BookPictures> {
  const cover = (await findCover(source)) ?? drawCover(source);
  return { cover, blurred: blur(cover), tone: toneOf(cover) };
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
