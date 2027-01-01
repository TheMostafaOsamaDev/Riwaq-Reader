// What a quote image is made of.

export const LOOKS = [
  "arch",
  "niche",
  "cover",
  "band",
  "opened",
  "shelf",
  "postcard",
  "reading",
  "page",
  "marker",
  "poster",
  "scene",
] as const;
export type Look = (typeof LOOKS)[number];

export const ARCHES = ["pointed", "horseshoe", "scallop", "hall"] as const;
export type Arch = (typeof ARCHES)[number];

export const SHAPES = ["post", "square", "story"] as const;
export type Shape = (typeof SHAPES)[number];

/** What is behind the words: a colour, the book's cover, or the reader's own
 *  picture. */
export const GROUNDS = ["tone", "cover", "image"] as const;
export type Ground = (typeof GROUNDS)[number];

export const TONE_KEYS = ["book", "paper", "clay", "teal", "night"] as const;
export type ToneKey = (typeof TONE_KEYS)[number];

export const FACES = [
  "markazi",
  "messiri",
  "lalezar",
  "scheherazade",
  "changa",
  "readex",
] as const;
export type Face = (typeof FACES)[number];

export type Align = "start" | "center";

export interface QuoteOptions {
  look: Look;
  arch: Arch;
  shape: Shape;
  ground: Ground;
  tone: ToneKey;
  face: Face;
  align: Align;
  /** Text size, 1 being what fits well. */
  size: number;
  /** How far a picture behind the words is darkened, 0 to DIM_MAX. */
  dim: number;
  /** Name the book and its author. */
  credit: boolean;
  /** The Riwaq label at the bottom. */
  label: boolean;
}

export const SIZE = { min: 0.75, max: 1.2, step: 0.05 } as const;
export const DIM = { min: 0, max: 0.75, step: 0.05 } as const;

/** Each look's own ground, colour, face and alignment, used until the reader
 *  picks others. */
export const LOOK_DEFAULTS: Record<
  Look,
  Pick<QuoteOptions, "ground" | "tone" | "face" | "align">
> = {
  arch: own("tone", "markazi", "center"),
  niche: own("tone", "markazi", "center"),
  cover: own("cover", "messiri", "center"),
  band: own("tone", "markazi", "center"),
  opened: own("tone", "markazi", "start"),
  shelf: own("tone", "messiri", "center"),
  postcard: own("tone", "scheherazade", "start"),
  reading: own("cover", "messiri", "start"),
  page: { ...own("tone", "scheherazade", "start"), tone: "paper" },
  marker: own("tone", "changa", "start"),
  poster: own("tone", "lalezar", "start"),
  scene: own("image", "markazi", "start"),
};
function own(ground: Ground, face: Face, align: Align) {
  return { ground, face, align, tone: "book" as const };
}

/** Ground, ink and accent. */
export type Tone = readonly [ground: string, ink: string, accent: string];

/** The passage, and the book it is from. */
export interface QuoteSource {
  text: string;
  bookId: string;
  title: string;
  author: string;
  /** The chapter's name, or the page's. */
  chapter?: string;
  /** How far into the book it is, 0 to 1. */
  percent?: number;
  /** A cover to fall back on when the library has no file of it. */
  coverSrc?: string;
  /** The words around it, for the look that shows it on its page. */
  around?: {
    /** The rest of its own paragraph. */
    head: string;
    tail: string;
    before: string;
    after: string;
  };
}

/** A picture ready to draw. */
export interface Pic {
  img: CanvasImageSource;
  w: number;
  h: number;
}

/** The picture's width in the units everything is drawn in. */
export const BASE_W = 360;
export const BASE_H: Record<Shape, number> = {
  post: 450,
  square: 360,
  story: 640,
};
/** Drawn at three times that, it is 1080 pixels wide. */
export const EXPORT_SCALE = 3;
