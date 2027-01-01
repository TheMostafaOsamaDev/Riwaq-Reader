// Streaming reader for source novels — uses the same DesktopReader /
// MobileReader the local library uses, so the user gets every feature
// they're used to (typography, RTL, panels, highlights, TOC, paginated
// vs. scroll modes) without us forking the reading surface.
//
// How it works:
//   1. On mount, obtain the novel metadata + chapter list. It comes from the
//      on-disk snapshot (library novels), the session cache the novel page
//      just filled (Store novels), or source.getNovel as a last resort — so
//      opening from the novel page usually costs no getNovel round trip. A
//      lazy-volume source (cenele) returns volumes with no chapters; rather
//      than wait for EVERY volume up front, only the prefix needed to place
//      the chapter being opened is loaded before the reader appears, and the
//      remaining volumes stream in in the background (appended in source
//      order, so flat chapter numbering never shifts). See the load effect.
//   2. Construct a "virtual" EpubBook — every chapter starts with
//      paragraphs:[] (no content yet). Title/href are populated so the
//      TOC + chapter labels work immediately.
//   3. Render DesktopReader / MobileReader with the virtual book.
//   4. When the user navigates to a chapter (initial open or
//      onChapterChange), check the cache. If absent, call
//      source.getChapterContent, convert SourceLine[] → ChapterItem[],
//      then replace that chapter in the book object (bumping its `id`
//      so React's key-based reconciliation re-mounts BookBody).
//   5. Persistence: currentChapter, paragraph index, and highlights are
//      saved to localStorage under a key derived from sourceId + novel
//      URL. Cleared per-novel only — closing the reader leaves them.
//
// Highlights pose a subtle challenge: the library reader's highlight
// callbacks write to `books/<id>/state.json` on disk. For streaming we
// have no on-disk book, so we provide alternative callbacks that pipe
// through localStorage. The callbacks have the same signature, so
// DesktopReader doesn't know the difference.

import { type Bookmark, parseBookmarks } from "../reader/bookmarks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DesktopReader } from "./DesktopReader";
import { MobileReader } from "./MobileReader";
import { Icon } from "./Icon";
import type { ChapterItem, EpubBook, EpubChapter } from "../epub/types";
import type { BookState, Highlight } from "../store/library";
import { getSource } from "../sources/registry";
import { useLoadedExtensions } from "../sources/useExtensions";
import { loadMissingVolumes } from "../sources/lazyVolumes";
import {
  loadNovel as loadCachedNovel,
  peekNovel,
  setNovel as cacheNovel,
} from "../sources/sessionCache";
import {
  findSourceEntry,
  updateBookProgress,
  updateSourceReadingPosition,
} from "../store/library";
import { recolorHighlight } from "../reader/recolorHighlight";
import { looseNovelId } from "../profile/activity";
import { useReadingTarget } from "../profile/tracker";
import {
  chapterImageSrc,
  markChapterRead,
  chapterIsDownloaded,
  readChapterContent,
  readSnapshot,
  setVolumeChapters,
  snapshotToSourceNovel,
} from "../store/sourceLibrary";
import type {
  Source,
  SourceChapter,
  SourceLine,
  SourceNovel,
  SourceVolume,
} from "../sources/types";
import {
  FONT_STACKS,
  isDarkTheme,
  type Theme,
  type ThemeKey,
  withAlpha,
  Z,
  Z_LOCAL,
} from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import type {
  ActivePanel,
  OnParagraphChange,
  TocVolume,
  Tweaks,
} from "../types/reader";
import type { HighlightColor } from "../styles/tokens";
import {
  categoryDefault,
  resolveReaderTheme,
  sanitizeReaderTheme,
  type ReaderThemeSelection,
} from "../styles/readerThemes";
import { LoadingRing } from "./LoadingRing";
import { migrateStorageKey } from "../lib/legacyStorage";
import { chapterOverlay } from "./sourceChapterStatus";
import { log as devLog } from "../lib/devLog";
import { useReseedOnChange } from "../hooks/useReseedOnChange";
import {
  readAloud,
  stopReadAloud,
  updateReadAloudBook,
} from "../readAloud/controller";
import { ReadAloudLayer } from "../readAloud/ReadAloudLayer";
import { goSettingsCategory } from "../store/navigation";

interface Props {
  themeKey: ThemeKey;
  t: Tweaks;
  setTweak: <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => void;
  layout: "desktop" | "mobile";
  sourceId: string;
  novelUrl: string;
  startChapterId?: number;
  /** Report the colour behind the phone's status/nav bar while this reader is
   *  on screen (its own reader theme, not the app appearance), and `null` on
   *  unmount so the app can restore its bar. See App's status-bar effect. */
  onStatusBar?: (v: { theme: Theme; darkIcons: boolean } | null) => void;
  onClose: () => void;
}

interface ChapterStub {
  /** Source-assigned chapter id (1..N inside this novel) — used by
   *  caller's "open at chapter X" intent and by the cache key. */
  sourceId: number;
  title: string;
  url: string;
}

