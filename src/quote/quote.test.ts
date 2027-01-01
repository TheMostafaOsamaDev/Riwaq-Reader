import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { EpubBook } from "../epub/types";
import type { Highlight } from "../store/library";
import { boxBlur } from "./assets";
import { BUILT_IN, builtIn } from "./backgrounds";
import { cropOf } from "./draw";
import { moved } from "./move";
import {
  DEFAULT_PREFS,
  optionsFor,
  parsePrefs,
  startedOver,
} from "./quotePrefs";
import {
  QUOTE_MAX,
  quote,
  quoteFromBook,
  quoteHighlight,
  quoteText,
} from "./quoteStore";
import { imageName } from "./shareImage";
import {
  balance,
  clip,
  fitText,
  flowOf,
  isRtl,
  wrap,
  wrapRuns,
  wrapTo,
} from "./text";
import { contrast, TONES, toneFromPixels } from "./tones";
import { LOOKS } from "./types";

vi.mock("@tauri-apps/plugin-fs", () => ({ BaseDirectory: { AppData: 1 } }));

/** Every letter as wide as the next. */
const mono = (s: string) => s.length;

describe("setting the words", () => {
  it("breaks lines at words, and a word too long for a line inside it", () => {
    expect(wrap("one two three", 7, mono)).toEqual(["one two", "three"]);
    expect(wrap("a\nb", 9, mono)).toEqual(["a", "b"]);
    expect(wrap("incomprehensible", 6, mono).join("")).toBe("incomprehensible");
  });

  it("turns only words that have letters going that way", () => {
    expect(flowOf("Plain words, here.", true)).toBe(false);
    expect(flowOf("كلمات، هنا.", false)).toBe(true);
    for (const rtl of [true, false]) {
      expect(flowOf("Riwaq يعني رواق", rtl)).toBe(rtl);
    }
  });

  it("never cuts a word to even them out", () => {
    expect(balance("There are dimensions of a", 13, mono)).toEqual([
      "There are",
      "dimensions",
      "of a",
    ]);
  });

  it("evens the lines out without adding one", () => {
    expect(balance("aaa bbb ccc ddd e", 15, mono)).toEqual([
      "aaa bbb",
      "ccc ddd e",
    ]);
  });

  it.each([12, 120, 600])("fits %i letters in the box", (n) => {
    const text = "word ".repeat(n / 5).trim();
    for (const scale of [0.75, 1, 1.2]) {
      const box = { w: 240, h: 200 };
      const unit = (s: string) => s.length * 0.5;
      const set = fitText(text, box, { lh: 1.3, max: 46, scale, unit });
      expect(set.lines.length * set.line).toBeLessThanOrEqual(box.h + 1);
      for (const l of set.lines) {
        expect(unit(l) * set.size).toBeLessThanOrEqual(box.w + 1);
      }
    }
  });

  it("cuts what does not fit, and says so", () => {
    expect(clip("abcdef", 4, mono)).toBe("abc…");
    expect(wrapTo("aa bb cc dd", 5, 2, mono)).toEqual(["aa bb", "cc dd"]);
    expect(wrapTo("aa bb cc dd ee", 5, 2, mono)[1]).toMatch(/…$/);
    expect(wrapTo("", 5, 2, mono)).toEqual([]);
  });

  it("keeps marked words apart from the plain ones on a line", () => {
    const lines = wrapRuns(
      [
        [
          { text: "aa", marked: false },
          { text: "bb cc", marked: true },
        ],
      ],
      5,
      mono,
    );
    expect(lines).toEqual([
      [
        { text: "aa", marked: false },
        { text: "bb", marked: true },
      ],
      [{ text: "cc", marked: true }],
    ]);
  });

  it("goes by the first letter for its direction", () => {
    expect(isRtl("«إنّ الجمال»")).toBe(true);
    expect(isRtl("“It is” كتاب")).toBe(false);
    expect(isRtl("123")).toBe(false);
  });
});

describe("colours from a cover", () => {
  const pixels = (...parts: [n: number, rgb: number[]][]) =>
    parts.flatMap(([n, c]) =>
      Array.from({ length: n }, () => [...c, 255]).flat(),
    );
  it.each([
    ["a dark red", pixels([90, [122, 46, 58]], [10, [224, 160, 73]])],
    ["a yellow", pixels([90, [243, 210, 94]], [10, [28, 58, 93]])],
    ["a mid grey", pixels([100, [128, 128, 128]])],
    ["nearly white", pixels([100, [250, 250, 248]])],
    ["black", pixels([100, [0, 0, 0]])],
    ["nothing", []],
  ])("can be read: %s", (_, data) => {
    const [ground, ink, accent] = toneFromPixels(data);
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent, ground)).toBeGreaterThanOrEqual(3);
  });
  it.each(Object.entries(TONES))("%s can be read", (_, [ground, ink]) =>
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5),
  );
});

