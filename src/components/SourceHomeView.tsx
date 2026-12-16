// One source's landing — search input + a column of horizontal-scroll
// novel-card rows (the sections the source surfaces from its homepage).
//
// Two display modes share this view:
//   - sections mode (default): renders the SourceSection[] the source
//     returned from getHomeSections(). Each section is a header + a
//     horizontally-scrollable row of NovelCards.
//   - search mode: kicked off when the user submits the search input.
//     Renders a single grid of result cards. Search mode ends when the
//     user presses the Clear button, or submits an empty query — either
//     way, sections mode underneath is not re-fetched.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { getSource, getSourceMeta } from "../sources/registry";
import { loadHomeSections, peekHomeSections } from "../sources/sessionCache";
import type {
  NovelCard as NovelCardData,
  Source,
  SourceSection,
} from "../sources/types";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  homeBarInset,
  type Theme,
  Z_LOCAL,
} from "../styles/tokens";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { NovelCard } from "./NovelCard";
import { appendPage, searchView, type SearchPage } from "./searchPaging";
import { SectionCarousel } from "./SectionCarousel";
import { SourceIcon } from "./SourceIcon";
import { goStorePage } from "../store/navigation";
import { NovelCardSkeleton, SectionsListSkeleton } from "./Skeleton";

interface Props {
  theme: Theme;
  layout: "desktop" | "mobile";
  sourceId: string;
  onBack: () => void;
  onOpenNovel: (novelUrl: string) => void;
}

interface SectionsState {
  loading: boolean;
  error: string | null;
  sections: SourceSection[];
}

interface SearchState {
  loading: boolean;
  /** True while a Load-more fetch is in flight — keeps the existing
   *  results on screen instead of swapping them for skeletons. */
  loadingMore: boolean;
  /** First-page failure — there is nothing to show, so this replaces the
   *  grid. */
  error: string | null;
  /** Load-more failure — the grid is still valid, so this renders beside
   *  the button instead of displacing the results already on screen. */
  loadMoreError: string | null;
  result: SearchPage | null;
  query: string;
}

