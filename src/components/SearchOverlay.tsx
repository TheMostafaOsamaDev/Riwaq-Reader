// Full-screen "command palette" search, opened from the sidebar search
// button or ⌘K / Ctrl-K. Type to filter the library live (title / author);
// click a result to open it, or press Enter to apply the term as a shelf
// filter. With no term, shows recent searches + quick "Jump to" shortcuts.

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import type { IconProps } from "./Icon";
import { FONT_STACKS, type Theme, type ThemeKey, Z } from "../styles/tokens";
import { dashedEdge } from "../styles/surfaces";
import type { BookIndexEntry } from "../store/library";
import type { LibraryTab } from "./library/tabs";
import { setSearchLanguage } from "../sources/globalSearch";
import { listSources } from "../sources/registry";
import { useLoadedExtensions } from "../sources/useExtensions";
import { SourceIcon } from "./SourceIcon";
import { useI18n } from "../i18n/useI18n";
import type { MsgKey } from "../i18n";
import { Overlay } from "./Dialog";
import { useEscapeKey } from "../hooks/useEscapeKey";

const RECENT_KEY = "riwaq:recent-searches:v1";

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}
function saveRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    /* ignore */
  }
}

interface Props {
  theme: Theme;
  themeKey: ThemeKey;
  books: BookIndexEntry[];
  covers: Record<string, string>;
  onOpen: (id: string) => void;
  setTab: (t: LibraryTab) => void;
  setQuery: (q: string) => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenQueue: () => void;
  /** Open a source's page in the Store (from the Websites results). */
  onOpenStoreSource: (sourceId: string) => void;
  /** Look for the term on every website, on the Store's results page. */
  onSearchWebsites: (term: string) => void;
  onClose: () => void;
  /** "mobile" swaps the ESC keycap, which a phone has no key for, for a
   *  Cancel button sized for a thumb. */
  layout?: "desktop" | "mobile";
}

const JUMPS: {
  key: MsgKey;
  icon: IconProps["name"];
  go:
    | "all"
    | "reading"
    | "finished"
    | "wishlist"
    | "favorites"
    | "store"
    | "downloads"
    | "profile"
    | "settings";
}[] = [
  { key: "sidebar.library", icon: "grid", go: "all" },
  { key: "sidebar.reading", icon: "book", go: "reading" },
  { key: "sidebar.finished", icon: "check", go: "finished" },
  { key: "sidebar.wishlist", icon: "bookmark", go: "wishlist" },
  { key: "sidebar.favorites", icon: "heart", go: "favorites" },
  { key: "sidebar.store", icon: "globe", go: "store" },
  { key: "sidebar.downloads", icon: "download", go: "downloads" },
  { key: "sidebar.profile", icon: "person", go: "profile" },
  { key: "sidebar.settings", icon: "settings", go: "settings" },
];

