// A book closes back into its own cover: part of the "Depth" transition.
// Opening is plain on purpose: a cover growing over the screen stood between
// the reader and the page.
//
// It lives on document.body, outside React: it has to outlast the views it
// carries the reader between.
//
// Covers are found by `data-cover`: a book's id, or an online novel's address.
// Every step also has a timer behind it, so a webview that holds or drops the
// animation still gets to the page.

import { EASE, isReducedMotion } from "../styles/motion";
import { Z } from "../styles/tokens";

const FLIGHT_MS = 340;
const LIFT_MS = 140;
/** How long a closing book waits for its shelf to be there. */
const SHELF_WAIT_MS = 300;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frame = () =>
  Promise.race([
    new Promise<void>((r) => requestAnimationFrame(() => r())),
    wait(50),
  ]);

/** The cover to use for `key`: on screen, and the largest when a book is there
 *  twice (the hero and its shelf). */
export function coverFor(key: string): HTMLElement | null {
  let best: HTMLElement | null = null;
  let widest = 0;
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
    if (r.width > widest) {
      best = el;
      widest = r.width;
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

/** Shrink a sheet of `paper` from the whole screen into `cover`. */
function fly(
  layer: HTMLElement,
  cover: HTMLElement,
  paper: string,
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
  const play = (el: HTMLElement, frames: Keyframe[], easing: string) =>
    el.animate(frames, {
      duration: FLIGHT_MS,
      easing,
      fill: "both",
    });
  const moves = [
    play(sheet, [{ transform: full }, { transform: "none" }], EASE.enter),
    play(art, [{ transform: mid }, { transform: "none" }], EASE.enter),
    // On its own clock: the curve above covers most of the way at once.
    play(art, [{ opacity: 0 }, { opacity: 1 }], "linear"),
  ];
  return Promise.race([
    Promise.all(moves.map((a) => a.finished)).then(
      () => {},
      () => {},
    ),
    wait(FLIGHT_MS + 80),
  ]);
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
    cover = coverFor(key);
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
  const done = fly(layer, cover, paper);
  veil.remove();
  await done;
  layer.remove();
}
