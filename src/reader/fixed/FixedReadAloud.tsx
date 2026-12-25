// Read aloud over a PDF or DOCX page: the player, the spoken sentence marked
// on the page, and the page following the voice. The reflowable readers have
// ReadAloudLayer for this; it finds paragraphs by `data-p-index`, which a
// fixed page doesn't have, so here the page source finds them instead.

import { type RefObject, useEffect, useRef, useState } from "react";
import {
  type ReadAloudPages,
  type ReadAloudState,
  readAloud,
} from "../../readAloud/controller";
import { readAloudPrefs } from "../../readAloud/prefs";
import { followHeld, watchHandScroll } from "../../readAloud/follow";
import { ReadAloudPlayer } from "../../readAloud/ReadAloudLayer";
import type { FixedBook } from "../../store/library";
import { type Theme, withAlpha } from "../../styles/tokens";
import type { FixedPageSource } from "./FixedPageSource";
import type { FixedPageViewerHandle } from "./FixedPageViewer";
import { normalizeRect } from "./highlightAnchors";
import { mergeRects } from "./pdfHighlight";

/** The open book, as the read aloud controller takes it. */
export function readAloudPages(
  book: FixedBook,
  source: FixedPageSource,
  titleOf: (page: number) => string,
  closed: () => boolean,
): ReadAloudPages {
  const chapters = new Set<number>();
  for (const e of source.outline)
    if (e.level === 0 && e.dest.fmt === "page") chapters.add(e.dest.page);
  return {
    id: book.id,
    title: book.title,
    lang: book.kind === "docx" ? (book.dir === "rtl" ? "ar" : "en") : undefined,
    pageCount: source.pageCount,
    titleOf,
    paragraphs: async (page) => (await source.speechParagraphs?.(page)) ?? [],
    // Without a table of contents, a page is the only stop there is.
    startsChapter: (page) => chapters.size === 0 || chapters.has(page),
    pageOf: source.speechPage,
    owner: source,
    closed,
  };
}

/** Where listening starts: the first paragraph on screen. */
export async function firstPlaceOnScreen(
  source: FixedPageSource,
  viewer: FixedPageViewerHandle | null,
  fallbackPage: number,
): Promise<{ page: number; index: number }> {
  for (const page of viewer?.pagesOnScreen() ?? []) {
    const host = viewer?.pageHost(page);
    if (!host) continue;
    const list = (await source.speechParagraphs?.(page)) ?? [];
    for (const p of list) {
      const range = source.speechRange?.(page, p.index, 0, p.text.length, host);
      // Not drawn yet: from the top of the page.
      if (!range) return { page, index: 0 };
      if (viewer?.isBelowTop(range)) return { page, index: p.index };
    }
  }
  return { page: fallbackPage, index: 0 };
}

const RETRY_MS = 150;
const MAX_TRIES = 40;

export function FixedReadAloud({
  theme,
  ink,
  bookId,
  source,
  viewerRef,
  onManageVoices,
}: {
  theme: Theme;
  /** The colour of the page's own text: its wash marks the sentence. */
  ink: string;
  bookId: string;
  source: FixedPageSource | null;
  viewerRef: RefObject<FixedPageViewerHandle | null>;
  onManageVoices: () => void;
}) {
  const s = readAloud.use();
  const here = s.active && s.unit === "page" && s.bookId === bookId;
  useFollowVoice(s, here, source, viewerRef);
  useSpokenSentence(s, here, source, viewerRef, ink);
  return <ReadAloudPlayer theme={theme} onManageVoices={onManageVoices} />;
}

