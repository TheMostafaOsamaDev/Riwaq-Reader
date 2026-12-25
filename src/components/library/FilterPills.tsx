// The library page's own filters: a row of pills above the books, each
// with a smaller one inside for how many books it holds. Favorites
// sits a little apart, with its heart: it is the reader's pick, not a status.

import { Fragment, useMemo } from "react";
import type { MsgKey } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import type { BookIndexEntry } from "../../store/library";
import { ACCENT, withAlpha, type Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { useFormat } from "../profile/format";
import { type LibraryTab, matchesTab } from "./tabs";
import "./filterPills.css";

const PILLS: { key: LibraryTab; label: MsgKey }[] = [
  { key: "all", label: "library.allBooks" },
  { key: "reading", label: "sidebar.reading" },
  { key: "finished", label: "sidebar.finished" },
  { key: "wishlist", label: "sidebar.wishlist" },
  { key: "favorites", label: "sidebar.favorites" },
];

/** The colours filterPills.css draws a row of pills with. */
export function pillVars(theme: Theme): React.CSSProperties {
  return {
    "--lp-ink": theme.ink,
    "--lp-paper": theme.paper,
    "--lp-fill": theme.chrome,
    "--lp-hover": theme.chromeHover,
    "--lp-rule": theme.rule,
    "--lp-rule-strong": theme.ruleStrong,
    "--lp-accent": ACCENT,
    "--lp-count": withAlpha(theme.ink, 0.12),
    "--lp-count-on": withAlpha(theme.paper, 0.2),
  } as React.CSSProperties;
}

export function FilterPills({
  theme,
  tab,
  setTab,
  books,
}: {
  theme: Theme;
  tab: LibraryTab;
  setTab: (t: LibraryTab) => void;
  books: BookIndexEntry[];
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const counts = useMemo(
    () => PILLS.map((p) => books.filter((b) => matchesTab(b, p.key)).length),
    [books],
  );
  return (
    <fieldset
      className="lib-pills"
      aria-label={tr("library.filterBooks")}
      style={pillVars(theme)}
    >
      {PILLS.map(({ key, label }, i) => (
        <Fragment key={key}>
          {key === "favorites" && (
            <span className="lib-pills-gap" aria-hidden="true" />
          )}
          <button
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {key === "favorites" && (
              <Icon name="heart" size={14} fill="currentColor" />
            )}
            {tr(label)}
            <span className="lib-pills-n">{f.num(counts[i])}</span>
          </button>
        </Fragment>
      ))}
    </fieldset>
  );
}
