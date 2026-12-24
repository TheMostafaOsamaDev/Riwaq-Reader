// Decides which seconds count as reading. Pure: it is told the time and what is
// going on, and reports what to add to the log (tracker.ts wires it up).

import type { TimeKind } from "./activity";

/** The book in front of the reader. */
export interface ReadingTarget {
  id: string;
  title: string;
  author: string;
  /** Where the reader is in it, 0..1; undefined while that isn't known (a PDF
   *  whose pages are still being counted). */
  progress?: () => number | undefined;
  /** The id read aloud knows it by, when that is a different one. */
  aloudId?: string;
}

export interface ClockInput {
  /** The open book, or null. */
  target: ReadingTarget | null;
  /** The app is on screen. */
  visible: boolean;
  /** What read aloud is speaking right now, or null. */
  listening: { id: string; title: string } | null;
  /** When the reader last touched, scrolled or typed. */
  lastInput: number;
}

export interface Credit {
  kind: TimeKind;
  seconds: number;
  target: ReadingTarget;
}

/** Reading stops counting this long after the last sign of a reader. Long
 *  enough for a slow, dense page; short enough that a book left open over
 *  lunch does not become an hour of reading. */
export const IDLE_MS = 5 * 60_000;
/** A longer gap between ticks means the device slept, and none of it counts.
 *  Listening is allowed more: a hidden page's timers are slowed to about one
 *  a minute while its audio plays on. */
const MAX_READ_GAP_MS = 30_000;
const MAX_LISTEN_GAP_MS = 120_000;

export class ReadingClock {
  private at: number | null = null;
  private was: ClockInput | null = null;

  /** Settle the time since the last call under what was going on then, and
   *  take `now` as the state from here on. Call it on a timer and at every
   *  change. */
  tick(now: number, next: ClockInput): Credit | null {
    const credit = this.settle(now);
    this.at = now;
    this.was = next;
    return credit;
  }

  private settle(now: number): Credit | null {
    const { at, was } = this;
    if (at === null || !was) return null;
    const elapsed = now - at;
    if (elapsed <= 0) return null;
    const { target, listening } = was;
    if (listening) {
      // Following along on the page is still one stretch of time, so it is
      // counted once, as listening.
      if (elapsed > MAX_LISTEN_GAP_MS) return null;
      const same =
        target && (target.aloudId ?? target.id) === listening.id
          ? target
          : { ...listening, author: "" };
      return { kind: "listen", seconds: elapsed / 1000, target: same };
    }
    if (!target || !was.visible || elapsed > MAX_READ_GAP_MS) return null;
    const until = Math.min(now, was.lastInput + IDLE_MS);
    if (until <= at) return null;
    return { kind: "read", seconds: (until - at) / 1000, target };
  }
}
