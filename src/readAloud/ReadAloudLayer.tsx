// Read aloud in the reader: the margin thread, the sentence highlight, the
// player (Player.tsx), and following the voice through the book.
//
// Drawn over the reader rather than inside BookBody, so a progress tick
// (four a second) re-renders this small layer and never the paragraphs. The
// thread is a generated stylesheet keyed on `data-p-index`, and the sentence
// highlight uses the CSS Custom Highlight API: neither touches the text's
// DOM, so selection, notes and highlights work as they always do.

import { readAloudPrefs } from "./prefs";
import { useEffect, useMemo, useRef, useState } from "react";
import { MOTION } from "../styles/motion";
import { type ReadAloudState, readAloud } from "./controller";
import { Player } from "./Player";
import type { Theme } from "../styles/tokens";

const SPOKEN_HIGHLIGHT = "riwaq-read-aloud";

interface Props {
  theme: Theme;
  /** The chapter the reader is showing. */
  currentChapter: number;
  /** Bring (chapter, paragraph) into view: changes chapter if needed. */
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

function useFollow(
  s: ReadAloudState,
  currentChapter: number,
  onFollow: (chapter: number, index: number) => void,
) {
  const last = useRef(0);
  useEffect(() => {
    if (!s.active || s.index < 0 || s.followNonce === last.current) return;
    last.current = s.followNonce;
    if (s.chapter !== currentChapter) {
      onFollow(s.chapter, s.index);
      return;
    }
    const el = document.querySelector<HTMLElement>(
      `[data-p-index="${s.index}"]`,
    );
    // "Follow the voice" off: the page stays where the reader left it.
    if (!el || !readAloudPrefs.state.follow) return;
    const r = el.getBoundingClientRect();
    const h = window.innerHeight;
    const w = window.innerWidth;
    // Already readable where it is: leave the page alone.
    const onScreen =
      r.left >= -2 && r.right <= w + 2 && r.top >= 60 && r.top < h * 0.7;
    if (!onScreen) onFollow(s.chapter, s.index);
  }, [s.followNonce]);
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
      `${sel(s.index)}::after { content: ""; position: absolute; inset-inline-start: calc(-1 * clamp(7px, 2vw, 16px)); top: 0.25em; width: 2px; border-radius: 2px; height: calc((100% - 0.5em) * var(--ra-progress, 0)); background: ${theme.ink}; transition: height 0.25s linear; }`,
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
  return (
    <>
      <style>{css}</style>
      <style>{`[data-p-index="${s.index}"] { --ra-progress: ${s.progress.toFixed(3)}; }`}</style>
    </>
  );
}