export function SourceStreamReader({
  themeKey,
  t,
  setTweak,
  layout,
  sourceId,
  novelUrl,
  startChapterId,
  onStatusBar,
  onClose,
}: Props) {
  // Loaded from here as well as from the Store's mount: this reader opens
  // straight from a library card, so on a cold launch where the Store was
  // never visited `getSource` answered null and every undownloaded chapter
  // reported "this chapter needs its extension" even though the extension
  // was installed and fine. `revision` re-reads it when the load commits.
  // See sources/useExtensions.ts for why the load starts here and not at
  // app startup.
  const revision = useLoadedExtensions();
  const source = useMemo<Source | null>(
    () => getSource(sourceId),
    [sourceId, revision],
  );
  // UI locale/direction for this reader's OWN chrome (the fixed-pane
  // loading/error overlays below, and the wrapper around DesktopReader /
  // MobileReader). The scraped chapter content stays independent — its
  // direction is set by DesktopReader/MobileReader/BookBody from the
  // book's own language, never from `dir` here.
  const { tr, dir } = useI18n();

  // Per-book reader theme for this streaming read — the look of the PAGE, kept
  // separate from the app appearance. Seeded from the current app theme, then
  // persisted per novel in this reader's own localStorage state (mirrors a
  // library book's BookState.readerTheme).
  const [readerThemeSel, setReaderThemeSel] = useState<ReaderThemeSelection>(
    // The saved one from the first frame, not once the novel has loaded:
    // otherwise the page opens in the app's colours and then changes.
    () => {
      const key = streamStateKey(sourceId, novelUrl);
      migrateStorageKey(key);
      return readPersisted(key)?.readerTheme ?? categoryDefault(themeKey);
    },
  );
  const { theme: readerTheme, themeKey: readerThemeKey } =
    resolveReaderTheme(readerThemeSel);

  // Drive the native status/notch bar from the reader theme while this reader is
  // on screen (so a black OLED page isn't topped by a pale notch with invisible
  // icons). Cleared on unmount so the shell falls back to the app appearance.
  useEffect(() => {
    onStatusBar?.({
      theme: readerTheme,
      darkIcons: !isDarkTheme(readerThemeKey),
    });
    return () => onStatusBar?.(null);
  }, [onStatusBar, readerTheme, readerThemeKey]);

  // Novel-level load state. Three top-level slices because they all
  // change together: when the index page resolves, we set `novel`,
  // `book`, and `flat` in one render. Errors short-circuit all three.
  const [novel, setNovel] = useState<SourceNovel | null>(null);
  const [book, setBook] = useState<EpubBook | null>(null);
  const [flat, setFlat] = useState<ChapterStub[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Set while a lazy source's missing volumes load. */
  const [volumeProgress, setVolumeProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  // Per-chapter content cache. Populated as chapters are fetched. Keyed
  // by the spine index (0..N-1) — same key the reader passes around.
  const cacheRef = useRef<Map<number, ChapterItem[]>>(new Map());

  // Reading position + highlights. Persisted to localStorage so the
  // user resumes where they left off. Highlights are session-scoped
  // (lost if you uninstall the app) — they don't sync with the
  // library's per-book state.json. That's intentional: streaming is
  // ephemeral, persistence is what "Add to library" is for.
  const [currentChapter, setCurrentChapter] = useState(0);
  const [paragraphIndex, setParagraphIndex] = useState(0);
  const [paragraphOffset, setParagraphOffset] = useState(0);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [resumeParagraph, setResumeParagraph] = useState(0);
  const [resumeOffset, setResumeOffset] = useState(0);
  // The layout prop swaps MobileReader for DesktopReader below, and the fresh
  // one starts at the resume hint. Hand it the live position, not the place
  // this chapter was opened at (see useReseedOnChange).
  useReseedOnChange(layout, () => {
    setResumeParagraph(paragraphIndex);
    setResumeOffset(paragraphOffset);
  });
  const [jumpNonce, setJumpNonce] = useState(0);
  // Per-chapter-index, not a shared flag: the effect below fetches the chapter
  // being read AND prefetches the next one at the same time, so a single
  // boolean was answered by whichever finished first. See chapterOverlay.
  /** Whether the NEXT chapter can be opened without the network, for the
   *  end-of-chapter card. Left undefined until known, so the card says
   *  nothing rather than promising something it has not checked. */
  const [nextAvailability, setNextAvailability] = useState<
    "device" | "online" | undefined
  >(undefined);
  const [inFlight, setInFlight] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [chapterErrors, setChapterErrors] = useState<
    ReadonlyMap<number, string>
  >(() => new Map());

  const [activePanel, setActivePanel] = useState<ActivePanel>(null);

  const persistKey = useMemo(
    () => streamStateKey(sourceId, novelUrl),
    [sourceId, novelUrl],
  );

  // Volume ranges over the flattened spine, for the reader's Contents panel.
  // `flat` is built by walking `novel.volumes` in order and buildVirtualBook
  // numbers those chapters 0..N-1, so a running offset reproduces exactly the
  // `order`s the reader works in. Volumes a lazy source hasn't fetched yet
  // contribute no chapters and so get no range.
  const tocVolumes = useMemo<TocVolume[] | undefined>(() => {
    if (!novel) return undefined;
    const out: TocVolume[] = [];
    let offset = 0;
    novel.volumes.forEach((v, i) => {
      if (v.chapters.length === 0) return;
      out.push({
        id: `vol:${v.id}`,
        title: v.title.trim() || tr("novel.volumeFallback", { n: i + 1 }),
        start: offset,
        end: offset + v.chapters.length - 1,
      });
      offset += v.chapters.length;
    });
    // Sources with no volumes of their own return one pseudo-volume covering
    // everything. Grouping a whole novel under a single header just adds a row
    // that can hide the entire book, so those fall back to an ungrouped list.
    return out.length >= 2 ? out : undefined;
  }, [novel, tr]);

  // Library entry id, if this novel is on the shelf. When set, the
  // reader prefers offline content from `chapters/<id>/content.json`
  // and persists read flags into source.json. When null, the reader
  // behaves identically to the pre-library streaming mode (network
  // fetches, localStorage state).
  //
  // `undefined` means "not looked up yet"; the load below waits for it.
  const [libraryEntryId, setLibraryEntryId] = useState<
    string | null | undefined
  >(undefined);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let id: string | null = null;
      try {
        id = (await findSourceEntry(sourceId, novelUrl))?.id ?? null;
      } catch {
        // A failed index read must not strand the reader at "not looked
        // up yet" forever — treat it as "not in the library", which is
        // the pre-existing behaviour for every other failure here.
        id = null;
      }
      if (!cancelled) setLibraryEntryId(id);
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceId, novelUrl]);

  // ── load novel + chapter stubs ──────────────────────────────────────────
  //
  // Opening a chapter used to block the whole reading surface behind the
  // ring until THREE things finished in series: getNovel, then — for a lazy
  // source — EVERY volume's chapter list (the "loading volumes 3/14" wait,
  // 10s+ on a big novel), then the chapter's own content. Two of those are
  // avoidable up front:
  //   - getNovel is served from the session cache / on-disk snapshot: the
  //     novel page we came from already fetched it a moment ago.
  //   - a lazy source's volumes are loaded INCREMENTALLY: only the prefix of
  //     volumes needed to place the chapter being opened at a stable flat
  //     index is awaited before the reader appears; the rest stream in in
  //     the background. Volumes are always committed in source order and
  //     appended, so an earlier chapter's flat index — the key the content
  //     cache, the saved position and the Contents panel all use — never
  //     shifts under the reader.
  useEffect(() => {
    // Wait for the library lookup: it decides between the snapshot and the
    // site. With no extension the snapshot is the only way to build a book,
    // and with a lazy one the site can mean a request per 50 chapters that
    // the snapshot may already hold. The lookup is a local index read.
    if (libraryEntryId === undefined) return;
    let cancelled = false;
    // A library novel keeps each volume it fetches, so the next open reads
    // it from disk. Not awaited, and a failure only costs the next open a
    // refetch — this one already has the chapters.
    const saveVolume = libraryEntryId
      ? (volumeId: number, chapters: SourceChapter[]) => {
          setVolumeChapters(libraryEntryId, volumeId, chapters).catch((e) =>
            devLog("volumes:saveError", {
              volumeId,
              message: e instanceof Error ? e.message : String(e),
            }),
          );
        }
      : undefined;

    migrateStorageKey(persistKey);
    const persisted = readPersisted(persistKey);

    // Build the reader from a chapter listing, restore the saved position,
    // and stamp the library entry. `fullCount` is the denominator for
    // progress — the whole novel, even when only a prefix of volumes has
    // been flattened so far.
    const showSpine = (
      novelObj: SourceNovel,
      flatList: ChapterStub[],
      initialIdx: number,
      fullCount: number,
    ) => {
      setNovel(novelObj);
      setFlat(flatList);
      setBook(buildVirtualBook(sourceId, novelUrl, novelObj, flatList));
      if (persisted?.highlights) setHighlights(persisted.highlights);
      if (persisted?.bookmarks) setBookmarks(persisted.bookmarks);
      if (persisted?.readerTheme) setReaderThemeSel(persisted.readerTheme);
      setCurrentChapter(initialIdx);
      setParagraphIndex(persisted?.paragraphIndex ?? 0);
      setParagraphOffset(persisted?.paragraphOffset ?? 0);
      setResumeParagraph(persisted?.paragraphIndex ?? 0);
      setResumeOffset(persisted?.paragraphOffset ?? 0);
      // Stamp lastReadAt + progress on the library entry so the Library's
      // "Continue reading" hero (and the auto-"Reading" tab) surface this
      // novel the moment it's opened — mirroring openBook → markBookOpened
      // for local EPUBs. Library-backed novels only; pure streaming
      // sessions are ephemeral and have no entry to update.
      if (libraryEntryId) {
        void updateSourceReadingPosition(libraryEntryId, initialIdx, fullCount);
      }
    };

    (async () => {
      try {
        // Library-backed novels read from the persisted snapshot
        // first — the chapter listing is then identical to what the
        // detail view shows, and the reader works fully offline if
        // the relevant chapters are already downloaded. Store-side
        // opens reuse the session cache the novel page just filled, so
        // no getNovel round trip happens here either.
        let base: SourceNovel | null = null;
        if (libraryEntryId) {
          const snap = await readSnapshot(libraryEntryId);
          if (snap) base = snapshotToSourceNovel(snap);
        }
        if (!base) base = peekNovel(sourceId, novelUrl)?.value ?? null;
        const fromSite = !base && !!source;
        if (!base && source) {
          base = await loadCachedNovel(source, sourceId, novelUrl);
        }
        if (cancelled) return;
        if (!base) {
          // No snapshot and no extension: the novel page says the same
          // thing, and there is nothing here to read.
          setLoadError(tr("store.notInstalled", { sourceId }));
          return;
        }

        const getVC = source?.getVolumeChapters?.bind(source);
        const lazy = source?.hasLazyVolumes === true && !!getVC;
        const anyMissing = base.volumes.some(isMissingVolume);
        const fullCount = base.volumes.reduce(
          (a, v) => a + (v.chapters.length || v.chapterCount || 0),
          0,
        );

        // ── non-incremental path ──────────────────────────────────────────
        // A non-lazy source (getNovel already returned every chapter),
        // nothing missing, or no extension to fetch with: fill whatever is
        // missing, then show the finished spine, exactly as before.
        if (!lazy || !anyMissing || !source) {
          let full = base;
          if (source) {
            full = await loadMissingVolumes(source, novelUrl, base, {
              warm: fromSite,
              isCancelled: () => cancelled,
              onProgress: (done, total) => {
                if (!cancelled) setVolumeProgress({ done, total });
              },
              onVolume: saveVolume,
            });
            if (cancelled) return;
          }
          const flatList = flattenVolumes(full.volumes);
          if (flatList.length === 0) {
            setLoadError(tr("stream.noChapters"));
            return;
          }
          if (!libraryEntryId) cacheNovel(sourceId, novelUrl, full);
          const initialIdx = resolveInitialIndex(
            flatList,
            startChapterId,
            persisted?.currentChapter,
          );
          showSpine(full, flatList, initialIdx, flatList.length);
          return;
        }

        // ── incremental (lazy) path ───────────────────────────────────────
        const vols = base.volumes.slice();
        let fetchedAnyVolume = false;
        const loadVol = async (i: number) => {
          if (!isMissingVolume(vols[i])) return;
          const chapters = await getVC(novelUrl, vols[i]);
          vols[i] = { ...vols[i], chapters };
          fetchedAnyVolume = true;
          saveVolume?.(vols[i].id, chapters);
        };

        // Resolve how far the prefix must reach, and the target flat index.
        let prefixEnd = -1;
        let targetFlat = 0;
        if (startChapterId !== undefined) {
          let before = 0;
          let found = false;
          for (let i = 0; i < vols.length && !cancelled; i++) {
            await loadVol(i);
            prefixEnd = i;
            const local = vols[i].chapters.findIndex(
              (c) => c.id === startChapterId,
            );
            if (local >= 0) {
              targetFlat = before + local;
              found = true;
              break;
            }
            before += vols[i].chapters.length;
          }
          if (cancelled) return;
          if (!found) targetFlat = 0; // stale id: all loaded, land at the top
        } else {
          const want = persisted?.currentChapter ?? 0;
          let count = 0;
          for (let i = 0; i < vols.length && !cancelled; i++) {
            await loadVol(i);
            prefixEnd = i;
            count += vols[i].chapters.length;
            if (count > want) break;
          }
          if (cancelled) return;
          targetFlat = Math.max(0, Math.min(count - 1, want));
        }

        const prefixFlat = flattenVolumes(vols.slice(0, prefixEnd + 1));
        if (prefixFlat.length === 0) {
          // Every volume we loaded is empty — the whole novel is (the loops
          // only break early on a non-empty prefix, so reaching here means
          // they ran to the end).
          setLoadError(tr("stream.noChapters"));
          return;
        }
        const initialIdx = Math.max(
          0,
          Math.min(prefixFlat.length - 1, targetFlat),
        );
        // Slice so the object handed to React state / the cache never aliases
        // the mutable `vols` the background loader writes into.
        const novelPrefix = { ...base, volumes: vols.slice() };
        if (!libraryEntryId) cacheNovel(sourceId, novelUrl, novelPrefix);
        showSpine(novelPrefix, prefixFlat, initialIdx, fullCount);

        // Stream the remaining volumes in, in source order, appending to the
        // spine so nothing already on screen is renumbered. The reader is
        // interactive throughout.
        if (prefixEnd < vols.length - 1) {
          void loadRemainingVolumes(getVC, novelUrl, vols, prefixEnd + 1, {
            warm: fromSite || fetchedAnyVolume,
            isCancelled: () => cancelled,
            saveVolume,
            onVolume: (chapters) => {
              const stubs = chaptersToStubs(chapters);
              setFlat((prev) => [...prev, ...stubs]);
              setBook((prev) => appendChapters(prev, stubs));
              const updated = { ...base, volumes: vols.slice() };
              setNovel(updated);
              if (!libraryEntryId) cacheNovel(sourceId, novelUrl, updated);
            },
          });
        }
      } catch (e) {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    source,
    novelUrl,
    sourceId,
    startChapterId,
    persistKey,
    libraryEntryId,
    tr,
  ]);

  // ── fetch a specific chapter's content (cached) ─────────────────────────
  // Splices new chapter items into the book by producing a fresh object
  // tree (immutable update): new chapters array, new chapter object with
  // bumped `id`. The bumped id flips React's BookBody key so the empty
  // initial render gets replaced when content arrives.
  const fetchChapter = useCallback(
    async (idx: number) => {
      const cached = cacheRef.current.get(idx);
      if (cached) {
        devLog("fetch:cacheHit", { idx, items: cached.length });
        setBook((prev) => spliceChapter(prev, idx, cached));
        return;
      }
      const stub = flat[idx];
      if (!stub) {
        devLog("fetch:noStub", { idx });
        return;
      }
      devLog("fetch:start", { idx, sourceId: stub.sourceId });
      setInFlight((prev) => {
        const next = new Set(prev);
        next.add(idx);
        return next;
      });
      setChapterErrors((prev) => {
        if (!prev.has(idx)) return prev;
        const next = new Map(prev);
        next.delete(idx);
        return next;
      });
      try {
        // Local-first: if the chapter has been downloaded into the
        // library entry, read its content.json from disk and rewrite
        // image basenames to asset:// URLs. Falls back to a network
        // fetch when the chapter isn't on disk OR when we don't have
        // a library entry to consult.
        let items: ChapterItem[] | null = null;
        if (libraryEntryId) {
          const local = await readChapterContent(libraryEntryId, stub.sourceId);
          if (local) {
            items = await persistedLinesToChapterItems(
              libraryEntryId,
              stub.sourceId,
              local.lines,
            );
          }
        }
        if (!items) {
          if (!source) {
            // Downloaded chapters got their content above and never reach
            // here. This one is only on the site, and the extension that
            // knew how to read that site is gone — say so on the page
            // instead of leaving a chapter that never finishes loading.
            throw new Error(
              tr("stream.chapterNeedsExtension", { source: sourceId }),
            );
          }
          const lines = await source.getChapterContent({
            id: stub.sourceId,
            title: stub.title,
            url: stub.url,
            lines: [],
          });
          items = await sourceLinesToChapterItems(lines, source);
        }
        cacheRef.current.set(idx, items);
        devLog("fetch:done", { idx, items: items.length });
        setBook((prev) => spliceChapter(prev, idx, items!));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        devLog("fetch:error", { idx, message });
        setChapterErrors((prev) => new Map(prev).set(idx, message));
      } finally {
        setInFlight((prev) => {
          if (!prev.has(idx)) return prev;
          const next = new Set(prev);
          next.delete(idx);
          return next;
        });
      }
    },
    [source, sourceId, flat, libraryEntryId, tr],
  );

  // Resolve the next chapter's availability whenever the position moves. A
  // chapter already in the session cache is instant; otherwise ask the disk,
  // since a downloaded chapter opens without a round trip and an undownloaded
  // one does not.
  useEffect(() => {
    if (!book) return;
    const next = currentChapter + 1;
    if (next >= book.chapters.length) {
      setNextAvailability(undefined);
      return;
    }
    if (cacheRef.current.has(next)) {
      setNextAvailability("device");
      return;
    }
    const stub = flat[next];
    // "online" is a promise the card makes on this reader's behalf, so it
    // is only honest while there is an extension to keep it. Undefined
    // makes the card say nothing rather than offer a chapter that cannot
    // be fetched.
    const ifStreamable = source ? ("online" as const) : undefined;
    if (!libraryEntryId || !stub) {
      setNextAvailability(ifStreamable);
      return;
    }
    let cancelled = false;
    void chapterIsDownloaded(libraryEntryId, stub.sourceId).then((on) => {
      if (!cancelled) setNextAvailability(on ? "device" : ifStreamable);
    });
    return () => {
      cancelled = true;
    };
  }, [book, currentChapter, flat, libraryEntryId, source]);

  // Fetch on chapter change + prefetch the next one in the background.
  useEffect(() => {
    if (!book) return;
    void fetchChapter(currentChapter);
    // Prefetch — don't await, don't surface errors here. Next-chapter
    // load becomes instant when the user advances naturally.
    if (currentChapter + 1 < book.chapters.length) {
      void fetchChapter(currentChapter + 1);
    }
  }, [book, currentChapter, fetchChapter]);

  // ── persistence ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!book) return;
    writePersisted(persistKey, {
      currentChapter,
      paragraphIndex,
      paragraphOffset,
      highlights,
      bookmarks,
      readerTheme: readerThemeSel,
    });
  }, [
    book,
    persistKey,
    currentChapter,
    paragraphIndex,
    paragraphOffset,
    highlights,
    bookmarks,
    readerThemeSel,
  ]);

  // ── read aloud ─────────────────────────────────────────────────────────
  // The session reads from the book it was started with; chapters fetched
  // since then reach it here. Closing the stream ends the session.
  useEffect(() => {
    if (book) updateReadAloudBook(book);
  }, [book]);
  // A novel that isn't in the library still counts as reading; it moves to
  // the library entry if it is added later (see foldLooseNovels).
  useReadingTarget(
    book && libraryEntryId !== undefined
      ? {
          id: libraryEntryId ?? looseNovelId(novelUrl),
          title: book.title,
          author: book.author,
          progress: () =>
            (currentChapter + 1) / Math.max(1, book.chapters.length),
          aloudId: book.id,
        }
      : null,
  );
  const bookIdRef = useRef<string | null>(null);
  bookIdRef.current = book?.id ?? null;
  useEffect(
    () => () => {
      const s = readAloud.state;
      if (s.active && s.bookId === bookIdRef.current) stopReadAloud();
    },
    [],
  );

  // ── reader callbacks ───────────────────────────────────────────────────
  const onChapterChange = useCallback(
    (order: number) => {
      if (!book) return;
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, order));
      // Mark the chapter we're leaving as read — moving forward (or
      // backward) past a chapter is a strong "I've engaged with this"
      // signal, the same intent the existing library reader uses for
      // updateReadingPosition. Only persist when this novel has a
      // library entry; pure streaming sessions are ephemeral.
      const prev = currentChapter;
      if (libraryEntryId && prev !== clamped) {
        const stub = flat[prev];
        if (stub) {
          void markChapterRead(libraryEntryId, stub.sourceId);
        }
      }
      // Advance the library entry's lastReadAt + progress to the chapter the
      // user just moved to, so "Continue reading" tracks the streaming reader
      // the same way updateReadingPosition tracks the local reader.
      if (libraryEntryId) {
        void updateSourceReadingPosition(
          libraryEntryId,
          clamped,
          book.chapters.length,
        );
      }
      setCurrentChapter(clamped);
      // New chapter starts at the top — match the library reader's
      // behavior so the user never lands halfway through chapter N+1
      // after pressing next-chapter.
      setResumeParagraph(0);
      setParagraphIndex(0);
      setResumeOffset(0);
      setParagraphOffset(0);
    },
    [book, currentChapter, libraryEntryId, flat],
  );

  // Read aloud moves the page to the paragraph being spoken.
  const followReadAloud = useCallback(
    (chapter: number, index: number) => {
      if (chapter !== currentChapter) onChapterChange(chapter);
      setResumeParagraph(index);
      setResumeOffset(0);
      setJumpNonce((n) => n + 1);
    },
    [currentChapter, onChapterChange],
  );
  const manageVoices = useCallback(() => goSettingsCategory("readAloud"), []);

  const onParagraphChange = useCallback<OnParagraphChange>(
    (idx, offset = 0, report) => {
      setParagraphIndex(idx);
      setParagraphOffset(offset);
      if (!book) return;
      if (report?.final) {
        // The reader's last report arrives as it unmounts — the same commit
        // that unmounts this component — and the state above is then dropped
        // before the persistence effect can write it. Write it straight
        // through, with the library card's progress (reader/bookProgress.ts).
        writePersisted(persistKey, {
          currentChapter,
          paragraphIndex: idx,
          paragraphOffset: offset,
          highlights,
          bookmarks,
          readerTheme: readerThemeSel,
        });
        if (libraryEntryId && report.bookFraction !== undefined)
          void updateBookProgress(libraryEntryId, report.bookFraction);
      }
      if (!libraryEntryId) return;
      // Reaching the end of a chapter is the second "read" signal — the user
      // scrolled all the way through. Persisted here too so a chapter the user
      // finishes without advancing to the next (the last chapter, or pausing
      // at the end) still gets dimmed in the volumes accordion.
      //
      // "The end" is the reader saying the chapter's last line is on screen.
      // The reported paragraph is the one at the TOP of the screen, and the
      // last one never gets there: scrolled to the very bottom it read 166 of
      // 169, so a chapter finished by scrolling was never marked. Reports
      // that carry no fraction (the paginated view) keep the paragraph rule.
      const ch = book.chapters[currentChapter];
      if (!ch) return;
      const last = (ch.paragraphs?.length ?? 0) - 1;
      const reachedEnd =
        report?.chapterFraction !== undefined
          ? report.chapterFraction >= 1
          : last >= 0 && idx >= last;
      if (reachedEnd) {
        const stub = flat[currentChapter];
        if (stub) {
          void markChapterRead(libraryEntryId, stub.sourceId);
        }
      }
    },
    [
      book,
      currentChapter,
      libraryEntryId,
      flat,
      persistKey,
      highlights,
      bookmarks,
      readerThemeSel,
    ],
  );

  // Reports are taken only from the reader of the CURRENT layout. On a flip
  // the outgoing reader's last report is measured after its text has
  // reflowed to the new size, and would be saved over the real position —
  // the same guard as App's `reportFrom`. Read through a ref, so a report
  // landing in the flip's own commit is judged by the layout it lands in.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const reportFrom = useMemo(
    (): { mobile: OnParagraphChange; desktop: OnParagraphChange } => ({
      mobile: (...report) => {
        if (layoutRef.current === "mobile") onParagraphChange(...report);
      },
      desktop: (...report) => {
        if (layoutRef.current === "desktop") onParagraphChange(...report);
      },
    }),
    [onParagraphChange],
  );

  const onCreateHighlight = useCallback(
    (input: {
      chapter: number;
      paragraphIndex: number;
      charStart: number;
      charEnd: number;
      text: string;
      color: HighlightColor;
      note?: string;
    }) => {
      const id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `h-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setHighlights((prev) => [...prev, { ...input, id, ts: Date.now() }]);
    },
    [],
  );

  const onDeleteHighlight = useCallback((id: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const onUpdateHighlightNote = useCallback((id: string, note: string) => {
    const trimmed = note.trim();
    setHighlights((prev) =>
      prev.map((h) =>
        h.id === id
          ? { ...h, note: trimmed.length > 0 ? trimmed : undefined }
          : h,
      ),
    );
  }, []);

  const onUpdateHighlightColor = useCallback(
    (id: string, color: HighlightColor) =>
      setHighlights((prev) => recolorHighlight(prev, id, color)),
    [],
  );

  const onJumpToHighlight = useCallback(
    (h: Pick<Highlight, "chapter" | "paragraphIndex">) => {
      if (!book) return;
      setCurrentChapter(h.chapter);
      setResumeParagraph(h.paragraphIndex);
      setParagraphIndex(h.paragraphIndex);
      // A highlight jump lands at the paragraph's top, not a stale offset.
      setResumeOffset(0);
      setParagraphOffset(0);
      // Bump even on same-chapter, same-paragraph jumps so the reader's
      // scroll effect re-fires and lands on the highlight.
      setJumpNonce((n) => n + 1);
    },
    [book],
  );

  // Esc closes the streaming reader (matching the rest of the panels'
  // conventions).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The loading ring for the whole novel, and for one chapter.
  const paneLoading = !loadError && (!book || !novel);
  const currentItems = book?.chapters[currentChapter]?.paragraphs ?? [];
  const overlay = chapterOverlay(
    currentChapter,
    currentItems.length,
    // Spliced in, so an empty chapter is empty on the site too. By identity:
    // a rebuilt spine starts empty again while the cache still has the text.
    cacheRef.current.get(currentChapter) === currentItems,
    inFlight,
    chapterErrors,
  );
  const chapterLoading = !!book && !!novel && overlay.kind === "loading";
  const paneLabel =
    volumeProgress && volumeProgress.total > 1
      ? tr("stream.loadingVolumes", {
          done: volumeProgress.done,
          total: volumeProgress.total,
        })
      : tr("stream.loadingNovel");
  const paneRingEl = paneLoading ? (
    <LoadingRing
      key="pane-ring"
      theme={readerTheme}
      label={paneLabel}
      surface={{
        position: "fixed",
        inset: 0,
        zIndex: Z.menu,
        background: readerTheme.bg,
      }}
    />
  ) : null;

  // ── render ──────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <FullPaneError
        theme={readerTheme}
        message={loadError}
        onClose={onClose}
      />
    );
  }
  if (!book || !novel) {
    // A single volume says nothing a count would add; several can take
    // seconds, and a moving count shows the wait is going somewhere (the
    // ring's label, `paneLabel` above).
    return <>{paneRingEl}</>;
  }

  const state: BookState = {
    bookId: book.id,
    currentChapter,
    paragraphIndex,
    highlights,
    bookmarks,
  };

  return (
    <>
      {paneRingEl}
      <div
        // Reader CHROME (this wrapper, plus the chapter loading/error
        // overlays below) follows the UI language. DesktopReader /
        // MobileReader set their own `dir={dir}` on their own root too
        // (belt-and-suspenders — see their own comments); the scraped
        // chapter CONTENT they render sets its own direction further down,
        // independent of this `dir`, from the book's own language.
        dir={dir}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: Z.menu,
          background: readerTheme.bg,
        }}
      >
        {layout === "mobile" ? (
          <MobileReader
            theme={readerTheme}
            themeKey={readerThemeKey}
            readerThemeSel={readerThemeSel}
            onReaderThemeChange={setReaderThemeSel}
            t={t}
            setTweak={setTweak}
            book={book}
            state={state}
            currentChapter={currentChapter}
            resumeParagraph={resumeParagraph}
            resumeOffset={resumeOffset}
            jumpNonce={jumpNonce}
            onChapterChange={onChapterChange}
            onParagraphChange={reportFrom.mobile}
            onCreateHighlight={onCreateHighlight}
            onDeleteHighlight={onDeleteHighlight}
            onUpdateHighlightNote={onUpdateHighlightNote}
            onUpdateHighlightColor={onUpdateHighlightColor}
            onJumpToHighlight={onJumpToHighlight}
            onBookmarksChange={setBookmarks}
            tocVolumes={tocVolumes}
            nextChapterAvailability={nextAvailability}
            onBack={onClose}
          />
        ) : (
          <DesktopReader
            theme={readerTheme}
            themeKey={readerThemeKey}
            readerThemeSel={readerThemeSel}
            onReaderThemeChange={setReaderThemeSel}
            t={t}
            setTweak={setTweak}
            book={book}
            state={state}
            currentChapter={currentChapter}
            resumeParagraph={resumeParagraph}
            resumeOffset={resumeOffset}
            jumpNonce={jumpNonce}
            onChapterChange={onChapterChange}
            onParagraphChange={reportFrom.desktop}
            onCreateHighlight={onCreateHighlight}
            onDeleteHighlight={onDeleteHighlight}
            onUpdateHighlightNote={onUpdateHighlightNote}
            onUpdateHighlightColor={onUpdateHighlightColor}
            onJumpToHighlight={onJumpToHighlight}
            onBookmarksChange={setBookmarks}
            tocVolumes={tocVolumes}
            nextChapterAvailability={nextAvailability}
            activePanel={activePanel}
            setActivePanel={setActivePanel}
            onBack={onClose}
          />
        )}

        <ReadAloudLayer
          theme={readerTheme}
          currentChapter={currentChapter}
          onFollow={followReadAloud}
          onManageVoices={manageVoices}
        />

        {chapterLoading && (
          <LoadingRing
            theme={readerTheme}
            title={book.chapters[currentChapter]?.title}
            label={tr("stream.loadingChapter")}
            surface={{
              position: "absolute",
              inset: 0,
              zIndex: Z_LOCAL.base,
              background: readerTheme.bg,
              pointerEvents: "none",
            }}
          />
        )}
        <OverlayLog
          kind={overlay.kind}
          chapter={currentChapter}
          items={currentItems.length}
        />
        {overlay.kind === "error" && (
          <ChapterErrorOverlay
            theme={readerTheme}
            message={overlay.message}
            onRetry={() => {
              cacheRef.current.delete(currentChapter);
              void fetchChapter(currentChapter);
            }}
            onBack={onClose}
          />
        )}
      </div>
    </>
  );
}

/** Dev-only: records which overlay is up, so the log distinguishes "blank" from
 *  "loading spinner showing". Renders nothing. */
function OverlayLog({
  kind,
  chapter,
  items,
}: {
  kind: string;
  chapter: number;
  items: number;
}) {
  useEffect(() => {
    devLog("overlay", { kind, chapter, items });
  }, [kind, chapter, items]);
  return null;
}

// ── helpers ────────────────────────────────────────────────────────────────

/** A volume whose chapter listing hasn't been fetched. Mirrors
 *  lazyVolumes.ts's `isMissing`: `chapterCount: 0` is the source saying the
 *  volume really is empty, so it is never asked for. */
function isMissingVolume(v: SourceVolume): boolean {
  return v.chapters.length === 0 && v.chapterCount !== 0;
}

function flattenVolumes(volumes: SourceVolume[]): ChapterStub[] {
  return volumes.flatMap((v) =>
    v.chapters.map((c) => ({ sourceId: c.id, title: c.title, url: c.url })),
  );
}

function chaptersToStubs(chapters: SourceChapter[]): ChapterStub[] {
  return chapters.map((c) => ({ sourceId: c.id, title: c.title, url: c.url }));
}

/** Where to open: the requested chapter if given and present, else the saved
 *  chapter, else the top. */
function resolveInitialIndex(
  flat: ChapterStub[],
  startChapterId: number | undefined,
  persistedChapter: number | undefined,
): number {
  if (startChapterId !== undefined) {
    const i = flat.findIndex((c) => c.sourceId === startChapterId);
    return i >= 0 ? i : 0;
  }
  if (typeof persistedChapter === "number") {
    return Math.max(0, Math.min(flat.length - 1, persistedChapter));
  }
  return 0;
}

/** Append chapter stubs to a book as empty chapters (content lands later via
 *  spliceChapter). Existing chapters — and their already-loaded paragraphs —
 *  keep their array index, so the content cache and saved position stay
 *  valid. */
function appendChapters(
  prev: EpubBook | null,
  stubs: ChapterStub[],
): EpubBook | null {
  if (!prev || stubs.length === 0) return prev;
  const startOrder = prev.chapters.length;
  const added: EpubChapter[] = stubs.map((c, j) => ({
    id: `${c.url}#0`,
    href: c.url,
    title: c.title,
    paragraphs: [],
    order: startOrder + j,
  }));
  return { ...prev, chapters: [...prev.chapters, ...added] };
}

