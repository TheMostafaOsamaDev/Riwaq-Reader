// What is remembered between quote images (riwaq/quotes.json), and the
// reader's own backgrounds, kept as files under riwaq/quotes/.

import { BaseDirectory, mkdir, readFile, remove } from "@tauri-apps/plugin-fs";
import { jsonFile } from "../profile/jsonFile";
import { shrinkImage } from "../profile/profileStore";
import { writeBytes } from "../store/nativeStaging";
import { ROOT } from "../store/paths";
import { createStore } from "../store/updateStore";
import {
  BOOK_PLACES,
  BOOK_SIZE,
  CREDIT_STYLES,
  DIM,
  type Ground,
  LOOK_DEFAULTS,
  LOOKS,
  MARK_STYLES,
  PART,
  type QuoteOptions,
  SHAPES,
  SMALL_SIZE,
  ZOOM,
} from "./types";

/** Remembered as they are in the picture. */
type Kept = Omit<
  QuoteOptions,
  "ground" | "tone" | "face" | "align" | "size" | "blur"
>;
export interface QuotePrefs extends Kept {
  /** A cover needs blurring to be read on, a reader's own picture may not. */
  blur: number;
  coverBlur: number;
  /** The saved backgrounds, newest first: file names under riwaq/quotes/. */
  images: readonly string[];
  /** The one every quote starts with, or null to start with the look's own. */
  always: string | null;
}

export const DEFAULT_PREFS: QuotePrefs = {
  look: "marker",
  shape: "post",
  label: true,
  creditStyle: "lines",
  creditSize: 1,
  credit: true,
  markStyle: "both",
  markSize: 1,
  dim: 0.4,
  blur: 0,
  coverBlur: 0.8,
  zoom: 1,
  panX: 0,
  panY: 0,
  mono: false,
  book: true,
  bookPlace: "top",
  bookSize: 1,
  corners: 0.2,
  shadow: 0.4,
  images: [],
  always: null,
};

/** What was chosen for this quote, over what its look comes with. */
export type Picked = Partial<
  Pick<QuoteOptions, "ground" | "tone" | "face" | "align" | "size">
>;

/** Everything that decides the picture. */
export function optionsFor(prefs: QuotePrefs, picked: Picked): QuoteOptions {
  const { images, always, coverBlur, ...kept } = prefs;
  const ground: Ground =
    picked.ground ?? (always ? "image" : LOOK_DEFAULTS[prefs.look].ground);
  // Without a picture of their own, the cover stands in for it.
  const own = ground === "image" && images.length > 0;
  return {
    ...kept,
    ...LOOK_DEFAULTS[prefs.look],
    size: 1,
    ...picked,
    ground,
    blur: own ? prefs.blur : coverBlur,
    // Moved and brought closer for that one picture, not for covers.
    ...(own ? null : { zoom: 1, panX: 0, panY: 0 }),
  };
}

const IMAGE = /^bg-\d+\.jpg$/;
const oneOf = <T extends string>(all: readonly T[], v: unknown, or: T): T =>
  all.includes(v as T) ? (v as T) : or;

const within = (
  { min, max }: { min: number; max: number },
  v: unknown,
  or: number,
): number => (typeof v === "number" && v >= min && v <= max ? v : or);
const PAN = { min: -1, max: 1 };

