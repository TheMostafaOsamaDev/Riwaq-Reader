// The shared reader shell for fixed-layout books (PDF / DOCX): the same chrome
// + panels as the EPUB readers (Contents / Bookmarks / Progress / Settings via
// PanelShell, the shared SettingsSection primitives), with a FixedPageViewer in
// the center instead of reflowable text. Only the center differs by format; the
// shell is identical. The page source is created via a `createSource` factory
// so this component is agnostic to how the pages were loaded.
//
// Panel presentation matches the EPUB readers exactly: desktop slides a
// SideSheet in over the viewer, mobile raises the same MobileSheet bottom
// sheet the reflow reader uses (drag handle, snap points, drag-to-dismiss).
// Both readers therefore share one panel surface AND one settings body
// (panels/SettingsPanel.tsx) — see its `variant` prop.

import { type Bookmark, lineFrom } from "../bookmarks";
import { Ribbon } from "../chrome/Ribbon";
import { useToggleBookmark } from "../useBookmarks";
import { BookmarkList } from "../../panels/BookmarkList";
import {
  cloneElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  onPanel,
  themeScope,
  FONT_SERIF_DISPLAY,
  resolveBookTextColor,
  titleFontFor,
  withAlpha,
  type HighlightColor,
  type Theme,
  type ThemeKey,
  Z,
  Z_LOCAL,
} from "../../styles/tokens";
import type { ReaderThemeSelection } from "../../styles/readerThemes";
import { useReducedMotion } from "../../styles/motion";
import { phoneBarMotion } from "../chrome/glass";
import { invoke } from "@tauri-apps/api/core";
import type { Tweaks, TocEntry } from "../../types/reader";
import type {
  BookState,
  DocxHighlightAnchor,
  FixedBook,
  Highlight,
  PdfHighlightAnchor,
} from "../../store/library";
import type { FixedPageSource } from "./FixedPageSource";
import {
  FixedPageViewer,
  type FixedPageViewerHandle,
  type FixedSelection,
} from "./FixedPageViewer";
import { PanelShell } from "../../panels/PanelShell";
import { HighlightsPanel } from "../../panels/HighlightsPanel";
import { noteUnsaved } from "../../components/PassagePanel";
import { SelectionPopover } from "../../components/SelectionPopover";
import { HighlightActionPopover } from "../../components/HighlightActionPopover";
import { copyText } from "../../lib/clipboard";
import { boxFromRect } from "../../lib/selectionAnchor";
import { HANDLE_CLEARANCE } from "../../components/SelectionLayer";
import { fractionToWidth } from "../../components/readerProgress";
import {
  adoptReadAloudPages,
  keepForReadAloud,
  readAloud,
  startReadAloudPages,
  stopReadAloud,
  warmReadAloud,
} from "../../readAloud/controller";
import { readerChrome } from "../../readAloud/chrome";
import {
  firstPlaceOnScreen,
  FixedReadAloud,
  readAloudPages,
} from "./FixedReadAloud";
import { FocusRail } from "../chrome/FocusRail";
import { FOCUS_TOAST_MS, FocusLock, FocusPill } from "../chrome/FocusSigns";
import { isDoubleTap, type Tap } from "../chrome/focusGesture";
import { TOUCH_SLOP } from "../gestureAxis";
import { SideSheet } from "../../components/SideSheet";
import { MobileSheet } from "../../components/MobileSheet";
import { ReaderTopBar } from "../chrome/ReaderTopBar";
import { ReaderProgressBar } from "../chrome/ReaderProgressBar";
import { ReaderBottomBar } from "../chrome/ReaderBottomBar";
import { DesktopReaderBar } from "../chrome/DesktopReaderBar";
import { LoadingRing } from "../../components/LoadingRing";
import { PanelSwitcher, TabRow } from "../chrome/PanelSwitcher";
import { barHasListen, contentsPanels } from "../chrome/barStyles";
import { ReaderIconButton } from "../chrome/ReaderIconButton";
import { SettingsPanel } from "../../panels/SettingsPanel";
import {
  CHROME_INSET_BOTTOM,
  CHROME_INSET_TOP,
  FocusHint,
  useFocusChrome,
} from "../chrome/focusChrome";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { DOCK_QUERY, shouldDockContents } from "../chrome/dockContents";
import { sidePanelEdge, sidePanelFrame } from "../chrome/panelFrame";
import { useI18n } from "../../i18n/useI18n";
import { formatNum } from "../../i18n";
import { openQuote } from "../../quote/quoteStore";
import { noteHolder } from "../highlightGroups";

type SetTweak = <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void;
type Panel = null | "toc" | "highlights" | "progress" | "settings";

/** A highlight the fixed reader asks App to persist: colour + note + the
 *  fixed-layout anchor. App fills the unused reflow fields (chapter/paragraph/
 *  char) with 0. */
export interface NewFixedHighlight {
  text: string;
  color: HighlightColor;
  note?: string;
  groupId?: string;
  fixed: DocxHighlightAnchor | PdfHighlightAnchor;
}

const NO_BOOKMARKS: Bookmark[] = [];

/** How solid the bars are over a fixed page. They wear the app's theme while
 *  the page wears its own, so a dark bar can lie over a white page, and at the
 *  usual half-clear frost the page would wash its labels out. */
const BAR_FILL = 0.88;

