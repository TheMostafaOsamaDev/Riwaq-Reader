// What the sidebar's lists are built from: rows, and the one solid bar that slides to the page you are on.

import { type CSSProperties, useEffect, useState } from "react";
import { EASE } from "../../styles/motion";
import {
  ACCENT,
  ACCENT_FILL,
  type Theme,
  type ThemeKey,
  withAlpha,
} from "../../styles/tokens";
import { Icon, type IconProps } from "../Icon";
import { SIDEBAR_ROW_INSET } from "../sidebarFrame";
import "./sidebar.css";

// ── measurements ───────────────────────────────────────────────────────────
// The bar is placed by arithmetic, not by measuring rows.

export const ROW = 38;
export const GAP = 5;

export const SLIDE_MS = 220;

/** Orange that reads as text on the sidebar, per theme (4.5:1 or better). */
const ACCENT_TEXT: Record<ThemeKey, string> = {
  sepia: "#a34424",
  light: "#b04c2b",
  dark: "#df8058",
  oled: "#d9764e",
};

/** The theme as the custom properties sidebar.css reads. */
export function sidebarVars(theme: Theme, themeKey: ThemeKey): CSSProperties {
  const dark = themeKey === "dark" || themeKey === "oled";
  const vars: Record<`--sb-${string}`, string> = {
    "--sb-bg": theme.bg,
    "--sb-paper": theme.paper,
    "--sb-ink": theme.ink,
    "--sb-muted": theme.muted,
    "--sb-rule": theme.rule,
    "--sb-rule-strong": theme.ruleStrong,
    "--sb-chrome": theme.chrome,
    "--sb-hover": theme.hover,
    "--sb-danger": theme.danger,
    // The same red against the solid bar, which is the theme turned over.
    "--sb-danger-on": dark ? "#8a2f29" : "#efa69d",
    "--sb-on-hover": withAlpha(theme.paper, 0.08),
    "--sb-on-rule": withAlpha(theme.paper, 0.28),
    "--sb-on-fill": withAlpha(theme.paper, 0.2),
    "--sb-accent": ACCENT,
    "--sb-accent-soft": withAlpha(ACCENT, 0.28),
    "--sb-accent-text": ACCENT_TEXT[themeKey],
    "--sb-accent-fill": ACCENT_FILL,
    "--sb-row": `${ROW}px`,
    "--sb-gap": `${GAP}px`,
    "--sb-slide": `${SLIDE_MS}ms`,
    "--sb-settle": EASE.settle,
  };
  return vars as CSSProperties;
}

/** True for `ms` after `key` changes, and never on the first render. Raised in
 *  the same render as the change, so a transition it switches on is in place
 *  for the commit that moves things. What changes by itself (shelves arriving
 *  from disk) leaves the key alone, and so lands at once. */
export function useJustChanged(key: string, ms: number): boolean {
  const [prev, setPrev] = useState(key);
  const [on, setOn] = useState(false);
  if (key !== prev) {
    setPrev(key);
    setOn(true);
  }
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => setOn(false), ms);
    return () => window.clearTimeout(t);
    // `key`: a second change starts the time again.
  }, [on, key, ms]);
  return on;
}

// ── the bar ────────────────────────────────────────────────────────────────

/** Where the bar rests, in the list's own coordinates. */
export interface Spot {
  top: number;
}

export function Marker({ spot, slide }: { spot: Spot; slide: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-sidebar-marker
      className={`sb-marker${slide ? " sb-slide" : ""}`}
      style={{
        top: spot.top,
        height: ROW,
        insetInlineStart: SIDEBAR_ROW_INSET,
        insetInlineEnd: SIDEBAR_ROW_INSET,
      }}
    />
  );
}

// ── rows ───────────────────────────────────────────────────────────────────

const cls = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(" ");

export function NavRow({
  icon,
  label,
  active,
  onClick,
}: {
  icon: IconProps["name"];
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cls("sb-row", active && "on")}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <Icon name={icon} size={18} className={`sb-ic sb-ic-${icon}`} />
      <span className="sb-label">{label}</span>
    </button>
  );
}