export function SourceHomeView({
  theme,
  layout,
  sourceId,
  onBack,
  onOpenNovel,
}: Props) {
  const { tr } = useI18n();
  const source = useMemo<Source | null>(() => getSource(sourceId), [sourceId]);

  // Seed from the session cache so backing out of a novel (which unmounts and
  // remounts this view — see Store.tsx) paints the homepage instantly instead
  // of showing the skeleton and re-scraping. A fresh cache means no fetch at
  // all on this mount; a stale one is refreshed below without clearing it.
  const [sectionsState, setSectionsState] = useState<SectionsState>(() => {
    const cached = peekHomeSections(sourceId);
    return cached
      ? { loading: false, error: null, sections: cached.value }
      : { loading: true, error: null, sections: [] };
  });
  const [searchState, setSearchState] = useState<SearchState>({
    loading: false,
    loadingMore: false,
    error: null,
    loadMoreError: null,
    result: null,
    query: "",
  });
  const [searchInput, setSearchInput] = useState("");
  // Monotonic counter identifying each search fetch. A response is applied
  // only if this hasn't advanced since the fetch started — guards against
  // two same-text fetches racing (e.g. a Load-more fetch in flight when the
  // user presses Enter again on the identical, unchanged query), a case a
  // query-text comparison alone can't detect.
  const searchGeneration = useRef(0);

  // Load sections on mount. The Store keys this view by sourceId (search
  // state belongs to one source), so another source is a fresh instance.
  //
  // Served through the session cache: a fresh cached value was already folded
  // into the initial state above, so this effect no-ops; a stale one keeps the
  // cached rows on screen and swaps them when the background refresh lands; an
  // absent one shows the skeleton and fetches.
  useEffect(() => {
    if (!source) return;
    const cached = peekHomeSections(sourceId);
    if (cached && !cached.stale) return;
    let cancelled = false;
    if (!cached) setSectionsState({ loading: true, error: null, sections: [] });
    (async () => {
      try {
        const sections = await loadHomeSections(source, sourceId);
        if (cancelled) return;
        setSectionsState({ loading: false, error: null, sections });
      } catch (e) {
        if (cancelled) return;
        // A background refresh that fails must not wipe rows already on
        // screen — only surface the error when there was nothing to show.
        setSectionsState((s) =>
          s.sections.length > 0
            ? s
            : {
                loading: false,
                error: e instanceof Error ? e.message : String(e),
                sections: [],
              },
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, sourceId]);

  const runSearch = useCallback(
    async (query: string, page = 1) => {
      if (!source) return;
      const trimmed = query.trim();
      if (trimmed.length === 0) {
        // Invalidate any fetch still in flight so it can't repopulate a
        // search the user just cleared.
        searchGeneration.current++;
        setSearchState({
          loading: false,
          loadingMore: false,
          error: null,
          loadMoreError: null,
          result: null,
          query: "",
        });
        return;
      }
      const gen = ++searchGeneration.current;
      const appending = page > 1;
      setSearchState((s) => ({
        ...s,
        loading: !appending,
        loadingMore: appending,
        error: null,
        loadMoreError: null,
        result: appending ? s.result : null,
        query: trimmed,
      }));
      try {
        const res = await source.search(trimmed, page);
        setSearchState((s) =>
          // A newer search — a fresh query, a cleared input, or another
          // Load-more — started while this was in flight. Discard.
          searchGeneration.current !== gen
            ? s
            : {
                loading: false,
                loadingMore: false,
                error: null,
                loadMoreError: null,
                result: appendPage(appending ? s.result : null, res),
                query: trimmed,
              },
        );
      } catch (e) {
        setSearchState((s) =>
          searchGeneration.current !== gen
            ? s
            : appending
              ? {
                  ...s,
                  loadingMore: false,
                  loadMoreError: e instanceof Error ? e.message : String(e),
                }
              : {
                  ...s,
                  loading: false,
                  error: e instanceof Error ? e.message : String(e),
                },
        );
      }
    },
    [source],
  );

  // Enter on the search input submits to the results grid.
  const onSubmitSearch = useCallback(() => {
    void runSearch(searchInput);
  }, [runSearch, searchInput]);

  // Browsing a source IS the network, so there is nothing to render offline
  // here — unlike a saved novel, which keeps its whole page. The one thing
  // worth adding is the way out: the manager that can install it back.
  if (!source) {
    return (
      <div
        style={{
          padding: 40,
          color: theme.muted,
          fontFamily: FONT_STACKS.sans,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 16,
        }}
      >
        <span>{tr("store.notInstalled", { sourceId })}</span>
        <Button
          theme={theme}
          variant="secondary"
          onClick={() => goStorePage({ kind: "extensions" })}
          leadingIcon={<Icon name="layers" size={14} />}
          style={{ minHeight: 44 }}
        >
          {tr("novel.offline.openExtensions")}
        </Button>
      </div>
    );
  }

  const inSearchMode = searchState.query.length > 0;

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        fontFamily: FONT_STACKS.sans,
        color: theme.ink,
        // Clear of the phone's floating bottom bar (0 outside its shell).
        paddingBottom: homeBarInset(),
      }}
    >
      <HomeHeader
        theme={theme}
        layout={layout}
        sourceId={sourceId}
        searchInput={searchInput}
        setSearchInput={setSearchInput}
        onBack={onBack}
        onSubmitSearch={onSubmitSearch}
      />

      <div
        style={{
          padding: layout === "mobile" ? "8px 18px 40px" : "8px 40px 40px",
        }}
      >
        {inSearchMode ? (
          <SearchResults
            theme={theme}
            state={searchState}
            onClear={() => {
              setSearchInput("");
              searchGeneration.current++;
              setSearchState({
                loading: false,
                loadingMore: false,
                error: null,
                loadMoreError: null,
                result: null,
                query: "",
              });
            }}
            onLoadMore={() =>
              void runSearch(
                searchState.query,
                (searchState.result?.page ?? 1) + 1,
              )
            }
            onOpenNovel={onOpenNovel}
          />
        ) : (
          <SectionsList
            theme={theme}
            state={sectionsState}
            onOpenNovel={onOpenNovel}
          />
        )}
      </div>
    </div>
  );
}

// ── header ─────────────────────────────────────────────────────────────────

interface HomeHeaderProps {
  theme: Theme;
  layout: "desktop" | "mobile";
  sourceId: string;
  searchInput: string;
  setSearchInput: (v: string) => void;
  onBack: () => void;
  onSubmitSearch: () => void;
}

function HomeHeader({
  theme,
  layout,
  sourceId,
  searchInput,
  setSearchInput,
  onBack,
  onSubmitSearch,
}: HomeHeaderProps) {
  const { tr } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const isMobile = layout === "mobile";
  // All display metadata comes from the registry: the contract's `Source`
  // carries no `meta` at all — a runtime extension does not declare its own
  // catalogue entry, the host builds one from its manifest.
  const meta = getSourceMeta(sourceId);

  // Mobile lays out as two rows (title row + search row below) so the
  // source name has the full width it needs to display without
  // truncating to "KolNo…" the way a single-row layout did. Desktop
  // keeps the existing single-row layout — there's room for both.
  return (
    <div
      style={{
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        alignItems: isMobile ? "stretch" : "center",
        gap: isMobile ? 10 : 14,
        padding: isMobile ? "16px 18px 12px" : "24px 40px 14px",
        borderBottom: `0.5px solid ${theme.rule}`,
        // On the phone this is the page's only header — the Store tab's own
        // title steps aside for it — so it stays put while the results
        // scroll, keeping its back button in reach.
        ...(isMobile
          ? {
              position: "sticky" as const,
              top: 0,
              zIndex: Z_LOCAL.raised,
              background: theme.bg,
            }
          : null),
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          minWidth: 0,
          flex: isMobile ? "0 0 auto" : "0 1 auto",
        }}
      >
        <button
          onClick={onBack}
          aria-label={tr("common.back")}
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            border: `0.5px solid ${theme.rule}`,
            background: theme.bg,
            color: theme.ink,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="arrowL" size={16} className="rtl-flip-x" />
        </button>
        <SourceIcon
          theme={theme}
          iconUrl={meta?.iconUrl}
          size={34}
          radius={9}
          glyphSize={18}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontFamily: FONT_SERIF_DISPLAY,
              fontSize: isMobile ? 20 : 22,
              letterSpacing: "-0.01em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {meta?.name ?? sourceId}
          </div>
          <div
            style={{
              fontSize: 11,
              color: theme.muted,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              fontWeight: 500,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {(meta?.baseUrl ?? "").replace(/^https?:\/\//, "")}
          </div>
        </div>
      </div>
      {!isMobile && <div style={{ flex: 1 }} />}
      <SearchInput
        theme={theme}
        isMobile={isMobile}
        inputRef={inputRef}
        searchInput={searchInput}
        setSearchInput={setSearchInput}
        onSubmitSearch={onSubmitSearch}
      />
    </div>
  );
}

// ── search input ────────────────────────────────────────────────────────────

interface SearchInputProps {
  theme: Theme;
  isMobile: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  searchInput: string;
  setSearchInput: (v: string) => void;
  onSubmitSearch: () => void;
}

function SearchInput({
  theme,
  isMobile,
  inputRef,
  searchInput,
  setSearchInput,
  onSubmitSearch,
}: SearchInputProps) {
  const { tr } = useI18n();

  return (
    <div
      style={{
        position: "relative",
        width: isMobile ? "100%" : 320,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: theme.chrome,
          border: `0.5px solid ${theme.rule}`,
          borderRadius: 9,
          padding: "6px 10px",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        <Icon name="search" size={14} style={{ color: theme.muted }} />
        <input
          ref={inputRef}
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSubmitSearch();
            }
          }}
          placeholder={tr("store.searchPlaceholder")}
          style={{
            flex: 1,
            minWidth: 0,
            background: "transparent",
            color: theme.ink,
            border: "none",
            outline: "none",
            fontSize: 13,
            fontFamily: "inherit",
            padding: "4px 0",
          }}
        />
      </div>
    </div>
  );
}

// ── sections list ──────────────────────────────────────────────────────────

interface SectionsListProps {
  theme: Theme;
  state: SectionsState;
  onOpenNovel: (url: string) => void;
}

function SectionsList({ theme, state, onOpenNovel }: SectionsListProps) {
  const { tr } = useI18n();
  if (state.loading) {
    return <SectionsListSkeleton theme={theme} />;
  }
  if (state.error) {
    return (
      <div
        style={{
          padding: 24,
          color: theme.ink,
          background: "rgba(180,60,60,0.10)",
          border: "0.5px solid rgba(180,60,60,0.4)",
          borderRadius: 10,
          fontSize: 13,
          lineHeight: 1.5,
          marginTop: 24,
        }}
      >
        {tr("store.loadSourceError", { error: state.error })}
      </div>
    );
  }
  if (state.sections.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: theme.muted }}>
        {tr("store.noSections")}
      </div>
    );
  }
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 28,
        marginTop: 18,
      }}
    >
      {state.sections.map((section) => (
        <SectionRow
          key={section.id}
          theme={theme}
          section={section}
          onOpenNovel={onOpenNovel}
        />
      ))}
    </div>
  );
}