/** Fetch the volumes from `from` to the end, in the background, committing
 *  each to the spine via `onVolume` in strict source order.
 *
 *  Ordered commit is the correctness invariant: `onVolume` is always called
 *  for volume N before N+1, so appends never scramble the flat numbering even
 *  though the fetches themselves run in parallel. A volume that fails to load
 *  stops the stream at that point rather than skipping it — skipping would
 *  shift every later chapter's flat index, which is exactly what the reader's
 *  position, content cache and Contents panel must never see move. The user
 *  keeps the contiguous prefix already on screen. */
async function loadRemainingVolumes(
  getVolumeChapters: (
    novelUrl: string,
    volume: SourceVolume,
  ) => Promise<SourceChapter[]>,
  novelUrl: string,
  vols: SourceVolume[],
  from: number,
  opts: {
    warm: boolean;
    isCancelled: () => boolean;
    saveVolume?: (volumeId: number, chapters: SourceChapter[]) => void;
    onVolume: (chapters: SourceChapter[]) => void;
  },
): Promise<void> {
  const { warm, isCancelled, saveVolume, onVolume } = opts;
  const end = vols.length - 1;
  const results = new Map<number, SourceChapter[]>();
  let commitNext = from;
  // Exclusive upper bound on what may still be committed; lowered to the
  // failing index when a fetch throws.
  let stopAt = end + 1;

  const commit = () => {
    while (commitNext < stopAt && results.has(commitNext) && !isCancelled()) {
      const chapters = results.get(commitNext);
      results.delete(commitNext);
      if (chapters) {
        vols[commitNext] = { ...vols[commitNext], chapters };
        onVolume(chapters);
      }
      commitNext++;
    }
  };

  const fetchOne = async (i: number) => {
    try {
      let chapters: SourceChapter[];
      if (!isMissingVolume(vols[i])) {
        // Already present (snapshot carried it) or genuinely empty.
        chapters = vols[i].chapters;
      } else {
        chapters = await getVolumeChapters(novelUrl, vols[i]);
        saveVolume?.(vols[i].id, chapters);
      }
      if (isCancelled()) return;
      results.set(i, chapters);
      commit();
    } catch {
      stopAt = Math.min(stopAt, i);
    }
  };

  let next = from;
  // A cold lazy source rebuilds its per-novel state on the first
  // getVolumeChapters call; parallel first calls would each redo it. One
  // sequential fetch warms it before the pool starts (skipped when the
  // prefix load already warmed it, or getNovel ran this session).
  if (!warm && next <= end && !isCancelled()) {
    await fetchOne(next++);
  }
  const lanes = Math.max(1, Math.min(4, end - next + 1));
  const worker = async () => {
    while (next <= end && next < stopAt && !isCancelled()) {
      await fetchOne(next++);
    }
  };
  await Promise.all(Array.from({ length: lanes }, worker));
}