export function SearchOverlay({
  theme,
  themeKey,
  books,
  covers,
  onOpen,
  setTab,
  setQuery,
  onOpenProfile,
  onOpenSettings,
  onOpenQueue,
  onOpenStoreSource,
  onSearchWebsites,
  onClose,
  layout = "desktop",
}: Props) {
  const { tr } = useI18n();
  const dark = themeKey === "dark" || themeKey === "oled";
  const isMobile = layout === "mobile";
  const [term, setTerm] = useState("");
  const [recent, setRecent] = useState<string[]>(loadRecent);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEscapeKey(true, onClose);

  const q = term.trim().toLowerCase();
  const results = useMemo(
    () =>
      q
        ? books
            .filter(
              (b) =>
                b.title.toLowerCase().includes(q) ||
                (b.author ?? "").toLowerCase().includes(q),
            )
            .slice(0, 8)
        : [],
    [q, books],
  );

  // Source websites matching the term — selecting one jumps into the Store
  // at that site. Registry lookup is synchronous, so no loading state; the
  // overlay loads the registry on open (it is opened by the user, which is
  // the placement rule in sources/useExtensions.ts) and `revision` refills
  // this list when that lands. Without it the "Websites" section was empty
  // for the whole of any session in which the Store was never opened.
  const revision = useLoadedExtensions();
  const sourceResults = useMemo(
    () =>
      q
        ? listSources()
            .filter(
              (s) =>
                s.name.toLowerCase().includes(q) ||
                s.baseUrl.toLowerCase().includes(q),
            )
            .slice(0, 5)
        : [],
    [q, revision],
  );

  const remember = (t: string) => {
    const v = t.trim();
    if (!v) return;
    const next = [v, ...recent.filter((r) => r !== v)].slice(0, 6);
    setRecent(next);
    saveRecent(next);
  };

  const applyFilter = (t: string) => {
    remember(t);
    setTab("all");
    setQuery(t);
    onClose();
  };

  const searchWebsites = () => {
    remember(term);
    // "All websites" means every language too.
    setSearchLanguage(null);
    onSearchWebsites(term.trim());
    onClose();
  };
  // `revision` is when the registry changes.
  const hasSources = useMemo(() => listSources().length > 0, [revision]);

  const jump = (go: (typeof JUMPS)[number]["go"]) => {
    if (go === "downloads") onOpenQueue();
    else if (go === "profile") onOpenProfile();
    else if (go === "settings") onOpenSettings();
    else setTab(go);
    onClose();
  };

  return (
    <Overlay
      zIndex={Z.overlay}
      onScrimClick={onClose}
      style={{
        background: dark ? "rgba(0,0,0,0.55)" : "rgba(20,15,8,0.4)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        alignItems: "flex-start",
        // A phone opens it near the top, under the status bar, leaving the
        // rest of the screen for the keyboard; a desktop window centres it
        // a little way down.
        padding: isMobile
          ? "calc(env(safe-area-inset-top, 0px) + 10px) 10px 10px"
          : "12vh 20px 20px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 720,
          fontFamily: FONT_STACKS.sans,
          // The whole palette — input AND body — is one opaque `paper` card.
          // The body used to be transparent, which painted `ink`/`muted` text
          // straight onto the blurred library behind the scrim; contrast then
          // depended on whichever cover happened to sit under the text
          // (measured 1.0:1–10.3:1). On `paper` every token is back on the
          // surface it was toned against, in all four themes.
          background: theme.paper,
          border: `1px solid ${theme.rule}`,
          borderRadius: 16,
          boxShadow: "0 24px 60px rgba(0,0,0,0.35)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          // Long result lists used to run off the bottom of the screen with no
          // way to reach them; the card is now bounded and the body scrolls.
          maxHeight: "76vh",
        }}
      >
        {/* Search input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: isMobile ? 10 : 14,
            padding: isMobile ? "10px 14px" : "16px 18px",
            borderBottom: `1px solid ${theme.rule}`,
            flexShrink: 0,
          }}
        >
          <span style={{ color: theme.muted, display: "flex" }}>
            <Icon name="search" size={isMobile ? 18 : 22} />
          </span>
          <input
            ref={inputRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (results[0]) {
                  remember(term);
                  onOpen(results[0].id);
                  onClose();
                } else if (q && hasSources) searchWebsites();
                else if (q) applyFilter(term);
              }
            }}
            placeholder={tr("search.placeholder")}
            style={{
              flex: 1,
              minWidth: 0,
              border: 0,
              outline: "none",
              background: "transparent",
              font: "inherit",
              // 16px on a phone: the size its own text fields use, and the
              // floor below which a WebView may zoom the page on focus.
              fontSize: isMobile ? 16 : 19,
              color: theme.ink,
            }}
          />
          {layout === "mobile" ? (
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 44,
                padding: "0 4px",
                marginBlock: -10,
                fontSize: 14,
                color: theme.muted,
                border: "none",
                background: "transparent",
                cursor: "pointer",
                fontFamily: "inherit",
                flexShrink: 0,
              }}
            >
              {tr("common.cancel")}
            </button>
          ) : (
            <button
              onClick={onClose}
              style={{
                fontSize: 11,
                letterSpacing: "0.1em",
                color: theme.muted,
                border: `1px solid ${theme.rule}`,
                borderRadius: 6,
                padding: "4px 8px",
                background: "transparent",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              ESC
            </button>
          )}
        </div>

        {/* Body */}
        <div
          style={{
            padding: "16px 18px 18px",
            overflowY: "auto",
            flex: 1,
            minHeight: 0,
          }}
        >
          {q ? (
            results.length || sourceResults.length || hasSources ? (
              <>
                {results.length > 0 && (
                  <>
                    <OverlayLabel theme={theme} icon="search">
                      {tr("search.results")}
                    </OverlayLabel>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      {results.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => {
                            remember(term);
                            onOpen(b.id);
                            onClose();
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 13,
                            padding: "8px 10px",
                            border: 0,
                            borderRadius: 10,
                            background: "transparent",
                            cursor: "pointer",
                            textAlign: "start",
                            font: "inherit",
                            transition: "background-color 120ms ease",
                          }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = theme.hover)
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background = "transparent")
                          }
                        >
                          <span
                            style={{
                              width: 30,
                              height: 42,
                              borderRadius: 4,
                              flexShrink: 0,
                              background: covers[b.id]
                                ? `center/cover no-repeat url(${JSON.stringify(covers[b.id])})`
                                : `linear-gradient(150deg, ${theme.chromeInk}, ${theme.ink})`,
                              boxShadow: "0 2px 6px rgba(0,0,0,.2)",
                            }}
                          />
                          <span style={{ minWidth: 0 }}>
                            <span
                              style={{
                                display: "block",
                                fontSize: 14,
                                color: theme.ink,
                                fontWeight: 500,
                              }}
                            >
                              {b.title || tr("common.untitled")}
                            </span>
                            <span
                              style={{
                                display: "block",
                                fontSize: 12,
                                color: theme.muted,
                                marginTop: 2,
                              }}
                            >
                              {b.author || tr("common.unknownAuthor")}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {sourceResults.length > 0 && (
                  <div style={{ marginTop: results.length ? 22 : 0 }}>
                    <OverlayLabel theme={theme} icon="globe">
                      {tr("search.websites")}
                    </OverlayLabel>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      {sourceResults.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => {
                            remember(term);
                            onOpenStoreSource(s.id);
                            onClose();
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 13,
                            padding: "8px 10px",
                            border: 0,
                            borderRadius: 10,
                            background: "transparent",
                            cursor: "pointer",
                            textAlign: "start",
                            font: "inherit",
                            transition: "background-color 120ms ease",
                          }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = theme.hover)
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background = "transparent")
                          }
                        >
                          <SourceIcon
                            theme={theme}
                            iconUrl={s.iconUrl}
                            size={30}
                            radius={7}
                            glyphSize={16}
                          />
                          <span style={{ minWidth: 0 }}>
                            <span
                              style={{
                                display: "block",
                                fontSize: 14,
                                color: theme.ink,
                                fontWeight: 500,
                              }}
                            >
                              {s.name}
                            </span>
                            <span
                              style={{
                                display: "block",
                                fontSize: 12,
                                color: theme.muted,
                                marginTop: 2,
                              }}
                            >
                              {s.baseUrl.replace(/^https?:\/\//, "")}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {hasSources && (
                  <button
                    type="button"
                    onClick={searchWebsites}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 13,
                      width: "100%",
                      minHeight: 52,
                      marginTop:
                        results.length || sourceResults.length ? 14 : 0,
                      padding: "8px 14px",
                      border: 0,
                      borderRadius: 11,
                      background: theme.ink,
                      color: theme.paper,
                      cursor: "pointer",
                      textAlign: "start",
                      font: "inherit",
                    }}
                  >
                    <Icon name="globe" size={20} style={{ flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          display: "block",
                          fontSize: 14,
                          fontWeight: 600,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {tr("store.search.go", { term: term.trim() })}
                      </span>
                      <span
                        style={{ display: "block", fontSize: 12, opacity: 0.8 }}
                      >
                        {tr("store.search.goHint")}
                      </span>
                    </span>
                    <Icon
                      name="chevronR"
                      size={16}
                      className="rtl-flip-x"
                      style={{ flexShrink: 0 }}
                    />
                  </button>
                )}
              </>
            ) : (
              <button
                onClick={() => applyFilter(term)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  padding: "14px 12px",
                  border: dashedEdge(theme),
                  borderRadius: 12,
                  background: "transparent",
                  color: theme.muted,
                  cursor: "pointer",
                  font: "inherit",
                  fontSize: 14,
                }}
              >
                <Icon name="search" size={16} />{" "}
                {tr("search.noMatches", { term: term.trim() })}
              </button>
            )
          ) : (
            <>
              {recent.length > 0 && (
                <>
                  <OverlayLabel
                    theme={theme}
                    icon="clock"
                    action={{
                      label: tr("search.clearHistory"),
                      onClick: () => {
                        setRecent([]);
                        saveRecent([]);
                      },
                    }}
                  >
                    {tr("search.recentSearches")}
                  </OverlayLabel>
                  {/* Chips are bordered like the Jump-to pills: `chrome` alone
                      is only a few shades off `paper` (sepia especially), so
                      each chip needs the hairline to read as a control. */}
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 20,
                    }}
                  >
                    {recent.map((r) => (
                      <span
                        key={r}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          background: theme.chrome,
                          border: `1px solid ${theme.rule}`,
                          borderRadius: 20,
                          padding: isMobile
                            ? "5px 6px 5px 11px"
                            : "6px 7px 6px 12px",
                          fontSize: isMobile ? 12.5 : 13,
                          color: theme.ink,
                        }}
                      >
                        <button
                          onClick={() => {
                            setTerm(r);
                            inputRef.current?.focus();
                          }}
                          style={{
                            border: 0,
                            background: "transparent",
                            color: "inherit",
                            cursor: "pointer",
                            font: "inherit",
                            padding: 0,
                          }}
                        >
                          {r}
                        </button>
                        <button
                          aria-label={tr("search.removeRecent", { term: r })}
                          onClick={() => {
                            const n = recent.filter((x) => x !== r);
                            setRecent(n);
                            saveRecent(n);
                          }}
                          style={{
                            display: "flex",
                            border: 0,
                            background: "transparent",
                            color: theme.muted,
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          <Icon name="close" size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                </>
              )}
              <OverlayLabel theme={theme} icon="globe">
                {tr("search.jumpTo")}
              </OverlayLabel>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {JUMPS.map((j) => (
                  <button
                    key={j.key}
                    onClick={() => jump(j.go)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 9,
                      background: theme.chrome,
                      border: `1px solid ${theme.rule}`,
                      borderRadius: 22,
                      padding: isMobile
                        ? "7px 13px 7px 11px"
                        : "9px 15px 9px 13px",
                      cursor: "pointer",
                      font: "inherit",
                      fontSize: isMobile ? 12.5 : 13.5,
                      fontWeight: 500,
                      color: theme.ink,
                      transition:
                        "background-color 120ms ease, transform 120ms ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = theme.chromeHover;
                      e.currentTarget.style.transform = "translateY(-1px)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = theme.chrome;
                      e.currentTarget.style.transform = "none";
                    }}
                  >
                    <span style={{ color: theme.muted, display: "flex" }}>
                      <Icon name={j.icon} size={16} />
                    </span>
                    {tr(j.key)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}

function OverlayLabel({
  theme,
  icon,
  action,
  children,
}: {
  theme: Theme;
  icon: IconProps["name"];
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        marginBottom: 11,
        color: theme.muted,
      }}
    >
      <Icon name={icon} size={13} />
      <span
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
        }}
      >
        {children}
      </span>
      {action && (
        <button
          onClick={action.onClick}
          style={{
            marginInlineStart: "auto",
            border: 0,
            background: "transparent",
            color: theme.muted,
            cursor: "pointer",
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
