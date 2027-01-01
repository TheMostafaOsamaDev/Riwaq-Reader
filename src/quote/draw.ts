// Drawing a quote image. One routine for the thumbnails, the preview and the
// saved file, so all three are the same picture. Everything is in units of a
// picture 360 wide; `scale` turns them into pixels.

import { PHOENIX_BODY, PHOENIX_GOLD } from "../components/phoenixPaths";
import { archShape, FLOOR_H } from "./arch";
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
  /** The cover again, blurred to lie behind the words. */
  blurred: Pic;
  /** The reader's own picture, when the ground is one. */
  image: Pic | null;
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

const LABEL = { h: 22, room: 30 } as const;
const BROWN = "#3d2115";
const CREAM = "#f7efd7";
const GOLD = "#c78629";

/** A name for the label, in the quote's own language. */
const MARK = { latin: "Riwaq", arabic: "رواق" } as const;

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
    this.pictured = o.ground !== "tone";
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
    const { options: o, blurred, image, tone } = this.parts;
    // A cover of the same colour as the ground would sink into it.
    const deep =
      (o.look === "band" || o.look === "opened") && o.tone === "book";
    ctx.fillStyle = deep ? mix(tone[0], "#000000", 0.34) : tone[0];
    ctx.fillRect(0, 0, BASE_W, H);
    if (!this.pictured) return;
    const own = o.ground === "image" && image;
    this.picture(own || blurred, box(0, 0, BASE_W, H));
    if (o.look === "scene" || o.look === "poster") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(14,10,8,${o.dim * 0.35})`);
      g.addColorStop(1, `rgba(14,10,8,${Math.min(0.92, o.dim + 0.38)})`);
      ctx.fillStyle = g;
    } else {
      const a = o.look === "page" ? o.dim * 0.5 : Math.min(0.85, o.dim + 0.1);
      ctx.fillStyle = `rgba(14,10,8,${a})`;
    }
    ctx.fillRect(0, 0, BASE_W, H);
  }

  /** Fill `b` with a picture, cutting off what does not fit. */
  private picture(pic: Pic, b: Box): void {
    const s = Math.max(b.w / pic.w, b.h / pic.h);
    const w = b.w / s;
    const h = b.h / s;
    this.ctx.drawImage(
      pic.img,
      (pic.w - w) / 2,
      (pic.h - h) / 2,
      w,
      h,
      b.x,
      b.y,
      b.w,
      b.h,
    );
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

  private bookAt(
    b: Box,
    {
      r = 4,
      y = 16,
      blur = 34,
      a = 0.42,
    }: Partial<Record<"r" | "y" | "blur" | "a", number>> = {},
  ): void {
    const { ctx } = this;
    this.shadowed(y, blur, a, () => {
      this.round(b, r);
      ctx.fillStyle = "#1c1713";
      ctx.fill();
    });
    ctx.save();
    this.round(b, r);
    ctx.clip();
    this.picture(this.parts.cover, b);
    ctx.restore();
  }

  private fillPath(d: string, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fill(new Path2D(d));
  }

  private strokePath(d: string, color: string, width: number): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke(new Path2D(d));
  }

  // ── words ───────────────────────────────────────────────────────────────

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

  /** The book and its author, with a small cover beside them. */
  private credit(
    b: Box,
    o: { color?: string; side?: Side; thumb?: boolean; lines?: number } = {},
  ): void {
    const { source, options } = this.parts;
    if (!options.credit || (!source.title && !source.author)) return;
    const { ctx } = this;
    const side = o.side ?? "start";
    const thumb = o.thumb ?? true;
    const tw = thumb ? 43 * this.ratio : 0;
    const gap = thumb ? 10 : 0;
    const bold = fontOf(UI_FAMILY, 600, 13);
    const small = fontOf(UI_FAMILY, 400, 11.5);
    const room = b.w - tw - gap;
    const title = wrapTo(
      source.title,
      room,
      o.lines ?? 2,
      this.measureWith(bold),
    );
    const author = wrapTo(
      source.author,
      room,
      // A narrow column, where a name is often wider than it.
      (o.lines ?? 2) > 2 ? 2 : 1,
      this.measureWith(small),
    );
    const LT = 18;
    const LA = 17;
    const h = title.length * LT + author.length * LA;
    let y = b.y + (b.h - h) / 2;
    let text = box(this.rtl ? b.x : b.x + tw + gap, b.y, room, b.h);
    if (thumb) {
      let x = this.rtl ? b.x + b.w - tw : b.x;
      if (side === "center") {
        // The two together in the middle.
        const wide = Math.max(
          ...title.map(this.measureWith(bold)),
          ...author.map(this.measureWith(small)),
        );
        const all = tw + gap + wide;
        const left = b.x + (b.w - all) / 2;
        x = this.rtl ? left + all - tw : left;
        text = box(this.rtl ? left : left + tw + gap, b.y, wide, b.h);
      }
      this.bookAt(box(x, b.y + (b.h - 43) / 2, tw, 43), {
        r: 2,
        y: 2,
        blur: 6,
        a: 0.28,
      });
    }
    const words: Side = thumb ? "start" : side;
    ctx.fillStyle = o.color ?? this.ink;
    ctx.font = bold;
    for (const l of title) {
      this.line(l, text, y + LT / 2, words);
      y += LT;
    }
    ctx.globalAlpha = 0.86;
    ctx.font = small;
    for (const l of author) {
      this.line(l, text, y + LA / 2, words);
      y += LA;
    }
    ctx.globalAlpha = 1;
  }

  /** "Title · Author" on one line. */
  private creditLine(b: Box, color: string): void {
    const { source, options } = this.parts;
    const text = [source.title, source.author].filter(Boolean).join(" · ");
    if (!options.credit || !text) return;
    // A little smaller before it is cut.
    const wide = this.measureWith(fontOf(UI_FAMILY, 500, 11.5))(text);
    const size = Math.max(9.5, Math.min(11.5, (11.5 * b.w) / wide));
    const font = fontOf(UI_FAMILY, 500, size);
    const cut = clip(text, b.w, this.measureWith(font));
    this.ctx.font = font;
    this.ctx.fillStyle = color;
    this.line(cut, b, b.y + b.h / 2, "center");
  }

  // ── looks ───────────────────────────────────────────────────────────────

  private arch(): void {
    const { shape } = this.parts.options;
    const a = this.archWall(PAPER);
    const t =
      a.top +
      (a.spring - a.top) * (shape === "square" ? 0.3 : a.lamp ? 0.46 : 0.36);
    const credit = this.parts.options.credit;
    this.passage(
      box(180 - a.room / 2, t, a.room, a.floor - (credit ? 60 : 14) - t),
      {
        max: 46,
        color: PAPER_INK,
        mark: this.pictured
          ? "#a34a2a"
          : this.light
            ? this.accent
            : this.ground,
      },
    );
    this.credit(box(180 - a.room / 2, a.floor - 54, a.room, 46), {
      color: PAPER_INK,
      side: "center",
    });
  }

  private niche(): void {
    const { shape, credit } = this.parts.options;
    const deep = this.pictured
      ? "#1f1510"
      : mix(
          this.ground,
          this.light ? "#2a1509" : "#000000",
          this.light ? 0.82 : 0.5,
        );
    const a = this.archWall(deep, false);
    const { ctx } = this;
    const bh = { post: 150, square: 96, story: 180 }[shape];
    const bw = bh * this.ratio;
    // Lamplight on the back wall.
    ctx.save();
    ctx.clip(new Path2D(a.open));
    ctx.translate(180, a.floor - bh * 0.3);
    ctx.scale(1, (bh * 1.25) / 260);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 150);
    g.addColorStop(0, "rgba(246,205,128,.36)");
    g.addColorStop(1, "rgba(246,205,128,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-180, -260, 360, 520);
    ctx.restore();

    const t =
      a.top + (a.spring - a.top) * (shape === "square" ? 0.3 : 0.42) - 10;
    const light = "#f8ecd2";
    this.passage(box(180 - a.room / 2, t, a.room, a.floor - bh - 14 - t), {
      max: 40,
      color: light,
    });
    const left = 180 - a.room / 2;
    const { source } = this.parts;
    const beside = credit && (source.title || source.author);
    const x = beside ? (this.rtl ? left + a.room - bw : left) : 180 - bw / 2;
    this.bookAt(box(x, a.floor - bh - 1, bw, bh), {
      r: 3,
      y: 8,
      blur: 22,
      a: 0.6,
    });
    const tw = a.room - bw - 14;
    this.credit(box(this.rtl ? left : left + bw + 14, a.floor - bh, tw, bh), {
      color: light,
      thumb: false,
      lines: 4,
    });
  }

  /** The wall, the frames and the columns of an arch, its opening filled. */
  private archWall(opening: string, lamp = true) {
    const { arch: kind, shape } = this.parts.options;
    const { ctx, ground: g, accent, H } = this;
    const { light, pictured } = this;
    const a = archShape(kind, shape, H);
    const shade = light ? this.ink : "#000000";

    ctx.globalAlpha = pictured ? 0.5 : 0.4;
    this.strokePath(a.lattice, accent, 0.9);
    ctx.globalAlpha = 1;
    const wood = pictured ? "#6b4a33" : g;
    const pale =
      pictured || light ? "#f4e6c6" : mix(this.parts.tone[2], PAPER, 0.45);
    if (kind === "pointed") {
      this.fillPath(
        a.frames[0],
        pictured ? "rgba(24,16,11,.62)" : mix(g, shade, 0.16),
      );
      this.strokePath(a.frames[0], accent, 2);
      this.strokePath(a.frames[1], accent, 1);
    } else if (kind === "scallop") {
      this.fillPath(
        a.frames[0],
        pictured ? "rgba(24,16,11,.62)" : mix(g, shade, 0.16),
      );
      this.strokePath(a.frames[0], accent, 2);
      this.fillPath(a.frames[1], pale);
    } else if (kind === "hall") {
      const steps = pictured
        ? ["rgba(24,16,11,.55)", "rgba(70,46,30,.7)"]
        : [mix(g, shade, 0.34), mix(g, shade, 0.1)];
      steps.push(mix(wood, PAPER, 0.3), mix(wood, PAPER, 0.68));
      a.frames.forEach((d, i) => this.fillPath(d, steps[i]));
      this.strokePath(a.frames[0], accent, 2);
    }
    this.fillPath(a.open, opening);
    if (lamp && a.lamp) this.fillPath(a.lamp, GOLD);
    if (a.stones) {
      this.fillPath(
        a.stones.dark,
        pictured ? "#a34a2a" : light ? accent : mix(g, "#000000", 0.3),
      );
      this.fillPath(a.stones.light, pale);
      for (const e of a.stones.edges) this.strokePath(e, accent, 1.6);
    }
    if (a.columns) {
      this.fillPath(
        a.columns.shaft,
        pictured ? mix(PAPER_INK, PAPER, 0.55) : mix(g, PAPER, 0.2),
      );
      this.fillPath(a.columns.capital, accent);
      this.fillPath(a.columns.base, accent);
      ctx.fillStyle = pictured
        ? "rgba(24,16,11,.78)"
        : mix(g, shade, light ? 0.5 : 0.28);
      ctx.fillRect(0, H - FLOOR_H, BASE_W, FLOOR_H);
      ctx.fillStyle = accent;
      ctx.fillRect(0, H - FLOOR_H, BASE_W, 2);
    }
    return { ...a, room: 2 * a.a - (kind === "scallop" ? 42 : 32) };
  }

  private cover(): void {
    const { shape } = this.parts.options;
    const h = { post: 150, square: 104, story: 236 }[shape];
    const w = h * this.ratio;
    this.bookAt(box(180 - w / 2, 26, w, h), { y: 14, blur: 30 });
    const t = h + 44;
    this.passage(box(34, t, 292, this.h - 64 - t), { max: 42 });
    this.credit(box(34, this.h - 60, 292, 42), {
      side: "center",
      thumb: false,
    });
  }

  private band(): void {
    const { ctx, H, rtl } = this;
    const { shape, credit } = this.parts.options;
    const sq = shape === "square";
    const w = sq ? 268 : 300;
    const h = w / this.ratio;
    const x = (BASE_W - w) / 2;
    const top = shape === "story" ? (H - h) / 2 : sq ? 14 : 20;
    this.bookAt(box(x, top, w, h), { r: 6 });
    // The crease by the spine.
    const s = rtl ? x + w - 10 : x;
    const g = ctx.createLinearGradient(rtl ? x + w : x, 0, rtl ? s : x + 10, 0);
    g.addColorStop(0, "rgba(0,0,0,.28)");
    g.addColorStop(0.6, "rgba(255,255,255,.12)");
    g.addColorStop(1, "rgba(0,0,0,.1)");
    ctx.fillStyle = g;
    ctx.fillRect(s, top, 10, h);

    const bh = { post: 172, square: 158, story: 210 }[shape];
    const by = { post: 225, square: 134, story: top + 196 }[shape];
    const edge = this.parts.tone[2];
    this.shadowed(4, 14, 0.36, () => {
      ctx.fillStyle = PAPER;
      ctx.fillRect(x - 3, by, w + 6, bh);
    });
    ctx.fillStyle = edge;
    ctx.fillRect(x - 3, by, w + 6, 3);
    ctx.fillRect(x - 3, by + bh - 3, w + 6, 3);
    this.passage(box(x + 18, by + 12, w - 36, bh - 24 - (credit ? 24 : 0)), {
      max: 34,
      color: PAPER_INK,
    });
    this.creditLine(box(x + 18, by + bh - 33, w - 36, 18), PAPER_INK);
  }

  private opened(): void {
    const { ctx, rtl, pictured } = this;
    const { shape, credit } = this.parts.options;
    const sq = shape === "square";
    const story = shape === "story";
    const m = sq ? 22 : 34;
    const pw = 246;
    const ph = this.h - 2 * m - (story ? 90 : 0);
    const top = story ? m + 45 : m;
    const left = rtl ? 18 : 96;
    // The back cover, the edges of the pages, and the first page.
    this.shadowed(18, 38, 0.42, () => {
      this.round(box(left - 4, top - 6, pw + 10, ph + 12), 5);
      ctx.fillStyle = pictured ? "#5a3a28" : mix(this.ground, PAPER, 0.22);
      ctx.fill();
    });
    ctx.fillStyle = "#f1e5c8";
    ctx.fillRect(left, top, pw, ph);
    ctx.fillStyle = "#d9c9a5";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(rtl ? left + i * 3 : left + pw - 1 - i * 3, top, 1, ph);
    }
    const page = box(rtl ? left + 7 : left, top + 1, pw - 7, ph - 2);
    const g = ctx.createLinearGradient(
      rtl ? page.x + page.w : page.x,
      0,
      rtl ? page.x : page.x + page.w,
      0,
    );
    g.addColorStop(0, "#d8c8a3");
    g.addColorStop(0.13, PAPER);
    ctx.fillStyle = g;
    ctx.fillRect(page.x, page.y, page.w, page.h);
    this.swungCover(rtl ? left + pw : left, top - 6, pw, ph + 12);

    const x = left + (rtl ? 24 : 30);
    const w = pw - 54;
    this.passage(box(x, top + 20, w, ph - 40 - (credit ? 50 : 0)), {
      max: 36,
      color: PAPER_INK,
    });
    this.credit(box(x, top + ph - 62, w, 44), {
      color: PAPER_INK,
      thumb: false,
    });
  }

  /** The front cover swung open on its hinge at `x`, towards the reader: drawn
   *  in upright slices, each as tall as its distance makes it. */
  private swungCover(x: number, y: number, w: number, h: number): void {
    const { ctx } = this;
    const { cover } = this.parts;
    const turn = (71 * Math.PI) / 180;
    const far = 1800;
    const out = this.rtl ? 1 : -1;
    const near = (d: number) => far / (far - d * Math.sin(turn));
    const at = (d: number) => x + out * d * Math.cos(turn) * near(d);
    const mid = y + h / 2;
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(at(w), mid - (h / 2) * near(w));
      ctx.lineTo(at(w), mid + (h / 2) * near(w));
      ctx.lineTo(x, y + h);
      ctx.closePath();
    };
    this.shadowed(10, 30, 0.4, () => {
      outline();
      ctx.fillStyle = "#1c1713";
      ctx.fill();
    });
    ctx.save();
    outline();
    ctx.clip();
    // The same crop as everywhere: fill the board, lose what sticks out.
    const s = Math.max(w / cover.w, h / cover.h);
    const sw = w / s;
    const sh = h / s;
    const sx = (cover.w - sw) / 2;
    const sy = (cover.h - sh) / 2;
    const slices = 48;
    for (let i = 0; i < slices; i++) {
      const [d0, d1] = [(w * i) / slices, (w * (i + 1)) / slices];
      const [x0, x1] = [at(d0), at(d1)];
      const tall = h * near(d1);
      // Out from the hinge is towards the cover's left edge when it hinges on
      // its right, and the other way round.
      const from = this.rtl ? i : slices - 1 - i;
      ctx.drawImage(
        cover.img,
        sx + (sw * from) / slices,
        sy,
        sw / slices,
        sh,
        Math.min(x0, x1) - 0.3,
        mid - tall / 2,
        Math.abs(x1 - x0) + 0.6,
        tall,
      );
    }
    const g = ctx.createLinearGradient(x, 0, at(w), 0);
    g.addColorStop(0, "rgba(0,0,0,.34)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    outline();
    ctx.fill();
    ctx.restore();
  }

  private shelf(): void {
    const { ctx } = this;
    const { shape } = this.parts.options;
    const tone = this.parts.tone;
    const h = { post: 204, square: 138, story: 300 }[shape];
    const w = h * this.ratio;
    const base = this.h - 52;
    const left = (BASE_W - w) / 2;
    const paints = [
      tone[2],
      mix(tone[0], "#000000", 0.38),
      mix(tone[2], PAPER, 0.5),
      mix(tone[0], PAPER, 0.34),
      mix(tone[2], "#000000", 0.3),
      mix(tone[0], PAPER, 0.62),
    ];
    const widths = [24, 31, 20, 27, 34, 22, 29];
    const heights = [0.86, 0.96, 0.78, 0.9, 0.82, 0.99, 0.74];
    const spine = (x: number, sw: number, i: number) => {
      const tall = h * heights[i % 7];
      const paint = paints[i % 6];
      ctx.fillStyle = paint;
      ctx.fillRect(x, base - tall, sw, tall);
      ctx.fillStyle = mix(paint, i % 2 ? PAPER : "#000000", 0.42);
      for (const y of [base - tall + 13, base - tall + 18, base - 15]) {
        ctx.fillRect(x, y, sw, 1.4);
      }
    };
    let i = 0;
    for (let x = left - 3; x > -4; i++) {
      x -= widths[i % 7] + 1;
      spine(x, widths[i % 7], i);
    }
    i = 3;
    for (let x = left + w + 3; x < BASE_W + 4; i++) {
      spine(x, widths[i % 7], i);
      x += widths[i % 7] + 1;
    }
    this.shadowed(7, 14, 0.34, () => {
      ctx.fillStyle = mix(this.pictured ? "#8a5a38" : tone[2], PAPER, 0.15);
      ctx.fillRect(0, base, BASE_W, 9);
    });
    this.bookAt(box(left, base - h, w, h), { r: 3, y: 4, blur: 16, a: 0.5 });
    this.passage(box(28, 20, 304, base - h - 38), { max: 46 });
    this.creditLine(box(20, base + 18, 320, 20), this.ink);
  }

  private postcard(): void {
    const { ctx, rtl } = this;
    const { shape, credit } = this.parts.options;
    const sq = shape === "square";
    const m = 20;
    const top = shape === "story" ? 96 : m;
    const ch = shape === "story" ? this.h - 192 : this.h - 2 * m;
    this.shadowed(16, 36, 0.36, () => {
      this.round(box(m, top, 320, ch), 4);
      ctx.fillStyle = PAPER;
      ctx.fill();
    });
    // The stamp, its edge punched all round.
    const sw = sq ? 66 : 84;
    const sh = sw / this.ratio;
    const pad = 8;
    const W = sw + 2 * pad;
    const H = sh + 2 * pad;
    const sx = rtl ? m + 16 : BASE_W - m - 16 - W;
    const sy = top + 16;
    this.shadowed(1, 3, 0.35, () => {
      ctx.fillStyle = "#fffdf6";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      const r = 2.7;
      const side = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        len: number,
      ) => {
        const holes = Math.round(len / 9);
        const turn = Math.atan2(y1 - y0, x1 - x0);
        for (let j = 0; j < holes; j++) {
          const t = (j + 0.5) / holes;
          const cx = x0 + (x1 - x0) * t;
          const cy = y0 + (y1 - y0) * t;
          ctx.arc(cx, cy, r, turn + Math.PI, turn, true);
        }
        ctx.lineTo(x1, y1);
      };
      side(sx, sy, sx + W, sy, W);
      side(sx + W, sy, sx + W, sy + H, H);
      side(sx + W, sy + H, sx, sy + H, W);
      side(sx, sy + H, sx, sy, H);
      ctx.closePath();
      ctx.fill();
    });
    this.picture(this.parts.cover, box(sx + pad, sy + pad, sw, sh));
    // The postmark.
    const px = rtl ? sx + W + 22 : sx - 22;
    const py = sy + H * 0.56;
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = PAPER_INK;
    ctx.lineWidth = 1.5;
    for (const r of [30, 22]) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, 2 * Math.PI);
      ctx.stroke();
    }
    const wave = rtl ? px + 30 : px - 92;
    for (const dy of [-12, -4, 4, 12]) {
      this.strokePath(
        `M${wave} ${py + dy}q8 -5 15.5 0t15.5 0t15.5 0t15.5 0`,
        PAPER_INK,
        1.5,
      );
    }
    ctx.globalAlpha = 1;
    const t = sy + H + (sq ? 4 : 12);
    this.passage(box(m + 20, t, 280, top + ch - t - (credit ? 60 : 16)), {
      max: 42,
      color: PAPER_INK,
    });
    if (credit) {
      ctx.fillStyle = "rgba(51,36,26,.28)";
      ctx.fillRect(m + 20, top + ch - 54, 280, 1);
    }
    this.credit(box(m + 20, top + ch - 50, 280, 42), {
      color: PAPER_INK,
      thumb: false,
    });
  }

  private reading(): void {
    const { ctx, rtl, ink, accent } = this;
    const { options: o, source } = this.parts;
    const story = o.shape === "story";
    const ch = { post: 172, square: 116, story: 280 }[o.shape];
    const cw = ch * this.ratio;
    const t = story ? 48 : 26;
    this.bookAt(box(rtl ? BASE_W - 28 - cw : 28, t, cw, ch), { r: 5 });
    if (o.credit) {
      const w = BASE_W - 28 - cw - 18 - 24;
      const head = box(rtl ? 24 : 28 + cw + 18, t, w, ch);
      const bold = fontOf(UI_FAMILY, 600, 19);
      const small = fontOf(UI_FAMILY, 400, 13);
      const title = wrapTo(
        source.title,
        w,
        o.shape === "square" ? 3 : 4,
        this.measureWith(bold),
      );
      let y = t + ch - 10;
      ctx.fillStyle = ink;
      if (source.author) {
        const author = clip(source.author, w, this.measureWith(small));
        ctx.font = small;
        ctx.globalAlpha = 0.86;
        this.line(author, head, y, "start");
        ctx.globalAlpha = 1;
        y -= 24;
      }
      ctx.font = bold;
      for (const l of title.reverse()) {
        this.line(l, head, y, "start");
        y -= 26;
      }
    }
    // How far into the book it is.
    const by = this.h - 50;
    const known = source.percent !== undefined;
    const at = Math.min(1, Math.max(0, source.percent ?? 0));
    if (known) {
      ctx.globalAlpha = 0.26;
      this.round(box(28, by, 304, 5), 2.5);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.globalAlpha = 1;
      const w = Math.max(5, 304 * at);
      this.round(box(rtl ? 332 - w : 28, by, w, 5), 2.5);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rtl ? 332 - 304 * at : 28 + 304 * at, by + 2.5, 7.5, 0, 7);
      ctx.fill();
    }
    const foot = box(28, by + 14, 304, 18);
    const font = fontOf(UI_FAMILY, 400, 11.5);
    const percent = Math.round(at * 100);
    const measure = this.measureWith(font);
    ctx.fillStyle = ink;
    if (source.chapter) {
      const cut = clip(source.chapter, 250, measure);
      ctx.font = font;
      this.line(cut, foot, foot.y + 9, "start");
    }
    if (known) {
      ctx.font = font;
      this.line(
        rtl ? `${percent.toLocaleString("ar-EG")}٪` : `${percent}%`,
        foot,
        foot.y + 9,
        "end",
      );
    }
    const top = t + ch + 14;
    this.passage(box(28, top, 304, by - top - 16), { max: 46 });
  }

  /** The passage where it stands on its page, the rest of the page faded. */
  private page(): void {
    const { ctx, H, pictured } = this;
    const { source, options: o } = this.parts;
    const m = pictured ? 24 : 0;
    const room = o.label ? LABEL.room : 0;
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
      H - 2 * m - 48 - (o.credit ? 72 : 26) - room,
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
    this.credit(box(text.x, H - m - room - 62, text.w, 46), { color: ink });
  }

  private marker(): void {
    const { ctx, light } = this;
    const { credit } = this.parts.options;
    const b = box(32, 30, 296, this.h - 46 - (credit ? 66 : 0));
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
    this.credit(box(32, this.h - 66, 296, 46));
  }

  private poster(): void {
    const { ctx, rtl } = this;
    const { shape } = this.parts.options;
    const [w, below] = { post: [168, 38], square: [118, 34], story: [236, 40] }[
      shape
    ];
    const ch = w / this.ratio;
    // Tilted, and running off the corner.
    ctx.save();
    const cx = rtl ? -14 + w / 2 : BASE_W + 14 - w / 2;
    ctx.translate(cx, this.H + below - ch / 2);
    ctx.rotate(((rtl ? 7 : -7) * Math.PI) / 180);
    const b = box(-w / 2, -ch / 2, w, ch);
    this.bookAt(b, { r: 5, y: 14, blur: 34 });
    this.round(b, 5);
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    this.passage(box(26, 26, 308, this.H - ch * 0.9 - 30), {
      max: 68,
      lh: rtl ? 1.3 : 1.08,
      valign: "top",
    });
    this.credit(box(rtl ? w + 24 : 26, this.h - 80, BASE_W - w - 50, 60), {
      thumb: false,
      lines: 3,
    });
  }

  private scene(): void {
    const h = this.h * 0.56;
    const { credit } = this.parts.options;
    const foot = credit ? 76 : 28;
    this.passage(box(28, this.h - h - foot, 304, h), {
      max: 46,
      valign: "bottom",
      mark: this.accent,
    });
    this.credit(box(28, this.h - 64, 304, 46));
  }

  // ── the Riwaq label ─────────────────────────────────────────────────────

  private label(): void {
    const { ctx, rtl, H, pictured } = this;
    const { look } = this.parts.options;
    const arched = look === "arch" || look === "niche";
    const middle = arched || look === "cover" || look === "shelf";
    const onLight = !arched && (this.light || (look === "page" && pictured));
    const name = rtl ? MARK.arabic : MARK.latin;
    ctx.font = fontOf(UI_FAMILY, 600, 11.5);
    const word = ctx.measureText(name).width;
    const w = 15 + 5 + word + (middle ? 30 : 32);
    // Out of the card's edge on a page lying on a picture.
    const inset = look === "page" && pictured ? 24 : 0;
    const y =
      H -
      LABEL.h -
      (inset ? inset + 10 : arched ? 4 : look === "shelf" ? 5 : 12);
    // Band covers the author's side of most covers' feet; take the other.
    const right = look === "band" ? !rtl : rtl;
    const x = middle ? (BASE_W - w) / 2 : right ? BASE_W - inset - w : inset;
    const notch = 7;
    ctx.fillStyle = onLight ? BROWN : CREAM;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    if (middle || !right) ctx.lineTo(x + w - notch, y + LABEL.h / 2);
    ctx.lineTo(x + w, y + LABEL.h);
    ctx.lineTo(x, y + LABEL.h);
    if (middle || right) ctx.lineTo(x + notch, y + LABEL.h / 2);
    ctx.closePath();
    ctx.fill();

    const inner = 15 + 5 + word;
    const shift = middle ? 0 : right ? notch / 2 : -notch / 2;
    const l = x + (w - inner) / 2 + shift;
    const mark = rtl ? l + word + 5 : l;
    ctx.save();
    ctx.translate(mark, y + (LABEL.h - 15) / 2);
    ctx.scale(15 / 840, 15 / 840);
    ctx.translate(-92, -92);
    ctx.fillStyle = onLight ? CREAM : BROWN;
    ctx.fill(new Path2D(PHOENIX_BODY), "evenodd");
    ctx.fillStyle = onLight ? "#e3ae4e" : GOLD;
    ctx.fill(new Path2D(PHOENIX_GOLD), "evenodd");
    ctx.restore();
    ctx.font = fontOf(UI_FAMILY, 600, 11.5);
    ctx.fillStyle = onLight ? CREAM : BROWN;
    this.line(
      name,
      box(rtl ? l : l + 20, y, word, LABEL.h),
      y + LABEL.h / 2,
      "start",
    );
  }
}