function buildVirtualBook(
  sourceId: string,
  novelUrl: string,
  novel: SourceNovel,
  flat: ChapterStub[],
): EpubBook {
  const chapters: EpubChapter[] = flat.map((c, i) => ({
    // Each chapter's id encodes its URL so BookBody can pick a stable
    // React key. The fragment after `#` is bumped when content lands
    // (see fetchChapter); React then re-mounts BookBody with the real
    // paragraphs.
    id: `${c.url}#0`,
    href: c.url,
    title: c.title,
    paragraphs: [],
    order: i,
  }));
  return {
    id: `stream:${sourceId}:${novelUrl}`,
    title: novel.title,
    author: novel.author,
    language: novel.language,
    chapters,
  };
}

async function sourceLinesToChapterItems(
  lines: SourceLine[],
  source: Source,
): Promise<ChapterItem[]> {
  const out: ChapterItem[] = [];
  for (const l of lines) {
    if (l.type !== "image") {
      out.push({ text: l.content });
      continue;
    }
    // Source-resolved images (e.g. PDF-extracted) come back as bytes —
    // inline them as a data: URL the webview renders directly. Real URLs
    // are used as-is (the browser fetches them).
    const resolved = await source.resolveImage?.(l.content);
    if (resolved) {
      out.push({
        src: await bytesToDataUrl(resolved.bytes, resolved.mimeType),
        alt: "",
      });
    } else {
      out.push({ src: l.content, alt: "" });
    }
  }
  return out;
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () =>
      reject(reader.error ?? new Error("FileReader failed"));
    // Cast to BlobPart (not bytes.buffer) so a non-zero byteOffset/byteLength
    // view would still copy only its own bytes, not the whole backing buffer.
    reader.readAsDataURL(new Blob([bytes as BlobPart], { type: mimeType }));
  });
}

