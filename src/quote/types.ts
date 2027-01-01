// What a quote image is made of.

export const LOOKS = ["marker", "scene", "page", "cover", "poster"] as const;
export type Look = (typeof LOOKS)[number];

/** Where the cover look puts it. */
export const BOOK_PLACES = ["top", "bottom", "side"] as const;
export type BookPlace = (typeof BOOK_PLACES)[number];

/** How the book and its author are written. */
export const CREDIT_STYLES = ["lines", "line", "title", "author"] as const;
export type CreditStyle = (typeof CREDIT_STYLES)[number];

/** What the Riwaq mark is made of. */
export const MARK_STYLES = ["both", "name", "bird"] as const;
export type MarkStyle = (typeof MARK_STYLES)[number];

export const SHAPES = ["post", "square", "story"] as const;
export type Shape = (typeof SHAPES)[number];

/** What is behind the words: a colour, the book's cover, or a picture of the
 *  app's or the reader's own. */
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

export const ALIGNS = ["start", "center"] as const;
export type Align = (typeof ALIGNS)[number];

/** Which way the passage runs: as its letters do, or as the reader says. */
export const DIRECTIONS = ["auto", "ltr", "rtl"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** How close a background is, and where it is moved to (-1 to 1 each way). */
export interface Placement {
  zoom: number;
  panX: number;
  panY: number;
}
export const CENTRED: Placement = { zoom: 1, panX: 0, panY: 0 };

export interface QuoteOptions extends Placement {
  look: Look;
  shape: Shape;
  ground: Ground;
  tone: ToneKey;
  face: Face;
  align: Align;
  direction: Direction;
  /** Text size, 1 being what fits well. */
  size: number;
  /** How far a picture behind the words is darkened and blurred. */
  dim: number;
  blur: number;
  mono: boolean;
  /** The cover is shown. */
  book: boolean;
  bookPlace: BookPlace;
  /** 1 being the look's own size. */
  bookSize: number;
  corners: number;
  shadow: number;
  /** Name the book and its author. */
  credit: boolean;
  creditStyle: CreditStyle;
  creditSize: number;
  /** The small Riwaq mark at the bottom. */
  label: boolean;
  markStyle: MarkStyle;
  markSize: number;
}

export const SIZE = { min: 0.75, max: 1.2, step: 0.05 } as const;
export const DIM = { min: 0, max: 0.75, step: 0.05 } as const;
export const ZOOM = { min: 1, max: 3, step: 0.05 } as const;
export const BOOK_SIZE = { min: 0.6, max: 1.6, step: 0.05 } as const;
/** The book and author, and the Riwaq mark. */
export const SMALL_SIZE = { min: 0.7, max: 1.8, step: 0.05 } as const;
/** Blur, corners and shadow. */
export const PART = { min: 0, max: 1, step: 0.05 } as const;

/** Each look's own ground, colour, face and alignment, used until the reader
 *  picks others. */
export const LOOK_DEFAULTS: Record<
  Look,
  Pick<QuoteOptions, "ground" | "tone" | "face" | "align">
> = {
  marker: own("tone", "changa", "start"),
  scene: own("image", "markazi", "start"),
  page: { ...own("tone", "scheherazade", "start"), tone: "paper" },
  cover: own("cover", "messiri", "center"),
  poster: own("tone", "lalezar", "start"),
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
  /** Dark words go on it. */
  pale?: boolean;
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
