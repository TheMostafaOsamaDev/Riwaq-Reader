// The Store's results page: one search over every installed website, in one
// grid. A novel several websites have is one cover, and opening it asks which
// website to read it on. The search itself is sources/globalSearch.ts.

import { useEffect, useMemo } from "react";
import type { MsgKey } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import {
  groupFound,
  loadMore,
  type NovelGroup,
  retrySites,
  startSearch,
  titleKey,
} from "../../sources/globalSearch";
import { getSourceMeta } from "../../sources/registry";
import type { BookIndexEntry } from "../../store/library";
import { goStoreSearch } from "../../store/navigation";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  homeBarInset,
  type Theme,
} from "../../styles/tokens";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { NovelCard } from "../NovelCard";
import { useFormat } from "../profile/format";
import { LanguageChips } from "../SiteFilterBar";
import { ThemedSkeleton } from "../Skeleton";
import { SourceIcon } from "../SourceIcon";
import { Spinner } from "../Spinner";
import { NovelSearchField } from "./NovelSearchField";
import type { SearchPopup } from "./SearchPopups";
import { SitePills } from "./SitePills";
import { type Site, useSites } from "./useSites";

interface Props {
  theme: Theme;
  layout: "desktop" | "mobile";
  query: string;
  books: readonly BookIndexEntry[];
  onBack: () => void;
  onOpenNovel: (sourceId: string, novelUrl: string) => void;
  onPopup: (popup: SearchPopup) => void;
}