/** Same as `sourceLinesToChapterItems` but for the persisted shape,
 *  where image lines reference a local basename (img-001.webp) rather
 *  than an absolute URL. Each basename is resolved to an asset:// URL
 *  the webview can render directly. Image resolution failures (e.g.
 *  the file was deleted out-of-band) fall back to a text placeholder
 *  so the chapter still reads cleanly. */
async function persistedLinesToChapterItems(
  entryId: string,
  chapterId: number,
  lines: SourceLine[],
): Promise<ChapterItem[]> {
  const out: ChapterItem[] = [];
  for (const l of lines) {
    if (l.type === "text") {
      out.push({ text: l.content });
      continue;
    }
    // image line: try to resolve the local basename. If `content` is
    // already an absolute URL (a chapter downloaded before we
    // rewrote URLs to basenames), use it verbatim.
    if (/^https?:\/\//i.test(l.content)) {
      out.push({ src: l.content, alt: "" });
      continue;
    }
    const src = await chapterImageSrc(entryId, chapterId, l.content);
    if (src) {
      out.push({ src, alt: "" });
    } else {
      out.push({ text: `[Missing image: ${l.content}]` });
    }
  }
  return out;
}

/** Replace a single chapter's paragraphs in an EpubBook, producing a
 *  fresh book reference (new chapters array, new chapter object). The
 *  chapter's `id` is bumped to include the new paragraph count so
 *  React's key-based reconciliation re-mounts BookBody. */