it("moves and zooms a background without leaving its edges", () => {
  const pic = { w: 1000, h: 500 };
  expect(cropOf(pic, 360, 450)).toMatchObject({ x: 300, y: 0, w: 400, h: 500 });
  for (const zoom of [1, 2.4]) {
    for (const panX of [-1, 0.3, 1]) {
      const c = cropOf(pic, 360, 450, { zoom, panX, panY: -panX });
      expect(Math.min(c.x, c.y)).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(pic.w + 1e-6);
      expect(c.y + c.h).toBeLessThanOrEqual(pic.h + 1e-6);
      expect(c.w / c.h).toBeCloseTo(0.8);
    }
  }
});

describe("dragging and pinching", () => {
  const pic = { w: 1000, h: 500 };
  const at = { zoom: 1, panX: 0, panY: 0 };
  /** Where a point of the picture is drawn. */
  const seen = (p: typeof at, x: number, y: number) => {
    const c = cropOf(pic, 360, 450, p);
    return [(x - c.x) * c.scale, (y - c.y) * c.scale];
  };
  it("keeps the picture under the finger, up to its edges", () => {
    const to = moved(pic, 450, { ...at, zoom: 2 }, { dx: 40, dy: -25 });
    const [x0, y0] = seen({ ...at, zoom: 2 }, 500, 250);
    const [x1, y1] = seen(to, 500, 250);
    expect(x1 - x0).toBeCloseTo(40);
    expect(y1 - y0).toBeCloseTo(-25);
    expect(moved(pic, 450, at, { dx: 9999 }).panX).toBe(-1);
    // As tall as the image: there is nowhere for it to go.
    expect(moved(pic, 450, at, { dy: 50 }).panY).toBe(0);
  });
  it("zooms around the middle, and stays in range", () => {
    const from = { zoom: 1.5, panX: 0.4, panY: -0.2 };
    const c = cropOf(pic, 360, 450, from);
    const middle = [c.x + c.w / 2, c.y + c.h / 2] as const;
    const [x, y] = seen(moved(pic, 450, from, { spread: 1.6 }), ...middle);
    expect(x).toBeCloseTo(180);
    expect(y).toBeCloseTo(225);
    expect(moved(pic, 450, from, { spread: 50 }).zoom).toBe(3);
    expect(moved(pic, 450, from, { spread: 0.01 }).zoom).toBe(1);
  });
});

it("blurs without changing the overall colour, or the opacity", () => {
  const data = new Uint8ClampedArray(20 * 20 * 4).fill(255);
  for (let i = 0; i < 200; i++) data.set([0, 0, 0], i * 4);
  boxBlur(data, 20, 20, 3);
  expect(data[10 * 20 * 4]).toBeGreaterThan(60);
  expect(data[10 * 20 * 4]).toBeLessThan(200);
  expect(data[3]).toBe(255);
});

