// Finger and mouse handling for an `<input type="range">`.
//
// Why not the browser's own: on touch, Chromium moves a range input to the
// finger the moment it lands, before anyone knows whether the finger is about
// to slide or to scroll. A straight vertical scroll that happened to start on
// the font-size slider took the text from 17 to 36. No touch-action setting
// prevents it, and cancelling the touchstart would cancel the scroll too.
//
// So the input takes no pointers at all (`pointer-events: none`; it keeps the
// keyboard and its accessibility role), and the element wrapped around it
// carries the gesture:
//
//  - A touch changes nothing until it has moved clearly sideways. Anything
//    else is left to the list, or the bottom sheet, under it.
//  - A touch drag is relative: the value moves by as much as the finger does,
//    from where it was, so it never jumps to the finger.
//  - A drag that turns out to be a scroll puts the value back.
//  - A mouse keeps the ordinary behaviour: press anywhere, drag any way.

import {
  type PointerEvent as ReactPointerEvent,
  useRef,
  useState,
} from "react";

/** Sideways travel before a touch may become a slide. Above the platform's
 *  8px touch slop: a thumb starting a scroll often rolls a little first. */
export const SLIDE_START_PX = 12;
/** A slide must be this many times more sideways than vertical. */
export const SLIDE_AXIS_RATIO = 2;
/** For this long after landing, a slide that turns vertical was a scroll. */
export const SECOND_THOUGHTS_MS = 300;

/** What a touch that has moved `dx, dy` is doing to a slider. */
export function slideIntent(
  dx: number,
  dy: number,
): "undecided" | "slide" | "scroll" {
  if (Math.hypot(dx, dy) < SLIDE_START_PX) return "undecided";
  return Math.abs(dx) > SLIDE_AXIS_RATIO * Math.abs(dy) ? "slide" : "scroll";
}

/** `value` held to the range and to its steps, which count from `min`. */
export function snapToStep(
  value: number,
  min: number,
  max: number,
  step: number,
): number {
  const held = Math.min(max, Math.max(min, value));
  const snapped = min + Math.round((held - min) / step) * step;
  // Adding 0.05 repeatedly leaves 1.2000000000000002; trim the noise.
  return Math.min(max, Number(snapped.toFixed(6)));
}

interface Slide {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  /** null until the touch is known to be a slide. */
  from: { x: number; value: number } | null;
  /** The value to put back if this turns out to be a scroll. */
  initial: number;
  last: number;
}

export interface SliderGestureOptions {
  min: number;
  max: number;
  step?: number;
  value: number;
  disabled?: boolean;
  /** Width of the thumb: its centre travels the track less this much. */
  thumb: number;
  /** Whether a still tap moves the value to the finger. Off by default: in a
   *  scrolling list, a tap on the track is more often a mistake. */
  tapToSet?: boolean;
  /** The value under the drag, each time it changes. */
  onSlide: (value: number) => void;
  /** The drag ended here. */
  onCommit?: (value: number) => void;
  /** The gesture was a scroll after all; `initial` is where it started. */
  onCancel: (initial: number) => void;
}

export function useSliderGesture(o: SliderGestureOptions) {
  const slide = useRef<Slide | null>(null);
  const [dragging, setDragging] = useState(false);
  const step = o.step ?? 1;

  type Ev = ReactPointerEvent<HTMLElement>;
  const rtl = (el: Element) => getComputedStyle(el).direction === "rtl";

  /** The value drawn at the pointer, for a press rather than a slide. */
  const valueAt = (e: Ev): number => {
    const r = e.currentTarget.getBoundingClientRect();
    const run = r.width - o.thumb;
    if (run <= 0) return o.value;
    const along = (e.clientX - r.left - o.thumb / 2) / run;
    const f = rtl(e.currentTarget) ? 1 - along : along;
    return snapToStep(o.min + f * (o.max - o.min), o.min, o.max, step);
  };

  const moveTo = (s: Slide, value: number) => {
    if (value === s.last) return;
    s.last = value;
    o.onSlide(value);
  };

  /** Follow a touch: as far from the starting value as the finger is from
   *  where the slide began. */
  const slideTo = (e: Ev, s: Slide, from: { x: number; value: number }) => {
    const run = e.currentTarget.getBoundingClientRect().width - o.thumb;
    if (run <= 0) return;
    const travel = (e.clientX - from.x) * (rtl(e.currentTarget) ? -1 : 1);
    const value = from.value + (travel / run) * (o.max - o.min);
    moveTo(s, snapToStep(value, o.min, o.max, step));
  };

  const finish = () => {
    slide.current = null;
    setDragging(false);
  };

  const giveUp = (s: Slide) => {
    finish();
    if (s.from) o.onCancel(s.initial);
  };

  const handlers = {
    onPointerDown: (e: Ev) => {
      if (o.disabled || slide.current || !e.isPrimary || e.button !== 0) return;
      const s: Slide = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        t0: e.timeStamp,
        from: null,
        initial: o.value,
        last: o.value,
      };
      slide.current = s;
      if (e.pointerType !== "mouse") return;
      // Follow the mouse outside the track, and give the input the focus the
      // press would have given it, so the arrow keys carry on from here.
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.querySelector("input")?.focus({ preventScroll: true });
      setDragging(true);
      s.from = { x: e.clientX, value: o.value };
      moveTo(s, valueAt(e));
    },
    onPointerMove: (e: Ev) => {
      const s = slide.current;
      if (!s || s.id !== e.pointerId) return;
      if (e.pointerType === "mouse") {
        moveTo(s, valueAt(e));
        return;
      }
      const dx = e.clientX - s.x0;
      const dy = e.clientY - s.y0;
      if (!s.from) {
        const intent = slideIntent(dx, dy);
        if (intent === "scroll") giveUp(s);
        if (intent !== "slide") return;
        // Measured from the edge of the undecided zone, so the travel spent
        // deciding is not a jump. Not from this event: a busy page delivers
        // moves in clumps, and the first may already be far along.
        s.from = {
          x: s.x0 + Math.sign(dx) * SLIDE_START_PX,
          value: s.initial,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      } else if (
        e.timeStamp - s.t0 < SECOND_THOUGHTS_MS &&
        Math.abs(dy) > Math.abs(dx)
      ) {
        giveUp(s);
        return;
      }
      slideTo(e, s, s.from);
    },
    onPointerUp: (e: Ev) => {
      const s = slide.current;
      if (!s || s.id !== e.pointerId) return;
      if (!s.from) {
        finish();
        if (!o.tapToSet) return;
        moveTo(s, valueAt(e));
      } else if (e.pointerType !== "mouse") {
        // The lift can be further along than the last move delivered.
        slideTo(e, s, s.from);
      }
      finish();
      o.onCommit?.(s.last);
    },
    // The browser took the touch for a scroll.
    onPointerCancel: (e: Ev) => {
      const s = slide.current;
      if (s && s.id === e.pointerId) giveUp(s);
    },
  };

  return {
    /** Spread on the element around the input. */
    track: {
      ...handlers,
      "data-slider-track": "",
      "data-dragging": dragging || undefined,
    },
  };
}
