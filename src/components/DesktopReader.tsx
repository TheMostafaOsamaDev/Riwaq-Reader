import type { Bookmark } from "../reader/bookmarks";
import { Ribbon } from "../reader/chrome/Ribbon";
import { useChapterBookmarks } from "../reader/useBookmarks";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "./Icon";
import { SideSheet } from "./SideSheet";
import {
  CHROME_INSET_BOTTOM,
  CHROME_INSET_TOP,
  FocusHint,
  useFocusChrome,
} from "../reader/chrome/focusChrome";
import { readingInsets } from "../reader/chrome/focusInsets";
import { FocusRail } from "../reader/chrome/FocusRail";
import { useProgressRails } from "../reader/chrome/useProgressRails";
import {
  INSET_VAR_BOTTOM,
  INSET_VAR_TOP,
  useInsetGlide,
} from "../reader/chrome/useInsetGlide";
import { READER_BAR_HEIGHT, ReaderTopBar } from "../reader/chrome/ReaderTopBar";
import {
  ReaderProgressBar,
  type ReaderProgressBarProps,
} from "../reader/chrome/ReaderProgressBar";
import { DesktopReaderBar } from "../reader/chrome/DesktopReaderBar";
import { useMinutesLeft } from "../hooks/useMinutesLeft";
import { ReaderIconButton } from "../reader/chrome/ReaderIconButton";
import { BookBody, readingGutter } from "./BookBody";
import {
  firstVisibleParagraph,
  readAloud,
  startReadAloud,
  warmReadAloud,
  stopReadAloud,
} from "../readAloud/controller";
import { readerChrome } from "../readAloud/chrome";
import { ChapterEndCard, ChapterStartLink } from "./ChapterEnd";
import { PaginatedView, type PaginatedAPI } from "./PaginatedView";
import { placeScrollTop, landingAppliesTo } from "./readerProgress";
import { ReaderDiagnostics } from "./ReaderDiagnostics";
import { jumpScrollTop } from "./scrollJump";
import { ReaderLogMarker } from "./ReaderLogMarker";
import {
  log as logEvent,
  logSessionStart,
  snapshotReader,
} from "../lib/devLog";
import { isVerbose } from "../lib/diagnostics/recorder";
import { finishStuckAnimations } from "../lib/finishStuckAnimations";

/** See the probe's render site below. Read once, so a reload is the switch. */
const READER_PROBE = (() => {
  try {
    return localStorage.getItem("riwaq:dev:probe") === "1";
  } catch {
    return false;
  }
})();
import { noteUnsaved } from "./PassagePanel";
import { SelectionPopover } from "./SelectionPopover";
import { HighlightActionPopover } from "./HighlightActionPopover";
import type { EpubBook } from "../epub/types";
import type { BookState, Highlight } from "../store/library";
import type { HighlightColor } from "../styles/tokens";
import {
  rectForMark,
  liveSelectionBox,
  rectForSegments,
  resolveSelectionAnchor,
  type SelectionAnchor,
} from "../lib/selectionAnchor";
import { copySelection } from "../lib/clipboard";
import {
  FONT_STACKS,
  isRtlLanguage,
  readingSurfaces,
  resolveBookTextColor,
  titleFontFor,
  type Theme,
  type ThemeKey,
  readingStack,
  onPanel,
  themeScope,
  Z_LOCAL,
} from "../styles/tokens";
import type { ReaderThemeSelection } from "../styles/readerThemes";
import { useMediaQuery } from "../hooks/useMediaQuery";
import {
  DOCK_QUERY,
  DOCK_WIDTH,
  shouldDockContents,
} from "../reader/chrome/dockContents";
import { sidePanelEdge, sidePanelFrame } from "../reader/chrome/panelFrame";
import { PanelShell } from "../panels/PanelShell";
import { useI18n } from "../i18n/useI18n";
import { formatNum } from "../i18n";
import { useReducedMotion } from "../styles/motion";
import { HighlightsPanel } from "../panels/HighlightsPanel";
import { ProgressOverlay } from "../panels/ProgressOverlay";
import { SettingsPanel } from "../panels/SettingsPanel";
import { TOCPanel } from "../panels/TOCPanel";
import type { Tap } from "../reader/chrome/focusGesture";
import { pagedTouchTurn } from "../reader/pagedTouch";
import type {
  ActivePanel,
  OnParagraphChange,
  PositionReport,
  TocVolume,
  Tweaks,
} from "../types/reader";
import { isTextEntry } from "../lib/isTextEntry";
import { attachSmoothWheel } from "../reader/scroll/smoothWheel";
import { chapterReadFraction } from "../reader/scroll/usePositionReporter";
import { holdPosition } from "../reader/scroll/holdPosition";
import { useReadingProgress } from "../reader/useReadingProgress";
import { quoteFromBook, quoteHighlight } from "../quote/quoteStore";
import { noteHolder } from "../reader/highlightGroups";

interface Props {
  theme: Theme;
  themeKey: ThemeKey;
  t: Tweaks;
  setTweak: <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void;
  book: EpubBook;
  state: BookState;
  currentChapter: number;
  /** Paragraph to scroll to when the chapter mounts. Read once per chapter
      change; live scroll position is owned by the reader itself. */
  resumeParagraph: number;
  /** 0..1 sub-paragraph scroll offset to resume at (scroll mode). Optional;
      defaults to 0 (paragraph top) for callers that don't track it yet. */
  resumeOffset?: number;
  /** Bumped by App when a targeted scroll (e.g., highlight jump) should
   *  re-fire the chapter-mount scroll effect even if `currentChapter`
   *  didn't change. */
  jumpNonce: number;
  onChapterChange: (order: number) => void;
  onParagraphChange: OnParagraphChange;
  onCreateHighlight: (input: {
    chapter: number;
    paragraphIndex: number;
    charStart: number;
    charEnd: number;
    text: string;
    color: HighlightColor;
    note?: string;
    groupId?: string;
  }) => void;
  onDeleteHighlight: (id: string) => void;
  onUpdateHighlightNote: (id: string, note: string) => void;
  onUpdateHighlightColor: (id: string, color: HighlightColor) => void;
  /** To a highlight's place, or a bookmark's. */
  onJumpToHighlight: (
    place: Pick<Highlight, "chapter" | "paragraphIndex">,
  ) => void;
  /** Keep this list as the book's bookmarks. Omitted, the reader offers none. */
  onBookmarksChange?: (next: Bookmark[]) => void;
  /** Volume ranges for the Contents panel, when the book's origin knows them
   *  (source novels). Omit for local EPUBs — Contents stays ungrouped. */
  tocVolumes?: TocVolume[];
  /** Whether the NEXT chapter is already on the device, shown on the
   *  end-of-chapter card because it predicts whether the turn will wait.
   *  Omit when unknown — the card then says nothing rather than guessing. */
  nextChapterAvailability?: "device" | "online";
  activePanel: ActivePanel;
  setActivePanel: (next: ActivePanel) => void;
  /** Navigate to the top-level Settings page (from the quick-panel link). */
  onOpenFullSettings?: () => void;
  /** DOCX only — the reading-mode toggle, forwarded to the shared settings
   *  panel. Absent for PDF and EPUB, which have no second mode. */
  docxMode?: "pages" | "flow";
  onDocxModeChange?: (mode: "pages" | "flow") => void;
  /** This book's reader theme (per book, independent of the app appearance)
   *  and its setter — forwarded to the in-reader settings panel's picker. */
  readerThemeSel?: ReaderThemeSelection;
  onReaderThemeChange?: (sel: ReaderThemeSelection) => void;
  onBack: () => void;
}

