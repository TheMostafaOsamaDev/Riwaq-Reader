// Which websites the results come from, on desktop: a pill per website that
// goes on and off, with "All" before them and "Clear all" after. The phone
// has the same choice in a sheet (SitesSheet).

import { useI18n } from "../../i18n/useI18n";
import {
  clearSites,
  selectAllSites,
  toggleSite,
} from "../../sources/globalSearch";
import type { Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { pillVars } from "../library/FilterPills";
import "../library/filterPills.css";
import { useFormat } from "../profile/format";
import { SourceIcon } from "../SourceIcon";
import { Spinner } from "../Spinner";
import type { Site } from "./useSites";

export function SitePills({ theme, sites }: { theme: Theme; sites: Site[] }) {
  const { tr } = useI18n();
  const ids = sites.map((s) => s.meta.id);
  return (
    <fieldset
      className="lib-pills"
      aria-label={tr("store.search.websites")}
      style={{ ...pillVars(theme), marginBottom: 20 }}
    >
      <button
        type="button"
        aria-pressed={sites.every((s) => s.on)}
        onClick={() => selectAllSites(ids)}
        style={{ paddingInline: 15 }}
      >
        {tr("store.search.allSites")}
      </button>
      {sites.map((s) => (
        <button
          key={s.meta.id}
          type="button"
          aria-pressed={s.on}
          onClick={() => toggleSite(s.meta.id)}
          style={{ paddingInlineStart: 8 }}
        >
          <SourceIcon
            theme={theme}
            iconUrl={s.meta.iconUrl}
            size={22}
            radius={6}
            glyphSize={14}
          />
          {s.meta.name}
          <SiteStatus site={s} />
        </button>
      ))}
      {sites.some((s) => s.on) && (
        <button
          type="button"
          onClick={() => clearSites(ids)}
          style={{
            paddingInline: 10,
            borderColor: "transparent",
            background: "transparent",
            color: theme.muted,
          }}
        >
          {tr("store.search.clearAll")}
        </button>
      )}
    </fieldset>
  );
}

/** A count, a ring while waiting, or a mark for no answer. */
function SiteStatus({ site }: { site: Site }) {
  const { tr } = useI18n();
  const f = useFormat();
  if (site.status === "waiting" && site.on) {
    return (
      <span
        role="img"
        aria-label={tr("store.search.waiting")}
        style={{ display: "flex", padding: 3 }}
      >
        <Spinner size={16} strokeWidth={2} />
      </span>
    );
  }
  if (site.status === "failed") {
    return (
      <span
        role="img"
        aria-label={tr("store.search.noAnswer")}
        className="lib-pills-n"
        style={{ display: "grid", placeItems: "center", padding: 0 }}
      >
        <Icon name="bang" size={13} stroke={2.4} />
      </span>
    );
  }
  if (site.status === "done") {
    return <span className="lib-pills-n">{f.num(site.count)}</span>;
  }
  return <span style={{ width: 4 }} />;
}
