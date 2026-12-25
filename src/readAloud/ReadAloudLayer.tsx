// Read aloud in the reader: the margin thread, the sentence highlight, the
// player (Player.tsx), and following the voice through the book.
//
// Drawn over the reader rather than inside BookBody, so a progress tick
// (four a second) re-renders this small layer and never the paragraphs. The
// thread is a generated stylesheet keyed on `data-p-index`, and the sentence
// highlight uses the CSS Custom Highlight API: neither touches the text's
// DOM, so selection, notes and highlights work as they always do.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { jumpScrollTop } from "../components/scrollJump";
import { GLASS_CLASS } from "../reader/chrome/glass";
import { MOTION, useReducedMotion } from "../styles/motion";
import {
  clearOfBars,
  followHeld,
  followScroll,
  pagedReader,
  spokenOffset,
  watchHandScroll,
} from "./follow";
import { readAloudPrefs } from "./prefs";
import { type ReadAloudState, readAloud } from "./controller";
import { Player } from "./Player";
import type { Theme } from "../styles/tokens";

const SPOKEN_HIGHLIGHT = "riwaq-read-aloud";

interface Props {
  theme: Theme;
  /** The chapter the reader is showing. */
  currentChapter: number;
  /** Go to the paragraph, in another chapter than the one on screen. */
  onFollow: (chapter: number, index: number) => void;
  /** Open the Read aloud settings page. */
  onManageVoices: () => void;
}

export function ReadAloudLayer({
  theme,
  currentChapter,
  onFollow,
  onManageVoices,
}: Props) {
  const s = readAloud.use();
  useFollow(s, currentChapter, onFollow);
  useSentenceHighlight(s, currentChapter);
  return (
    <>
      {s.active && s.chapter === currentChapter && (
        <Thread s={s} theme={theme} />
      )}
      <ReadAloudPlayer theme={theme} onManageVoices={onManageVoices} />
    </>
  );
}

/** The player while a session runs, and a moment longer. */
export function ReadAloudPlayer({
  theme,
  onManageVoices,
}: Pick<Props, "theme" | "onManageVoices">) {
  const s = readAloud.use();
  // After a stop the player stays a moment, showing where it was, so its bar
  // can slide away while the reader's own bar slides back.
  const last = useRef(s);
  if (s.active) last.current = s;
  const [lingering, setLingering] = useState(false);
  useEffect(() => {
    if (s.active) {
      setLingering(true);
      return;
    }
    const id = window.setTimeout(() => setLingering(false), MOTION.med + 40);
    return () => window.clearTimeout(id);
  }, [s.active]);
  if (!s.active && !lingering) return null;
  return (
    <Player
      s={s.active ? s : last.current}
      theme={theme}
      onManageVoices={onManageVoices}
      leaving={!s.active}
    />
  );
}

/** While a move of ours is still gliding, its line is not where it will be. */
const GLIDE_MS = 700;

function useFollow(
  s: ReadAloudState,
  currentChapter: number,
  onFollow: (chapter: number, index: number) => void,
) {
  const follow = readAloudPrefs.useSelect((p) => p.follow);
  const reduced = useReducedMotion();
  const last = useRef(0);
  const glideUntil = useRef(0);
  useEffect(() => (s.active ? watchHandScroll() : undefined), [s.active]);

  // The voice went on to another chapter: so does the reader.
  useEffect(() => {
    if (!s.active || s.index < 0 || s.followNonce === last.current) return;
    last.current = s.followNonce;
    if (s.chapter !== currentChapter) onFollow(s.chapter, s.index);
  }, [s.followNonce]);

  // Within it, keep the line being spoken in view: checked on every tick of
  // the voice, not once a paragraph, which on a phone can be longer than the
  // screen.
  useEffect(() => {
    if (!s.active || s.index < 0 || s.chapter !== currentChapter) return;
    const now = performance.now();
    if (!follow || followHeld(now) || now < glideUntil.current) return;
    const el = document.querySelector<HTMLElement>(
      `[data-p-index="${s.index}"]`,
    );
    if (!el) return;
    const length = el.textContent?.length ?? 0;
    const at = spokenOffset(s.sentence, s.progress, length, s.system);
    const line = lineAt(el, at);
    const scroller = scrollerOf(el);
    if (!scroller) {
      if (!pagedReader.current) return;
      pagedReader.current(line);
      glideUntil.current = now + GLIDE_MS;
      return;
    }
    const bars = Array.from(
      document.querySelectorAll(`.${GLASS_CLASS}`),
      (bar) => bar.getBoundingClientRect(),
    ).filter((r) => r.width > window.innerWidth / 2);
    const view = clearOfBars(scroller.getBoundingClientRect(), bars);
    // Clear of the status bar's strip when no bar of ours covers it.
    view.top = Math.max(view.top, 40);
    const by = followScroll(line, view);
    const max = scroller.scrollHeight - scroller.clientHeight;
    const top = Math.min(max, Math.max(0, scroller.scrollTop + by));
    if (Math.abs(top - scroller.scrollTop) < 2) return;
    glideUntil.current = now + GLIDE_MS;
    if (reduced || Math.abs(by) > 2 * scroller.clientHeight) {
      jumpScrollTop(scroller, top);
    } else {
      scroller.scrollTo({ top, behavior: "smooth" });
    }
  }, [s.followNonce, s.sentence, s.progress, currentChapter, follow]);
}