export function DesktopReader({
  theme,
  themeKey,
  t,
  setTweak,
  readerThemeSel,
  onReaderThemeChange,
  book,
  state,
  currentChapter,
  resumeParagraph,
  resumeOffset = 0,
  jumpNonce,
  onChapterChange,
  onParagraphChange,
  onCreateHighlight,
  onDeleteHighlight,
  onUpdateHighlightNote,
  onUpdateHighlightColor,
  onJumpToHighlight,
  onBookmarksChange,
  tocVolumes,
  nextChapterAvailability,
  activePanel,
  setActivePanel,
  onOpenFullSettings,
  docxMode,
  onDocxModeChange,
  onBack,
}: Props) {
  // Load the reading voice now, so listen starts without the model's load.
  useEffect(() => {
    void warmReadAloud(book);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);
  const { tr, dir, locale } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const mode = t.readingMode;
  const isPaginated = mode !== "scroll";
  const paginatedColumns: 1 | 2 = mode === "paginated-2" ? 2 : 1;
  // Content direction — derived from the BOOK's own language, independent of
  // the UI locale above. Feeds BookBody/PaginatedView's own `dir` attribute
  // (set on their own elements, so it never inherits from the chrome below).
  const rtl = isRtlLanguage(book.language);

  // Reading colours: the page and its surround come from the theme; the
  // book's words (and its chapter titles) take the text colour picked for
  // this theme, which BookBody gets as `textInk`. The chrome stays on `theme`.
  const surfaces = readingSurfaces(theme);
  // The side panels sit one surface above the page.
  const panelTheme = onPanel(theme);
  const contentTheme: Theme = theme;
  const textInk = resolveBookTextColor(theme, themeKey, t.textColor);

  // Contents docks beside the reading column instead of covering it, so you
  // can see where you are in the book and keep reading at the same time. The
  // rule (which panel, and how wide the window has to be) lives in
  // reader/chrome/dockContents.ts because the fixed-page reader applies the
  // identical one — the last attempt at docking only did it here, so opening
  // Contents meant one thing on an EPUB and another on a PDF.
  //
  // Docking narrows the reading column, so the book does re-wrap once on open
  // and once on close. That is unavoidable: the panel takes real width and
  // the gutter has nowhere near 340px of slack to give back. What keeps it
  // from throwing the reader's place away is PaginatedView, which re-anchors
  // on the paragraph they were reading whenever its width changes.
  const roomToDock = useMediaQuery(DOCK_QUERY);
  const tocDocked = shouldDockContents(activePanel, roomToDock);

  // ── Focus mode ────────────────────────────────────────────────────────────
  // Shared with the fixed-page reader — see reader/chrome/focusChrome.tsx.
  const reduced = useReducedMotion();
  // Wheel scrolling is the browser's. The reader used to take it over —
  // cancelling the event and re-animating scrollTop towards a line-aligned
  // target — to come to rest on a whole line. Measured in WebKit, that cost
  // double the input latency and ~21 extra frames of drift after the wheel
  // stopped, moved the same distance, and rested 11.6px from the nearest real
  // line against 4.1px for doing nothing: it aimed at a grid computed from
  // scrollTop 0, and paragraph margins (1.1em) are not a multiple of the line
  // box (1.6em), so real lines walk off that grid almost immediately. Line
  // resting is worth having, but it has to snap to MEASURED line tops
  // (Range.getClientRects) and land at once rather than drift there.
  const panelOpen = activePanel !== null;
  const focus = useFocusChrome({
    active: t.focusMode,
    setActive: (next) => setTweak("focusMode", next),
    panelOpen,
    closePanels: () => setActivePanel(null),
    theme,
    reducedMotion: reduced,
    panel: sidePanelFrame(activePanel, roomToDock),
  });
  // The top bar frosts itself (ReaderTopBar); the bottom one is
  // DesktopReaderBar, which frosts whichever style needs a surface.

  // Room the reading surface keeps at each edge. Out of focus mode that is a
  // bar plus the margin the text has always had under it — 60px at the head,
  // 30px at the foot — with the text scrolling on UNDER the bar, which is
  // what the frost samples. In focus mode there is no bar to clear, so the
  // insets come down to a plain margin and the page gets the rest; see
  // reader/chrome/focusInsets.ts for why that band was worth reclaiming.
  const insets = readingInsets(focus.floating, {
    top: CHROME_INSET_TOP + 60,
    bottom: CHROME_INSET_BOTTOM + 30,
  });
  // Scroll mode animates the change and holds the reading line still through
  // it. In the paginated modes this ref is empty — the scrolling surface is
  // the one element that isn't rendered — so the hook no-ops there of its own
  // accord; see the note on it for why that is the right answer and not just
  // a convenient one.
  useInsetGlide({
    scrollRef,
    top: insets.top,
    bottom: insets.bottom,
    reducedMotion: reduced,
  });

  // The live paragraph for the current chapter — updated by both the
  // scroll listener and PaginatedView. Used so that switching reading
  // modes mid-chapter lands the user on the same paragraph they were
  // reading, not on the chapter's resume hint (which only updates on
  // chapter switch / highlight jump).
  const livePara = useRef(resumeParagraph);
  // Sub-paragraph scroll offset (0..1) to resume at, kept in sync with
  // livePara — re-seeded from resumeOffset on the same chapter/jump changes.
  const liveOffset = useRef(resumeOffset);
  // The within-chapter progress: the header's bar, and focus mode's rail at
  // the top of the window while the header is away. See useProgressRails.
  const { progressFillRef, focusFillRef, lastFractionRef, paintProgress } =
    useProgressRails();
  const lastChapterRef = useRef(currentChapter);
  const lastJumpNonceRef = useRef(jumpNonce);
  if (lastChapterRef.current !== currentChapter) {
    lastChapterRef.current = currentChapter;
    livePara.current = resumeParagraph;
    liveOffset.current = resumeOffset;
  }
  if (lastJumpNonceRef.current !== jumpNonce) {
    // A targeted jump (e.g., from the highlights panel) within the same
    // chapter — adopt resumeParagraph so the chapter-mount effect lands
    // on the new target instead of where the user was last reading.
    lastJumpNonceRef.current = jumpNonce;
    livePara.current = resumeParagraph;
    liveOffset.current = resumeOffset;
  }

  // The chapter we stepped BACKWARD into, or null. The chapter-mount effect
  // picks it up and opens that chapter at its start, overriding the saved
  // position it would otherwise resume to.
  //
  // It holds the chapter INDEX rather than a bare boolean because the request
  // has to outlive the render that made it (a streamed chapter mounts empty
  // and the effect cannot position anything until its paragraphs arrive) while
  // still being void if the reader goes somewhere else in the meantime. See
  // landingAppliesTo.
  const landAtStartRef = useRef<number | null>(null);

  const handleParagraphChange = useCallback(
    (idx: number, offset?: number, report?: PositionReport) => {
      livePara.current = idx;
      if (offset !== undefined) liveOffset.current = offset;
      onParagraphChange(idx, offset, report);
    },
    [onParagraphChange],
  );
  // Same ref trick for the scroll listener — keeps the listener stable
  // while still calling the freshest handler.
  const onParagraphChangeRef = useRef(handleParagraphChange);
  onParagraphChangeRef.current = handleParagraphChange;
  const chapter = book.chapters[currentChapter] ?? book.chapters[0];
  const bookmarks = useChapterBookmarks({
    bookmarks: state.bookmarks,
    onChange: onBookmarksChange,
    chapters: book.chapters,
    current: currentChapter,
    paragraphHere: () => firstVisibleParagraph(CHROME_INSET_TOP),
  });
  const readAloudOn = readAloud.useSelect((r) => r.active);
  // While read aloud runs its player stands in for the bottom bar, and
  // follows it in and out of focus mode (readAloud/chrome.ts).
  const bottomBarAway = !focus.showBottom;
  useEffect(() => {
    readerChrome.set({ barsHidden: bottomBarAway });
  }, [bottomBarAway]);
  useEffect(() => () => readerChrome.set({ barsHidden: false }), []);
  const chapterCount = book.chapters.length;

  const toggle = (panel: ActivePanel) =>
    setActivePanel(activePanel === panel ? null : panel);

  /** Back to this chapter's own opening. Only reachable from the end card,
   *  which renders in scroll mode only — paginated mode has no scroll position
   *  to return to. */
  const toTopOfChapter = () => {
    scrollRef.current?.scrollTo({
      top: 0,
      behavior: reduced ? "auto" : "smooth",
    });
  };
  const prevChapter = () => {
    if (currentChapter > 0) onChapterChange(currentChapter - 1);
  };
  /**
   * Back a chapter, landing at its START.
   *
   * The link that calls this NAMES the chapter it leads to, so clicking it
   * reads as "take me to that chapter" — and a chapter begins at its opening
   * block, not fourteen screens past its own title.
   *
   * It has to be an explicit request rather than a plain chapter change: the
   * resume effect below would otherwise restore the saved position, which for
   * an already-read chapter is its end.
   */
  const prevChapterAtStart = () => {
    if (currentChapter <= 0) return;
    landAtStartRef.current = currentChapter - 1;
    prevChapter();
  };
  const nextChapter = () => {
    if (currentChapter < chapterCount - 1) onChapterChange(currentChapter + 1);
  };

  // Scroll to the live paragraph whenever the chapter changes or the
  // mode flips back to scroll — only active in scroll mode. Paginated
  // mode owns its own resume logic via PaginatedView's `initialParagraph`
  // prop. Using `livePara` (not `resumeRef`) means a paginated→scroll
  // switch lands on the same paragraph the user was just reading, not on
  // the chapter's original entry point.
  // useLayoutEffect, not useEffect: this runs BEFORE the browser paints the
  // new chapter, so the chapter's first paint happens at the position the
  // reader should be at. Under useEffect the browser painted the chapter at
  // the top first and the scroll landed after, and WKWebView would not paint
  // the region that jump revealed — leaving a chapter that was present,
  // laid out, selectable and completely invisible until the reader scrolled.
  // Positioning before the first paint means there is no second position to
  // repaint into. jumpScrollTop's nudge stays as a safety net for the case
  // where the content's height changes after this pass.
  useLayoutEffect(() => {
    if (mode !== "scroll") return;
    const el = scrollRef.current;
    if (!el) return;
    // Streamed (source) chapters load their body async; the paragraphs aren't
    // in the DOM on this effect's first run. Bail until they exist — the
    // chapter content-id dep re-runs this once they mount. Returning here also
    // preserves landAtStartRef (we don't consume it on an empty pass).
    if (el.querySelectorAll("[data-p-index]").length === 0) return;
    logEvent("position:run", {
      chapter: currentChapter,
      chapterId: chapter.id,
      reactItems: chapter.paragraphs?.length ?? 0,
      domParas: el.querySelectorAll("[data-p-index]").length,
      scrollTopBefore: Math.round(el.scrollTop),
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      livePara: livePara.current,
      liveOffset: liveOffset.current,
      landAtStartPending: landAtStartRef.current,
    });
    if (landingAppliesTo(landAtStartRef.current, currentChapter)) {
      // Stepped back a chapter: open it at its beginning, heading and all —
      // NOT at the saved position, which on a chapter already read is
      // wherever the reader left off. Going back is a request to re-read it,
      // so it has to override resume rather than fall through to it.
      landAtStartRef.current = null;
      jumpScrollTop(el, 0);
      logEvent("position:landAtStart", {
        scrollTopAfter: Math.round(el.scrollTop),
      });
      livePara.current = 0;
      // Persist so resume after a restart matches what the user sees.
      onParagraphChangeRef.current(0, 0);
      return;
    }
    // When resuming at the very first paragraph, snap to scrollTop=0 so
    // the chapter heading (Chapter N of M + title) BookBody renders above
    // paragraph 0 stays visible. Using paragraph 0's offsetTop scrolls the
    // heading off-screen and looks like the title is clipped on load.
    if (livePara.current === 0 && liveOffset.current <= 0.001) {
      jumpScrollTop(el, 0);
      logEvent("position:top", { scrollTopAfter: Math.round(el.scrollTop) });
      return;
    }
    const target = el.querySelector<HTMLElement>(
      `[data-p-index="${livePara.current}"]`,
    );
    if (!target) {
      jumpScrollTop(el, 0);
      logEvent("position:noTarget", {
        scrollTopAfter: Math.round(el.scrollTop),
      });
      return;
    }
    // Captured now: livePara follows every report, and a report taken while
    // the page is still settling is exactly the slid position to undo.
    const paragraph = livePara.current;
    const offset = liveOffset.current;
    const place = () => {
      const at = el.querySelector<HTMLElement>(`[data-p-index="${paragraph}"]`);
      if (at) jumpScrollTop(el, placeScrollTop(el, at, offset));
    };
    place();
    logEvent("position:restore", {
      targetOffsetTop: target.offsetTop,
      scrollTopAfter: Math.round(el.scrollTop),
    });
    // And keep it there while the page settles: the reading font arrives
    // after this and the text grows under the scrollTop. See holdPosition.
    return holdPosition(el, place);
    // book.chapters[currentChapter]?.id changes when a streamed chapter's
    // content is spliced in (its `#0` → `#<n>` id bump), re-running this so
    // resume fires once the paragraphs are actually in the DOM.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentChapter,
    book.id,
    mode,
    jumpNonce,
    book.chapters[currentChapter]?.id,
  ]);

  // Reports where the reader is to App (scroll mode; the paginated modes
  // report paragraphs through PaginatedView), and holds the book progress the
  // footer, the status line and the Progress panel show.
  const progress = useReadingProgress({
    scrollRef,
    scrolling: mode === "scroll",
    currentChapter,
    chapterCount,
    onParagraphChange: handleParagraphChange,
  });
  // Stable, so PaginatedView's progress effect only re-fires on page changes.
  const { reportChapterRead } = progress;
  const onPaginatedProgress = useCallback(
    (f: number) => {
      paintProgress(f);
      reportChapterRead(f);
    },
    [paintProgress, reportChapterRead],
  );

  // Live within-chapter progress for the header bar. Separate from the 250ms
  // paragraph listener (too coarse for a smooth bar) and written imperatively
  // so scrolling never re-renders React.
  useEffect(() => {
    if (mode !== "scroll") return;
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const paint = () => {
      raf = 0;
      paintProgress(chapterReadFraction(el));
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(paint);
    };
    paint(); // initial fill for this chapter
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [mode, currentChapter, book.id, paintProgress]);

  // A mouse wheel glides instead of jumping a few lines per notch; a
  // trackpad is left to the browser. See reader/scroll/smoothWheel.ts.
  useEffect(() => {
    if (mode !== "scroll") return;
    const el = scrollRef.current;
    if (!el) return;
    return attachSmoothWheel(el);
  }, [mode]);

  // Imperative handle on the paginated view so the keyboard handler and
  // the bottom-bar arrow buttons can flip pages without rebuilding the
  // PaginatedView's internal page state on every render.
  const paginatedApiRef = useRef<PaginatedAPI | null>(null);
  const onPaginatedApi = useCallback((api: PaginatedAPI) => {
    paginatedApiRef.current = api;
  }, []);

  // Ref on the paginated wrapper so the wheel listener can preventDefault
  // (must be non-passive) without touching the scroll container.
  const paginatedWrapRef = useRef<HTMLDivElement>(null);

  // Wheel-to-flip-page in paginated modes. A short cooldown prevents a
  // single trackpad gesture from skipping multiple pages in one swipe.
  // At a chapter boundary (first/last page) it falls through to chapter
  // navigation so the user can keep scrolling through the book.
  useEffect(() => {
    if (!isPaginated) return;
    const el = paginatedWrapRef.current;
    if (!el) return;
    let cooldown = false;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4) return; // ignore minor trackpad noise
      e.preventDefault();
      if (cooldown) return;
      cooldown = true;
      window.setTimeout(() => {
        cooldown = false;
      }, 380);
      const api = paginatedApiRef.current;
      if (e.deltaY > 0) {
        // Forward — next page, or next chapter at the last page.
        if (!api?.nextPage()) {
          if (currentChapter < chapterCount - 1)
            onChapterChange(currentChapter + 1);
        }
      } else {
        // Backward — prev page, or prev chapter at the first page.
        if (!api?.prevPage()) {
          if (currentChapter > 0) onChapterChange(currentChapter - 1);
        }
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaginated, currentChapter, chapterCount, onChapterChange]);

  // Touch page turns in paginated modes: tap the outer edge of the page or
  // swipe sideways (pagedTouch.ts). This reader is what an Android tablet gets
  // in landscape, where the wheel and arrow keys above don't exist. Touch and
  // pen only — a mouse has those, and a mouse press at the margin is where a
  // text selection starts. At a chapter boundary it moves on to the next or
  // previous chapter, the same as the arrow keys.
  //
  // The turn goes through a ref so the listeners are bound once per mode: this
  // component re-renders while a finger is down (progress, the live paragraph)
  // and re-binding then would drop the gesture's press.
  const touchTurnRef = useRef<(turn: -1 | 1) => void>(() => {});
  touchTurnRef.current = (turn) => {
    const api = paginatedApiRef.current;
    if (turn > 0) {
      if (!api || !api.nextPage()) nextChapter();
    } else if (!api || !api.prevPage()) prevChapter();
  };
  useEffect(() => {
    if (!isPaginated) return;
    const el = paginatedWrapRef.current;
    if (!el) return;
    let down: (Tap & { id: number }) | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || e.pointerId !== d.id) return;
      // Lifting a finger after picking out text was a selection, not a turn.
      if (!(window.getSelection()?.isCollapsed ?? true)) return;
      const r = el.getBoundingClientRect();
      const up = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      const turn = pagedTouchTurn(d, up, r.left, r.width, rtl);
      if (turn !== 0) touchTurnRef.current(turn);
    };
    const onCancel = () => {
      down = null;
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
    };
  }, [isPaginated, rtl]);

  // Scrolling at a chapter edge does NOT turn the chapter. The card at the
  // chapter's end and the link at its top are the ways through, alongside the
  // arrow keys.
  //
  // This reverses the "or keep scrolling past it" half of the original brief,
  // and it is a decision rather than an omission. Three scroll-based rules were
  // tried in the app and each failed the same way:
  //
  //   1. A velocity threshold, 1.6-4.6 notches scaled by wheel speed. Safe,
  //      but every deliberate turn cost a push — which is what made the old
  //      behaviour feel inefficient in the first place.
  //   2. One turn per gesture, silence-based. A turn lands the reader ON an
  //      edge (the last pixel going back, the first going forward), so their
  //      next scroll reversed it. Measured: four turns in ten seconds,
  //      alternating, never more than 359px into a chapter.
  //   3. Disarming the direction that would undo the arrival until the reader
  //      moved off that edge. Better, and still wrong: the guard cleared on
  //      any movement, so landing at 7753, nudging up 157px to read, and
  //      nudging back down turned the chapter anyway.
  //
  // The shared cause is that a wheel at an edge cannot distinguish "reading
  // near the end" from "take me onward" — the intent is not in the gesture. It
  // is in the card. Restoring scroll-to-turn means reviving
  // reader/scroll/turnGate.ts, which is still in the tree with its tests.

  // A chapter change from anywhere else — TOC, the scrubber, the keyboard —
  // is not the reader pushing at an edge, so drop any in-flight arming
  // instead of leaving a stale pill on screen or half-armed state behind.
  // The pill always goes; the engine's own state survives its own turns.
  // Opens the log with everything needed to read it cold: which book, how long,
  // which layout, and how big the window is. Runs once per mount, and the log
  // file is truncated at that point, so the file always describes this run.
  useEffect(() => {
    // Either gate opens this one, and that is not sloppiness — it is the
    // write/truncate coupling.
    //
    // `isVerbose()` because Vite replaces DEV with false in a release build,
    // so a DEV-only guard here would silently produce nothing on the device
    // the Settings toggle is meant to instrument. And `import.meta.env.DEV`
    // because logSessionStart is the ONLY caller of devLog's
    // truncateForSession, while log() writes the $APPDATA/debug file on DEV
    // alone — so gating this more narrowly than that write leaves the file
    // appended to across runs and never emptied, with every `t` restarting
    // at 0. See devLog.ts and lib/devLogGates.test.ts, which pins it.
    if (!import.meta.env.DEV && !isVerbose()) return;
    logSessionStart({
      book: {
        id: book.id,
        title: book.title,
        chapters: chapterCount,
        lang: book.language,
      },
      startChapter: currentChapter,
      readingMode: mode,
      theme: themeKey,
      focusMode: t.focusMode,
      contentWidth: t.contentWidth,
      fontSize: t.fontSize,
    });
    const onResize = () =>
      logEvent("window:resize", {
        w: window.innerWidth,
        h: window.innerHeight,
      });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // The docked Contents panel reflows the reading column, and both blank-page
  // reports so far had it open — so its state belongs in the log.
  useEffect(() => {
    if (!isVerbose()) return;
    logEvent("panel", { activePanel, tocDocked, focusMode: t.focusMode });
    if (mode === "scroll") {
      // Sample after the reflow has had a frame to happen.
      const id = window.setTimeout(
        () => snapshotReader(scrollRef.current, "panel-change"),
        250,
      );
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePanel, tocDocked, t.focusMode, mode]);

  // Insurance against the class of bug that produced blank chapters: WKWebView
  // holds an animation's first keyframe while the document is hidden, so
  // anything that mounted occluded can come back invisible. The entry
  // animation that caused it is gone; this lands anything else that was queued
  // while hidden, the moment the reader looks at the window again.
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) return;
      const landed = finishStuckAnimations(scrollRef.current);
      if (landed > 0) logEvent("animations:finished", { count: landed });
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  // A chapter turn is the moment the bug happens, so the pane is sampled as
  // the frames after it go by: the positioning decision is logged above, and
  // these say whether what landed stayed correct once layout, streamed content
  // and animations had all settled.
  useEffect(() => {
    if (!isVerbose() || mode !== "scroll") return;
    const el = () => scrollRef.current;
    snapshotReader(el(), "turn+0ms", { chapter: currentChapter });
    const timers = [120, 400, 1200, 2500].map((ms) =>
      window.setTimeout(
        () => snapshotReader(el(), `turn+${ms}ms`, { chapter: currentChapter }),
        ms,
      ),
    );
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChapter, book.id, mode, book.chapters[currentChapter]?.id]);

  useEffect(() => {
    logEvent("chapter:external", { chapter: currentChapter });
    // A TOC jump or scrub is an explicit destination, so any outstanding
    // landing request is void — otherwise it would still be waiting if the
    // reader ever came back to that chapter by another route.
    landAtStartRef.current = null;
  }, [currentChapter, book.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      // A chorded arrow is never a page turn: Alt+arrows are app back/forward
      // (navInput.ts stops those before they get here), ⌘/Ctrl+arrows are
      // system shortcuts.
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      // In RTL, "forward in the book" is the LEFT arrow — the same arrow
      // that visually points the way pages flip in a RTL-bound book.
      const forward = rtl ? e.key === "ArrowLeft" : e.key === "ArrowRight";
      if (isPaginated) {
        // Paginated: arrows flip pages. At a chapter boundary, fall
        // through to chapter navigation so the user can keep pressing
        // the arrow to keep moving through the book.
        const api = paginatedApiRef.current;
        if (forward) {
          if (!api || !api.nextPage()) nextChapter();
        } else {
          if (!api || !api.prevPage()) prevChapter();
        }
      } else {
        if (forward) nextChapter();
        else prevChapter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The bar's position, landmarks and seeks, on the scale every progress
  // readout shares (reader/bookProgress.ts).
  const { chapterAt, ticks, fraction: barFraction } = progress;

  // "8 min left" for the Status line style, in scroll mode — the paginated
  // modes have no scroll position inside the chapter to count from.
  const minLeft = useMinutesLeft({
    scrollRef,
    chapter,
    enabled: t.readerBar === "status" && mode === "scroll",
    layoutKey: mode,
  });

  // The chapter slider, shared by the classic bar and the slider-first one.
  const progressProps: ReaderProgressBarProps = {
    theme,
    rtl: dir === "rtl",
    fraction: barFraction,
    formatPct: (f) => `${formatNum(Math.round(f * 100), locale)}%`,
    formatLabel: (f) =>
      tr("reader.chapterDash", {
        n: formatNum(chapterAt(f) + 1, locale),
        title: book.chapters[chapterAt(f)]?.title ?? "",
      }),
    ticks,
    prevLabel: tr("reader.prevChapter"),
    nextLabel: tr("reader.nextChapter"),
    onPrev: prevChapter,
    onNext: nextChapter,
    prevDisabled: currentChapter === 0,
    nextDisabled: currentChapter >= chapterCount - 1,
    // No `onScrub`: a chapter change is a load, and firing one per
    // pointermove made the reader thrash through every chapter the pointer
    // crossed. The handle previews; release commits the one jump.
    onSeek: (f) => {
      const next = chapterAt(f);
      if (next !== currentChapter) onChapterChange(next);
    },
    ariaLabel: tr("reader.chapterProgress"),
    valueMin: 1,
    valueMax: Math.max(1, chapterCount),
    valueNow: currentChapter + 1,
    valueText: chapter.title,
    reducedMotion: reduced,
    labelWidth: 200,
    padding: "6px 80px 14px",
  };

  // Two mutually-exclusive popovers:
  //   - selAnchor: shown when the user just finished selecting text
  //   - activeHl: shown when the user clicked an existing highlight
  // Showing one always clears the other.
  const [selAnchor, setSelAnchor] = useState<SelectionAnchor | null>(null);
  const [activeHl, setActiveHl] = useState<{
    highlight: Highlight;
    rect: DOMRect;
  } | null>(null);

  // Resolve the selection only when the user *stops* selecting (pointerup),
  // not while they're still dragging. Pointerups inside our popover are
  // ignored — those are interactions with the toolbar itself.
  useEffect(() => {
    const onPointerUp = (e: PointerEvent) => {
      const path = (e.composedPath?.() ?? []) as EventTarget[];
      const inPopover = path.some(
        (node) =>
          node instanceof HTMLElement && node.dataset.popover === "highlight",
      );
      if (inPopover || noteUnsaved()) return;
      // Defer one tick so the browser has finalized the selection.
      window.setTimeout(() => {
        const next = resolveSelectionAnchor();
        // Symmetric on purpose: this tick runs after the browser has
        // settled the selection, which makes it the only honest moment
        // to say whether a create-toolbar belongs on screen.
        //
        // Setting but never clearing here is what used to leave the
        // toolbar floating over text the reader had just deselected.
        // Clicking inside an existing selection keeps that selection
        // alive all the way through mousedown, mouseup AND click — the
        // browser holds it so text drag-and-drop stays possible — so
        // the click handler below sees a live selection, takes its
        // not-collapsed early return, and dismisses nothing. By the
        // time this tick runs the selection is gone, and dropping that
        // knowledge on the floor left the toolbar with nothing to
        // point at.
        setSelAnchor(next);
        if (next) setActiveHl(null);
      }, 0);
    };
    document.addEventListener("pointerup", onPointerUp);
    return () => document.removeEventListener("pointerup", onPointerUp);
  }, []);

  // All popover dismissal flows through clicks: outside a popover and
  // outside a mark → dismiss both. We deliberately don't use
  // selectionchange — typing in the popover's note editor moves the
  // textarea's caret, which would trigger spurious dismissals.
  const highlightById = (id: string) =>
    state.highlights.find((h) => h.id === id);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // composedPath snapshots the ancestor chain at dispatch time. By
      // the time this bubble-phase handler runs, React may have already
      // unmounted the clicked element (e.g. clicking the popover's
      // pencil swaps in a textarea), so target.closest() would walk a
      // detached node and miss the popover ancestor. Path-based check
      // works regardless of post-dispatch DOM mutations.
      const path = (e.composedPath?.() ?? []) as EventTarget[];
      const inPopover = path.some(
        (node) =>
          node instanceof HTMLElement && node.dataset.popover === "highlight",
      );
      if (inPopover || noteUnsaved()) return;

      // Tail of a drag-select that landed on a mark/text — let the
      // pointerup handler set the create popover; don't dismiss here.
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;

      const markNode = path.find(
        (node): node is HTMLElement =>
          node instanceof HTMLElement && node.dataset.hId !== undefined,
      );
      if (markNode && markNode.dataset.hId) {
        const h = highlightById(markNode.dataset.hId);
        if (h) {
          setActiveHl({ highlight: h, rect: markNode.getBoundingClientRect() });
          setSelAnchor(null);
          return;
        }
      }
      // Click outside any highlight or popover — dismiss everything.
      setActiveHl(null);
      setSelAnchor(null);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
    // Re-bind when the highlights list changes so the closure sees the
    // fresh array (new IDs need to resolve).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.highlights]);

  const dismissSelection = () => {
    setSelAnchor(null);
    window.getSelection()?.removeAllRanges();
  };
  const quoteHl = (h: Highlight) => quoteHighlight(book, h, state.highlights);
  /** The part of the open highlight that its note is kept on. */
  const noted = activeHl && noteHolder(activeHl.highlight, state.highlights);
  const createFromSelection = (color: HighlightColor, note?: string) => {
    if (!selAnchor) return;
    // Multi-paragraph selections become N highlights that share one
    // groupId so they delete together. Single-paragraph selections
    // need no groupId. The note (if any) attaches only to the first
    // segment so it isn't duplicated.
    const trimmedNote = note?.trim() || undefined;
    const groupId =
      selAnchor.segments.length > 1 ? crypto.randomUUID() : undefined;
    selAnchor.segments.forEach((seg, i) => {
      onCreateHighlight({
        chapter: currentChapter,
        paragraphIndex: seg.paragraphIndex,
        charStart: seg.charStart,
        charEnd: seg.charEnd,
        text: seg.text,
        color,
        note: i === 0 ? trimmedNote : undefined,
        groupId,
      });
    });
    dismissSelection();
  };

  return (
    <div
      // Reader CHROME follows the UI language (toolbars, panels, bottom
      // progress bar all mirror under Arabic). Book CONTENT direction is
      // independent — BookBody/PaginatedView set their own `dir` from the
      // book's language on their own elements below, which overrides this
      // cascade for their subtree regardless of what `dir` resolves to here.
      dir={dir}
      // Pointer proximity summons a hidden bar; leaving the window retires both.
      {...focus.rootHandlers}
      style={{
        width: "100%",
        height: "100%",
        background: theme.bg,
        ...themeScope(theme),
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        // Anchors the chrome bars, which float over the content region in
        // both modes rather than sitting above it in the flow.
        position: "relative",
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {/* The bar floats over the page in BOTH modes, so the paragraph blurs
          through it as it scrolls past — the phone reader's behaviour. Focus
          mode adds the clip window that lets it slide away; out of focus mode
          it is simply pinned. The reading column pads itself clear of the
          space either way (CHROME_INSET_TOP). */}
      <div
        data-focus-edge="top"
        style={
          focus.floating ? focus.clip("top", focus.showTop) : focus.pin("top")
        }
      >
        <div
          style={focus.floating ? focus.slide("top", focus.showTop) : undefined}
        >
          <ReaderTopBar
            theme={focus.barTheme}
            onBack={onBack}
            backLabel={tr("reader.backToLibrary")}
            title={chapter.title}
            subtitle={tr("reader.chapterOfTotal", {
              n: currentChapter + 1,
              total: chapterCount,
            })}
            // Arabic / mixed titles render in Readex Pro (via the sans stack) so
            // interleaved digits/Latin share the family; no synthetic italic.
            titleStyle={{ fontFamily: titleFontFor(chapter.title) }}
            progressFillRef={progressFillRef}
            fillRtl={rtl}
            navButtons={
              <>
                <ReaderIconButton
                  theme={theme}
                  icon="list"
                  label={tr("reader.toc")}
                  onClick={() => toggle("toc")}
                  active={activePanel === "toc"}
                />
                <ReaderIconButton
                  theme={theme}
                  icon="highlight"
                  label={tr("reader.highlights")}
                  onClick={() => toggle("highlights")}
                  active={activePanel === "highlights"}
                />
              </>
            }
            trailing={
              <>
                {bookmarks && (
                  <ReaderIconButton
                    theme={theme}
                    icon="bookmark"
                    label={tr(
                      bookmarks.here ? "bookmarks.remove" : "bookmarks.add",
                    )}
                    onClick={bookmarks.toggleHere}
                    filled={bookmarks.here}
                  />
                )}
                <ReaderIconButton
                  theme={theme}
                  icon="headphones"
                  label={
                    readAloudOn ? tr("readAloud.stop") : tr("readAloud.start")
                  }
                  onClick={() =>
                    readAloudOn
                      ? stopReadAloud()
                      : void startReadAloud(
                          book,
                          currentChapter,
                          firstVisibleParagraph(),
                        )
                  }
                  active={readAloudOn}
                />
                <ReaderIconButton
                  theme={theme}
                  icon="focus"
                  label={
                    t.focusMode
                      ? tr("reader.exitFocusMode")
                      : tr("reader.focusMode")
                  }
                  onClick={focus.toggle}
                  active={t.focusMode}
                />
                <ReaderIconButton
                  theme={theme}
                  icon="clock"
                  label={tr("reader.progress")}
                  onClick={() => toggle("progress")}
                  active={activePanel === "progress"}
                />
                <ReaderIconButton
                  theme={theme}
                  icon="type"
                  label={tr("reader.settings")}
                  onClick={() => toggle("settings")}
                  active={activePanel === "settings"}
                />
              </>
            }
          />
        </div>
      </div>

      {/* Content region. It is both the positioning context for an OVERLAY
          sheet — tool panels float over a full-width reading column — and the
          flex row a DOCKED Contents panel joins, where the reading column
          shrinks beside it instead. The sheet comes first so the docked panel
          lands on the leading edge in flow (and under RTL, on the trailing
          one), with tab order following what the eye sees. The overlay variant
          is absolutely positioned, so its DOM position here costs it nothing. */}
      <div
        style={{ flex: 1, display: "flex", minHeight: 0, position: "relative" }}
      >
        <SideSheet
          open={activePanel !== null}
          onClose={() => setActivePanel(null)}
          dock={tocDocked}
          // Navigation panels rest on the leading edge; tool panels (settings,
          // progress) on the trailing edge. SideSheet flips these under RTL.
          side={activePanel ? sidePanelEdge(activePanel) : "left"}
          label={
            activePanel === "toc"
              ? tr("reader.toc")
              : activePanel === "highlights"
                ? tr("reader.highlights")
                : activePanel === "settings"
                  ? tr("reader.settings")
                  : activePanel === "progress"
                    ? tr("reader.progress")
                    : undefined
          }
        >
          {activePanel === "toc" && (
            <TOCPanel
              theme={panelTheme}
              onClose={() => setActivePanel(null)}
              bookTitle={book.title}
              chapters={book.chapters}
              currentChapter={currentChapter}
              volumes={tocVolumes}
              width={DOCK_WIDTH}
              bookmarks={
                bookmarks
                  ? {
                      ...bookmarks,
                      onJump: (b) => {
                        onJumpToHighlight(b);
                        if (!tocDocked) setActivePanel(null);
                      },
                    }
                  : undefined
              }
              onJump={(order) => {
                onChapterChange(order);
                // A docked panel isn't in the way, so it stays open: you can
                // pick a chapter, read it, and pick the next one without
                // reopening Contents each time. The overlay still closes —
                // leaving it up would hide the chapter you just jumped to.
                if (!tocDocked) setActivePanel(null);
              }}
            />
          )}
          {activePanel === "highlights" && (
            <HighlightsPanel
              theme={panelTheme}
              themeKey={themeKey}
              onClose={() => setActivePanel(null)}
              highlights={state.highlights}
              onJump={(h) => {
                onJumpToHighlight(h);
                setActivePanel(null);
              }}
              onDelete={onDeleteHighlight}
              onUpdateNote={onUpdateHighlightNote}
              onQuote={quoteHl}
            />
          )}
          {activePanel === "settings" && (
            <SettingsPanel
              docxMode={docxMode}
              onDocxModeChange={onDocxModeChange}
              theme={panelTheme}
              themeKey={themeKey}
              readerThemeSel={readerThemeSel}
              onReaderThemeChange={onReaderThemeChange}
              t={t}
              setTweak={setTweak}
              onClose={() => setActivePanel(null)}
              onOpenFullSettings={
                onOpenFullSettings
                  ? () => {
                      // Close the quick-panel first — activePanel is App-level
                      // state that survives the swap to the Settings page, so
                      // without this, Back would return with the panel still open.
                      setActivePanel(null);
                      onOpenFullSettings();
                    }
                  : undefined
              }
            />
          )}
          {activePanel === "progress" && (
            <PanelShell
              theme={panelTheme}
              title={tr("reader.readingProgress")}
              icon={<Icon name="clock" size={14} />}
              onClose={() => setActivePanel(null)}
              side="right"
            >
              <ProgressOverlay
                bare
                theme={panelTheme}
                percent={progress.percent}
                currentChapter={currentChapter}
                chapterCount={chapterCount}
                chapterTitle={chapter.title}
              />
            </PanelShell>
          )}
        </SideSheet>

        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            position: "relative",
            minWidth: 0,
          }}
        >
          {bookmarks && (
            <Ribbon
              theme={theme}
              on={bookmarks.here}
              style={{
                top: focus.floating ? 0 : READER_BAR_HEIGHT,
                insetInlineEnd: 26,
                zIndex: Z_LOCAL.base,
              }}
            />
          )}
          {isPaginated ? (
            <div
              ref={paginatedWrapRef}
              style={{
                flex: 1,
                // Pads clear of the floating bars, so the first line still
                // sits 60px below the top bar the way it did when the bar was
                // in the flow — but the text now scrolls UNDER it rather than
                // stopping at its edge, which is what the blur samples. In
                // focus mode there is no bar to clear and the numbers drop to
                // a plain margin; see `insets` above.
                padding: `calc(${insets.top}px + env(safe-area-inset-top, 0px)) ${readingGutter(t.contentWidth, 24, 80)}px ${insets.bottom}px`,
                position: "relative",
                minHeight: 0,
                minWidth: 0,
                background: surfaces.page,
                // Nothing in here scrolls, so the browser has no pan to take,
                // and a sideways swipe has to reach the page-turn listener
                // above instead of being claimed as one. Pinch-zoom stays.
                touchAction: "pinch-zoom",
              }}
            >
              <PaginatedView
                columnsPerPage={paginatedColumns}
                rtl={rtl}
                initialParagraph={livePara.current}
                onParagraphChange={handleParagraphChange}
                onApi={onPaginatedApi}
                // Stable, so PaginatedView's progress effect only re-fires
                // on page changes, not on every re-render.
                onChapterProgress={onPaginatedProgress}
                pageTurnAnimation={t.pageTurnAnimation}
              >
                <div key={chapter.id}>
                  <BookBody
                    bookId={book.id}
                    chapter={chapter}
                    theme={contentTheme}
                    textInk={textInk}
                    themeKey={themeKey}
                    fontFamily={t.fontFamily}
                    fontSize={t.fontSize}
                    lineHeight={t.lineHeight}
                    letterSpacing={t.letterSpacing}
                    textAlign={t.textAlign}
                    rtl={rtl}
                    paragraphSpacing={t.paragraphSpacing}
                    hyphenation={t.hyphenation}
                    language={book.language}
                    highlights={state.highlights}
                  />
                </div>
              </PaginatedView>
            </div>
          ) : (
            <div
              ref={scrollRef}
              style={{
                flex: 1,
                overflow: "auto",
                // Pads clear of the floating bars, so the first line still
                // sits 60px below the top bar the way it did when the bar was
                // in the flow — but the text now scrolls UNDER it rather than
                // stopping at its edge, which is what the blur samples. In
                // focus mode there is no bar to clear and the numbers drop to
                // a plain margin; see `insets` above.
                //
                // Through a custom property, with the current inset as its
                // fallback, so useInsetGlide can animate the value without
                // this re-render wiping it out — and so the surface is still
                // correct on the very first paint, before any property is
                // set. See the note on that hook.
                padding: `calc(var(${INSET_VAR_TOP}, ${insets.top}px) + env(safe-area-inset-top, 0px)) ${readingGutter(t.contentWidth, 24, 80)}px var(${INSET_VAR_BOTTOM}, ${insets.bottom}px)`,
                position: "relative",
                background: surfaces.page,
                // overscroll-behavior: contain stops the browser's own
                // chrome bounce so our wheel preventDefault is the
                // authority on what happens past the edge.
                overscrollBehavior: "contain",
              }}
              className="no-scrollbar"
              // `no-scrollbar` only suppresses the NATIVE bar; this opts out of
              // the app's floating thumb too. Position is already shown by the
              // header's progress bar, or by focus mode's rail while the
              // header is away — a thumb down the page edge was a second
              // indicator. Same call the phone reader makes.
              data-no-overlay-scrollbar
            >
              <div key={chapter.id}>
                {currentChapter > 0 ? (
                  <div
                    style={{
                      maxWidth: 660,
                      margin: "0 auto",
                      padding: `0 ${readingGutter(t.contentWidth, 24, 80)}px`,
                    }}
                  >
                    <ChapterStartLink
                      theme={theme}
                      tr={tr}
                      prevNumber={currentChapter}
                      prevTitle={book.chapters[currentChapter - 1]?.title ?? ""}
                      onPrev={prevChapterAtStart}
                    />
                  </div>
                ) : null}
                <BookBody
                  bookId={book.id}
                  chapter={chapter}
                  theme={contentTheme}
                  textInk={textInk}
                  themeKey={themeKey}
                  fontFamily={t.fontFamily}
                  fontSize={t.fontSize}
                  lineHeight={t.lineHeight}
                  letterSpacing={t.letterSpacing}
                  textAlign={t.textAlign}
                  rtl={rtl}
                  paragraphSpacing={t.paragraphSpacing}
                  hyphenation={t.hyphenation}
                  language={book.language}
                  highlights={state.highlights}
                />
                <ChapterEndCard
                  theme={theme}
                  tr={tr}
                  nextTitle={book.chapters[currentChapter + 1]?.title ?? null}
                  nextNumber={currentChapter + 2}
                  total={chapterCount}
                  availability={nextChapterAvailability}
                  fontFamily={readingStack(t.fontFamily)}
                  script={rtl ? "arabic" : "latin"}
                  onNext={nextChapter}
                  onOpenToc={() => setActivePanel("toc")}
                  onTopOfChapter={toTopOfChapter}
                />
              </div>
            </div>
          )}
          {/* Focus mode's progress: the phone's rail, pinned to the top of
              the window while the bars are lifted. A revealed top bar slides
              in over it (Z.focusBar is above Z.focusRail) and carries its own
              bar, so the two are never on screen together. */}
          {focus.floating && (
            <FocusRail
              fillRef={focusFillRef}
              theme={theme}
              rtl={rtl}
              initialFraction={lastFractionRef.current}
            />
          )}
          {/* Dev-only, and off unless asked for: a blank reading pane has
              several possible causes that look identical in a screenshot, so
              this measures rather than guesses. Switch it on for a session
              with `localStorage["riwaq:dev:probe"] = "1"` and reload. Vite
              replaces import.meta.env.DEV with false in a release build,
              dropping it entirely. */}
          {import.meta.env.DEV && <ReaderLogMarker scrollRef={scrollRef} />}
          {import.meta.env.DEV && READER_PROBE && (
            <ReaderDiagnostics
              scrollRef={scrollRef}
              chapterIndex={currentChapter}
              chapterId={chapter.id}
              reactItemCount={chapter.paragraphs?.length ?? 0}
            />
          )}
        </div>
      </div>

      {/* Bottom bar spans the whole window, below BOTH the docked panel
          and the reading column — it reports progress through the book,
          which is not a property of either pane. Keeping it inside the
          reading column made it start at the panel's inner edge and left
          the panel running past it to the window floor. Arranged the way
          the reader chose (Tweaks.readerBar), as on the phone. */}
      <DesktopReaderBar
        theme={focus.barTheme}
        pageDimmed={focus.pageDimmed}
        style={t.readerBar}
        // While read aloud plays, its player stands in for this bar: it
        // slides away the way focus mode slides it, and comes back after.
        outer={
          focus.floating || readAloudOn
            ? focus.clip("bottom", focus.showBottom && !readAloudOn)
            : focus.pin("bottom")
        }
        inner={
          focus.floating || readAloudOn
            ? focus.slide("bottom", focus.showBottom && !readAloudOn)
            : null
        }
        slider={<ReaderProgressBar {...progressProps} />}
        bigSlider={
          <ReaderProgressBar
            {...progressProps}
            size="large"
            labelWidth={0}
            padding="44px 32px 16px"
          />
        }
        place={{
          fraction: barFraction,
          title: chapter.title,
          position: tr("reader.chapterOfTotal", {
            n: formatNum(currentChapter + 1, locale),
            total: formatNum(chapterCount, locale),
          }),
          percent: progressProps.formatPct(barFraction),
          detail:
            minLeft === null
              ? undefined
              : tr("reader.bar.minLeft", { n: formatNum(minLeft, locale) }),
        }}
        seek={{
          rtl: dir === "rtl",
          formatLabel: progressProps.formatLabel,
          onSeek: progressProps.onSeek,
          ariaLabel: progressProps.ariaLabel,
        }}
        prev={{
          label: tr("reader.prevChapter"),
          onClick: prevChapter,
          disabled: currentChapter === 0,
        }}
        next={{
          label: tr("reader.nextChapter"),
          onClick: nextChapter,
          disabled: currentChapter >= chapterCount - 1,
        }}
      />

      {focus.hintVisible && (
        <FocusHint
          theme={theme}
          title={tr("reader.focusMode")}
          body={tr("reader.focusHintBody")}
          isAr={dir === "rtl"}
        />
      )}
      {selAnchor && (
        <SelectionPopover
          theme={theme}
          phone={false}
          // Re-measured from the stored paragraph offsets rather than
          // from window.getSelection(), so the toolbar keeps up with
          // the text as the column scrolls — and keeps working while
          // the note editor holds focus.
          anchor={{
            getAnchor: () =>
              liveSelectionBox() ?? rectForSegments(selAnchor.segments),
            insets: { top: CHROME_INSET_TOP, bottom: CHROME_INSET_BOTTOM },
          }}
          onPick={(color) => createFromSelection(color)}
          onAddNote={(color, note) => createFromSelection(color, note)}
          onCopy={() => copySelection(selAnchor)}
          onQuote={() => {
            quoteFromBook(book, currentChapter, selAnchor.segments);
            dismissSelection();
          }}
          onDismiss={dismissSelection}
        />
      )}
      {activeHl && (
        <HighlightActionPopover
          theme={theme}
          themeKey={themeKey}
          phone={false}
          highlight={activeHl.highlight}
          note={noted?.note ?? ""}
          anchor={{
            getAnchor: () => rectForMark(activeHl.highlight.id),
            insets: { top: CHROME_INSET_TOP, bottom: CHROME_INSET_BOTTOM },
          }}
          onDelete={() => {
            onDeleteHighlight(activeHl.highlight.id);
            setActiveHl(null);
          }}
          onUpdateNote={(note) =>
            noted && onUpdateHighlightNote(noted.id, note)
          }
          onQuote={() => {
            quoteHl(activeHl.highlight);
            setActiveHl(null);
          }}
          onUpdateColor={(color) =>
            onUpdateHighlightColor(activeHl.highlight.id, color)
          }
          onDismiss={() => setActiveHl(null)}
        />
      )}
    </div>
  );
}
