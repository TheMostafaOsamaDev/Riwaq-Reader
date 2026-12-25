// Desktop library navigation as a left sidebar (رواق rebrand).
//
// Phoenix + رواق wordmark, a search *button* that opens the full-screen
// search, then Library, Shelves, the Store, and Downloads with its live
// status. The library's filters are on its page, and the shelves on theirs. Import and the reader's card (Profile, and a
// gear for Settings) are pinned to the bottom. In Settings its sections take
// the list's place. One solid bar stands on the page you are on. Mobile keeps
// its bottom nav.

import { useI18n } from "../i18n/useI18n";
import { dotFor, useDesktopUpdateSelect } from "../store/desktopUpdate";
import { useReducedMotion } from "../styles/motion";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type Theme,
  type ThemeKey,
} from "../styles/tokens";
import { Phoenix } from "./BrandMark";
import { Icon } from "./Icon";
import type { LibraryTab } from "./library/tabs";
import { SidebarProfile } from "./profile/SidebarProfile";
import { SettingsNav, SettingsSearchBox } from "./SettingsNav";
import { DownloadsRow } from "./sidebar/DownloadsRow";
import { ImportButton } from "./sidebar/ImportButton";
import {
  GAP,
  Marker,
  NavRow,
  ROW,
  SLIDE_MS,
  sidebarVars,
  useJustChanged,
} from "./sidebar/parts";
import { SIDEBAR_ROW_INSET, sidebarFrame } from "./sidebarFrame";
import { SidebarUpdateCard } from "./update/SidebarUpdateCard";

interface Props {
  theme: Theme;
  themeKey: ThemeKey;
  tab: LibraryTab;
  setTab: (t: LibraryTab) => void;
  importing: boolean;
  onImport: () => void;
  onImportFolder: () => void;
  onOpenQueue: () => void;
  /** The Downloads page is the open destination. */
  downloadsActive: boolean;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  /** The Profile page (or its Favorites page) is the open destination. */
  profileActive: boolean;
  /** Settings is open: its sections take the main list's place. */
  settingsActive: boolean;
  onOpenSearch: () => void;
  /** True only when the shelf itself is the active destination (not the
   *  Store, the Shelves page, or an open novel detail). */
  shelfActive: boolean;
  /** The Shelves page, or one of the shelves, is open. */
  shelvesActive: boolean;
  onOpenShelves: () => void;
}

export function LibrarySidebar({
  theme,
  themeKey,
  tab,
  setTab,
  importing,
  onImport,
  onImportFolder,
  onOpenQueue,
  downloadsActive,
  onOpenProfile,
  onOpenSettings,
  profileActive,
  settingsActive,
  onOpenSearch,
  shelfActive,
  shelvesActive,
  onOpenShelves,
}: Props) {
  const { tr, dir } = useI18n();
  const calm = useReducedMotion();
  // A waiting update the user put off with Later (the desktop store; empty
  // on Android, which never feeds it). Selected, so a download's progress
  // ticks re-render the card, not the whole sidebar.
  const updateDot = useDesktopUpdateSelect(dotFor);

  // Which row the bar rests on, -1 when none does.
  const at = downloadsActive
    ? 3
    : shelvesActive
      ? 1
      : tab === "store"
        ? 2
        : shelfActive
          ? 0
          : -1;
  const slide = useJustChanged(String(at), SLIDE_MS + 40);
  const swapped = useJustChanged(String(settingsActive), SLIDE_MS + 40);

  return (
    <aside
      className={calm ? "sb sb-calm" : "sb"}
      style={{
        ...sidebarFrame(theme),
        ...sidebarVars(theme, themeKey),
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {/* Head — brand mark + wordmark. */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 11,
          padding: "4px 8px 16px",
        }}
      >
        <Phoenix themeKey={themeKey} size={34} style={{ flexShrink: 0 }} />
        <span
          style={{
            fontFamily: FONT_SERIF_DISPLAY,
            fontWeight: 500,
            fontSize: 21,
            color: theme.ink,
            lineHeight: 1.1,
            letterSpacing: dir === "rtl" ? "normal" : "-0.01em",
          }}
        >
          {dir === "rtl" ? "رواق" : "Riwaq"}
        </span>
      </div>

      {/* Search — opens the full-screen search; in Settings, finds a setting */}
      {settingsActive ? (
        <div style={{ margin: `0 ${SIDEBAR_ROW_INSET}px 12px` }}>
          <SettingsSearchBox theme={theme} />
        </div>
      ) : (
        <button
          onClick={onOpenSearch}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            width: "calc(100% - 8px)",
            margin: `0 ${SIDEBAR_ROW_INSET}px 12px`,
            background: theme.bg,
            border: `1px solid ${theme.rule}`,
            borderRadius: 11,
            padding: "9px 11px",
            cursor: "pointer",
            font: "inherit",
            color: theme.muted,
            textAlign: "start",
            transition: "background-color 150ms ease",
          }}
          onMouseEnter={(e) =>
            (e.currentTarget.style.background = theme.chromeHover)
          }
          onMouseLeave={(e) => (e.currentTarget.style.background = theme.bg)}
        >
          <Icon name="search" size={16} />
          <span style={{ flex: 1, fontSize: 13 }}>
            {tr("sidebar.searchLibrary")}
          </span>
          <span
            dir="ltr"
            style={{
              fontSize: 10.5,
              color: theme.muted,
              fontWeight: 600,
              lineHeight: 1,
            }}
          >
            ⌘K
          </span>
        </button>
      )}

      {/* The scrollbar is hidden, not given a gutter: a gutter would inset the
          list from the search box above and the Import button below. */}
      <div
        className="riwaq-scroll-hidden"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        <div
          key={settingsActive ? "settings" : "home"}
          className={
            swapped ? (settingsActive ? "sb-deeper" : "sb-higher") : undefined
          }
        >
          {settingsActive ? (
            <SettingsNav />
          ) : (
            <nav className="sb-nav" aria-label={tr("sidebar.library")}>
              {at >= 0 && (
                <Marker spot={{ top: at * (ROW + GAP) }} slide={slide} />
              )}
              <NavRow
                icon="grid"
                label={tr("sidebar.library")}
                active={at === 0}
                onClick={() => setTab("all")}
              />
              <NavRow
                icon="layers"
                label={tr("sidebar.shelves")}
                active={at === 1}
                onClick={onOpenShelves}
              />
              <NavRow
                icon="globe"
                label={tr("sidebar.store")}
                active={at === 2}
                onClick={() => setTab("store")}
              />
              <DownloadsRow active={downloadsActive} onClick={onOpenQueue} />
            </nav>
          )}
        </div>
      </div>

      {/* Bottom, never scrolled away: the update card (desktop), Import, and
          the reader's card */}
      <div style={{ padding: `10px ${SIDEBAR_ROW_INSET}px 0` }}>
        <SidebarUpdateCard theme={theme} />
        <ImportButton
          importing={importing}
          onImport={onImport}
          onImportFolder={onImportFolder}
        />
        <SidebarProfile
          theme={theme}
          active={profileActive}
          settingsActive={settingsActive}
          updateDot={updateDot}
          onOpenProfile={onOpenProfile}
          onOpenSettings={onOpenSettings}
        />
      </div>
    </aside>
  );
}
