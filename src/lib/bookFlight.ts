// A book opens out of its own cover, and closes back into it: the "Depth"
// transition from docs/mockups/transitions.
//
// The cover turns to paper as it grows, and the page is swapped in underneath
// once the paper covers the screen, so neither the loading of the book nor
// the reader's first layout is ever seen. It lives on document.body, outside
// React: it has to outlast the views it carries the reader between.
//
// Covers are found by `data-cover`: a book's id, or an online novel's address.
// Every step also has a timer behind it, so a webview that holds or drops the
// animation still gets to the page.

import { EASE, isReducedMotion } from "../styles/motion";
import { Z } from "../styles/tokens";

export const FLIGHT_MS = 340;
const LIFT_MS = 140;
/** How long a closing book waits for its shelf to be there. */
const SHELF_WAIT_MS = 300;
/** A tap this old did not ask for this book. */
const TAP_MS = 1500;

export interface Flight {
  /** The paper covers the whole screen: swap the page underneath now. */
  landed: Promise<void>;
  /** The page is ready: let it through. */
  lift: () => void;
}

interface Point {
  x: number;
  y: number;
}

let tap: (Point & { at: number }) | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element)) return;
      // The element's middle, not the pointer's place: a key press clicks too.
      const r = e.target.getBoundingClientRect();
      tap = {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        at: performance.now(),
      };
    },
    true,
  );
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frame = () =>
  Promise.race([
    new Promise<void>((r) => requestAnimationFrame(() => r())),
    wait(50),
  ]);

/** The cover to use for `key`: on screen, and the nearest to the tap when a
 *  book is there twice (the hero and its shelf); without one, the largest. */
export function coverFor(key: string, near: Point | null): HTMLElement | null {
  let best: HTMLElement | null = null;
  let score = Number.POSITIVE_INFINITY;
  for (const el of document.querySelectorAll<HTMLElement>("[data-cover]")) {
    if (el.dataset.cover !== key || el.closest("[aria-hidden=true]")) continue;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const seen =
      r.width > 0 &&
      x > 0 &&
      y > 0 &&
      x < window.innerWidth &&
      y < window.innerHeight;
    if (!seen) continue;
    const s = near ? Math.hypot(x - near.x, y - near.y) : -r.width;
    if (s < score) {
      best = el;
      score = s;
    }
  }
  return best;
}

function layerOn(): HTMLDivElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  // Just under the loading ring, which shows on the paper if a book is slow.
  el.style.cssText = `position:fixed;inset:0;z-index:${Z.floating - 1};overflow:hidden`;
  document.body.append(el);
  return el;
}

function fadeAway(layer: HTMLElement): void {
  layer.style.pointerEvents = "none";
  layer.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: LIFT_MS,
    easing: "ease-in",
    fill: "forwards",
  });
  setTimeout(() => layer.remove(), LIFT_MS + 20);
}

/** Grow `cover` into the whole screen inside `layer`, or shrink it back. */
function fly(
  layer: HTMLElement,
  cover: HTMLElement,
  paper: string,
  closing: boolean,
): Promise<void> {
  const r = cover.getBoundingClientRect();
  const W = window.innerWidth;
  const H = window.innerHeight;
  const at = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;transform-origin:0 0;will-change:transform`;
  const sheet = document.createElement("div");
  sheet.style.cssText = `${at};background:${paper};border-radius:6px`;
  const art = cover.cloneNode(true) as HTMLElement;
  art.removeAttribute("data-cover");
  art.style.cssText += `;${at};aspect-ratio:auto`;
  for (const img of art.querySelectorAll("img")) {
    img.loading = "eager";
    img.decoding = "sync";
  }
  layer.append(sheet, art);

  // Transform and opacity alone, so it stays smooth while the book is being
  // read in. The corners therefore keep their radius, and the paper ends a
  // touch larger than the screen, just past them.
  const past = 2;
  const sx = W / (r.width - 2 * past);
  const sy = H / (r.height - 2 * past);
  const full = `translate(${-r.left - past * sx}px,${-r.top - past * sy}px) scale(${sx},${sy})`;
  // The picture keeps its shape and stays inside the paper all the way.
  const k = Math.min(W / r.width, H / r.height);
  const mid = `translate(${(W - r.width * k) / 2 - r.left}px,${(H - r.height * k) / 2 - r.top}px) scale(${k})`;
  // Closing plays the same path from the far end, but eases like any other
  // move: `direction: "reverse"` would run the curve backwards too, and the
  // paper would sit still and then snap shut.
  const play = (el: HTMLElement, frames: Keyframe[], easing: string) =>
    el.animate(closing ? [...frames].reverse() : frames, {
      duration: FLIGHT_MS,
      easing,
      fill: "both",
    });
  const moves = [
    play(sheet, [{ transform: "none" }, { transform: full }], EASE.enter),
    play(art, [{ transform: "none" }, { transform: mid }], EASE.enter),
    // On its own clock: the curve above covers most of the way at once, and
    // the picture would be gone before the paper had grown.
    play(art, [{ opacity: 1 }, { opacity: 0 }], "linear"),
  ];
  return Promise.race([
    Promise.all(moves.map((a) => a.finished)).then(
      () => {},
      () => {},
    ),
    wait(FLIGHT_MS + 80),
  ]);
}

/** Open a book out of the cover just tapped. Null when there is none to open
 *  from (a notification, a menu far from the shelf, Reduce motion): the caller
 *  then opens the plain way. */
export function flyOpen(key: string, paper: string): Flight | null {
  if (isReducedMotion() || !tap || performance.now() - tap.at > TAP_MS) {
    return null;
  }
  const cover = coverFor(key, tap);
  if (!cover) return null;
  const layer = layerOn();
  let lifted = false;
  return {
    landed: fly(layer, cover, paper, false),
    lift: () => {
      if (lifted) return;
      lifted = true;
      fadeAway(layer);
    },
  };
}

/** Close a book back into its cover, once the page it lies on is there. Call
 *  it in the same commit that leaves the reader. */
export async function flyClose(key: string, paper: string): Promise<void> {
  if (isReducedMotion()) return;
  const layer = layerOn();
  layer.style.pointerEvents = "none";
  const veil = document.createElement("div");
  veil.style.cssText = `position:absolute;inset:0;background:${paper}`;
  layer.append(veil);
  veil.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 90,
    easing: "ease-out",
  });
  const start = performance.now();
  let cover: HTMLElement | null = null;
  // Not before the veil is solid; then as soon as the cover and its picture
  // are there. A shelf without this book on screen is not waited for.
  for (;;) {
    await frame();
    const t = performance.now() - start;
    if (t < 90) continue;
    cover = coverFor(key, null);
    const img = cover?.querySelector("img");
    if (cover && (!img || img.complete)) break;
    if (t > SHELF_WAIT_MS) break;
    if (!cover && t > 160 && document.querySelector("[data-cover]")) break;
  }
  if (!cover) {
    fadeAway(layer);
    return;
  }
  // The views' own cross-fade has done its part behind the veil: end it, or
  // the reader's last text shows through around the shrinking paper.
  for (const a of document.getAnimations()) {
    if (/^riwaq-view-/.test((a as CSSAnimation).animationName ?? "")) {
      a.finish();
    }
  }
  const done = fly(layer, cover, paper, true);
  veil.remove();
  await done;
  layer.remove();
}