export interface FixedPageReaderProps {
  /** The app's theme, worn by the bars and panels. */
  theme: Theme;
  themeKey: ThemeKey;
  /** This book's own theme, worn by the page's background (and by a DOCX's
   *  page) and nothing else. */
  pageTheme: Theme;
  pageThemeKey: ThemeKey;
  /** Open the Read aloud settings page. */
  onManageVoices: () => void;
  t: Tweaks;
  setTweak: SetTweak;
  book: FixedBook;
  state: BookState;
  /** This book's highlights (fixed-layout, carrying a `fixed` anchor). */
  highlights: Highlight[];
  onCreateHighlight: (h: NewFixedHighlight) => void;
  onDeleteHighlight: (highlightId: string) => void;
  onUpdateHighlightNote: (highlightId: string, note: string) => void;
  onUpdateHighlightColor: (highlightId: string, color: HighlightColor) => void;
  /** Keep this list as the book's bookmarks. */
  onBookmarksChange: (next: Bookmark[]) => void;
  layout: "mobile" | "desktop";
  /** Chrome (UI) direction — follows the app language. */
  uiDir: "ltr" | "rtl";
  /** Build the page source (PDF from disk, DOCX from disk, or bytes in tests). */
  /** `signal` is aborted once the result is no longer wanted. */
  createSource: (signal: AbortSignal) => Promise<FixedPageSource>;
  /** Changes whenever something `createSource` closes over changes, which is
   *  the signal to re-paginate. The factory itself is a fresh closure every
   *  render, so it cannot be an effect dependency. */
  sourceKey?: string;
  /** Persist the reading position (debounced upstream in App). `pageCount` is
   *  the source's total — needed for docx, whose count is only known after
   *  pagination at read time. */
  onLocationChange?: (
    page: number,
    pageOffset: number,
    pageCount: number,
    /** DOCX only — the topmost block on `page`. Persisted alongside the page
     *  so the position survives re-pagination and a switch to flowing text. */
    blockId?: string,
  ) => void;
  onOpenFullSettings?: () => void;
  /** Persist a change of zoom for this book. */
  onZoomChange?: (zoom: number) => void;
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

export function FixedPageReader(props: FixedPageReaderProps) {
  const {
    theme: appTheme,
    themeKey,
    pageTheme,
    pageThemeKey,
    onManageVoices,
    t,
    setTweak,
    readerThemeSel,
    onReaderThemeChange,
    book,
    state,
    highlights,
    onCreateHighlight,
    onDeleteHighlight,
    onUpdateHighlightNote,
    onUpdateHighlightColor,
    onBookmarksChange,
    layout,
    uiDir,
    createSource,
    sourceKey,
    onLocationChange,
    onOpenFullSettings,
    onZoomChange,
    docxMode,
    onDocxModeChange,
    onBack,
  } = props;
  const theme = useMemo(
    () => ({ ...appTheme, chromeGlass: withAlpha(appTheme.chrome, BAR_FILL) }),
    [appTheme],
  );
  const { tr, locale } = useI18n();
  const reduced = useReducedMotion();
  const isMobile = layout === "mobile";

  const [source, setSource] = useState<FixedPageSource | null>(null);
  const [panel, setPanel] = useState<Panel>(null);

  // Contents docks beside the page rather than covering it, on exactly the
  // same rule the reflowable reader uses — see reader/chrome/dockContents.ts.
  // The two readers disagreeing about this is what got docking removed the
  // last time round, so neither of them owns the rule any more.
  const roomToDock = useMediaQuery(DOCK_QUERY);
  const tocDocked = !isMobile && shouldDockContents(panel, roomToDock);
  // Same affordance the EPUB reader has: the scrubber can be folded away when
  // you want the page and nothing else.
  const [showProgress, setShowProgress] = useState(true);
  // The zoom this book was last read at (BookState.fixedZoom), and every
  // change saved back — it used to reset to 100% on each open.
  const [zoom, setZoomState] = useState(() => state.fixedZoom ?? 1);
  const setZoom = (z: number) => {
    setZoomState(z);
    onZoomChange?.(z);
  };
  const [progress, setProgress] = useState<{
    page: number;
    fraction: number;
    label: string;
  }>(() => ({ page: state.currentPage ?? 0, fraction: 0, label: "" }));
  const viewerRef = useRef<FixedPageViewerHandle>(null);

  // Highlighting popovers: `sel` drives the create-color popover after a text
  // selection; `activeHl` drives the edit/delete popover after clicking a mark.
  const [sel, setSel] = useState<FixedSelection | null>(null);
  const [activeHl, setActiveHl] = useState<{
    id: string;
    rect: DOMRect;
  } | null>(null);
  /** The selection toolbar stands aside — an edge is being dragged, or the
   *  page is moving under it (see the viewer's `onHoldChange`). */
  const [selHeld, setSelHeld] = useState(false);

  const dismissSelection = () => {
    viewerRef.current?.clearSelection();
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  // No words around it: a page's text isn't laid out as paragraphs.
  const quotePassage = (text: string, page: number) =>
    openQuote({
      text,
      bookId: book.id,
      title: book.title,
      author: book.author,
      chapter: tr("highlights.pageLabel", { n: formatNum(page + 1, locale) }),
    });
  const quoteHl = (h: Highlight) =>
    quotePassage(
      highlights
        .filter((x) => x === h || (h.groupId && x.groupId === h.groupId))
        .map((x) => x.text.trim())
        .join("\n"),
      h.fixed?.fmt === "pdf" ? h.fixed.page : progress.page,
    );
  const openHl = highlights.find((h) => h.id === activeHl?.id);
  /** The part of it that its note is kept on. */
  const noted = openHl && noteHolder(openHl, highlights);
  const createFromSelection = (color: HighlightColor, note?: string) => {
    if (!sel) return;
    // One highlight per page (PDF) or block (DOCX) the selection crossed, each
    // anchored the way its format stores one — a PDF page by its normalized
    // rectangles, a DOCX block by a char range — and grouped, so they delete
    // together and read as the one highlight the reader made. The note goes
    // on the first part only, as in the EPUB reader.
    const trimmed = note?.trim() || undefined;
    const groupId = sel.parts.length > 1 ? crypto.randomUUID() : undefined;
    sel.parts.forEach((part, i) => {
      onCreateHighlight({
        text: part.text,
        color,
        note: i === 0 ? trimmed : undefined,
        groupId,
        fixed: part.fixed,
      });
    });
    dismissSelection();
  };

  // ── Focus mode ────────────────────────────────────────────────────────────
  // Off the same persisted tweak as the reflow readers. Two implementations,
  // because the two platforms reveal the chrome differently:
  //   - desktop: reader/chrome/focusChrome.tsx — the bars float away and come
  //     back on pointer proximity;
  //   - phone: the EPUB phone reader's model (MobileReader) — a tap clears the
  //     page and brings the bars back, scrolling or turning takes them away,
  //     and focus mode is the same bare page held until a double-tap (or the
  //     lock in the corner) lets go. It used to be desktop-only here, so on a
  //     phone the button did not exist and the bars could never be cleared.
  const focusOn = t.focusMode;
  // Bars up right now, OUTSIDE focus mode. Session state, not a tweak.
  const [barsUp, setBarsUp] = useState(true);
  const barsUpRef = useRef(barsUp);
  barsUpRef.current = barsUp;
  const chromeHidden = isMobile && (focusOn || !barsUp);
  const [pillUp, setPillUp] = useState(false);
  useEffect(() => {
    if (!pillUp) return;
    const id = window.setTimeout(() => setPillUp(false), FOCUS_TOAST_MS);
    return () => window.clearTimeout(id);
  }, [pillUp]);
  const lastTapRef = useRef<Tap | null>(null);
  /** Always lands with the bars up: a reader who left the mode asked for
   *  their controls back. */
  const leaveFocus = () => {
    setTweak("focusMode", false);
    setBarsUp(true);
    setPillUp(false);
  };
  const enterFocus = () => {
    setTweak("focusMode", true);
    // "Just the book": a sheet left open would float over a bare page.
    setPanel(null);
    setPillUp(true);
  };
  /** A tap on the page nothing else claimed (see the viewer's tap order). */
  const onPageTap = (up: Tap) => {
    if (noteUnsaved()) return;
    // A tap off an open toolbar closes it, and is spent doing so. Nothing else
    // closes the highlight's toolbar (it only answers Escape), so without this
    // it stayed up over the page until another highlight was tapped.
    if (activeHl) {
      setActiveHl(null);
      return;
    }
    if (sel) {
      dismissSelection();
      return;
    }
    if (!isMobile) return;
    if (!focusOn) {
      setBarsUp((wasUp) => !wasUp);
      return;
    }
    if (isDoubleTap(lastTapRef.current, up)) {
      lastTapRef.current = null;
      leaveFocus();
      return;
    }
    lastTapRef.current = up;
  };

  // Android full screen goes with the bars: hiding the reader's own chrome
  // used to leave the system's clock and nav bar painted over the page.
  // Rejects and no-ops everywhere but Android.
  useEffect(() => {
    if (!isMobile) return;
    void invoke("set_immersive_mode", { immersive: chromeHidden }).catch(
      () => {},
    );
  }, [isMobile, chromeHidden]);
  useEffect(
    () => () => {
      void invoke("set_immersive_mode", { immersive: false }).catch(() => {});
    },
    [],
  );

  const focus = useFocusChrome({
    active: t.focusMode,
    setActive: (next) => setTweak("focusMode", next),
    panelOpen: panel !== null,
    closePanels: () => setPanel(null),
    theme,
    reducedMotion: reduced,
    enabled: !isMobile,
    panel: isMobile ? null : sidePanelFrame(panel, roomToDock),
  });

  // The top bar, measured for the same reason as the bottom one: the
  // page runs full-bleed under both and needs to know what they cover.
  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarHeight, setTopBarHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = topBarRef.current;
    // In focus mode this is the window the bar slides through, not the bar.
    if (focus.floating) return;
    if (!el || typeof ResizeObserver === "undefined") {
      setTopBarHeight(null);
      return;
    }
    const read = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      setTopBarHeight((prev) => (prev === h || h === 0 ? prev : h));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile, focus.floating]);