interface SectionRowProps {
  theme: Theme;
  section: SourceSection;
  onOpenNovel: (url: string) => void;
}

function SectionRow({ theme, section, onOpenNovel }: SectionRowProps) {
  const { tr, dir } = useI18n();
  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            letterSpacing: "-0.005em",
            color: theme.ink,
          }}
        >
          {section.title}
        </h3>
        {section.viewMoreUrl && (
          <span style={{ fontSize: 11, color: theme.muted }}>
            {tr(
              section.cards.length === 1
                ? "store.itemsCountOne"
                : "store.itemsCountOther",
              { n: section.cards.length },
            )}
          </span>
        )}
      </div>
      <SectionCarousel theme={theme} rtl={dir === "rtl"}>
        {section.cards.map((c, i) => (
          // A source can list the same novel twice in one section, so the URL
          // alone isn't a unique key — pair it with the index. Without this
          // React duplicates/omits slides and the carousel misbehaves.
          <div key={`${c.url}-${i}`} style={{ flexShrink: 0, width: 140 }}>
            <NovelCard
              theme={theme}
              card={c}
              onClick={() => onOpenNovel(c.url)}
            />
          </div>
        ))}
      </SectionCarousel>
    </div>
  );
}

// ── search results ─────────────────────────────────────────────────────────

