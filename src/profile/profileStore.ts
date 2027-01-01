// The reader's profile (riwaq/profile.json): name, picture, cover, goals. The
// two images are files beside it, under riwaq/profile/.

import { convertFileSrc } from "@tauri-apps/api/core";
import { appDataDir, join } from "@tauri-apps/api/path";
import { BaseDirectory, mkdir, remove, writeFile } from "@tauri-apps/plugin-fs";
import { encodeCanvas, fromBase64 } from "../store/canvasFile";
import { thumbSize } from "../store/coverThumb";
import { ROOT } from "../store/paths";
import { createStore } from "../store/updateStore";
import { jsonFile } from "./jsonFile";

/** Which part of an image shows where its box crops it. */
export interface ImageAt {
  /** 0 left to 100 right. */
  x: number;
  /** 0 top to 100 bottom. */
  y: number;
  /** 1 just fills the box. */
  zoom: number;
}
export const IMAGE_CENTER: ImageAt = { x: 50, y: 50, zoom: 1 };
export const IMAGE_ZOOM = { min: 1, max: 3, step: 0.05 } as const;

export type ProfileCover =
  | { kind: "pattern"; v: number }
  | ({ kind: "image"; file: string } & ImageAt);

export interface Profile {
  name: string;
  /** File name under riwaq/profile/, or null for the initial. */
  picture: string | null;
  /** The part of the picture shown, the same everywhere it is drawn. */
  pictureAt: ImageAt;
  cover: ProfileCover;
  goalMinutes: number;
  goalBooks: number;
  /** One missed day in seven doesn't end the streak. */
  restDays: boolean;
  /** Record reading time. */
  track: boolean;
  /** When the profile was first made. */
  since: number;
}

export const COVER_PATTERNS = 4;
export const GOAL_MINUTES = { min: 5, max: 480, step: 5 } as const;
export const GOAL_BOOKS = { min: 1, max: 365, step: 1 } as const;
export const NAME_MAX = 40;

const DIR = `${ROOT}/profile`;
const CACHE_KEY = "riwaq:profile-cache:v1";

export function defaultProfile(now = Date.now()): Profile {
  return {
    name: "",
    picture: null,
    pictureAt: IMAGE_CENTER,
    cover: { kind: "pattern", v: 0 },
    goalMinutes: 30,
    goalBooks: 15,
    restDays: false,
    track: true,
    since: now,
  };
}

const whole = (v: unknown, lo: number, hi: number, or: number): number =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, Math.round(v)))
    : or;
/** An image's position, to a tenth of a percent: on a wide image zoomed in, a
 *  whole percent is a visible step. Covers once saved only `y`. */
function parseAt(raw: unknown): ImageAt {
  const r = (raw ?? {}) as Record<string, unknown>;
  const part = (v: unknown, lo: number, hi: number, or: number, per: number) =>
    whole(typeof v === "number" ? v * per : v, lo * per, hi * per, or * per) /
    per;
  return {
    x: part(r.x, 0, 100, IMAGE_CENTER.x, 10),
    y: part(r.y, 0, 100, IMAGE_CENTER.y, 10),
    zoom: part(r.zoom, IMAGE_ZOOM.min, IMAGE_ZOOM.max, IMAGE_CENTER.zoom, 100),
  };
}
/** A plain file name: the file could be edited by hand, and this becomes part
 *  of a path. */
const isFileName = (v: unknown): v is string =>
  typeof v === "string" && /^[\w-]+\.\w+$/.test(v);

/** A profile from its file, field by field; null when it is not one. */
export function parseProfile(raw: unknown): Profile | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const d = defaultProfile();
  const c = r.cover as Record<string, unknown> | null | undefined;
  return {
    name: typeof r.name === "string" ? r.name.slice(0, NAME_MAX) : d.name,
    picture: isFileName(r.picture) ? r.picture : null,
    pictureAt: parseAt(r.pictureAt),
    cover:
      c?.kind === "image" && isFileName(c.file)
        ? { kind: "image", file: c.file, ...parseAt(c) }
        : { kind: "pattern", v: whole(c?.v, 0, COVER_PATTERNS - 1, 0) },
    goalMinutes: whole(
      r.goalMinutes,
      GOAL_MINUTES.min,
      GOAL_MINUTES.max,
      d.goalMinutes,
    ),
    goalBooks: whole(r.goalBooks, GOAL_BOOKS.min, GOAL_BOOKS.max, d.goalBooks),
    restDays: r.restDays === true,
    track: r.track !== false,
    since: whole(r.since, 1, d.since, d.since),
  };
}

export interface ProfileState {
  loaded: boolean;
  data: Profile;
  /** Loadable URLs of the picture and the cover image, when there are any. */
  pictureSrc: string | null;
  coverSrc: string | null;
}

/** Last session's profile, so the picture in the sidebar and the bottom bar is
 *  there from the first frame. Only a cache: the file is the truth. */
function cached(): ProfileState {
  const fresh: ProfileState = {
    loaded: false,
    data: defaultProfile(),
    pictureSrc: null,
    coverSrc: null,
  };
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    const data = parseProfile(c?.data);
    if (!data) return fresh;
    const src = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      loaded: false,
      data,
      pictureSrc: src(c.pictureSrc),
      coverSrc: src(c.coverSrc),
    };
  } catch {
    return fresh;
  }
}

export const profile = createStore<ProfileState>(cached);

const file = jsonFile<Profile>("profile", parseProfile);
let loading: Promise<void> | null = null;