  // The phone bar's real height, whichever style it is in.
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!isMobile || !el || typeof ResizeObserver === "undefined") {
      setBarHeight(null);
      return;
    }
    const read = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      setBarHeight((prev) => (prev === h || h === 0 ? prev : h));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile, t.readerBar]);

  // Where the floating bars sit relative to an open panel, which differs by
  // platform because the panels do. Desktop keeps `pin`'s default `Z.focusBar`,
  // above SideSheet's scrim — that is what leaves a bar undimmed with its
  // buttons still clickable. A phone raises MobileSheet to `Z.panel`
  // instead, which is meant to cover the chrome the way it does in the reflow
  // reader, so the bars drop to `Z.readerChrome` and go under it.
  const barLayer = isMobile ? { zIndex: Z.readerChrome } : null;

  // The page runs FULL-BLEED, under both bars, the way the EPUB reader runs its
  // text. Reserving room around the page instead cut it off short of the
  // window: a solid strip of background along the top and the bottom, plainly
  // visible in focus mode, where there is no bar to hide it. The viewer is
  // told what the bars cover instead (`insets`), and keeps the first and last
  // page, and a fitted page, clear of them.
  //
  // On a phone the insets hold still while the bars come and go, as the EPUB
  // reader's padding does: a page that re-fitted on every tap would jump
  // under the reader. Focus mode is the exception, in paged flow only — a
  // mode entered on purpose, where a sheet seated between bars that are not
  // there would sit in a band of empty margin for the whole session. On the
  // desktop focus mode always gives the bars' room to the page.
  const EDGE_AIR = 12;
  const pageInsets = isMobile
    ? focusOn && t.fixedFlow === "paged"
      ? { top: EDGE_AIR, bottom: EDGE_AIR }
      : {
          top: topBarHeight ?? 0,
          bottom: barHeight ?? 8 + (showProgress ? 50 : 0) + 44 + 6,
        }
    : focus.floating
      ? { top: 0, bottom: 0 }
      : { top: topBarHeight ?? CHROME_INSET_TOP, bottom: CHROME_INSET_BOTTOM };
  /** Show/hide for a phone bar: slide off its edge and give up the pointer.
   *  No fade, or the frost cuts out while the bar moves — see glass.ts. */
  const topBarMotion = isMobile
    ? phoneBarMotion("top", chromeHidden, reduced)
    : null;

  // Moving the page takes the bars with it — reading is the gesture, the
  // furniture is what you ask for in between. A scroll or a page-turn swipe,
  // not a tap's wobble (TOUCH_SLOP) and not a selection drag.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const onRootTouchStart = (e: React.TouchEvent) => {
    const p = e.touches[0];
    touchStartRef.current = p ? { x: p.clientX, y: p.clientY } : null;
  };
  const onRootTouchMove = (e: React.TouchEvent) => {
    if (!isMobile || !barsUpRef.current) return;
    const start = touchStartRef.current;
    const p = e.touches[0];
    if (!start || !p) return;
    if (Math.hypot(p.clientX - start.x, p.clientY - start.y) <= TOUCH_SLOP)
      return;
    const target = e.target as Element | null;
    if (!target?.closest("[data-fixed-viewer]")) return;
    if (target.closest("[data-pan-none]")) return; // a selection handle
    if (viewerRef.current?.isSelecting()) return;
    setBarsUp(false);
  };

  // Focus mode's progress rail, fed from the page counter.
  const focusFillRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusFillRef.current)
      focusFillRef.current.style.width = fractionToWidth(progress.fraction);
  }, [progress.fraction, chromeHidden]);

  // Content/page-flip direction: DOCX carries its own; PDF follows the UI.
  const contentDir = book.kind === "docx" ? book.dir : uiDir;

  // ── Read aloud ────────────────────────────────────────────────────────────
  const readAloudOn = readAloud.useSelect((r) => r.active);
  // The panels sit one surface above the page.
  const panelTheme = onPanel(theme);
  const pageInk = resolveBookTextColor(pageTheme, pageThemeKey, t.textColor);
  const pagesOf = (s: FixedPageSource, closed: () => boolean) =>
    readAloudPages(
      book,
      s,
      (page) => tr("reader.pageNumber", { n: formatNum(page + 1, locale) }),
      closed,
    );
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);
  const toggleListen = async () => {
    if (readAloudOn) {
      stopReadAloud();
      return;
    }
    if (!source) return;
    const closed = () => !openRef.current || sourceRef.current !== source;
    const at = await firstPlaceOnScreen(
      source,
      viewerRef.current,
      progress.page,
    );
    if (closed()) return;
    await startReadAloudPages(pagesOf(source, closed), at.page, at.index);
  };
  // While it runs its player stands in for the bottom bar, and follows the
  // bars in and out (readAloud/chrome.ts).
  const barsAway = isMobile ? chromeHidden : !focus.showBottom;
  useEffect(() => {
    readerChrome.set({ barsHidden: barsAway });
  }, [barsAway]);
  useEffect(() => () => readerChrome.set({ barsHidden: false }), []);
  const listenLabel = readAloudOn
    ? tr("readAloud.stop")
    : tr("readAloud.start");

  // Create + own the page source lifecycle.
  useEffect(() => {
    let live = true;
    let created: FixedPageSource | null = null;
    const unwanted = new AbortController();
    const opening = createSource(unwanted.signal).then((s) => {
      if (!live) {
        s.destroy();
        return;
      }
      created = s;
      setSource(s);
      // Opened again (back from Settings) or laid out again while it was
      // being read aloud: the voice goes on from these pages.
      void adoptReadAloudPages(pagesOf(s, () => !live));
      if (book.kind === "docx")
        void warmReadAloud({ language: book.dir === "rtl" ? "ar" : "en" });
    });
    opening.catch((e) => {
      if (live) throw e;
    });
    return () => {
      live = false;
      unwanted.abort();
      const s = created;
      if (s && !keepForReadAloud(s, () => s.destroy())) s.destroy();
    };
    // Re-paginate when the reading font changes: a DOCX page is real text, so
    // the font decides how much lands on a page. Safe to throw the pagination
    // away because resume anchors to a block, not a page number — see the
    // `resume` memo below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, sourceKey]);

  const fmt = useCallback((n: number) => formatNum(n, locale), [locale]);
  const formatCounter = useCallback(
    (page1: number, total: number) => `${fmt(page1)} / ${fmt(total)}`,
    [fmt],
  );

  // Resume from the block anchor when there is one, falling back to the raw
  // page number.
  //
  // A page number only means something inside the pagination that produced
  // it. Re-paginating (a different page box) moves it, and flowing text has
  // no page numbers at all — so after reading in flowing text and switching
  // back, `currentPage` is whatever the reader last saw in PAGES mode, which
  // is not where they are. The block id names a piece of the document, so it
  // survives both. `pageForBlock` is DOCX-only; PDF keeps the page number,
  // which is stable for it.
  const resume = useMemo(() => {
    const anchor = state.fixedAnchor;
    const page = anchor ? source?.pageForBlock?.(anchor.blockId) : undefined;
    if (anchor && page != null) return { page, pageOffset: anchor.frac };
    return { page: state.currentPage ?? 0, pageOffset: state.pageOffset ?? 0 };
  }, [state.fixedAnchor, state.currentPage, state.pageOffset, source]);

  // ── Bookmarks ─────────────────────────────────────────────────────────────
  // One to a page. A DOCX's is found by its block, whose page moves.
  const bookmarks = state.bookmarks ?? NO_BOOKMARKS;
  const pageOf = (b: Bookmark) =>
    (b.blockId ? source?.pageForBlock?.(b.blockId) : undefined) ?? b.page ?? 0;
  const pageMarked = bookmarks.some((b) => pageOf(b) === progress.page);
  const toggleBookmark = useToggleBookmark(
    bookmarks,
    onBookmarksChange,
    tr("bookmarks.addedPage"),
  );
  const togglePage = async () => {
    const page = progress.page;
    // The words first: a page that has none is still bookmarked.
    const text = pageMarked
      ? []
      : await source?.speechParagraphs?.(page).catch(() => []);
    toggleBookmark(
      (b) => pageOf(b) === page,
      () => ({
        chapter: 0,
        paragraphIndex: 0,
        page,
        blockId: source?.blockForPage?.(page),
        line: lineFrom(text ?? [], 0),
      }),
    );
  };
  const bookmarkButton = (
    <ReaderIconButton
      theme={theme}
      icon="bookmark"
      label={tr(pageMarked ? "bookmarks.remove" : "bookmarks.addPage")}
      onClick={() => void togglePage()}
      filled={pageMarked}
    />
  );

  const openPanel = (p: Exclude<Panel, null>) => {
    // A selection does not outlive the reader turning to a panel — it used to
    // stay drawn (natively, toolbar and all) over the sheet.
    dismissSelection();
    setPanel((cur) => (cur === p ? null : p));
  };
  const closePanel = () => setPanel(null);

  const jumpToPage = (page: number) => {
    viewerRef.current?.goToPage(page);
    closePanel();
  };

  // Jump to a highlight's page: PDF highlights carry their page directly; DOCX
  // highlights resolve their block id to whatever page it currently sits on.
  const jumpToFixedHighlight = (h: Highlight) => {
    if (!h.fixed) return;
    const page =
      h.fixed.fmt === "pdf"
        ? h.fixed.page
        : source?.pageForBlock?.(h.fixed.blockId);
    if (page != null) jumpToPage(page);
  };

  // Logical edge a desktop panel's border faces: navigation panels lead,
  // tool panels trail (SideSheet / PanelShell handle the RTL flip). On mobile
  // there is no edge — the bottom sheet renders its own rounded chrome
  // edge-to-edge — so panels get `side: undefined` and a fluid width, exactly
  // as MobileReader passes them.
  const panelSide = (p: Panel): "left" | "right" | undefined =>
    isMobile || !p ? undefined : sidePanelEdge(p);

  // Body for the currently-open panel, reused by the desktop SideSheet and the
  // mobile bottom sheet so the panel content lives in exactly one place.
  const renderPanelBody = () => {
    const side = panelSide(panel);
    // Phone widths vary (360-430px+); the desktop 340px column would leave
    // dead space beside the sheet.
    const width = isMobile ? "100%" : undefined;
    switch (panel) {
      case "toc":
        return (
          <OutlinePanel
            theme={panelTheme}
            outline={source ? source.outline : []}
            bookmarks={[...bookmarks]
              .map((bookmark) => ({ bookmark, page: pageOf(bookmark) }))
              .sort((a, b) => a.page - b.page)}
            onRemoveBookmark={(b) =>
              toggleBookmark(
                (x) => x.id === b.id,
                () => b,
              )
            }
            title={book.title}
            current={progress.page}
            onJump={jumpToPage}
            onClose={closePanel}
            side={side}
            width={width}
          />
        );
      case "highlights":
        return (
          <HighlightsPanel
            theme={panelTheme}
            themeKey={themeKey}
            onClose={closePanel}
            highlights={highlights}
            onJump={jumpToFixedHighlight}
            onDelete={onDeleteHighlight}
            onUpdateNote={onUpdateHighlightNote}
            onQuote={quoteHl}
            side={side}
            width={width}
          />
        );
      case "progress":
        return (
          <PanelShell
            theme={panelTheme}
            title={tr("reader.readingProgress")}
            onClose={closePanel}
            side={side}
            width={width}
          >
            <PageProgressBody
              theme={panelTheme}
              page={progress.page}
              total={sourcePageCount(source)}
              fmt={fmt}
              isAr={locale === "ar"}
            />
          </PanelShell>
        );
      case "settings":
        // Same component the reflow readers render — only the control set
        // differs (`variant="fixed"`), so the shell, language row, theme row
        // and "All settings" footer stay identical across formats.
        return (
          <SettingsPanel
            variant="fixed"
            theme={panelTheme}
            themeKey={pageThemeKey}
            pageTheme={pageTheme}
            readerThemeSel={readerThemeSel}
            onReaderThemeChange={onReaderThemeChange}
            t={t}
            setTweak={setTweak}
            onClose={closePanel}
            side={side}
            width={width}
            mobile={isMobile}
            zoom={zoom}
            onZoomChange={setZoom}
            onOpenFullSettings={onOpenFullSettings}
            docxMode={docxMode}
            onDocxModeChange={onDocxModeChange}
          />
        );
      default:
        return null;
    }
  };

  const panelLabel =
    panel === "toc"
      ? tr("reader.toc")
      : panel === "highlights"
        ? tr("reader.highlights")
        : panel === "progress"
          ? tr("reader.readingProgress")
          : panel === "settings"
            ? tr("reader.readingSettings")
            : undefined;

  const title = book.title || tr("common.untitled");
  // The reading region a toolbar must stay inside: between the bars while
  // they are up.
  const popoverInsets = isMobile
    ? chromeHidden
      ? { top: EDGE_AIR, bottom: EDGE_AIR }
      : {
          top: topBarHeight ?? CHROME_INSET_TOP,
          bottom: barHeight ?? CHROME_INSET_BOTTOM,
        }
    : { top: CHROME_INSET_TOP, bottom: CHROME_INSET_BOTTOM };
  const total = sourcePageCount(source);
  const pageCounterFor = useCallback(
    (page: number) =>
      locale === "ar"
        ? `صفحة ${fmt(page + 1)} من ${fmt(total)}`
        : `Page ${page + 1} of ${total}`,
    [locale, fmt, total],
  );
  const pageCounter = pageCounterFor(progress.page);

  // The progress bar runs on its own fraction, not `progress.fraction`.
  //
  // The viewer reports (page + 1) / pageCount, which is the right shape for the
  // top bar's fill but is NOT invertible: feeding it back through a seek lands
  // a page late. The bar needs a position it can round-trip — page 0 at the
  // start, the last page at the end — so that the counter under a dragged
  // handle names the page the release will actually go to.
  const pageAt = useCallback(
    (f: number) =>
      Math.min(total - 1, Math.max(0, Math.round(f * Math.max(0, total - 1)))),
    [total],
  );
  const barFraction = total > 1 ? progress.page / (total - 1) : 0;
  // Landmarks come from the file's own outline. Top level only — a deep PDF
  // outline would stipple the whole track and say nothing.
  const barTicks = useMemo(() => {
    if (!source || total <= 1) return [];
    return source.outline
      .filter((e) => e.level === 0 && e.dest.fmt === "page")
      .map((e) => (e.dest as { page: number }).page / (total - 1))
      .filter((f) => f > 0 && f < 1);
  }, [source, total]);

  const progressBar = (
    <ReaderProgressBar
      theme={theme}
      rtl={uiDir === "rtl"}
      fraction={barFraction}
      formatPct={(f) => `${fmt(Math.round(f * 100))}%`}
      formatLabel={(f) => pageCounterFor(pageAt(f))}
      ticks={barTicks}
      prevLabel={locale === "ar" ? "الصفحة السابقة" : "Previous page"}
      nextLabel={locale === "ar" ? "الصفحة التالية" : "Next page"}
      onPrev={() => viewerRef.current?.goToPage(Math.max(0, progress.page - 1))}
      onNext={() =>
        viewerRef.current?.goToPage(Math.min(total - 1, progress.page + 1))
      }
      prevDisabled={progress.page <= 0}
      nextDisabled={progress.page >= total - 1}
      // No `onScrub`: rasterising every page the finger sweeps past would
      // thrash the renderer for pages nobody looks at. The handle and the
      // counter preview the target; release commits the one jump.
      onSeek={(f) => viewerRef.current?.goToPage(pageAt(f))}
      ariaLabel={tr("reader.readingProgress")}
      valueMin={1}
      valueMax={Math.max(1, total)}
      valueNow={progress.page + 1}
      valueText={progress.label || pageCounter}
      reducedMotion={reduced}
      labelWidth={isMobile ? 0 : 200}
      padding={isMobile ? "0 6px 6px" : "6px 80px 14px"}
    />
  );

  return (
    <div
      dir={uiDir}
      // Pointer proximity summons a hidden bar; leaving the window retires both.
      {...focus.rootHandlers}
      onTouchStart={onRootTouchStart}
      onTouchMove={onRootTouchMove}
      style={{
        position: "absolute",
        inset: 0,
        ...themeScope(theme),
        background: pageTheme.bg,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* top chrome — shared with the reflow reader. It floats over the page
          in both modes so it reads like the phone reader's; focus mode adds
          the clip window that lets it slide away, out of focus mode it is
          simply pinned. The page keeps clear of it by `pageInsets`. */}
      <div
        ref={topBarRef}
        aria-hidden={chromeHidden || undefined}
        style={
          focus.floating
            ? focus.clip("top", focus.showTop)
            : { ...focus.pin("top"), ...barLayer, ...topBarMotion }
        }
      >
        <div
          style={focus.floating ? focus.slide("top", focus.showTop) : undefined}
        >
          <ReaderTopBar
            theme={focus.barTheme}
            onBack={onBack}
            backLabel={tr("common.back")}
            title={title}
            subtitle={pageCounter}
            titleStyle={{ fontFamily: titleFontFor(title) }}
            progressFraction={progress.fraction}
            fillRtl={contentDir === "rtl"}
            navButtons={
              isMobile ? (
                // With the bottom bar given over to the player, the panels
                // a listener still reaches for move up here.
                readAloudOn && (
                  <ReaderIconButton
                    theme={theme}
                    icon="list"
                    label={tr("reader.toc")}
                    onClick={() => openPanel("toc")}
                  />
                )
              ) : (
                <>
                  <ReaderIconButton
                    theme={theme}
                    icon="list"
                    label={tr("reader.toc")}
                    onClick={() => openPanel("toc")}
                    active={panel === "toc"}
                  />
                  <ReaderIconButton
                    theme={theme}
                    icon="highlight"
                    label={tr("reader.highlights")}
                    onClick={() => openPanel("highlights")}
                    active={panel === "highlights"}
                  />
                </>
              )
            }
            trailing={
              isMobile ? (
                // The way IN to focus mode, as in the EPUB phone reader's
                // header. The way out is the lock, or a double-tap.
                <>
                  {readAloudOn && (
                    <ReaderIconButton
                      theme={theme}
                      icon="type"
                      label={tr("settings.title")}
                      onClick={() => openPanel("settings")}
                    />
                  )}
                  {!barHasListen(t.readerBar) && (
                    <ReaderIconButton
                      theme={theme}
                      icon="headphones"
                      label={listenLabel}
                      onClick={() => void toggleListen()}
                      active={readAloudOn}
                    />
                  )}
                  {bookmarkButton}
                  <ReaderIconButton
                    theme={theme}
                    icon="focus"
                    label={tr("reader.focusMode")}
                    onClick={enterFocus}
                  />
                </>
              ) : (
                <>
                  {bookmarkButton}
                  <ReaderIconButton
                    theme={theme}
                    icon="headphones"
                    label={listenLabel}
                    onClick={() => void toggleListen()}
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
                    label={tr("reader.readingProgress")}
                    onClick={() => openPanel("progress")}
                    active={panel === "progress"}
                  />
                  <ReaderIconButton
                    theme={theme}
                    icon="type"
                    label={tr("settings.title")}
                    onClick={() => openPanel("settings")}
                    active={panel === "settings"}
                  />
                </>
              )
            }
          />
        </div>
      </div>

      {/* Center region — fills the gap between the bars. It is the flex row a
          DOCKED Contents panel joins (the page area shrinks beside it) and the
          positioning context an OVERLAY sheet fills. The sheet comes first so
          a docked panel lands on the leading edge in flow, matching the
          reflowable reader. */}
      <div
        style={{ flex: 1, display: "flex", minHeight: 0, position: "relative" }}
      >
        {/* Desktop: panels either dock beside the viewer (Contents) or slide
            in over it. Mobile keeps its own bottom-anchored sheet below. */}
        {!isMobile && (
          <SideSheet
            open={panel !== null}
            onClose={closePanel}
            dock={tocDocked}
            side={panel ? sidePanelEdge(panel) : "left"}
            label={panelLabel}
          >
            {renderPanelBody()}
          </SideSheet>
        )}

        {/* Positioned context for the viewer's own absolute-inset scroll
            layer, so it fills whatever width is left once Contents has taken
            its strip. */}
        <div
          style={{
            flex: 1,
            position: "relative",
            minHeight: 0,
            minWidth: 0,
          }}
        >
          <Ribbon
            theme={theme}
            on={pageMarked}
            style={{
              top: chromeHidden || focus.floating ? 0 : pageInsets.top,
              insetInlineEnd: isMobile ? 18 : 26,
              zIndex: Z_LOCAL.raised,
            }}
          />
          {source ? (
            <FixedPageViewer
              ref={viewerRef}
              source={source}
              flow={t.fixedFlow}
              fit={t.fixedFit}
              zoom={zoom}
              tint={t.fixedPageTint}
              dir={contentDir}
              // Turns follow the gesture that drives them: a sideways swipe on
              // mobile, the wheel on desktop.
              turnAxis={isMobile ? "x" : "y"}
              theme={pageTheme}
              textInk={pageInk}
              themeKey={pageThemeKey}
              highlights={highlights}
              onSelect={setSel}
              onHighlightClick={(id, rect) => {
                setSel(null);
                setActiveHl({ id, rect });
              }}
              insets={pageInsets}
              touchSelect={isMobile}
              onTap={onPageTap}
              onHoldChange={setSelHeld}
              trackScroll={sel !== null || activeHl !== null}
              onOpenUrl={(url) => {
                void import("@tauri-apps/plugin-opener")
                  .then(({ openUrl }) => openUrl(url))
                  .catch(() => {});
              }}
              resume={resume}
              reducedMotion={reduced}
              formatCounter={formatCounter}
              onProgress={(p) =>
                setProgress((prev) => {
                  // Take the page the viewer reports; `fraction` is not
                  // invertible (see ReaderProgress.page).
                  const page = p.page ?? prev.page;
                  return prev.label === p.label
                    ? prev
                    : { page, fraction: p.fraction, label: p.label };
                })
              }
              onLocationChange={(page, off) =>
                onLocationChange?.(
                  page,
                  off,
                  source?.pageCount ?? 0,
                  // DOCX only — undefined for PDF, whose page numbers are
                  // already stable. This is what makes the position portable
                  // across re-pagination and across a switch to flowing text.
                  source?.blockForPage?.(page),
                )
              }
            />
          ) : (
            // The same ring as every other book and chapter load.
            <LoadingRing
              theme={pageTheme}
              title={book.title || undefined}
              label={tr("app.loadingBook")}
              surface={{ position: "absolute", inset: 0 }}
            />
          )}
        </div>
      </div>

      {/* bottom scrubber — shared with the reflow reader (seeks pages) */}
      {/* Bottom chrome. On a phone the panel tabs live down here with the
          scrubber — the EPUB reader has always put them within thumb reach and
          the fixed-page reader kept its four in the top bar, which is the main
          reason the two formats felt like different readers. Desktop keeps the
          tabs up top, where there is room and no thumb involved. */}
      {isMobile ? (
        // Arranged the way the reader chose (Tweaks.readerBar), the same
        // component the reflow reader uses. The page keeps clear of it by
        // its MEASURED height (see barHeight), since the styles differ.
        <ReaderBottomBar
          theme={theme}
          style={t.readerBar}
          rootRef={barRef}
          hidden={chromeHidden || readAloudOn}
          frame={{
            ...focus.pin("bottom"),
            ...barLayer,
            ...phoneBarMotion("bottom", chromeHidden || readAloudOn, reduced),
          }}
          listen={{
            active: readAloudOn,
            onToggle: () => void toggleListen(),
          }}
          slider={progressBar}
          place={{
            fraction: barFraction,
            title: progress.label || title,
            position: pageCounter,
            percent: `${fmt(Math.round(barFraction * 100))}%`,
          }}
          seek={{
            rtl: uiDir === "rtl",
            formatLabel: (f) => pageCounterFor(pageAt(f)),
            onSeek: (f) => viewerRef.current?.goToPage(pageAt(f)),
            ariaLabel: tr("reader.readingProgress"),
          }}
          active={panel}
          onOpen={openPanel}
          showProgress={showProgress}
          onToggleProgress={() => setShowProgress((v) => !v)}
        />
      ) : (
        // Arranged the way the reader chose, as in the reflow reader's
        // desktop bar (DesktopReaderBar). Pages, not chapters, are the steps.
        <DesktopReaderBar
          theme={focus.barTheme}
          pageDimmed={focus.pageDimmed}
          style={t.readerBar}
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
          slider={progressBar}
          bigSlider={cloneElement(progressBar, {
            size: "large",
            labelWidth: 0,
            padding: "44px 32px 16px",
          })}
          place={{
            fraction: barFraction,
            title: progress.label || title,
            position: pageCounter,
            percent: `${fmt(Math.round(barFraction * 100))}%`,
          }}
          seek={{
            rtl: uiDir === "rtl",
            formatLabel: (f) => pageCounterFor(pageAt(f)),
            onSeek: (f) => viewerRef.current?.goToPage(pageAt(f)),
            ariaLabel: tr("reader.readingProgress"),
          }}
          prev={{
            label: locale === "ar" ? "الصفحة السابقة" : "Previous page",
            onClick: () =>
              viewerRef.current?.goToPage(Math.max(0, progress.page - 1)),
            disabled: progress.page <= 0,
          }}
          next={{
            label: locale === "ar" ? "الصفحة التالية" : "Next page",
            onClick: () =>
              viewerRef.current?.goToPage(
                Math.min(total - 1, progress.page + 1),
              ),
            disabled: progress.page >= total - 1,
          }}
        />
      )}

      {/* The phone's focus furniture, as in the EPUB phone reader. */}
      {chromeHidden && (
        <FocusRail
          fillRef={focusFillRef}
          // Drawn straight on the page, with no bar behind it.
          theme={pageTheme}
          rtl={contentDir === "rtl"}
          initialFraction={progress.fraction}
        />
      )}
      {isMobile && focusOn && (
        <FocusLock
          theme={theme}
          label={tr("reader.exitFocusMode")}
          onExit={leaveFocus}
        />
      )}
      {isMobile && focusOn && pillUp && (
        <FocusPill
          theme={theme}
          title={tr("reader.focusMode")}
          hint={tr("reader.focusExitHint")}
          reduced={reduced}
        />
      )}
      {/* Android hands a full-screen edge swipe to the app as well as using
          it to bring the system bars back; without this strip a swipe up to
          leave the app flung the page. See MobileReader's twin. */}
      {chromeHidden && (
        <div
          aria-hidden
          data-system-edge
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "max(var(--safe-bottom), 28px)",
            touchAction: "none",
            zIndex: Z.readerChrome + 1,
          }}
        />
      )}

      {focus.hintVisible && (
        <FocusHint
          theme={theme}
          title={tr("reader.focusMode")}
          body={tr("reader.focusHintBody")}
          isAr={uiDir === "rtl"}
        />
      )}

      {/* Mobile panels: the same bottom sheet the reflow reader raises, at the
          same default snap. It stays mounted while it animates out, so `open`
          drives the exit rather than an unmount. Desktop uses the SideSheet
          mounted inside the viewer above. */}
      {isMobile && (
        <MobileSheet
          theme={theme}
          open={panel !== null}
          onClose={closePanel}
          height="82%"
          label={panelLabel}
        >
          <PanelSwitcher
            theme={panelTheme}
            panels={contentsPanels(t.readerBar, true)}
            active={panel}
            onSelect={setPanel}
          />
          <div style={{ flex: 1, overflow: "hidden", minHeight: 0 }}>
            {renderPanelBody()}
          </div>
        </MobileSheet>
      )}

      <FixedReadAloud
        theme={theme}
        // A PDF's print is black on white, and "Invert" turns the mark over
        // along with it.
        ink={book.kind === "pdf" ? "#000000" : pageInk}
        bookId={book.id}
        source={source}
        viewerRef={viewerRef}
        onManageVoices={onManageVoices}
      />

      {/* Highlighting popovers. Positioned from viewport-coordinate rects. */}
      {sel && (
        <SelectionPopover
          theme={theme}
          phone={isMobile}
          // Fixed pages turn, they don't scroll, so there is nothing
          // for the toolbar to follow — it keeps the rect it opened
          // with. (The reflowable readers pass a live re-measure.)
          anchor={{
            // Measured live, so it follows the text when the page scrolls.
            getAnchor: () =>
              viewerRef.current?.selectionBox() ??
              boxFromRect(sel.rect, contentDir),
            insets: popoverInsets,
            ...(isMobile
              ? {
                  // Clear of the handles' dots, which hang past the lines.
                  gap: HANDLE_CLEARANCE,
                }
              : null),
            held: selHeld,
          }}
          onPick={(color) => createFromSelection(color)}
          onAddNote={(color, note) => createFromSelection(color, note)}
          onCopy={() => copyText(sel.text)}
          onQuote={() => {
            quotePassage(sel.text, progress.page);
            dismissSelection();
          }}
          onDismiss={dismissSelection}
        />
      )}
      {activeHl && openHl && (
        <HighlightActionPopover
          theme={theme}
          themeKey={themeKey}
          phone={isMobile}
          highlight={openHl}
          note={noted?.note ?? ""}
          anchor={{
            getAnchor: () => boxFromRect(activeHl.rect, contentDir),
            insets: popoverInsets,
            held: selHeld,
          }}
          onDelete={() => {
            onDeleteHighlight(openHl.id);
            setActiveHl(null);
          }}
          onUpdateNote={(note) =>
            noted && onUpdateHighlightNote(noted.id, note)
          }
          onQuote={() => {
            quoteHl(openHl);
            setActiveHl(null);
          }}
          onUpdateColor={(color) => onUpdateHighlightColor(openHl.id, color)}
          onDismiss={() => setActiveHl(null)}
        />
      )}
    </div>
  );
}