/** The box of the line holding character `at` of `el`. */
function lineAt(el: HTMLElement, at: number): DOMRect {
  // A few characters, as the first may be a space that takes no room.
  const range = rangeOf(el, at, at + 12) ?? rangeOf(el, at, at + 1);
  const rects = range ? Array.from(range.getClientRects()) : [];
  return rects.find((r) => r.height > 0) ?? el.getBoundingClientRect();
}

/** What scrolls `el`, or null in the paged layout, where nothing does. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight + 1) continue;
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

function useSentenceHighlight(s: ReadAloudState, currentChapter: number) {
  const { start, end } = s.sentence ?? { start: -1, end: -1 };
  const highlight = readAloudPrefs.useSelect((p) => p.highlight);
  const show =
    highlight && s.active && s.chapter === currentChapter && start >= 0;
  useEffect(() => {
    if (!show) {
      showSpoken(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(
      `[data-p-index="${s.index}"]`,
    );
    showSpoken(el ? rangeOf(el, start, end) : null);
  }, [show, s.index, start, end]);
  useEffect(() => () => showSpoken(null), []);
}

/** Mark `range` as the words being spoken, or nothing. A no-op on webviews
 *  without the CSS Custom Highlight API. */
function showSpoken(range: Range | null): void {
  const g = globalThis as unknown as {
    CSS?: { highlights?: Map<string, unknown> };
    Highlight?: new (...r: Range[]) => unknown;
  };
  const registry = g.CSS?.highlights;
  if (!registry) return;
  if (range && g.Highlight)
    registry.set(SPOKEN_HIGHLIGHT, new g.Highlight(range));
  else registry.delete(SPOKEN_HIGHLIGHT);
}

/** A DOM Range over characters [start, end) of `el`'s text, walking text
 *  nodes so it works across the <mark>s of the reader's own highlights. */
function rangeOf(el: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  let started = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.textContent?.length ?? 0;
    if (!started && start < offset + len) {
      range.setStart(n, start - offset);
      started = true;
    }
    if (started && end <= offset + len) {
      range.setEnd(n, end - offset);
      return range;
    }
    offset += len;
  }
  return started ? range : null;
}

/** The margin thread, as a stylesheet. Read paragraphs carry a quiet line,
 *  the spoken one a line that fills as the audio plays, and the ones being
 *  prepared ahead a pip: ● ready, ◌ preparing, ○ waiting. */
function Thread({ s, theme }: { s: ReadAloudState; theme: Theme }) {
  const css = useMemo(() => {
    const sel = (i: number) => `[data-p-index="${i}"]`;
    const rules: string[] = [
      `::highlight(${SPOKEN_HIGHLIGHT}) { background: color-mix(in srgb, ${theme.ink} 13%, transparent); }`,
      `${sel(s.index)} { position: relative; }`,
      `${sel(s.index)}::before { content: ""; position: absolute; inset-inline-start: calc(-1 * clamp(7px, 2vw, 16px)); top: 0.25em; bottom: 0.25em; width: 2px; border-radius: 2px; background: color-mix(in srgb, ${theme.ink} 14%, transparent); }`,
      `${sel(s.index)}::after { content: ""; position: absolute; inset-inline-start: calc(-1 * clamp(7px, 2vw, 16px)); top: 0.25em; bottom: 0.25em; width: 2px; border-radius: 2px; background: ${theme.ink}; transform: scaleY(var(--ra-progress, 0)); transform-origin: top; transition: transform 0.25s linear; }`,
    ];
    for (const [k, v] of Object.entries(s.ahead)) {
      const i = Number(k);
      if (i === s.index) continue;
      const pip =
        v === "ready"
          ? "●"
          : v === "preparing"
            ? "◌"
            : v === "failed"
              ? "×"
              : "○";
      rules.push(
        `${sel(i)} { position: relative; }`,
        `${sel(i)}::before { content: "${pip}"; position: absolute; inset-inline-start: calc(-1 * clamp(9px, 2.6vw, 20px)); top: 0.1em; font-size: 9px; line-height: 1.6; color: color-mix(in srgb, ${theme.ink} ${v === "ready" ? 55 : 35}%, transparent);${v === "preparing" ? " animation: riwaq-ra-spin 1.2s linear infinite;" : ""} }`,
      );
    }
    rules.push(
      "@keyframes riwaq-ra-spin { to { transform: rotate(360deg); } }",
    );
    return rules.join("\n");
  }, [s.index, s.ahead, theme.ink]);
  // Four times a second, so on the paragraph alone: a new stylesheet each
  // time had the browser restyle the whole chapter.
  useLayoutEffect(() => {
    document
      .querySelector<HTMLElement>(`[data-p-index="${s.index}"]`)
      ?.style.setProperty("--ra-progress", s.progress.toFixed(3));
  }, [s.index, s.progress]);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(
      `[data-p-index="${s.index}"]`,
    );
    return () => void el?.style.removeProperty("--ra-progress");
  }, [s.index]);
  return <style>{css}</style>;
}