function useFollowVoice(
  s: ReadAloudState,
  here: boolean,
  source: FixedPageSource | null,
  viewerRef: RefObject<FixedPageViewerHandle | null>,
) {
  useEffect(() => {
    // "Follow the voice" off: the page stays where the reader left it.
    if (!here || !source || s.index < 0 || !readAloudPrefs.state.follow) return;
    const { chapter: page, index } = s;
    let timer = 0;
    let tries = 0;
    let asked = Number.NEGATIVE_INFINITY;
    // The page may have to be turned to, and then drawn, before the
    // paragraph is there to bring into view.
    const attempt = () => {
      const viewer = viewerRef.current;
      const host = viewer?.pageHost(page);
      if (viewer && host) {
        const range = source.speechRange?.(page, index, 0, 60, host);
        if (range) {
          viewer.reveal(range);
          return;
        }
      } else if (
        viewer &&
        // Asked for in the middle of a turn, a page is queued on top of it,
        // and the reader would end up past the voice.
        !viewer.isTurning() &&
        performance.now() - asked > 700
      ) {
        asked = performance.now();
        viewer.goToPage(page);
      }
      if (++tries < MAX_TRIES) timer = window.setTimeout(attempt, RETRY_MS);
    };
    attempt();
    return () => window.clearTimeout(timer);
    // One move per paragraph, not per progress tick.
  }, [here, s.followNonce, source]);

  // A long paragraph runs on below the screen: keep up sentence by sentence.
  useEffect(() => (here ? watchHandScroll() : undefined), [here]);
  const { start, end } = s.sentence ?? { start: -1, end: -1 };
  useEffect(() => {
    if (!here || !source || start <= 0 || followHeld()) return;
    if (!readAloudPrefs.state.follow) return;
    const viewer = viewerRef.current;
    const host = viewer?.pageHost(s.chapter);
    if (!viewer || !host || viewer.isTurning()) return;
    const range = source.speechRange?.(s.chapter, s.index, start, end, host);
    if (range) viewer.reveal(range);
  }, [here, source, s.chapter, s.index, start, end]);
}

/** Wash the spoken words on the page they are on. Drawn into the page itself,
 *  in shares of its size, so it zooms, turns and inverts with the page. The
 *  reflowable readers use the CSS Custom Highlight API instead, but WebKit
 *  paints none of those on text that can't be selected, which here is every
 *  page in paged flow and all of them on a phone. */
function drawSpoken(range: Range, page: Element, ink: string): HTMLElement {
  const box = page.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-spoken", "");
  layer.style.cssText = "position:absolute; inset:0; pointer-events:none;";
  const rects = Array.from(range.getClientRects(), (r) =>
    normalizeRect(
      { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height },
      box.width,
      box.height,
    ),
  );
  for (const r of mergeRects(rects)) {
    const el = document.createElement("div");
    el.style.cssText =
      `position:absolute; left:${r.x * 100}%; top:${r.y * 100}%; ` +
      `width:${r.w * 100}%; height:${r.h * 100}%; border-radius:2px; ` +
      `background:${withAlpha(ink, 0.16)};`;
    layer.append(el);
  }
  page.append(layer);
  return layer;
}

function useSpokenSentence(
  s: ReadAloudState,
  here: boolean,
  source: FixedPageSource | null,
  viewerRef: RefObject<FixedPageViewerHandle | null>,
  ink: string,
) {
  const wanted = readAloudPrefs.useSelect((p) => p.highlight);
  const shown = useRef<{ key: string; range: Range; el: HTMLElement } | null>(
    null,
  );
  const { start, end } = s.sentence ?? { start: -1, end: -1 };
  const show = here && wanted && start >= 0 && !!source;
  // A page drawn again (a zoom, another theme, a new highlight) replaces the
  // text the mark was on, and says nothing about it: look, and put it back.
  const [check, setCheck] = useState(0);
  useEffect(() => {
    if (!show) return;
    const id = window.setInterval(() => setCheck((n) => n + 1), 300);
    return () => window.clearInterval(id);
  }, [show]);
  useEffect(() => {
    const key = `${s.chapter}:${s.index}:${start}:${end}:${ink}`;
    const cur = shown.current;
    if (
      show &&
      cur?.key === key &&
      cur.el.isConnected &&
      cur.range.startContainer.isConnected
    )
      return;
    cur?.el.remove();
    shown.current = null;
    if (!show) return;
    const host = viewerRef.current?.pageHost(s.chapter);
    const page = host?.firstElementChild;
    if (!host || !page) return;
    const range = source?.speechRange?.(s.chapter, s.index, start, end, host);
    if (range) shown.current = { key, range, el: drawSpoken(range, page, ink) };
  }, [show, s.chapter, s.index, start, end, check, source, viewerRef, ink]);
  useEffect(() => () => shown.current?.el.remove(), []);
}
