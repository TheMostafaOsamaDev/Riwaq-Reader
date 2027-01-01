// The pictures the editor draws with, and drawing them.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  type BookPictures,
  loadBookPictures,
  loadFaces,
  picFromBytes,
  treated,
} from "./assets";
import { builtIn } from "./backgrounds";
import { drawQuote } from "./draw";
import { DEFAULT_PREFS, loadQuotePrefs, readBackground } from "./quotePrefs";
import { TONES } from "./tones";
import type { Pic, QuoteOptions, QuoteSource } from "./types";

/** Everything drawQuote needs, but the options. */
export interface Assets extends BookPictures {
  /** The background picked from the pictures. */
  image: Pic | null;
}

/** What is behind the words, blurred as asked. */
function behind(o: QuoteOptions, assets: Assets): Pic | null {
  if (o.ground === "tone") return null;
  if (o.ground === "image" && assets.image) {
    return treated(assets.image, o.blur, o.mono);
  }
  // The cover, also while the picture is being read.
  const blur = o.ground === "image" ? DEFAULT_PREFS.coverBlur : o.blur;
  return treated(assets.cover, blur, o.mono);
}

export function paint(
  canvas: HTMLCanvasElement,
  source: QuoteSource,
  options: QuoteOptions,
  assets: Assets,
  scale: number,
): void {
  const tone = options.tone === "book" ? assets.tone : TONES[options.tone];
  const { cover } = assets;
  const back = behind(options, assets);
  const pale = options.ground === "image" && Boolean(assets.image?.pale);
  drawQuote(canvas, { source, options, tone, cover, back, pale }, scale);
}

/** The background named `name`, ready to draw. */
function useBackground(name: string): Pic | null {
  const [pic, setPic] = useState<Pic | null>(null);
  useEffect(() => {
    let live = true;
    readBackground(name, "full")
      .then((bytes) => picFromBytes(bytes))
      .then((p) => live && setPic({ ...p, pale: builtIn(name)?.pale }))
      .catch((e) => console.warn("[quotes] could not read a background:", e));
    return () => {
      live = false;
    };
  }, [name]);
  return pic;
}

/** All of them, or null until the remembered choices, the faces and the book's
 *  cover are there. */
export function useAssets(
  source: QuoteSource,
  background: string,
): Assets | null {
  const [book, setBook] = useState<BookPictures | null>(null);
  const image = useBackground(background);
  useEffect(() => {
    let live = true;
    Promise.all([loadBookPictures(source), loadQuotePrefs(), loadFaces(source)])
      .then(([b]) => live && setBook(b))
      .catch((e) => console.error("[quotes] could not get ready:", e));
    return () => {
      live = false;
    };
  }, [source]);
  return useMemo(() => book && { ...book, image }, [book, image]);
}

/** Small pictures of the backgrounds, for their buttons: `images`, and
 *  `more` of them. */
export function useTiles(
  images: readonly string[],
  more: readonly string[] = [],
): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const made = useRef<Record<string, string>>({});
  const names = [...images, ...more];
  const key = names.join();
  useEffect(() => {
    let live = true;
    for (const name of names) {
      // The app's own are files of the page already.
      if (made.current[name] || builtIn(name)) continue;
      readBackground(name, "tile")
        .then((bytes) => {
          if (!live || made.current[name]) return;
          made.current[name] = URL.createObjectURL(
            new Blob([bytes.slice().buffer]),
          );
          setUrls({ ...made.current });
        })
        .catch((e) => console.warn("[quotes] could not read a tile:", e));
    }
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(
    () => () => {
      for (const url of Object.values(made.current)) URL.revokeObjectURL(url);
    },
    [],
  );
  return Object.fromEntries(
    names.flatMap((name) => {
      const url = builtIn(name)?.tile ?? urls[name];
      return url ? [[name, url]] : [];
    }),
  );
}