function sourcePageCount(source: FixedPageSource | null): number {
  return source ? source.pageCount : 1;
}

function OutlinePanel({
  theme,
  outline,
  title,
  current,
  bookmarks,
  onRemoveBookmark,
  onJump,
  onClose,
  side,
  width,
}: {
  theme: Theme;
  outline: TocEntry[];
  title: string;
  current: number;
  /** In page order. */
  bookmarks: { bookmark: Bookmark; page: number }[];
  onRemoveBookmark: (b: Bookmark) => void;
  onJump: (page: number) => void;
  onClose: () => void;
  side?: "left" | "right";
  width?: number | string;
}) {
  const { tr, locale } = useI18n();
  const [tab, setTab] = useState<"contents" | "bookmarks">("contents");
  const count = formatNum(bookmarks.length, locale);
  return (
    <PanelShell
      theme={theme}
      title={tr("reader.toc")}
      subtitle={title || tr("common.untitled")}
      onClose={onClose}
      side={side}
      width={width}
    >
      <TabRow
        theme={theme}
        tabs={[
          { id: "contents", label: tr("bookmarks.contents") },
          {
            id: "bookmarks",
            label:
              bookmarks.length > 0
                ? tr("bookmarks.tabCount", { n: count })
                : tr("bookmarks.title"),
          },
        ]}
        active={tab}
        onSelect={setTab}
      />
      {tab === "bookmarks" ? (
        <BookmarkList
          theme={theme}
          items={bookmarks.map(({ bookmark, page }) => ({
            bookmark,
            title: tr("reader.pageNumber", {
              n: formatNum(page + 1, locale),
            }),
            current: page === current,
          }))}
          empty={tr("bookmarks.emptyPage")}
          onJump={(b) =>
            onJump(bookmarks.find((x) => x.bookmark === b)?.page ?? 0)
          }
          onRemove={onRemoveBookmark}
        />
      ) : (
        <div style={{ padding: "8px 6px" }}>
          {outline.length === 0 && (
            <div
              style={{
                padding: "32px 18px",
                textAlign: "center",
                color: theme.muted,
                fontSize: 12.5,
                lineHeight: 1.5,
              }}
            >
              {locale === "ar"
                ? "لا يحتوي هذا المستند على فهرس."
                : "This document has no contents."}
            </div>
          )}
          {outline.map((entry, i) => {
            const page = entry.dest.fmt === "page" ? entry.dest.page : 0;
            const active = page === current;
            return (
              <button
                key={i}
                onClick={() => onJump(page)}
                style={{
                  width: "100%",
                  textAlign: "start",
                  border: "none",
                  background: active ? theme.hover : "transparent",
                  padding: "11px 14px",
                  borderRadius: 8,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "baseline",
                  gap: 12,
                  color: theme.ink,
                  paddingInlineStart: 14 + entry.level * 14,
                }}
              >
                <span
                  style={{
                    fontFamily: FONT_SERIF_DISPLAY,
                    fontSize: 14.5,
                    fontStyle: "normal",
                    fontWeight: active ? 500 : 400,
                    color: theme.ink,
                    flex: 1,
                    lineHeight: 1.3,
                  }}
                >
                  {entry.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </PanelShell>
  );
}

function PageProgressBody({
  theme,
  page,
  total,
  fmt,
  isAr,
}: {
  theme: Theme;
  page: number;
  total: number;
  fmt: (n: number) => string;
  isAr: boolean;
}) {
  const pct = total > 0 ? Math.round(((page + 1) / total) * 100) : 0;
  return (
    <div style={{ padding: 22, textAlign: "center" }}>
      <div
        style={{
          width: 132,
          height: 132,
          margin: "6px auto 16px",
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          background: `conic-gradient(${theme.accent} ${pct}%, ${theme.rule} 0)`,
        }}
      >
        <div
          style={{
            width: 104,
            height: 104,
            borderRadius: "50%",
            background: theme.raised,
            display: "grid",
            placeItems: "center",
            fontSize: 24,
            fontWeight: 700,
            color: theme.ink,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {isAr ? `٪${fmt(pct)}` : `${pct}%`}
        </div>
      </div>
      <div style={{ color: theme.muted, fontSize: 13.5 }}>
        {isAr
          ? `صفحة ${fmt(page + 1)} من ${fmt(total)}`
          : `Page ${fmt(page + 1)} of ${fmt(total)}`}
      </div>
    </div>
  );
}