function spliceChapter(
  prev: EpubBook | null,
  idx: number,
  items: ChapterItem[],
): EpubBook | null {
  if (!prev) return prev;
  const existing = prev.chapters[idx];
  if (!existing) return prev;
  // Same content reference + same id → no-op. Saves a render cycle
  // when fetchChapter re-runs and finds the cache.
  if (existing.paragraphs === items) return prev;
  const nextChapter: EpubChapter = {
    ...existing,
    paragraphs: items,
    id: `${existing.href}#${items.length}`,
  };
  const nextChapters = prev.chapters.slice();
  nextChapters[idx] = nextChapter;
  return { ...prev, chapters: nextChapters };
}

// ── persistence ────────────────────────────────────────────────────────────

interface PersistedState {
  currentChapter: number;
  paragraphIndex: number;
  paragraphOffset?: number;
  highlights: Highlight[];
  bookmarks: Bookmark[];
  /** This novel's reader theme. Absent on older saves → the reader seeds one
   *  from the app appearance on open. */
  readerTheme?: ReaderThemeSelection;
}

function streamStateKey(sourceId: string, novelUrl: string): string {
  return `riwaq:stream-state:${sourceId}:${novelUrl}`;
}

function readPersisted(key: string): PersistedState | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.currentChapter !== "number") return null;
    return {
      currentChapter: parsed.currentChapter,
      paragraphIndex:
        typeof parsed.paragraphIndex === "number" ? parsed.paragraphIndex : 0,
      paragraphOffset:
        typeof parsed.paragraphOffset === "number" ? parsed.paragraphOffset : 0,
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
      bookmarks: parseBookmarks(parsed.bookmarks),
      readerTheme:
        parsed.readerTheme && typeof parsed.readerTheme === "object"
          ? sanitizeReaderTheme(parsed.readerTheme)
          : undefined,
    };
  } catch {
    return null;
  }
}