export function parsePrefs(raw: unknown): QuotePrefs | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const d = DEFAULT_PREFS;
  const images = Array.isArray(r.images)
    ? [
        ...new Set(
          r.images.filter(
            (x): x is string => typeof x === "string" && IMAGE.test(x),
          ),
        ),
      ]
    : [];
  return {
    look: oneOf(LOOKS, r.look, d.look),
    shape: oneOf(SHAPES, r.shape, d.shape),
    label: r.label !== false,
    markStyle: oneOf(MARK_STYLES, r.markStyle, d.markStyle),
    markSize: within(SMALL_SIZE, r.markSize, d.markSize),
    credit: r.credit !== false,
    creditStyle: oneOf(CREDIT_STYLES, r.creditStyle, d.creditStyle),
    creditSize: within(SMALL_SIZE, r.creditSize, d.creditSize),
    dim: within(DIM, r.dim, d.dim),
    blur: within(PART, r.blur, d.blur),
    coverBlur: within(PART, r.coverBlur, d.coverBlur),
    zoom: within(ZOOM, r.zoom, d.zoom),
    panX: within(PAN, r.panX, d.panX),
    panY: within(PAN, r.panY, d.panY),
    mono: r.mono === true,
    book: r.book !== false,
    bookPlace: oneOf(BOOK_PLACES, r.bookPlace, d.bookPlace),
    bookSize: within(BOOK_SIZE, r.bookSize, d.bookSize),
    corners: within(PART, r.corners, d.corners),
    shadow: within(PART, r.shadow, d.shadow),
    images,
    always: images.find((x) => x === r.always) ?? null,
  };
}

const DIR = `${ROOT}/quotes`;
const base = { baseDir: BaseDirectory.AppData };

/** Longest side kept: as tall as the largest picture made, and the tile. */
const BOX = { full: 1920, tile: 192 } as const;
const tileOf = (name: string) => name.replace(".jpg", "-s.jpg");

export const quotePrefs = createStore<{ loaded: boolean; data: QuotePrefs }>(
  () => ({ loaded: false, data: DEFAULT_PREFS }),
);

const file = jsonFile<QuotePrefs>("quotes", parsePrefs);
let loading: Promise<void> | null = null;

export function loadQuotePrefs(): Promise<void> {
  loading ??= file
    .read()
    .then((saved) =>
      quotePrefs.set({ loaded: true, data: saved ?? DEFAULT_PREFS }),
    )
    .catch((e) => {
      // Start with the defaults, and read again next time. `loaded` stays
      // false, so nothing is written over a file that is there.
      loading = null;
      console.error("[quotes] could not read the saved choices:", e);
    });
  return loading;
}

let later: number | undefined;

/** Change what is remembered. Written a moment later: a slider changes it
 *  many times a second. */
export function setQuotePrefs(patch: Partial<QuotePrefs>): void {
  quotePrefs.set({ data: { ...quotePrefs.state.data, ...patch } });
  window.clearTimeout(later);
  later = window.setTimeout(() => {
    void flushQuotePrefs().catch((e) =>
      console.error("[quotes] could not save the choices:", e),
    );
  }, 400);
}

export async function flushQuotePrefs(): Promise<void> {
  window.clearTimeout(later);
  if (quotePrefs.state.loaded) await file.write(quotePrefs.state.data);
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** Keep a picture as a background. Returns its name, or null when it isn't a
 *  picture the app can draw. */
export async function addBackground(bytes: Uint8Array): Promise<string | null> {
  const [full, tile] = await Promise.all([
    shrinkImage(bytes, BOX.full),
    shrinkImage(bytes, BOX.tile),
  ]);
  if (!full || !tile) return null;
  const name = `bg-${Date.now()}.jpg`;
  await mkdir(DIR, { ...base, recursive: true });
  await writeBytes(`${DIR}/${tileOf(name)}`, await bytesOf(tile.blob));
  await writeBytes(`${DIR}/${name}`, await bytesOf(full.blob));
  const { images } = quotePrefs.state.data;
  setQuotePrefs({ images: [name, ...images] });
  await flushQuotePrefs();
  return name;
}

export async function removeBackground(name: string): Promise<void> {
  const { images, always } = quotePrefs.state.data;
  setQuotePrefs({
    images: images.filter((x) => x !== name),
    always: always === name ? null : always,
  });
  // Only once nothing points at it.
  await flushQuotePrefs();
  for (const f of [name, tileOf(name)]) {
    await remove(`${DIR}/${f}`, base).catch(() => {});
  }
}

export const readBackground = (name: string, size: "full" | "tile") =>
  readFile(`${DIR}/${size === "tile" ? tileOf(name) : name}`, base);

/** Test-only. */
export function resetQuotePrefsForTests(): void {
  window.clearTimeout(later);
  loading = null;
  quotePrefs.reset();
}
