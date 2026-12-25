// What the sidebar's lists are built from: rows, groups that open, and the one
// solid bar that slides to the page you are on.

import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Dir, Tr } from "../../i18n";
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
// The bar is placed by arithmetic, not by measuring rows: while a group opens
// it has to head for where its row will be, in step with it.

export const ROW = 38;
export const GAP = 5;
export const KID = 32;
/** Space between a group's row and its first child. */
export const LEAD = 4;
/** How far children sit in from their group's row. */
export const INDENT = 36;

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
    "--sb-accent": ACCENT,
    "--sb-accent-soft": withAlpha(ACCENT, 0.28),
    "--sb-accent-text": ACCENT_TEXT[themeKey],
    "--sb-accent-fill": ACCENT_FILL,
    "--sb-row": `${ROW}px`,
    "--sb-gap": `${GAP}px`,
    "--sb-kid": `${KID}px`,
    "--sb-lead": `${LEAD}px`,
    "--sb-indent": `${INDENT}px`,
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
  child?: boolean;
}

export function Marker({ spot, slide }: { spot: Spot; slide: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-sidebar-marker
      className={`sb-marker${slide ? " sb-slide" : ""}`}
      style={{
        top: spot.top,
        height: spot.child ? KID : ROW,
        insetInlineStart: SIDEBAR_ROW_INSET + (spot.child ? INDENT : 0),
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

export function ChildRow({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  /** Already written in the reader's digits. */
  count: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cls("sb-kid", active && "on")}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <span className="sb-label">
        <bdi>{label}</bdi>
      </span>
      <span className="sb-count">{count}</span>
    </button>
  );
}

/** A row with children, and the arrow that shows or hides them. */
export function Group({
  icon,
  label,
  current,
  within,
  open,
  onActivate,
  setOpen,
  dir,
  tr,
  children,
}: {
  icon: IconProps["name"];
  label: string;
  /** Its own page is open. */
  current: boolean;
  /** One of its children is. */
  within: boolean;
  open: boolean;
  onActivate: () => void;
  setOpen: (v: boolean) => void;
  dir: Dir;
  tr: Tr;
  children: ReactNode;
}) {
  // A single click navigates *and* reveals the children; double-clicking
  // toggles them, so they can be hidden without aiming for the small arrow.
  // Detected by our own <400ms window (more forgiving than the OS threshold)
  // and relative to the state at the *start* of the gesture, so a double-click
  // never re-collapses what its own first click just opened.
  const gestureOpen = useRef(open);
  const lastClickAt = useRef(0);
  // With the children hidden, the bar stands on the group for them.
  const on = current || (within && !open);
  return (
    <div>
      <div className={cls("sb-top", on && "on", within && open && "within")}>
        <button
          type="button"
          className="sb-row"
          aria-current={current ? "page" : undefined}
          title={tr(
            open ? "sidebar.doubleClickCollapse" : "sidebar.doubleClickExpand",
          )}
          onClick={(e) => {
            const isDouble = e.timeStamp - lastClickAt.current < 400;
            lastClickAt.current = e.timeStamp;
            if (isDouble) {
              setOpen(!gestureOpen.current);
              return;
            }
            gestureOpen.current = open;
            onActivate();
            setOpen(true);
          }}
        >
          <Icon name={icon} size={18} className={`sb-ic sb-ic-${icon}`} />
          <span className="sb-label">{label}</span>
        </button>
        <button
          type="button"
          className="sb-toggle"
          aria-expanded={open}
          aria-label={tr(open ? "sidebar.collapse" : "sidebar.expand", {
            name: label,
          })}
          onClick={() => setOpen(!open)}
        >
          <Icon
            name="chevronR"
            size={15}
            style={{
              transform: open
                ? "rotate(90deg)"
                : dir === "rtl"
                  ? "scaleX(-1)"
                  : "none",
              transition: "transform 180ms ease",
            }}
          />
        </button>
      </div>
      <Collapse open={open}>
        <div className="sb-tree">{children}</div>
      </Collapse>
    </div>
  );
}

/** A tree's open/closed state, kept in localStorage. The sidebar unmounts
 *  whenever the reader is open, so component state alone
 *  reopened every collapsed tree on the way back. Blocked storage (private
 *  mode, a locked-down webview) just means the tree starts open and the
 *  choice lasts for this mount. */
export function useStoredOpen(key: string): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== "0";
    } catch {
      return true;
    }
  });
  const set = useCallback(
    (next: boolean) => {
      setOpen(next);
      try {
        localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // Not persisted; the in-memory state above still applies.
      }
    },
    [key],
  );
  return [open, set];
}

/** Smoothly expand/collapse a group by animating its measured height. */
export function Collapse({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // null until measured; an open tree renders unclamped ("none") until then.
  const [h, setH] = useState<number | null>(null);
  // Measure once before first paint, then only when the content resizes (a
  // shelf added or renamed, the UI language switched). Reading scrollHeight
  // after every render forces a synchronous layout each time.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setH(el.scrollHeight);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setH(el.scrollHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Animate only a toggle. Everything else that changes the height — the
  // first measurement, or shelves arriving from disk a moment after the
  // sidebar mounts — lands at once: animating those replayed the open
  // animation on every launch and every return from Settings.
  const toggling = useJustChanged(String(open), SLIDE_MS + 40);

  return (
    <div
      // Out of reach of Tab and screen readers while hidden.
      inert={!open}
      style={{
        flexShrink: 0,
        minHeight: 0,
        overflow: "hidden",
        maxHeight: open ? (h ?? "none") : 0,
        opacity: open ? 1 : 0,
        transition: toggling
          ? `max-height ${SLIDE_MS}ms ${EASE.settle}, opacity 180ms ease`
          : "none",
      }}
    >
      {/* flow-root: without it a child's top margin collapses out through this
          div, scrollHeight comes up that many px short, and the overflow above
          clips the bottom of the last row. */}
      <div ref={ref} style={{ display: "flow-root" }}>
        {children}
      </div>
    </div>
  );
}