function writePersisted(key: string, state: PersistedState): void {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // out of space or unavailable — skip silently
  }
}

// ── overlay panes ──────────────────────────────────────────────────────────

function FullPaneError({
  theme,
  message,
  onClose,
}: {
  theme: Theme;
  message: string;
  onClose: () => void;
}) {
  // Standalone chrome root, same reasoning as the loading ring — follows
  // the UI direction. `message` is raw error data (network/parse errors,
  // or e.message) — never passed through tr().
  const { tr, dir } = useI18n();
  return (
    <div
      dir={dir}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: Z.menu,
        background: theme.bg,
        color: theme.ink,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        padding: 24,
        fontFamily: FONT_STACKS.sans,
      }}
    >
      <button
        onClick={onClose}
        aria-label={tr("common.close")}
        style={{
          position: "absolute",
          top: 16,
          // Logical inline-start so this corner button mirrors to the
          // opposite physical side under RTL, matching the rest of the
          // reader chrome's converted positioning.
          insetInlineStart: 16,
          width: 36,
          height: 36,
          borderRadius: 18,
          border: `0.5px solid ${theme.rule}`,
          background: theme.bg,
          color: theme.ink,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="close" size={16} />
      </button>
      <div style={{ fontSize: 14, color: theme.muted }}>
        {tr("stream.loadErrorTitle")}
      </div>
      <div style={{ maxWidth: 500, textAlign: "center", fontSize: 13 }}>
        {message}
      </div>
    </div>
  );
}

