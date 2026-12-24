// Feeds the reading clock: which book is open, whether anyone is there, and
// what read aloud is doing. A reader says what it shows with useReadingTarget;
// App starts the tracker once.

import { useEffect, useRef } from "react";
import { deferPastPageLoad } from "../lib/deferPastPageLoad";
import {
  isPreparing,
  type ReadAloudState,
  readAloud,
} from "../readAloud/controller";
import { flushActivity, loadActivity, recordTime } from "./activityStore";
import { loadProfile, profile } from "./profileStore";
import { ReadingClock, type ReadingTarget } from "./readingClock";

const TICK_MS = 5_000;
const FLUSH_EVERY_TICKS = 12;
const INPUTS = [
  "pointerdown",
  "pointermove",
  "touchmove",
  "wheel",
  "keydown",
  "scroll",
] as const;

// The open readers, last one on top: the stream reader sits over the library,
// and during a cross-fade two can be mounted at once.
const targets: { current: ReadingTarget }[] = [];
let settle: () => void = () => {};

/** This book is on screen, for as long as the caller is mounted. */
export function useReadingTarget(target: ReadingTarget | null): void {
  const box = useRef(target);
  box.current = target;
  const id = target?.id;
  useEffect(() => {
    if (id === undefined || !box.current) return;
    const last = box.current;
    // Its own slot, holding the latest progress through the ref.
    const slot = {
      get current() {
        return box.current?.id === id ? box.current : last;
      },
    };
    settle();
    targets.push(slot);
    settle();
    return () => {
      settle();
      targets.splice(targets.indexOf(slot), 1);
      settle();
      void flushActivity();
    };
  }, [id]);
}

/** A voice is being heard. Waiting for one to be made, or for the first
 *  paragraph (index -1), is not listening. */
const isHeard = (s: ReadAloudState) =>
  s.active && s.playing && s.index >= 0 && !isPreparing(s);

/** Start keeping time. Returns the stop. */
export function startReadingTracker(): () => void {
  const clock = new ReadingClock();
  let lastInput = Date.now();
  let timer: number | undefined;
  let ticks = 0;

  const tick = () => {
    const s = readAloud.state;
    const target = targets[targets.length - 1]?.current ?? null;
    const listening =
      isHeard(s) && s.bookId ? { id: s.bookId, title: s.bookTitle } : null;
    const credit = clock.tick(Date.now(), {
      target,
      visible: document.visibilityState === "visible",
      listening,
      lastInput,
    });
    if (credit && profile.state.data.track) recordTime(credit);
    // No timer runs while there is nothing to time.
    const busy = target !== null || listening !== null;
    if (busy && timer === undefined) {
      timer = window.setInterval(() => {
        tick();
        ticks += 1;
        if (ticks % FLUSH_EVERY_TICKS === 0) void flushActivity();
      }, TICK_MS);
    } else if (!busy && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };

  const onInput = () => {
    lastInput = Date.now();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") lastInput = Date.now();
    tick();
    // Android may end the app any time after it is hidden.
    if (document.visibilityState === "hidden") void flushActivity();
  };
  const onLeave = () => {
    tick();
    void flushActivity();
  };
  let heard = false;
  const offAloud = readAloud.subscribe((s) => {
    const now = isHeard(s);
    if (now === heard) return;
    heard = now;
    lastInput = Date.now();
    tick();
  });

  settle = () => {
    // Opening or closing a book is a sign of life.
    lastInput = Date.now();
    tick();
  };
  for (const e of INPUTS) {
    window.addEventListener(e, onInput, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onLeave);
  deferPastPageLoad(() => {
    void loadProfile();
    void loadActivity();
  });
  tick();

  return () => {
    onLeave();
    settle = () => {};
    window.clearInterval(timer);
    offAloud();
    for (const e of INPUTS) {
      window.removeEventListener(e, onInput, { capture: true });
    }
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onLeave);
  };
}