describe("what is remembered", () => {
  it("drops what it does not know and keeps the rest", () => {
    expect(
      parsePrefs({
        look: "nope",
        book: false,
        label: false,
        dim: 9,
        blur: "x",
        placed: { "bg-1.jpg": { zoom: 99, panX: -0.5 }, "bg-9.jpg": {} },
        images: ["bg-1.jpg", "../../library.json", 4, "bg-1.jpg"],
        always: "bg-2.jpg",
      }),
    ).toEqual({
      ...DEFAULT_PREFS,
      book: false,
      label: false,
      placed: { "bg-1.jpg": { zoom: 1, panX: -0.5, panY: 0 } },
      images: ["bg-1.jpg"],
    });
    expect(parsePrefs([])).toBeNull();
  });

  it("blurs a cover by itself, and the reader's own picture when asked", () => {
    const name = "bg-1.jpg";
    const placed = { [name]: { zoom: 2, panX: 1, panY: 0 } };
    const prefs = { ...DEFAULT_PREFS, blur: 0.1, images: [name], placed };
    const cover = optionsFor(prefs, { ground: "cover" }, name);
    expect(cover).toMatchObject({ blur: prefs.coverBlur, zoom: 1 });
    expect(optionsFor(prefs, { ground: "image" }, BUILT_IN[0])).toMatchObject({
      blur: 0.1,
      zoom: 1,
    });
    expect(optionsFor(prefs, { ground: "image" }, name)).toMatchObject({
      blur: 0.1,
      zoom: 2,
    });
  });

  it("remembers one of the app's own as it does an upload", () => {
    const at = { zoom: 2, panX: 0, panY: 0 };
    const [name] = BUILT_IN;
    const saved = { ...DEFAULT_PREFS, always: name, placed: { [name]: at } };
    expect(parsePrefs(saved)).toEqual(saved);
    expect(parsePrefs({ always: "riwaq-gone" })?.always).toBeNull();
  });

  it("has a file and a tile for each of the app's own", () => {
    for (const name of BUILT_IN) {
      expect(builtIn(name)?.full).toBeTruthy();
      expect(builtIn(name)?.tile).toBeTruthy();
    }
  });

  it("has no tile that WebKitGTK could paint black", () => {
    const dir = join(__dirname, "backgrounds/tiles");
    for (const file of readdirSync(dir)) {
      const bytes = readFileSync(join(dir, file));
      // The height, in the header of a JPEG's first frame.
      const frame = bytes.indexOf(Buffer.from([0xff, 0xc0, 0, 17]));
      expect(bytes.readUInt16BE(frame + 5), file).toBeGreaterThan(512);
    }
  });

  it("starts over without losing the reader's pictures", () => {
    const at = { zoom: 2, panX: 1, panY: 0 };
    const mine = {
      look: "page" as const,
      shape: "story" as const,
      images: ["bg-1.jpg", "bg-2.jpg"],
      always: "bg-1.jpg",
    };
    const prefs = {
      ...DEFAULT_PREFS,
      ...mine,
      label: false,
      blur: 1,
      placed: { "bg-1.jpg": at, "bg-2.jpg": at },
    };
    expect(startedOver(prefs, "bg-1.jpg")).toEqual({
      ...DEFAULT_PREFS,
      ...mine,
      placed: { "bg-2.jpg": at },
    });
  });

  it("starts every look on the reader's background, once one is set", () => {
    const prefs = { ...DEFAULT_PREFS, images: ["bg-1.jpg"] };
    expect(optionsFor(prefs, {}, "bg-1.jpg").ground).toBe("tone");
    for (const look of LOOKS) {
      const always = { ...prefs, look, always: "bg-1.jpg" };
      expect(optionsFor(always, {}, "bg-1.jpg").ground).toBe("image");
      // And another can still be picked.
      expect(optionsFor(always, { ground: "cover" }, "bg-1.jpg").ground).toBe(
        "cover",
      );
    }
  });
});

describe("the passage", () => {
  const book = {
    id: "b",
    title: "T",
    author: "A",
    language: "en",
    chapters: [
      {
        id: "c",
        href: "",
        title: "One",
        order: 0,
        paragraphs: [
          { text: "Before." },
          { text: "Start here. Then on." },
          { src: "x.jpg", alt: "" },
          { text: "And end. After that." },
        ],
      },
    ],
  } as EpubBook;
  const part = (paragraphIndex: number, charStart: number, text: string) => ({
    paragraphIndex,
    charStart,
    charEnd: charStart + text.length,
    text,
  });

  it("brings the words around it", () => {
    quoteFromBook(book, 0, [part(1, 12, "Then on."), part(3, 0, "And end.")]);
    expect(quote.state.source).toMatchObject({
      text: "Then on.\nAnd end.",
      chapter: "One",
      around: { head: "Start here. ", tail: " After that.", before: "Before." },
    });
  });

  it("takes every paragraph of a highlight, in order", () => {
    const h = (i: number, text: string) =>
      ({
        ...part(i, 0, text),
        id: text,
        chapter: 0,
        groupId: "g",
      }) as Highlight;
    const [a, b] = [h(1, "Start here."), h(3, "And end.")];
    quoteHighlight(book, b, [b, a]);
    expect(quote.state.source?.text).toBe("Start here.\nAnd end.");
  });

  it("cuts a very long one at a word", () => {
    const text = quoteText("lorem ipsum ".repeat(100));
    expect(text.length).toBeLessThanOrEqual(QUOTE_MAX + 1);
    expect(text).toMatch(/(lorem|ipsum)…$/);
  });
});

it("names the file after the book, safely", () => {
  expect(imageName("الأجنحة المتكسّرة")).toBe("Riwaq - الأجنحة المتكسّرة.png");
  expect(imageName('..a/b: "c"?')).toBe("Riwaq - a b c.png");
  expect(imageName("  ")).toBe("Riwaq.png");
});
