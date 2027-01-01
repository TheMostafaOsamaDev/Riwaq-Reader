// What is remembered between quote images (riwaq/quotes.json), and the
// reader's own backgrounds, kept as files under riwaq/quotes/.

import { BaseDirectory, mkdir, readFile, remove } from "@tauri-apps/plugin-fs";
import { jsonFile } from "../profile/jsonFile";
import { shrinkImage } from "../profile/profileStore";
import { writeBytes } from "../store/nativeStaging";
import { ROOT } from "../store/paths";
import { createStore } from "../store/updateStore";
import { BUILT_IN, builtIn } from "./backgrounds";
import {
  BOOK_PLACES,
  BOOK_SIZE,
  CENTRED,
  CREDIT_STYLES,
  DIM,
  type Ground,
  LOOK_DEFAULTS,
  LOOKS,
  MARK_STYLES,
  PART,
  type Placement,
  type QuoteOptions,
  SHAPES,
  SMALL_SIZE,
  ZOOM,
} from "./types";

/** Remembered as they are in the picture. */
type Kept = Omit<
  QuoteOptions,
  | "ground"
  | "tone"
  | "face"
  | "align"
  | "direction"
  | "size"
  | "blur"
  | keyof Placement
>;
export interface QuotePrefs extends Kept {
  /** A cover needs blurring to be read on, another picture may not. */
  blur: number;
  coverBlur: number;
  /** The reader's own backgrounds, newest first: file names under
   *  riwaq/quotes/. */
  images: readonly string[];
  /** Where each background was moved to, by name. */
  placed: Readonly<Record<string, Placement>>;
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
  mono: false,
  book: true,
  bookPlace: "top",
  bookSize: 1,
  corners: 0.2,
  shadow: 0.4,
  images: [],
  placed: {},
  always: null,
};

/** What was chosen for this quote, over what its look comes with. */
export type Picked = Partial<
  Pick<
    QuoteOptions,
    "ground" | "tone" | "face" | "align" | "direction" | "size"
  >
>;

/** Everything that decides the picture. `background` is the one it may have
 *  behind the words. */
export function optionsFor(
  prefs: QuotePrefs,
  picked: Picked,
  background: string,
): QuoteOptions {
  const { images, placed, always, coverBlur, ...kept } = prefs;
  const ground: Ground =
    picked.ground ?? (always ? "image" : LOOK_DEFAULTS[prefs.look].ground);
  const pictured = ground === "image";
  return {
    ...kept,
    ...LOOK_DEFAULTS[prefs.look],
    direction: "auto",
    size: 1,
    ...picked,
    ground,
    blur: pictured ? prefs.blur : coverBlur,
    ...((pictured && placed[background]) || CENTRED),
  };
}

/** Back to how it all came, but for the look, the shape, and the reader's own
 *  pictures. Only the one shown goes back to its middle. */
export function startedOver(prefs: QuotePrefs, background: string): QuotePrefs {
  const { look, shape, images, always } = prefs;
  const placed = { ...prefs.placed };
  delete placed[background];
  return { ...DEFAULT_PREFS, look, shape, images, always, placed };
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
  const known = [...images, ...BUILT_IN];
  const placed: Record<string, Placement> = {};
  for (const name of known) {
    const p = (r.placed as Record<string, Partial<Placement>> | undefined)?.[
      name
    ];
    if (!p) continue;
    placed[name] = {
      zoom: within(ZOOM, p.zoom, 1),
      panX: within(PAN, p.panX, 0),
      panY: within(PAN, p.panY, 0),
    };
  }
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
    mono: r.mono === true,
    book: r.book !== false,
    bookPlace: oneOf(BOOK_PLACES, r.bookPlace, d.bookPlace),
    bookSize: within(BOOK_SIZE, r.bookSize, d.bookSize),
    corners: within(PART, r.corners, d.corners),
    shadow: within(PART, r.shadow, d.shadow),
    images,
    placed,
    always: known.find((x) => x === r.always) ?? null,
  };
}

const DIR = `${ROOT}/quotes`;
const base = { baseDir: BaseDirectory.AppData };

/** Longest side kept: as tall as the largest picture made, and the tile, over
 *  512 for the reason in backgrounds.ts. */
const BOX = { full: 1920, tile: 520 } as const;
const tileOf = (name: string) => name.replace(".jpg", "-m.jpg");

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

/** Move one of the backgrounds, or bring it closer. */
export function placeBackground(name: string, to: Partial<Placement>): void {
  const { placed } = quotePrefs.state.data;
  setQuotePrefs({
    placed: { ...placed, [name]: { ...CENTRED, ...placed[name], ...to } },
  });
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
  const placed = { ...quotePrefs.state.data.placed };
  delete placed[name];
  setQuotePrefs({
    images: images.filter((x) => x !== name),
    placed,
    always: always === name ? null : always,
  });
  // Only once nothing points at it.
  await flushQuotePrefs();
  for (const f of [name, tileOf(name)]) {
    await remove(`${DIR}/${f}`, base).catch(() => {});
  }
}

export async function readBackground(
  name: string,
  size: "full" | "tile",
): Promise<Uint8Array> {
  const ours = builtIn(name);
  if (!ours) {
    const full = () => readFile(`${DIR}/${name}`, base);
    // Those added before the tiles were this large have none.
    return size === "tile"
      ? readFile(`${DIR}/${tileOf(name)}`, base).catch(full)
      : full();
  }
  const answer = await fetch(ours[size]);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

/** Test-only. */
export function resetQuotePrefsForTests(): void {
  window.clearTimeout(later);
  loading = null;
  quotePrefs.reset();
}