function ChapterErrorOverlay({
  theme,
  message,
  onRetry,
  onBack,
}: {
  theme: Theme;
  message: string;
  onRetry: () => void;
  onBack: () => void;
}) {
  // Also nested inside the main wrapper — inherits dir from there.
  // `message` is raw error data — never passed through tr().
  const { tr } = useI18n();
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: Z_LOCAL.base,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: withAlpha(theme.bg, 0.94),
        fontFamily: FONT_STACKS.sans,
      }}
    >
      <div
        style={{
          background: theme.raised,
          border: `0.5px solid ${theme.rule}`,
          borderRadius: 10,
          padding: 20,
          maxWidth: 480,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600 }}>
          {tr("stream.chapterErrorTitle")}
        </div>
        <div style={{ fontSize: 13, color: theme.muted, lineHeight: 1.5 }}>
          {message}
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={onRetry}
            style={{
              padding: "8px 14px",
              fontSize: 13,
              fontFamily: "inherit",
              background: theme.ink,
              color: theme.bg,
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {tr("common.retry")}
          </button>
          <button
            onClick={onBack}
            style={{
              padding: "8px 14px",
              fontSize: 13,
              fontFamily: "inherit",
              background: "transparent",
              color: theme.ink,
              border: `0.5px solid ${theme.rule}`,
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {tr("stream.backToNovel")}
          </button>
        </div>
      </div>
    </div>
  );
}