async function srcOf(name: string | null): Promise<string | null> {
  if (!name) return null;
  return convertFileSrc(await join(await appDataDir(), ROOT, "profile", name));
}

/** Images saved this session, by file name, as URLs of the copy still in
 *  memory: already decoded, where the file would have to be read back. */
const inMemory = new Map<string, string>();

async function show(data: Profile): Promise<void> {
  const cover = data.cover.kind === "image" ? data.cover.file : null;
  const [pictureSrc, coverSrc] = await Promise.all([
    srcOf(data.picture),
    srcOf(cover),
  ]);
  profile.set({
    loaded: true,
    data,
    pictureSrc: inMemory.get(data.picture ?? "") ?? pictureSrc,
    coverSrc: inMemory.get(cover ?? "") ?? coverSrc,
  });
  // The files' own URLs: the ones in memory end with the session.
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ data, pictureSrc, coverSrc }),
    );
  } catch {
    // Without the cache the picture appears a moment later. No more than that.
  }
}

export function loadProfile(): Promise<void> {
  loading ??= (async () => {
    const saved = await file.read();
    const data = saved ?? defaultProfile();
    // Written once at the start, so `since` holds still.
    if (!saved) await file.write(data);
    await show(data);
  })().catch((e) => {
    loading = null;
    console.error("[profile] could not read the profile:", e);
  });
  return loading;
}

/** An image from `prepareImage`. */
export interface PreparedImage {
  blob: Blob;
  ext: string;
}

/** Change the profile. New images are on screen everywhere at once, before
 *  they are written. Rejects, putting everything back, when it can't be
 *  saved. */
export async function updateProfile(
  patch: Partial<Profile>,
  images: { picture?: PreparedImage; cover?: PreparedImage } = {},
): Promise<void> {
  await loadProfile();
  const shown = profile.state;
  if (!shown.loaded) throw new Error("The profile is not available.");
  const before = shown.data;
  // The old picture's position means nothing on a new one.
  if (images.picture) patch = { pictureAt: IMAGE_CENTER, ...patch };
  const url = (image?: PreparedImage) =>
    image ? URL.createObjectURL(image.blob) : null;
  const pictureUrl = url(images.picture);
  const coverUrl = url(images.cover);
  if (pictureUrl || coverUrl) {
    profile.set({
      data: { ...before, ...patch },
      pictureSrc: pictureUrl ?? shown.pictureSrc,
      coverSrc: coverUrl ?? shown.coverSrc,
    });
  }
  let data = before;
  const written: string[] = [];
  try {
    const next = { ...before, ...patch };
    if (images.picture && pictureUrl) {
      next.picture = await saveImage("picture", images.picture);
      written.push(next.picture);
      inMemory.set(next.picture, pictureUrl);
    }
    if (images.cover && coverUrl) {
      const name = await saveImage("cover", images.cover);
      written.push(name);
      inMemory.set(name, coverUrl);
      const at = next.cover.kind === "image" ? next.cover : IMAGE_CENTER;
      next.cover = { ...at, kind: "image", file: name };
    }
    data = parseProfile(next) ?? before;
    await file.write(data);
  } catch (e) {
    profile.set(shown);
    for (const u of [pictureUrl, coverUrl]) if (u) URL.revokeObjectURL(u);
    for (const name of written) await dropImage(name);
    throw e;
  }
  await show(data);
  // Only once nothing points at them.
  const files = (p: Profile) => [
    p.picture,
    p.cover.kind === "image" ? p.cover.file : null,
  ];
  for (const old of files(before)) {
    if (old && !files(data).includes(old)) {
      await dropImage(old);
    }
  }
}

async function dropImage(name: string): Promise<void> {
  const url = inMemory.get(name);
  if (url) URL.revokeObjectURL(url);
  inMemory.delete(name);
  await remove(`${DIR}/${name}`, { baseDir: BaseDirectory.AppData }).catch(
    () => {},
  );
}

/** Longest side kept of each image: the largest it is drawn, at 2x, and for
 *  the picture zoomed in. */
const BOX = { picture: 720, cover: 2160 } as const;

/** Shrink a picked image, or null when it isn't one the app can draw. */
export const prepareImage = (kind: keyof typeof BOX, bytes: Uint8Array) =>
  shrinkImage(bytes, BOX[kind]);

/** The image with its longest side at most `box`, as a JPEG; null when it
 *  isn't one the app can draw. */
export async function shrinkImage(
  bytes: Uint8Array,
  box: number,
): Promise<PreparedImage | null> {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer]));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const size = thumbSize(img.naturalWidth, img.naturalHeight, box);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!size || !ctx) return null;
    canvas.width = size.width;
    canvas.height = size.height;
    // JPEG has no transparency; without this a cut-out turns black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const bytes = fromBase64(encodeCanvas(canvas, "image/jpeg", 0.86));
    return { blob: new Blob([bytes], { type: "image/jpeg" }), ext: "jpg" };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Save an image from `prepareImage`; returns its file name. A new name each
 *  time, so no cache can show the old picture. */
async function saveImage(
  kind: keyof typeof BOX,
  image: PreparedImage,
): Promise<string> {
  const name = `${kind}-${Date.now()}.${image.ext}`;
  const base = { baseDir: BaseDirectory.AppData };
  await mkdir(DIR, { ...base, recursive: true });
  const bytes = new Uint8Array(await image.blob.arrayBuffer());
  await writeFile(`${DIR}/${name}`, bytes, base);
  return name;
}

/** Test-only. */
export function resetProfileForTests(): void {
  loading = null;
  inMemory.clear();
  profile.reset();
}