interface SearchResultsProps {
  theme: Theme;
  state: SearchState;
  onClear: () => void;
  onLoadMore: () => void;
  onOpenNovel: (url: string) => void;
}

function SearchResults({
  theme,
  state,
  onClear,
  onLoadMore,
  onOpenNovel,
}: SearchResultsProps) {
  const { tr } = useI18n();
  const view = searchView(state);
  return (
    <div style={{ marginTop: 18 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 16,
            fontWeight: 600,
            color: theme.ink,
          }}
        >
          {state.loading
            ? tr("store.searching")
            : tr("store.resultsFor", { query: state.query })}
        </h3>
        <Button theme={theme} variant="ghost" size="sm" onClick={onClear}>
          {tr("store.clear")}
        </Button>
      </div>
      {view === "skeletons" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: 18,
          }}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <NovelCardSkeleton key={i} theme={theme} />
          ))}
        </div>
      ) : view === "error" ? (
        <div
          style={{
            padding: 24,
            color: theme.ink,
            background: "rgba(180,60,60,0.10)",
            border: "0.5px solid rgba(180,60,60,0.4)",
            borderRadius: 10,
            fontSize: 13,
          }}
        >
          {tr("store.searchFailed", { error: state.error ?? "" })}
        </div>
      ) : view === "empty" ? (
        <div style={{ padding: 32, textAlign: "center", color: theme.muted }}>
          {tr("store.noResults")}
        </div>
      ) : (
        <ResultsGrid
          theme={theme}
          cards={state.result?.cards ?? []}
          onOpenNovel={onOpenNovel}
        />
      )}
      {state.result?.hasMore && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            marginTop: 22,
          }}
        >
          {state.loadMoreError && (
            <div
              style={{
                padding: 24,
                color: theme.ink,
                background: "rgba(180,60,60,0.10)",
                border: "0.5px solid rgba(180,60,60,0.4)",
                borderRadius: 10,
                fontSize: 13,
              }}
            >
              {tr("store.searchFailed", { error: state.loadMoreError })}
            </div>
          )}
          <Button
            theme={theme}
            variant="secondary"
            onClick={onLoadMore}
            disabled={state.loadingMore}
          >
            {state.loadingMore ? tr("store.loadingMore") : tr("store.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

function ResultsGrid({
  theme,
  cards,
  onOpenNovel,
}: {
  theme: Theme;
  cards: NovelCardData[];
  onOpenNovel: (url: string) => void;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
        gap: 18,
      }}
    >
      {cards.map((c) => (
        <NovelCard
          key={c.url}
          theme={theme}
          card={c}
          onClick={() => onOpenNovel(c.url)}
        />
      ))}
    </div>
  );
}
