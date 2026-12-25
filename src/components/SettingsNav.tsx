// Settings, as the desktop sidebar shows it: the search takes the library
// search's place and the sections take the main list's, under a title that goes
// back. The panel around them, Import and the reader's card stay as they are.

import { useI18n } from "../i18n/useI18n";
import { back, goSettingsCategory, useNav } from "../store/navigation";
import { settingsSearch } from "../store/settingsSearch";
import type { Theme } from "../styles/tokens";
import { Icon } from "./Icon";
import { SearchField } from "./SearchField";
import { CATEGORY_META, CATEGORY_ORDER } from "./SettingsSection";
import {
  GAP,
  Marker,
  NavRow,
  ROW,
  SLIDE_MS,
  useJustChanged,
} from "./sidebar/parts";

/** The settings search: in the sidebar on desktop, above the list on the
 *  phone. */
export function SettingsSearchBox({ theme }: { theme: Theme }) {
  const { tr } = useI18n();
  const query = settingsSearch.useSelect((s) => s.query);
  return (
    <SearchField
      theme={theme}
      value={query}
      onChange={(q) => settingsSearch.set({ query: q })}
      label={tr("settings.search")}
    />
  );
}

export function SettingsNav() {
  const { tr } = useI18n();
  const { base } = useNav().snapshot;
  const searching = settingsSearch.useSelect((s) => s.query.trim() !== "");
  const open =
    CATEGORY_ORDER.find(
      (c) => base.screen === "settings" && c === base.category,
    ) ?? "appearance";
  const slide = useJustChanged(open, SLIDE_MS + 40);
  return (
    <nav aria-label={tr("sidebar.settings")} className="sb-nav">
      {!searching && (
        <Marker
          // Below the title.
          spot={{ top: (CATEGORY_ORDER.indexOf(open) + 1) * (ROW + GAP) }}
          slide={slide}
        />
      )}
      <button
        type="button"
        className="sb-head"
        aria-label={tr("common.back")}
        onClick={() => back()}
      >
        <Icon name="arrowL" size={18} className="rtl-flip-x" />
        {tr("sidebar.settings")}
      </button>
      {CATEGORY_ORDER.map((c) => (
        <NavRow
          key={c}
          icon={CATEGORY_META[c].icon}
          label={tr(CATEGORY_META[c].labelKey)}
          active={!searching && c === open}
          onClick={() => {
            settingsSearch.set({ query: "" });
            goSettingsCategory(c, { replace: true });
          }}
        />
      ))}
    </nav>
  );
}
