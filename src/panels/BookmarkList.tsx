// The Bookmarks tab of the Contents panel.

import { Icon } from "../components/Icon";
import { useFormat } from "../components/profile/format";
import { useI18n } from "../i18n/useI18n";
import type { Bookmark } from "../reader/bookmarks";
import { FONT_SERIF_DISPLAY, FONT_STACKS, type Theme } from "../styles/tokens";

interface Props {
  theme: Theme;
  /** In reading order, with the name of each one's chapter or page. */
  items: readonly { bookmark: Bookmark; title: string; current: boolean }[];
  /** Said when there are none. */
  empty: string;
  onJump: (b: Bookmark) => void;
  onRemove: (b: Bookmark) => void;
}

export function BookmarkList({ theme, items, empty, onJump, onRemove }: Props) {
  const { tr } = useI18n();
  const f = useFormat();
  if (items.length === 0) {
    return (
      <div
        style={{
          padding: "44px 30px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          textAlign: "center",
          fontFamily: FONT_STACKS.sans,
          fontSize: 13,
          lineHeight: 1.6,
          color: theme.muted,
        }}
      >
        <Icon name="bookmark" size={26} />
        {empty}
      </div>
    );
  }
  return (
    <div style={{ padding: "8px 6px 20px" }}>
      {items.map(({ bookmark, title, current }) => (
        <div
          key={bookmark.id}
          style={{
            display: "flex",
            alignItems: "flex-start",
            borderRadius: 8,
            background: current ? theme.hover : "transparent",
            marginBottom: 1,
          }}
        >
          <button
            type="button"
            onClick={() => onJump(bookmark)}
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              padding: "11px 14px",
              textAlign: "start",
              cursor: "pointer",
              color: theme.ink,
              fontFamily: FONT_STACKS.sans,
            }}
          >
            <span
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_SERIF_DISPLAY,
                  fontSize: 14.5,
                  fontWeight: 500,
                  lineHeight: 1.3,
                }}
              >
                {title}
              </span>
              <span style={{ fontSize: 11, color: theme.muted, flexShrink: 0 }}>
                {f.short(new Date(bookmark.ts))}
              </span>
            </span>
            {bookmark.line && (
              <span
                dir="auto"
                style={{
                  marginTop: 4,
                  fontSize: 12.5,
                  lineHeight: 1.55,
                  color: theme.muted,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {bookmark.line}
              </span>
            )}
          </button>
          <BookmarkButton
            theme={theme}
            on
            label={tr("bookmarks.removeFrom", { title })}
            onClick={() => onRemove(bookmark)}
          />
        </div>
      ))}
    </div>
  );
}

/** The ribbon at the end of a row: filled when the row is bookmarked. */
export function BookmarkButton({
  theme,
  on,
  label,
  onClick,
}: {
  theme: Theme;
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={on}
      style={{
        width: 44,
        minHeight: 42,
        flexShrink: 0,
        border: "none",
        background: "transparent",
        color: on ? theme.accentText : theme.muted,
        cursor: "pointer",
        display: "grid",
        placeItems: "center",
      }}
    >
      <Icon name="bookmark" size={15} fill={on ? "currentColor" : undefined} />
    </button>
  );
}
