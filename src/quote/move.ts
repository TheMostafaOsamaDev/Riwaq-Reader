// Moving and zooming the picture behind the words: a drag, a pinch, the wheel.

import { type PointerEvent, useRef, type WheelEvent } from "react";
import { cropOf } from "./draw";
import { BASE_W, type Pic, type Placement, ZOOM } from "./types";

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/** `from` after the fingers went `dx`, `dy` (in units of the picture) and
 *  spread to `spread` times as far apart. */
export function moved(
  pic: { w: number; h: number },
  height: number,
  from: Placement,
  { dx = 0, dy = 0, spread = 1 },
): Placement {
  const zoom = clamp(from.zoom * spread, ZOOM.min, ZOOM.max);
  /** How far it can go each way from the middle. */
  const reach = (z: number) => {
    const c = cropOf(pic, BASE_W, height, { zoom: z });
    return {
      x: ((pic.w - c.w) * c.scale) / 2,
      y: ((pic.h - c.h) * c.scale) / 2,
    };
  };
  const [old, now] = [reach(from.zoom), reach(zoom)];
  const pan = (was: number, old: number, now: number, by: number) =>
    // Nothing sticks out on that side: it keeps its place for when some does.
    now < 0.5 ? was : clamp((was * old * (zoom / from.zoom) - by) / now, -1, 1);
  return {
    zoom,
    panX: pan(from.panX, old.x, now.x, dx),
    panY: pan(from.panY, old.y, now.y, dy),
  };
}

interface Finger {
  x: number;
  y: number;
}

/** Handlers for the preview. They do nothing without a picture. */
export function useMove(o: {
  pic: Pic | null;
  /** The picture's height, and how many pixels one unit of it takes. */
  height: number;
  fit: number;
  at: Placement;
  onMove: (to: Placement) => void;
}) {
  const fingers = useRef(new Map<number, Finger>());
  const from = useRef({ at: o.at, x: 0, y: 0, apart: 0 });

  const where = () => {
    const [a, b = a] = fingers.current.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      apart: Math.hypot(a.x - b.x, a.y - b.y),
    };
  };
  // Every finger that comes or goes starts it again from where it is.
  const begin = () => {
    if (fingers.current.size > 0) from.current = { at: o.at, ...where() };
  };
  const end = (e: PointerEvent) => {
    if (fingers.current.delete(e.pointerId)) begin();
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!o.pic || e.button !== 0 || fingers.current.size > 1) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    },
    onPointerMove: (e: PointerEvent) => {
      if (!o.pic || !fingers.current.has(e.pointerId)) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [was, now] = [from.current, where()];
      o.onMove(
        moved(o.pic, o.height, was.at, {
          dx: (now.x - was.x) / o.fit,
          dy: (now.y - was.y) / o.fit,
          spread: was.apart > 0 ? now.apart / was.apart : 1,
        }),
      );
    },
    onPointerUp: end,
    onPointerCancel: end,
    onWheel: (e: WheelEvent) => {
      if (!o.pic) return;
      const spread = Math.exp(-clamp(e.deltaY, -120, 120) * 0.0015);
      o.onMove(moved(o.pic, o.height, o.at, { spread }));
    },
  };
}
