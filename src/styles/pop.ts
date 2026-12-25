// How everything that opens over a page arrives and leaves: it pops up
// from its own centre, wherever the press was, and shrinks a little as it
// goes. Bottom sheets have their own slide (components/sheet), because a
// finger drags them.
//
// The caller only mounts and unmounts. A closing dialog is gone from React at
// once, so nothing in it can be pressed twice or run late; what fades out is
// its element, put back on the page with no life in it. That is why a dialog
// needs no "leaving" state, and why closing one halfway through opening
// carries on from where it was.

import { type RefObject, useLayoutEffect } from "react";
import { EASE, isReducedMotion } from "./motion";

/** dialog: a full-window backdrop around a card; the backdrop fades and the
 *  card moves. menu: one small box that does both. */
export type PopKind = "dialog" | "menu";

/** Short, and most of the move is in the first half: it is there when the eye
 *  arrives. Leaving is quicker still. */
const MS = {
  dialog: { fadeIn: 90, moveIn: 200, fadeOut: 110, moveOut: 130 },
  menu: { fadeIn: 70, moveIn: 130, fadeOut: 80, moveOut: 90 },
} as const;

/** Its size as it starts to open, and as it finishes closing. */
const FROM = "scale(0.86)";
const TO = "scale(0.92)";

/** What moves. In a dialog that is its first child, or the child marked
 *  `data-pop-card`. */
function mover(el: HTMLElement, kind: PopKind): HTMLElement | null {
  if (kind === "menu") return el;
  return (
    el.querySelector<HTMLElement>(":scope > [data-pop-card]") ??
    (el.firstElementChild as HTMLElement | null)
  );
}

const canMove = (el: HTMLElement) =>
  typeof el.animate === "function" && !isReducedMotion();

function enter(el: HTMLElement, kind: PopKind): Animation[] {
  const s = MS[kind];
  // No fill: if a webview drops the animation, what is left is the dialog.
  const running = [
    el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: s.fadeIn,
      easing: "ease-out",
    }),
  ];
  const card = mover(el, kind);
  if (card)
    running.push(
      card.animate([{ transform: FROM }, { transform: "none" }], {
        duration: s.moveIn,
        easing: EASE.settle,
      }),
    );
  return running;
}

/** Called while `el` is still on the page and about to be removed: remember
 *  how it looks, and once it is gone put it back to fade out. */
function leave(el: HTMLElement, kind: PopKind, running: Animation[]) {
  const s = MS[kind];
  const card = mover(el, kind);
  const { opacity, position } = getComputedStyle(el);
  const transform = card ? getComputedStyle(card).transform : "none";
  const parent = el.parentElement;
  // Taking an element off the page forgets where its lists were scrolled to.
  const scrolled = [el, ...el.querySelectorAll<HTMLElement>("*")]
    .filter((e) => e.scrollTop > 0)
    .map((e) => ({ e, top: e.scrollTop }));

  // After this commit, before the next paint.
  queueMicrotask(() => {
    // Still there: StrictMode re-running effects, or a flyout that is leaving
    // inside its menu.
    if (el.isConnected) return;
    // Back where it was, so it keeps its place, layer and direction. When that
    // went too (the row that opened it), only a box placed on the window can
    // still be drawn right.
    const home = parent?.isConnected
      ? parent
      : position === "fixed"
        ? document.body
        : null;
    if (!home) return;
    for (const a of running) a.cancel();
    el.inert = true;
    el.setAttribute("aria-hidden", "true");
    el.style.pointerEvents = "none";
    home.append(el);
    for (const { e, top } of scrolled) e.scrollTop = top;

    const done = () => el.remove();
    const play = (on: HTMLElement, frames: Keyframe[], duration: number) =>
      on.animate(frames, { duration, easing: EASE.leave, fill: "forwards" });
    play(el, [{ opacity }, { opacity: 0 }], s.fadeOut).onfinish = done;
    if (card) play(card, [{ transform }, { transform: TO }], s.moveOut);
    // A hidden window can hold animations back; the element must still go.
    setTimeout(done, s.fadeOut + 100);
  });
}

/** Give the element in `ref` the pop for as long as the calling
 *  component is mounted. Call it from a component that exists only while the
 *  dialog or menu is open. */
export function usePop(
  ref: RefObject<HTMLElement | null>,
  kind: PopKind,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !canMove(el)) return;
    const running = enter(el, kind);
    return () => leave(el, kind, running);
  }, [ref, kind]);
}
