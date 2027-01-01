// What the sidebar's lists are built from: rows, and the one solid bar on the page you are on.

import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { EASE, isReducedMotion, MOTION } from "../../styles/motion";
import {
  contrastRatio,
  readable,
  type Theme,
  withAlpha,
} from "../../styles/tokens";
import { Icon, type IconProps } from "../Icon";
import { SIDEBAR_ROW_INSET } from "../sidebarFrame";
import "./sidebar.css";

// ── measurements ───────────────────────────────────────────────────────────
// The bar is placed by arithmetic, not by measuring rows.

export const ROW = 38;
export const GAP = 8;

/** A click in the sidebar: the bar, the list and the page beside it all fade
 *  in together, and nothing travels. PageSwap's desktop main move and
 *  global.css's riwaq-settings-content-in keep the same time. */
export const FADE_MS = MOTION.tap;

/** The theme as the custom properties sidebar.css reads. */
export function sidebarVars(theme: Theme): CSSProperties {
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
    "--sb-danger-on": readable(
      theme.danger,
      theme.ink,
      theme.bg,
      // High Contrast is the one theme whose very edges reach 7.
      contrastRatio(theme.control, theme.bg) >= 7 ? 7 : undefined,
    ),
    "--sb-on-hover": withAlpha(theme.paper, 0.08),
    "--sb-on-rule": withAlpha(theme.paper, 0.28),
    "--sb-on-fill": withAlpha(theme.paper, 0.2),
    "--sb-accent": theme.accent,
    "--sb-accent-soft": withAlpha(theme.accent, 0.28),
    "--sb-accent-text": theme.accentText,
    "--sb-accent-fill": theme.accent,
    "--sb-row": `${ROW}px`,
    "--sb-gap": `${GAP}px`,
    "--sb-fade": `${FADE_MS}ms`,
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

export function Marker({ spot }: { spot: Spot }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(spot.top);
  // Faded by script, on the element that is already there: a keyframe that
  // comes with a new element can be held at its first frame (see PageSwap).
  // No fill, so a webview that drops it leaves the bar in place.
  useLayoutEffect(() => {
    if (last.current === spot.top) return;
    last.current = spot.top;
    const el = ref.current;
    if (typeof el?.animate !== "function" || isReducedMotion()) return;
    const fade = el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: FADE_MS,
      easing: EASE.out,
    });
    return () => fade.cancel();
  }, [spot.top]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-sidebar-marker
      className="sb-marker"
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
