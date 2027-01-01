// Drawing a quote image. One routine for the thumbnails, the preview and the
// saved file, so all three are the same picture. Everything is in units of a
// picture 360 wide; `scale` turns them into pixels.

import { PHOENIX_BODY, PHOENIX_GOLD } from "../components/phoenixPaths";
import {
  clip,
  FACE,
  fitText,
  fontOf,
  isRtl,
  type SetText,
  UI_FAMILY,
  wrapRuns,
  wrapTo,
} from "./text";
import { isLight, mix, PAPER, PAPER_INK } from "./tones";
import {
  BASE_H,
  BASE_W,
  type Pic,
  type QuoteOptions,
  type QuoteSource,
  type Tone,
} from "./types";

export interface QuoteParts {
  source: QuoteSource;
  options: QuoteOptions;
  /** The colours chosen, the book's own already worked out. */
  tone: Tone;
  cover: Pic;
  /** The picture behind the words, or null for a colour. */
  back: Pic | null;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const box = (x: number, y: number, w: number, h: number): Box => ({
  x,
  y,
  w,
  h,
});

type Ctx = CanvasRenderingContext2D;
type Side = "start" | "center";

/** The mark at the bottom: its room, its letters and its bird. */
const LABEL = { room: 26, size: 11, bird: 12 } as const;

/** What of `pic` fills a w by h picture, brought `zoom` times closer and moved
 *  by `panX` and `panY` of what sticks out (-1 to 1). */
export function cropOf(
  pic: { w: number; h: number },
  w: number,
  h: number,
  { zoom = 1, panX = 0, panY = 0 } = {},
) {
  const s = Math.max(w / pic.w, h / pic.h) * zoom;
  const [sw, sh] = [w / s, h / s];
  return {
    x: ((pic.w - sw) / 2) * (1 + panX),
    y: ((pic.h - sh) / 2) * (1 + panY),
    w: sw,
    h: sh,
    /** Units of the picture to one of its own pixels. */
    scale: s,
  };
}

export function drawQuote(
  canvas: HTMLCanvasElement,
  parts: QuoteParts,
  scale: number,
): void {
  const H = BASE_H[parts.options.shape];
  canvas.width = Math.round(BASE_W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  new Painter(ctx, scale, parts, H).paint();
}

class Painter {
  private readonly rtl: boolean;
  private readonly text: string;
  /** A picture is behind the words. */
  private readonly pictured: boolean;
  private readonly ground: string;
  private readonly ink: string;
  private readonly accent: string;
  /** Dark words on a light colour. */
  private readonly light: boolean;
  /** The height the look has to itself, above the label. */
  private readonly h: number;
  private readonly align: Side;
  /** The cover's width over its height, within what the looks can hold. */
  private readonly ratio: number;

  constructor(
    private readonly ctx: Ctx,
    private readonly k: number,
    private readonly parts: QuoteParts,
    private readonly H: number,
  ) {
    const { options: o, source, tone, cover } = parts;
    this.text = source.text.trim();
    this.rtl = isRtl(this.text);
    this.pictured = parts.back !== null;
    this.ground = tone[0];
    this.ink = this.pictured ? "#fff8ea" : tone[1];
    this.accent = this.pictured ? "#f3cf85" : tone[2];
    this.light = !this.pictured && isLight(tone[0]);
    this.h = o.label ? H - LABEL.room : H;
    this.align = o.align;
    this.ratio = Math.min(0.8, Math.max(0.6, cover.w / cover.h));
    ctx.lineJoin = "round";
    ctx.imageSmoothingQuality = "high";
  }

  paint(): void {
    this.background();
    this[this.parts.options.look]();
    if (this.parts.options.label) this.label();
  }

  // ── pieces ──────────────────────────────────────────────────────────────

  private background(): void {
    const { ctx, H } = this;
    const { options: o, back, tone } = this.parts;
    // A cover of the same colour as the ground would sink into it.
    const deep =
      (o.look === "cover" || o.look === "poster") && o.tone === "book";
    ctx.fillStyle = deep
      ? mix(tone[0], "#000000", this.light ? 0.08 : 0.28)
      : tone[0];
    ctx.fillRect(0, 0, BASE_W, H);
    if (!back) return;
    this.picture(back, box(0, 0, BASE_W, H), o);
    if (o.look === "scene" || o.look === "poster") {
      // Darker where the words are.
      const [top, foot] = [o.dim * 0.35, Math.min(0.92, o.dim * 1.5)];
      const over = o.look === "poster" ? [foot, top] : [top, foot];
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(14,10,8,${over[0]})`);
      g.addColorStop(1, `rgba(14,10,8,${over[1]})`);
      ctx.fillStyle = g;
    } else {
      const a = o.look === "page" ? o.dim * 0.5 : o.dim;
      ctx.fillStyle = `rgba(14,10,8,${a})`;
    }
    ctx.fillRect(0, 0, BASE_W, H);
  }

  /** Fill `b` with a picture, cutting off what does not fit. */
  private picture(
    pic: Pic,
    b: Box,
    at?: { zoom: number; panX: number; panY: number },
  ): void {
    const c = cropOf(pic, b.w, b.h, at);
    this.ctx.drawImage(pic.img, c.x, c.y, c.w, c.h, b.x, b.y, b.w, b.h);
  }

  private round(b: Box, r: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(b.x + r, b.y);
    ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, r);
    ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, r);
    ctx.arcTo(b.x, b.y + b.h, b.x, b.y, r);
    ctx.arcTo(b.x, b.y, b.x + b.w, b.y, r);
    ctx.closePath();
  }

  /** Draw with a shadow under it. Canvas shadows don't follow the scale. */
  private shadowed(y: number, blur: number, a: number, draw: () => void): void {
    const { ctx, k } = this;
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${a})`;
    ctx.shadowOffsetY = y * k;
    ctx.shadowBlur = blur * k;
    draw();
    ctx.restore();
  }

  /** The book, in the middle of `b`, as the reader likes it shown. */
  private book(b: Box): void {
    const { ctx } = this;
    const { bookStyle, corners } = this.parts.options;
    if (bookStyle === "none") return;
    if (bookStyle === "depth") {
      this.standing(b);
      return;
    }
    ctx.save();
    if (bookStyle === "tilt") {
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(((this.rtl ? 6 : -6) * Math.PI) / 180);
      // Turned, it still fits where it was.
      ctx.scale(0.93, 0.93);
      ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2);
    }
    const r = corners * b.w * 0.12;
    this.under(b, () => this.round(b, r));
    ctx.save();
    this.round(b, r);
    ctx.clip();
    this.picture(this.parts.cover, b);
    ctx.restore();
    this.edge(b, () => this.round(b, r));
    ctx.restore();
  }

  /** The shadow of `shape`, as deep as the book is tall. */
  private under(b: Box, shape: () => void): void {
    const { shadow } = this.parts.options;
    this.shadowed(b.h * 0.07, b.h * 0.2, shadow * 0.7, () => {
      shape();
      this.ctx.fillStyle = "#1c1713";
      this.ctx.fill();
    });
  }

  /** A hairline, so a cover never melts into a ground of its own colour. */
  private edge(b: Box, shape: () => void): void {
    const { ctx } = this;
    shape();
    ctx.strokeStyle = this.light ? "rgba(0,0,0,.14)" : "rgba(255,255,255,.2)";
    ctx.lineWidth = Math.min(1, b.w / 110);
    ctx.stroke();
  }

  /** The book standing, turned a little: its spine, and its cover narrowing
   *  away from it. Drawn in upright slices, each as tall as its distance
   *  makes it. */
  private standing(b: Box): void {
    const { ctx } = this;
    const { cover, tone } = this.parts;
    // Along the book from the outer edge of its spine.
    const at = (d: number) => (this.rtl ? b.x + b.w - d : b.x + d);
    const spine = b.w * 0.13;
    const mid = b.y + b.h / 2;
    /** Half its height `d` along. */
    const half = (d: number) =>
      (b.h / 2) *
      (d < spine
        ? 0.955 + 0.045 * (d / spine)
        : 1 - 0.07 * ((d - spine) / (b.w - spine)));
    const side = (from: number, to: number) => {
      ctx.beginPath();
      ctx.moveTo(at(from), mid - half(from));
      ctx.lineTo(at(to), mid - half(to));
      ctx.lineTo(at(to), mid + half(to));
      ctx.lineTo(at(from), mid + half(from));
      ctx.closePath();
    };
    const whole = () => {
      ctx.beginPath();
      for (const [d, s] of [
        [0, -1],
        [spine, -1],
        [b.w, -1],
        [b.w, 1],
        [spine, 1],
        [0, 1],
      ]) {
        ctx.lineTo(at(d), mid + s * half(d));
      }
      ctx.closePath();
    };
    this.under(b, whole);
    ctx.save();
    side(spine, b.w);
    ctx.clip();
    const front = b.w - spine;
    const c = cropOf(cover, front, b.h);
    const slices = Math.max(12, Math.round(front / 2));
    for (let i = 0; i < slices; i++) {
      // Each runs on under the next, or the joins show as stripes.
      const [t0, t1] = [i / slices, Math.min(1, (i + 2) / slices)];
      const [d0, d1] = [spine + front * t0, spine + front * t1];
      const tall = half(d0) * 2;
      ctx.drawImage(
        cover.img,
        // The spine is on the other side of a book that opens the other way.
        c.x + c.w * (this.rtl ? 1 - t1 : t0),
        c.y,
        c.w * (t1 - t0),
        c.h,
        Math.min(at(d0), at(d1)),
        mid - tall / 2,
        d1 - d0,
        tall,
      );
    }
    ctx.restore();
    const shade = ctx.createLinearGradient(at(spine), 0, at(b.w), 0);
    shade.addColorStop(0, "rgba(255,255,255,.14)");
    shade.addColorStop(0.07, "rgba(0,0,0,.12)");
    shade.addColorStop(0.16, "rgba(0,0,0,0)");
    side(spine, b.w);
    ctx.fillStyle = shade;
    ctx.fill();
    side(0, spine);
    ctx.fillStyle = mix(tone[0], "#000000", 0.45);
    ctx.fill();
    this.edge(b, whole);
  }

  // ── words  // ── words ───────────────────────────────────────────────────────────────

  private face() {
    const f = FACE[this.parts.options.face];
    return { ...f, lh: f.lh[this.rtl ? 1 : 0] };
  }

  private measureWith(font: string) {
    const { ctx } = this;
    return (s: string) => {
      if (ctx.font !== font) ctx.font = font;
      return ctx.measureText(s).width;
    };
  }

  /** Where a line's letters sit for its middle to be at `mid`. */
  private baseline(mid: number): number {
    const m = this.ctx.measureText("x");
    const up = m.fontBoundingBoxAscent;
    const down = m.fontBoundingBoxDescent;
    if (up === undefined || down === undefined) {
      const size = Number.parseFloat(this.ctx.font.split(" ")[1]) || 16;
      return mid + size * 0.32;
    }
    return mid + (up - down) / 2;
  }

  private fit(w: number, h: number, max: number, lh?: number): SetText {
    const f = this.face();
    const at100 = this.measureWith(fontOf(f.family, f.weight, 100));
    return fitText(
      this.text,
      { w, h },
      {
        lh: lh ?? f.lh,
        max,
        scale: this.parts.options.size,
        unit: (s) => at100(s) / 100,
      },
    );
  }

  /** One line of text from a side of `b`, its middle at `mid`. */
  private line(
    text: string,
    b: Box,
    mid: number,
    side: Side | "end",
    rtl = this.rtl,
  ): void {
    const { ctx } = this;
    ctx.direction = rtl ? "rtl" : "ltr";
    const right = (side === "end") !== rtl;
    ctx.textAlign = side === "center" ? "center" : right ? "right" : "left";
    const x = side === "center" ? b.x + b.w / 2 : right ? b.x + b.w : b.x;
    this.letters(text, x, mid);
  }

  /** WebKit moves a whole line up or down by the vowel mark that ends it: the
   *  mark is then the line's first glyph from the left. A space after it takes
   *  that place. */
  private letters(text: string, x: number, mid: number): void {
    const { ctx } = this;
    const y = this.baseline(mid);
    if (!/\p{M}$/u.test(text)) {
      ctx.fillText(text, x, y);
      return;
    }
    const space = "\u00a0";
    const off =
      ctx.textAlign === "center" ? ctx.measureText(space).width / 2 : 0;
    ctx.fillText(text + space, ctx.direction === "rtl" ? x - off : x + off, y);
  }

  /** The passage, its block centred in `b` (or against its foot). */
  private passage(
    b: Box,
    o: {
      max: number;
      color?: string;
      side?: Side;
      lh?: number;
      valign?: "top" | "middle" | "bottom";
      /** A quotation mark above it, in this colour. */
      mark?: string;
    },
  ): void {
    const { ctx } = this;
    const markH = o.mark
      ? this.parts.options.shape === "square"
        ? 26
        : 38
      : 0;
    const set = this.fit(b.w, b.h - markH, o.max, o.lh);
    const total = markH + set.lines.length * set.line;
    const valign = o.valign ?? "middle";
    let y =
      b.y +
      (valign === "middle"
        ? (b.h - total) / 2
        : valign === "bottom"
          ? b.h - total
          : 0);
    const side = o.side ?? this.align;
    if (o.mark) {
      const size = markH * 1.95;
      ctx.font = fontOf("Markazi Text", 700, size);
      ctx.fillStyle = o.mark;
      // The glyph hangs from the top of its line.
      ctx.direction = this.rtl ? "rtl" : "ltr";
      ctx.textAlign =
        side === "center" ? "center" : this.rtl ? "right" : "left";
      ctx.fillText(
        this.rtl ? "«" : "“",
        side === "center" ? b.x + b.w / 2 : this.rtl ? b.x + b.w : b.x,
        y + size * (this.rtl ? 0.5 : 0.62),
      );
      y += markH;
    }
    const f = this.face();
    ctx.font = fontOf(f.family, f.weight, set.size);
    ctx.fillStyle = o.color ?? this.ink;
    for (const l of set.lines) {
      this.line(l, b, y + set.line / 2, side);
      y += set.line;
    }
  }

  /** The small cover's height beside the credit, and the room both take. */
  private get thumb(): number {
    const { bookStyle, bookSize } = this.parts.options;
    return bookStyle === "none" ? 0 : 48 * bookSize;
  }
  private get foot(): number {
    return Math.max(this.parts.options.credit ? 38 : 0, this.thumb);
  }

  /** The book and its author, with a small cover beside them. */
  private credit(
    b: Box,
    o: { color?: string; side?: Side; thumb?: boolean; lines?: number } = {},
  ): void {
    const { source, options } = this.parts;
    const { ctx } = this;
    const side = o.side ?? "start";
    const th = o.thumb === false ? 0 : this.thumb;
    const tw = th * this.ratio;
    const gap = th ? 12 : 0;
    const bold = fontOf(UI_FAMILY, 600, 13);
    const small = fontOf(UI_FAMILY, 400, 11.5);
    const room = b.w - tw - gap;
    const [lines, wide] = [o.lines ?? 2, this.measureWith(bold)];
    const title = options.credit ? wrapTo(source.title, room, lines, wide) : [];
    const narrow = this.measureWith(small);
    const author = options.credit
      ? // A narrow column, where a name is often wider than it.
        wrapTo(source.author, room, lines > 2 ? 2 : 1, narrow)
      : [];
    const LT = 18;
    const LA = 17;
    const h = title.length * LT + author.length * LA;
    if (th) {
      const x = this.rtl ? b.x + b.w - tw : b.x;
      this.book(box(x, b.y + (b.h - th) / 2, tw, th));
    }
    const text = box(this.rtl ? b.x : b.x + tw + gap, b.y, room, b.h);
    let y = b.y + (b.h - h) / 2;
    ctx.fillStyle = o.color ?? this.ink;
    ctx.font = bold;
    for (const l of title) {
      this.line(l, text, y + LT / 2, side);
      y += LT;
    }
    ctx.globalAlpha = 0.8;
    ctx.font = small;
    for (const l of author) {
      this.line(l, text, y + LA / 2, side);
      y += LA;
    }
    ctx.globalAlpha = 1;
  }

  // ── looks ───────────────────────────────────────────────────────────────

  /** The cover large, and the words above, below or beside it. */
  private cover(): void {
    const { shape, bookStyle, bookPlace, bookSize, credit } =
      this.parts.options;
    const M = 30;
    const foot = credit ? 48 : 0;
    const under = bookPlace === "bottom" && bookStyle !== "none" ? 10 : 0;
    const all = box(M, M, BASE_W - 2 * M, this.h - M - 16 - foot - under);
    if (credit) {
      this.credit(box(M, this.h - foot - 8, all.w, 42), {
        side: bookPlace === "side" ? "start" : "center",
        thumb: false,
      });
    }
    const words = { max: 42 };
    if (bookStyle === "none") {
      this.passage(all, words);
      return;
    }
    const own = { post: 150, square: 108, story: 236 }[shape] * bookSize;
    if (bookPlace === "side") {
      const w = Math.min(own * this.ratio * 1.1, all.w * 0.46);
      const h = w / this.ratio;
      const x = this.rtl ? all.x + all.w - w : all.x;
      this.book(box(x, all.y + (all.h - h) / 2, w, h));
      const gap = 20;
      this.passage(
        box(this.rtl ? all.x : all.x + w + gap, all.y, all.w - w - gap, all.h),
        words,
      );
      return;
    }
    // A long passage needs the room more than the book does.
    const most = this.text.length > 280 ? 0.38 : 0.6;
    const h = Math.min(own, all.h * most);
    const w = h * this.ratio;
    const gap = 22;
    const top = bookPlace === "top";
    const x = all.x + (all.w - w) / 2;
    this.book(box(x, top ? all.y : all.y + all.h - h, w, h));
    this.passage(
      box(all.x, top ? all.y + h + gap : all.y, all.w, all.h - h - gap),
      words,
    );
  }

  private page(): void {
    const { ctx, H, pictured } = this;
    const { source, options: o } = this.parts;
    const m = pictured ? 24 : 0;
    const { foot } = this;
    // On a picture, the mark goes in the margin under the page.
    const room = o.label && !pictured ? LABEL.room - 6 : 0;
    const paper = pictured ? PAPER : this.ground;
    const ink = pictured ? PAPER_INK : this.parts.tone[1];
    const card = box(m, m, BASE_W - 2 * m, H - 2 * m);
    if (pictured) {
      this.shadowed(18, 44, 0.38, () => {
        this.round(card, 3);
        ctx.fillStyle = paper;
        ctx.fill();
      });
    }
    const side = pictured ? 48 : 34;
    const text = box(
      side,
      m + 48,
      BASE_W - 2 * side,
      H - 2 * m - 48 - (foot ? foot + 30 : 26) - room,
    );
    const f = this.face();
    const lh = this.rtl ? 1.85 : 1.72;
    const size = this.fit(text.w, text.h * 0.72, 27, lh).size;
    const line = size * lh;
    const font = fontOf(f.family, f.weight, size);
    const measure = this.measureWith(font);
    const a = source.around;
    const plain = (s: string) => ({ text: s, marked: false });
    const lines = wrapRuns(
      [
        [plain(a?.before ?? "")],
        [
          plain(a?.head ?? ""),
          { text: this.text.replace(/\n/g, " "), marked: true },
          plain(a?.tail ?? ""),
        ],
        [plain(a?.after ?? "")],
      ],
      text.w,
      measure,
    );
    const marked = lines.map((l) => l.some((r) => r.marked));
    const first = marked.indexOf(true);
    const count = marked.lastIndexOf(true) - first + 1;
    const all = lines.length * line;
    // The passage in the middle, the page running on past both edges.
    const middle = text.y + (text.h - count * line) / 2 - first * line;
    const start =
      all <= text.h
        ? text.y + (text.h - all) / 2
        : Math.max(text.y + text.h - all, Math.min(text.y, middle));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, text.y, BASE_W, text.h);
    ctx.clip();
    ctx.font = font;
    const mark = "#f3d680";
    lines.forEach((runs, i) => {
      const mid = start + (i + 0.5) * line;
      if (mid < text.y - line || mid > text.y + text.h + line) return;
      const widths = runs.map((r) => measure(r.text));
      const space = measure(" ");
      const total =
        widths.reduce((x, y) => x + y, 0) + space * (runs.length - 1);
      let used = this.align === "center" ? (text.w - total) / 2 : 0;
      ctx.direction = this.rtl ? "rtl" : "ltr";
      ctx.textAlign = this.rtl ? "right" : "left";
      runs.forEach((r, j) => {
        const x = this.rtl ? text.x + text.w - used : text.x + used;
        if (r.marked) {
          const h = line * 0.84;
          const p = size * 0.16;
          ctx.fillStyle = mark;
          this.round(
            box(
              (this.rtl ? x - widths[j] : x) - p,
              mid - h / 2,
              widths[j] + 2 * p,
              h,
            ),
            size * 0.14,
          );
          ctx.fill();
        }
        ctx.fillStyle = r.marked ? PAPER_INK : ink;
        ctx.globalAlpha = r.marked ? 1 : 0.34;
        this.letters(r.text, x, mid);
        ctx.globalAlpha = 1;
        used += widths[j] + space;
      });
    });
    ctx.restore();
    // It fades in from the top and out at the foot.
    if (all > text.h) {
      const fade = (y0: number, y1: number) => {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        g.addColorStop(0, paper);
        g.addColorStop(1, `${paper}00`);
        ctx.fillStyle = g;
        ctx.fillRect(m, Math.min(y0, y1), card.w, Math.abs(y1 - y0));
      };
      fade(text.y, text.y + 34);
      fade(text.y + text.h, text.y + text.h - 34);
    }
    if (source.chapter) {
      const small = fontOf(UI_FAMILY, 400, 11);
      const cut = clip(source.chapter, text.w, this.measureWith(small));
      ctx.font = small;
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.78;
      this.line(cut, text, m + 34, "center");
      ctx.globalAlpha = 1;
    }
    this.credit(box(text.x, H - m - room - foot - 18, text.w, foot), {
      color: ink,
    });
  }

  private marker(): void {
    const { ctx, light } = this;
    const { foot } = this;
    const b = box(32, 30, 296, this.h - 46 - (foot ? foot + 20 : 0));
    const f = this.face();
    const lh = this.rtl ? 1.72 : 1.56;
    const quoted = this.rtl ? `«${this.text}»` : `“${this.text}”`;
    const at100 = this.measureWith(fontOf(f.family, f.weight, 100));
    // Room at both ends of the stroke.
    const set = fitText(
      quoted,
      { w: b.w - 18, h: b.h },
      {
        lh,
        max: 44,
        scale: this.parts.options.size,
        unit: (s) => at100(s) / 100,
      },
    );
    const font = fontOf(f.family, f.weight, set.size);
    const measure = this.measureWith(font);
    const paint = light ? this.parts.tone[1] : this.accent;
    const ink = this.pictured
      ? PAPER_INK
      : light
        ? this.ground
        : this.parts.tone[0];
    const p = Math.min(9, set.size * 0.28);
    const inner = box(b.x + p, b.y, b.w - 2 * p, b.h);
    let mid = b.y + (b.h - set.lines.length * set.line) / 2 + set.line / 2;
    for (const l of set.lines) {
      const w = measure(l);
      const x =
        this.align === "center"
          ? inner.x + (inner.w - w) / 2
          : this.rtl
            ? inner.x + inner.w - w
            : inner.x;
      const h = set.line * 0.88;
      this.round(box(x - p, mid - h / 2, w + 2 * p, h), set.size * 0.08);
      ctx.fillStyle = paint;
      ctx.fill();
      ctx.font = font;
      ctx.fillStyle = ink;
      this.line(l, inner, mid, this.align);
      mid += set.line;
    }
    this.credit(box(32, this.h - 16 - foot, 296, foot));
  }

  /** Large letters from the top, the whole book standing at the foot. */
  private poster(): void {
    const { rtl } = this;
    const { shape, bookSize, bookStyle, credit } = this.parts.options;
    const M = 28;
    const own = { post: 128, square: 92, story: 190 }[shape] * bookSize;
    const h = bookStyle === "none" ? 0 : Math.min(own, this.h * 0.5);
    const w = h * this.ratio;
    const base = this.h - 16;
    const foot = Math.max(h, credit ? 60 : 0);
    if (h) this.book(box(rtl ? M : BASE_W - M - w, base - h, w, h));
    this.passage(box(M, M, BASE_W - 2 * M, base - foot - 20 - M), {
      max: 62,
      lh: rtl ? 1.3 : 1.08,
      valign: "top",
    });
    const gap = h ? 20 : 0;
    this.credit(
      box(rtl ? M + w + gap : M, base - 60, BASE_W - 2 * M - w - gap, 60),
      { thumb: false, lines: 3 },
    );
  }

  private scene(): void {
    const { foot } = this;
    const h = this.h * 0.58;
    const end = this.h - 16 - foot - (foot ? 18 : 0);
    this.passage(box(28, end - h, 304, h), {
      max: 46,
      valign: "bottom",
      mark: this.accent,
    });
    this.credit(box(28, this.h - 16 - foot, 304, foot));
  }

  // ── the Riwaq mark ──────────────────────────────────────────────────────

  /** Small and quiet, in the ink of the picture itself. */
  private label(): void {
    const { ctx, rtl, H } = this;
    const name = rtl ? "رواق" : "Riwaq";
    const { bird, size } = LABEL;
    ctx.font = fontOf(UI_FAMILY, 500, size);
    const word = ctx.measureText(name).width;
    const gap = 4;
    const left = (BASE_W - bird - gap - word) / 2;
    // In the margin under a page that lies on a picture.
    const mid = H - (this.parts.options.look === "page" ? 13 : 16);
    ctx.save();
    ctx.globalAlpha = 0.66;
    ctx.fillStyle = this.ink;
    this.line(
      name,
      box(rtl ? left : left + bird + gap, 0, word, 0),
      mid,
      "start",
    );
    ctx.translate(rtl ? left + word + gap : left, mid - bird / 2);
    ctx.scale(bird / 840, bird / 840);
    ctx.translate(-92, -92);
    ctx.fill(new Path2D(PHOENIX_BODY), "evenodd");
    ctx.fill(new Path2D(PHOENIX_GOLD), "evenodd");
    ctx.restore();
  }
}
