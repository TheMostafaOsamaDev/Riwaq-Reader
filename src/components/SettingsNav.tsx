// Settings, as the desktop sidebar shows it: the search takes the library
// search's place and the sections take the main list's. The panel around them,
// Import and the reader's card stay as they are.

import { useI18n } from "../i18n/useI18n";
import { back, goSettingsCategory, useNav } from "../store/navigation";
import { settingsSearch } from "../store/settingsSearch";
import type { Theme } from "../styles/tokens";
import { Icon } from "./Icon";
import { SearchField } from "./SearchField";
import { CATEGORY_META, CATEGORY_ORDER } from "./SettingsSection";
import { SIDEBAR_ROW_INSET } from "./sidebarFrame";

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

export function SettingsNav({ theme }: { theme: Theme }) {
  const { tr } = useI18n();
  const { base } = useNav().snapshot;
  const searching = settingsSearch.useSelect((s) => s.query.trim() !== "");
  const open =
    CATEGORY_ORDER.find(
      (c) => base.screen === "settings" && c === base.category,
    ) ?? "appearance";
  const row = {
    display: "flex",
    alignItems: "center",
    gap: 11,
    width: "100%",
    padding: "9px 12px",
    border: 0,
    borderRadius: 10,
    fontFamily: "inherit",
    fontSize: 13.5,
    textAlign: "start",
    cursor: "pointer",
  } as const;
  const hover = (on: boolean) => (e: { currentTarget: HTMLElement }) => {
    e.currentTarget.style.background = on ? theme.hover : "transparent";
  };
  return (
    <nav
      aria-label={tr("sidebar.settings")}
      className="riwaq-settings-content-in"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 5,
        padding: `0 ${SIDEBAR_ROW_INSET}px`,
      }}
    >
      <button
        type="button"
        onClick={() => back()}
        style={{
          ...row,
          background: "transparent",
          color: theme.muted,
          fontWeight: 500,
        }}
        onMouseEnter={hover(true)}
        onMouseLeave={hover(false)}
      >
        <Icon name="arrowL" size={18} className="rtl-flip-x" />
        {tr("common.back")}
      </button>
      {CATEGORY_ORDER.map((c) => {
        const on = !searching && c === open;
        return (
          <button
            key={c}
            type="button"
            aria-current={on ? "page" : undefined}
            onClick={() => {
              settingsSearch.set({ query: "" });
              goSettingsCategory(c, { replace: true });
            }}
            style={{
              ...row,
              background: on ? theme.ink : "transparent",
              color: on ? theme.paper : theme.ink,
              fontWeight: on ? 600 : 500,
            }}
            onMouseEnter={on ? undefined : hover(true)}
            onMouseLeave={on ? undefined : hover(false)}
          >
            <span
              style={{ display: "flex", color: on ? theme.paper : theme.muted }}
            >
              <Icon name={CATEGORY_META[c].icon} size={18} />
            </span>
            {tr(CATEGORY_META[c].labelKey)}
          </button>
        );
      })}
    </nav>
  );
}