export function SearchPageView({
  theme,
  layout,
  query,
  books,
  onBack,
  onOpenNovel,
  onPopup,
}: Props) {
  const { tr, locale } = useI18n();
  const isMobile = layout === "mobile";
  const { search, sites, languages } = useSites();
  const idList = sites.map((s) => s.meta.id).join("\n");
  useEffect(() => {
    if (idList) startSearch(query, idList.split("\n"));
  }, [query, idList]);

  const on = sites.filter((s) => s.on);
  const onIds = on.map((s) => s.meta.id);
  const onList = onIds.join("\n");
  const groups = useMemo(() => {
    const shown = new Set(onList.split("\n"));
    return groupFound(search.found.filter((f) => shown.has(f.sourceId)));
  }, [search.found, onList]);
  const owned = useOwned(books);

  // Before the effect above has run, the state is still the last search's.
  const current = search.query === query.trim();
  const waiting = !current || on.some((s) => s.status === "waiting");
  const failed = on.filter((s) => s.status === "failed");
  const more = onIds.filter((id) => search.sites[id]?.page?.hasMore);
  const loadingMore = onIds.some((id) => search.sites[id]?.loadingMore);

  const open = (group: NovelGroup) => {
    const [first, second] = group.offers;
    if (second) onPopup({ kind: "choose", group });
    else onOpenNovel(first.sourceId, first.card.url);
  };

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: isMobile ? "16px 18px 40px" : "24px 40px 40px",
        paddingBottom: homeBarInset(40),
        fontFamily: FONT_STACKS.sans,
        color: theme.ink,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label={tr("common.back")}
          style={{
            width: isMobile ? 44 : 34,
            height: isMobile ? 44 : 34,
            borderRadius: 22,
            border: `0.5px solid ${theme.ruleStrong}`,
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
        <h2
          style={{
            margin: 0,
            fontFamily: FONT_SERIF_DISPLAY,
            fontWeight: 400,
            fontSize: isMobile ? 22 : 24,
          }}
        >
          {tr("store.search.title")}
        </h2>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          marginBottom: 14,
        }}
      >
        <NovelSearchField
          // A search from ⌘K changes the query under a mounted page.
          key={query}
          theme={theme}
          initial={query}
          onSearch={(q) => {
            if (q === query.trim()) {
              startSearch(q, idList.split("\n"), { fresh: true });
            } else goStoreSearch(q);
          }}
        />
        {/* On the phone it is in the sheet, with the websites. */}
        {!isMobile && <LanguageChips theme={theme} filter={languages} />}
      </div>
      {isMobile ? (
        <SitesButton
          theme={theme}
          sites={sites}
          language={
            languages.languages.find((l) => l.code === languages.language)?.name
          }
          waiting={waiting}
          onClick={() => onPopup({ kind: "sites" })}
        />
      ) : (
        <SitePills theme={theme} sites={sites} />
      )}

      {current && failed.length > 0 && (
        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 14,
            fontSize: 13,
            color: theme.danger,
          }}
        >
          <span>
            {tr("store.search.failed", {
              sites: failed
                .map((s) => s.meta.name)
                .join(locale === "ar" ? "، " : ", "),
            })}
          </span>
          <Button
            theme={theme}
            variant="ghost"
            size="sm"
            style={{ minHeight: isMobile ? 44 : 32 }}
            onClick={() => retrySites(failed.map((s) => s.meta.id))}
          >
            {tr("store.search.retry")}
          </Button>
        </div>
      )}

      {on.length === 0 ? (
        <Quiet theme={theme}>{tr("store.search.noneOn")}</Quiet>
      ) : current && !waiting && groups.length === 0 ? (
        // Said only when a website really answered with nothing.
        failed.length < on.length && (
          <Quiet theme={theme}>{tr("store.search.empty", { query })}</Quiet>
        )
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 138 : 150}px, 1fr))`,
            gap: isMobile ? "20px 14px" : "24px 18px",
          }}
        >
          {current &&
            groups.map((g) => (
              <ResultCard
                key={g.key}
                theme={theme}
                group={g}
                owned={owned(g)}
                onClick={() => open(g)}
              />
            ))}
          {waiting &&
            Array.from({ length: current && groups.length ? 2 : 8 }, (_, i) => (
              <div key={i} style={{ aspectRatio: "2 / 3" }}>
                <ThemedSkeleton
                  theme={theme}
                  width="100%"
                  height="100%"
                  radius={10}
                />
              </div>
            ))}
        </div>
      )}
      {current && !waiting && more.length > 0 && (
        <div style={{ textAlign: "center", marginTop: 26 }}>
          <Button
            theme={theme}
            variant="secondary"
            style={{ minHeight: 44 }}
            disabled={loadingMore}
            onClick={() => void loadMore(more)}
          >
            {tr(loadingMore ? "store.loadingMore" : "store.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

function Quiet({ theme, children }: { theme: Theme; children: string }) {
  return (
    <div
      style={{
        padding: "40px 16px",
        textAlign: "center",
        fontSize: 14,
        color: theme.muted,
      }}
    >
      {children}
    </div>
  );
}

/** Whether the library has this novel: added from one of these websites, or
 *  under the same title from anywhere, a file included. */
function useOwned(books: readonly BookIndexEntry[]) {
  return useMemo(() => {
    const urls = new Set<string>();
    const titles = new Set<string>();
    for (const b of books) {
      if (b.novelUrl) urls.add(`${b.sourceId}\n${b.novelUrl}`);
      const t = titleKey(b.title);
      if (t) titles.add(t);
    }
    return (g: NovelGroup) =>
      titles.has(titleKey(g.title)) ||
      g.offers.some((o) => urls.has(`${o.sourceId}\n${o.card.url}`));
  }, [books]);
}

/** The phone's way to the websites: how many are on, and whether any is
 *  still being waited for. */
function SitesButton({
  theme,
  sites,
  language,
  waiting,
  onClick,
}: {
  theme: Theme;
  sites: Site[];
  /** The chosen language's name. */
  language?: string;
  waiting: boolean;
  onClick: () => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const on = sites.filter((s) => s.on).length;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 9,
        minHeight: 44,
        marginBottom: 18,
        paddingInline: 15,
        border: `1px solid ${theme.ruleStrong}`,
        borderRadius: 22,
        background: theme.chrome,
        color: theme.ink,
        font: "inherit",
        fontSize: 14,
        fontWeight: 500,
        cursor: "pointer",
      }}
    >
      <Icon name="globe" size={16} />
      {tr("store.search.websites")}
      <span style={{ color: theme.muted }}>
        {on === sites.length
          ? (language ?? tr("store.search.all"))
          : tr("store.search.some", {
              on: f.num(on),
              all: f.num(sites.length),
            })}
      </span>
      {waiting && on > 0 ? (
        <Spinner size={16} strokeWidth={2} />
      ) : (
        <Icon name="chevronD" size={16} />
      )}
    </button>
  );
}

function ResultCard({
  theme,
  group,
  owned,
  onClick,
}: {
  theme: Theme;
  group: NovelGroup;
  owned: boolean;
  onClick: () => void;
}) {
  const { tr, locale } = useI18n();
  const f = useFormat();
  const n = group.offers.length;
  const rule = new Intl.PluralRules(locale).select(n);
  const form = rule === "two" || rule === "few" ? rule : "many";
  const where =
    n === 1
      ? (getSourceMeta(group.offers[0].sourceId)?.name ?? "")
      : tr(`store.search.on.${form}` as MsgKey, { n: f.num(n) });
  return (
    <NovelCard
      // Its image is chosen on mount; a cover may only come with a later site.
      key={group.coverUrl ?? ""}
      theme={theme}
      card={{
        url: group.key,
        title: group.title,
        coverUrl: group.coverUrl,
        subtitle: where,
      }}
      onClick={onClick}
      overlay={
        <>
          {owned && (
            <span
              style={{
                position: "absolute",
                top: 7,
                insetInlineStart: 7,
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 9px 3px 7px",
                borderRadius: 999,
                background: theme.bg,
                color: theme.ink,
                border: `0.5px solid ${theme.ruleStrong}`,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <Icon name="check" size={11} stroke={2.4} />
              {tr("store.search.inLibrary")}
            </span>
          )}
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              bottom: 7,
              insetInlineStart: 7,
              display: "flex",
            }}
          >
            {group.offers.slice(0, 3).map((o, i) => (
              <span
                key={o.sourceId}
                style={{ marginInlineStart: i ? -6 : 0, display: "flex" }}
              >
                <SourceIcon
                  theme={theme}
                  iconUrl={getSourceMeta(o.sourceId)?.iconUrl}
                  size={24}
                  radius={6}
                  glyphSize={14}
                />
              </span>
            ))}
            {n > 3 && (
              <span
                dir="ltr"
                style={{
                  marginInlineStart: -4,
                  height: 24,
                  padding: "0 6px",
                  borderRadius: 6,
                  background: theme.bg,
                  color: theme.ink,
                  fontSize: 11,
                  fontWeight: 600,
                  lineHeight: "24px",
                }}
              >
                +{f.num(n - 3)}
              </span>
            )}
          </span>
        </>
      }
    />
  );
}
