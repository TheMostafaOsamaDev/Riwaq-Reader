// Desktop library navigation as a left sidebar (رواق rebrand).
//
// Phoenix + رواق wordmark, a search *button* that opens the full-screen
// search, then Library and Shelves with their children, the Store, and
// Downloads with its live status. Import and the reader's card (Profile, and a
// gear for Settings) are pinned to the bottom. In Settings its sections take
// the list's place. One solid bar stands on the page you are on. Mobile keeps
// its bottom nav.

import { useMemo, useState } from "react";
import type { MsgKey } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { dotFor, useDesktopUpdateSelect } from "../store/desktopUpdate";
import type { BookIndexEntry } from "../store/library";
import { booksOnShelf } from "../store/shelfLogic";
import type { Shelf } from "../store/shelves";
import { useReducedMotion } from "../styles/motion";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type Theme,
  type ThemeKey,
} from "../styles/tokens";
import { Icon } from "./Icon";
import { type LibraryTab, matchesTab } from "./library/tabs";
import { useFormat } from "./profile/format";
import { SidebarProfile } from "./profile/SidebarProfile";
import { SettingsNav, SettingsSearchBox } from "./SettingsNav";
import { DownloadsRow } from "./sidebar/DownloadsRow";
import { ImportButton } from "./sidebar/ImportButton";
import { NewShelfRow, newShelfHeight } from "./sidebar/NewShelfRow";
import {
  ChildRow,
  GAP,
  Group,
  KID,
  LEAD,
  Marker,
  NavRow,
  ROW,
  SLIDE_MS,
  type Spot,
  sidebarVars,
  useJustChanged,
  useStoredOpen,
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
   *  Store, the Shelves page, or an open novel detail). Gates the Library
   *  row + its filters so a lingering filter selection doesn't stay
   *  highlighted after navigating away to a sibling destination. */
  shelfActive: boolean;
  /** For the counts beside the filters and the shelves. */
  books: BookIndexEntry[];
  shelves: Shelf[];
  shelvesActive: boolean;
  onOpenShelves: () => void;
  /** Resolves to the new shelf's id. */
  onCreateShelf: (name: string) => Promise<string>;
  /** Navigate to a specific shelf's detail view. */
  onOpenShelf: (id: string) => void;
  /** The shelf whose detail view is currently open, if any. */
  activeShelfId?: string;
}

const FILTERS: { key: LibraryTab; k: MsgKey }[] = [
  { key: "reading", k: "sidebar.reading" },
  { key: "finished", k: "sidebar.finished" },
  { key: "wishlist", k: "sidebar.wishlist" },
  { key: "favorites", k: "sidebar.favorites" },
];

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
  books,
  shelves,
  shelvesActive,
  onOpenShelves,
  onCreateShelf,
  onOpenShelf,
  activeShelfId,
}: Props) {
  const { tr, dir } = useI18n();
  const f = useFormat();
  const calm = useReducedMotion();
  const dark = themeKey === "dark" || themeKey === "oled";
  const markSrc = dark ? "/brand/mark-cream.webp" : "/brand/mark-ink.webp";
  // A waiting update the user put off with Later (the desktop store; empty
  // on Android, which never feeds it). Selected, so a download's progress
  // ticks re-render the card, not the whole sidebar.
  const updateDot = useDesktopUpdateSelect(dotFor);

  const [openLib, setOpenLib] = useStoredOpen("riwaq:sidebar-open:library");
  const [openShelves, setOpenShelves] = useStoredOpen(
    "riwaq:sidebar-open:shelves",
  );
  const filterCounts = useMemo(
    () => FILTERS.map((t) => books.filter((b) => matchesTab(b, t.key)).length),
    [books],
  );
  const shelfCounts = useMemo(
    () => shelves.map((s) => booksOnShelf(books, s.id).length),
    [books, shelves],
  );

  /** The new shelf's name while it is being typed. */
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft?.trim().toLowerCase();
  const taken = !!typed && shelves.some((s) => s.name.toLowerCase() === typed);
  const create = (name: string) => {
    setDraft(null);
    // Not saved: the name comes back, to try again.
    onCreateShelf(name).then(onOpenShelf, () => setDraft(name));
  };

  // Which child is open, -1 when none is.
  const filterAt = shelfActive ? FILTERS.findIndex((t) => t.key === tab) : -1;
  const shelfAt =
    activeShelfId === undefined
      ? -1
      : shelves.findIndex((s) => s.id === activeShelfId);

  // Where the bar rests. A group with its children hidden stands for them.
  const child = (group: number, i: number): Spot => ({
    top: group + ROW + LEAD + i * KID,
    child: true,
  });
  const shelvesTop = ROW + (openLib ? LEAD + FILTERS.length * KID : 0) + GAP;
  const storeTop =
    shelvesTop +
    ROW +
    (openShelves
      ? LEAD + shelves.length * KID + newShelfHeight(draft, taken)
      : 0) +
    GAP;
  let spot: Spot | null = null;
  if (downloadsActive) spot = { top: storeTop + ROW + GAP };
  else if (shelfAt >= 0)
    spot = openShelves ? child(shelvesTop, shelfAt) : { top: shelvesTop };
  else if (shelvesActive) spot = { top: shelvesTop };
  else if (tab === "store") spot = { top: storeTop };
  else if (shelfActive)
    spot = filterAt >= 0 && openLib ? child(0, filterAt) : { top: 0 };
  const slide = useJustChanged(
    [
      downloadsActive,
      shelvesActive,
      activeShelfId,
      shelfActive,
      tab,
      openLib,
      openShelves,
    ].join(),
    SLIDE_MS + 40,
  );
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
        <img
          src={markSrc}
          alt=""
          width={34}
          height={34}
          style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }}
        />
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
              {spot && <Marker spot={spot} slide={slide} />}
              <Group
                icon="grid"
                label={tr("sidebar.library")}
                current={shelfActive && filterAt < 0}
                within={filterAt >= 0}
                open={openLib}
                onActivate={() => setTab("all")}
                setOpen={setOpenLib}
                dir={dir}
                tr={tr}
              >
                {FILTERS.map((t, i) => (
                  <ChildRow
                    key={t.key}
                    label={tr(t.k)}
                    count={f.num(filterCounts[i])}
                    active={openLib && i === filterAt}
                    onClick={() => setTab(t.key)}
                  />
                ))}
              </Group>
              <Group
                icon="layers"
                label={tr("sidebar.shelves")}
                current={shelvesActive}
                within={shelfAt >= 0}
                open={openShelves}
                onActivate={onOpenShelves}
                setOpen={setOpenShelves}
                dir={dir}
                tr={tr}
              >
                {shelves.map((s, i) => (
                  <ChildRow
                    key={s.id}
                    label={s.name}
                    count={f.num(shelfCounts[i])}
                    active={openShelves && i === shelfAt}
                    onClick={() => onOpenShelf(s.id)}
                  />
                ))}
                <NewShelfRow
                  draft={draft}
                  taken={taken}
                  onDraft={setDraft}
                  onCreate={create}
                />
              </Group>
              <NavRow
                icon="globe"
                label={tr("sidebar.store")}
                active={spot?.top === storeTop}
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
