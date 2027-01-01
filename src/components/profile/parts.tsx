// The small pieces the Profile page, its Favorites page and their dialogs
// share.

import {
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useLongPress } from "../../hooks/useLongPress";
import { useI18n } from "../../i18n/useI18n";
import type { DayStat } from "../../profile/activity";
import type { ImageAt, ProfileCover } from "../../profile/profileStore";
import { imageAtStyle } from "./ProfilePicture";
import type { BookIndexEntry } from "../../store/library";
import { paletteForId } from "../../store/palette";
import {
  FONT_STACKS,
  type Theme,
  withAlpha,
  Z,
  onCard,
  onPanel,
} from "../../styles/tokens";
import { dashedEdge } from "../../styles/surfaces";
import { BookCover } from "../BookCover";
import { Icon } from "../Icon";
import { MobileSheet } from "../MobileSheet";
import { type Format, useFormat } from "./format";
import { axisTicks } from "./profileData";
import "./profile.css";
import { Overlay } from "../Dialog";

export type Layout = "desktop" | "mobile";
export type OpenMenu = (id: string, x: number, y: number) => void;

/** The theme as the custom properties profile.css reads. */
export function themeVars(theme: Theme): CSSProperties {
  const vars: Record<`--pf-${string}`, string> = {
    "--pf-bg": theme.bg,
    "--pf-paper": theme.paper,
    "--pf-ink": theme.ink,
    "--pf-muted": theme.muted,
    "--pf-rule": theme.rule,
    "--pf-rule-strong": theme.ruleStrong,
    "--pf-chrome": theme.chrome,
    "--pf-chrome-ink": theme.chromeInk,
    "--pf-hover": theme.hover,
    "--pf-card": theme.raised,
    "--pf-dashed": dashedEdge(theme),
    "--pf-danger": theme.danger,
    "--pf-accent": theme.accent,
    "--pf-track": withAlpha(theme.accent, 0.2),
    "--pf-field": theme.field,
    "--pf-control": theme.control,
    // An empty day, on the page and in a dialog alike.
    "--pf-cell": theme.pressed,
    // A passage, set as it would be in a book.
    "--pf-serif": FONT_STACKS.markazi,
  };
  return { ...vars, fontFamily: FONT_STACKS.sans } as CSSProperties;
}

export const rootClass = (layout: Layout, extra = "") =>
  `pf ${layout === "mobile" ? "pf-phone " : ""}${extra}`.trim();

// ── covers ────────────────────────────────────────────────────────────────

const PATTERNS = [
  ["#7a4a30", "#9a6340", "#c98a55", "#f0c987", "#5c3521"],
  ["#1e2a35", "#2b3d4b", "#45606d", "#d9b878", "#141d26"],
  ["#3b4632", "#515f43", "#7d8a5f", "#e6d6a0", "#2a3323"],
  ["#4a2a35", "#653a48", "#935a62", "#ecc09a", "#341c25"],
] as const;

/** One pointed arch from the floor, `w` wide. */
function arch(x: number, w: number, top: number): string {
  const h = w * 0.62;
  const shoulder = top + h * 0.38;
  return `M${x} 240V${top + h}Q${x} ${shoulder} ${x + w / 2} ${top}Q${x + w} ${shoulder} ${x + w} ${top + h}V240Z`;
}

/** The default cover: a lamp-lit arcade, which is what رواق means. */
function Arcade({ v }: { v: number }) {
  const [wall, outer, inner, glow, dark] = PATTERNS[v] ?? PATTERNS[0];
  // Two can be on screen at once, and an SVG id is global to the page.
  const id = useId();
  return (
    <svg
      className="pf-art"
      viewBox="0 0 1200 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset=".2" stopColor={inner} stopOpacity="0" />
          <stop offset="1" stopColor={wall} stopOpacity=".85" />
        </linearGradient>
      </defs>
      <path d="M0 0h1200v240H0z" fill={wall} />
      <path
        d="M0 14h1200M0 20h1200"
        stroke={dark}
        strokeWidth="1.5"
        opacity=".6"
      />
      {Array.from({ length: 13 }, (_, i) => {
        const x = i * 100;
        return (
          <g key={x}>
            <path d={arch(x + 9, 82, 34)} fill={outer} />
            <path d={arch(x + 19, 62, 58)} fill={inner} />
            <path d={arch(x + 29, 42, 84)} fill={glow} />
            <path d={arch(x + 29, 42, 84)} fill={`url(#${id})`} />
            <path d={`M${x + 50} 34V66`} stroke={dark} strokeWidth="1" />
            <path d={`M${x + 45} 66h10l-2 11h-6z`} fill={dark} />
            <circle cx={x + 50} cy="71" r="2" fill={glow} />
            <path d={`M${x - 9} 100h18v8h-18z`} fill={dark} opacity=".45" />
          </g>
        );
      })}
      <path d="M0 228h1200v12H0z" fill={dark} />
    </svg>
  );
}

export function CoverArt({
  cover,
  src,
}: {
  cover: ProfileCover;
  src: string | null;
}) {
  if (cover.kind === "pattern") return <Arcade v={cover.v} />;
  if (!src) return null;
  return (
    <img
      className="pf-art"
      src={src}
      alt=""
      draggable={false}
      style={imageAtStyle(cover)}
    />
  );
}

export function Avatar({
  src,
  at,
  name,
}: {
  src: string | null;
  at: ImageAt;
  name: string;
}) {
  return (
    <div className="pf-ava" aria-hidden="true">
      {src ? (
        <img src={src} alt="" draggable={false} style={imageAtStyle(at)} />
      ) : (
        [...name.trim()][0]?.toLocaleUpperCase()
      )}
    </div>
  );
}

/** A cover too small for its title. Without art, the title's first letter on
 *  the book's own colours; an SVG, so it scales with the box. */
export function MiniCover({
  id,
  title,
  src,
}: {
  id: string;
  title: string;
  src?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        className="pf-mini"
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }
  const [dark, mid, light] = paletteForId(id);
  return (
    <svg
      className="pf-mini"
      viewBox="0 0 140 208"
      style={{ background: `linear-gradient(155deg, ${dark} 45%, ${mid})` }}
      aria-hidden="true"
    >
      <text x="70" y="128" textAnchor="middle" fontSize="72" fill={light}>
        {[...title.trim()][0] ?? ""}
      </text>
    </svg>
  );
}

// ── books you can hold or right-click ─────────────────────────────────────

/** Click to `onClick`; right-click, or hold on a phone, for the book menu. */
export function BookButton({
  id,
  layout,
  onClick,
  onMenu,
  className,
  children,
  ...rest
}: {
  id: string;
  layout: Layout;
  onClick: () => void;
  /** Absent for a book that has left the library: it has no menu. */
  onMenu?: OpenMenu;
} & Omit<HTMLAttributes<HTMLButtonElement>, "id" | "onClick">) {
  const press = useLongPress(
    useCallback((x: number, y: number) => onMenu?.(id, x, y), [onMenu, id]),
    { ignoreMouse: true },
  );
  return (
    <button
      type="button"
      className={`pf-plain ${className ?? ""}`}
      onClick={() => {
        if (!press.consumeLongPress()) onClick();
      }}
      onContextMenu={(e) => {
        if (!onMenu) return;
        e.preventDefault();
        // On a phone a hold raises this too, on top of the long press.
        if (layout === "desktop") onMenu(id, e.clientX, e.clientY);
      }}
      {...(onMenu ? press.bind : {})}
      {...rest}
    >
      {children}
    </button>
  );
}

export function BookTile({
  book,
  coverSrc,
  layout,
  onClick,
  onMenu,
}: {
  book: BookIndexEntry;
  coverSrc?: string;
  layout: Layout;
  onClick: () => void;
  onMenu: OpenMenu;
}) {
  const { tr } = useI18n();
  return (
    <BookButton
      id={book.id}
      layout={layout}
      onClick={onClick}
      onMenu={onMenu}
      className="pf-tile"
    >
      <BookCover
        title={book.title}
        author={book.author}
        palette={paletteForId(book.id)}
        size="sm"
        src={coverSrc}
        fluid
      />
      <div className="pf-tile-title" dir="auto">
        {book.title || tr("common.untitled")}
      </div>
      <div className="pf-tile-author" dir="auto">
        {book.author || tr("common.unknownAuthor")}
      </div>
    </BookButton>
  );
}

// ── controls ──────────────────────────────────────────────────────────────

export function Segments<K extends string>({
  value,
  options,
  onChange,
}: {
  value: K;
  options: readonly { value: K; label: string }[];
  onChange: (v: K) => void;
}) {
  return (
    <div className="pf-seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Earlier and Later, pointing the way the interface reads. */
export function Pager({
  onEarlier,
  onLater,
}: {
  onEarlier: (() => void) | null;
  onLater: (() => void) | null;
}) {
  const { tr } = useI18n();
  const arrow = (
    icon: "arrowL" | "arrowR",
    label: string,
    go: (() => void) | null,
  ) => (
    <button
      type="button"
      className="pf-round"
      aria-label={label}
      disabled={!go}
      onClick={() => go?.()}
    >
      <Icon name={icon} size={18} className="rtl-flip-x" />
    </button>
  );
  return (
    <>
      {arrow("arrowL", tr("profile.earlier"), onEarlier)}
      {arrow("arrowR", tr("profile.later"), onLater)}
    </>
  );
}

export function Meter({ value }: { value: number }) {
  return (
    <div className="pf-bar">
      <i style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} />
    </div>
  );
}

// ── charts ────────────────────────────────────────────────────────────────

export function dayTip(d: DayStat, f: Format, none: string): string {
  const day = f.date(d.date, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return `${day}\n${d.total >= 60 ? f.dur(d.total) : none}`;
}

export function DayBars({
  days,
  goalMinutes,
  labelEvery,
  label,
}: {
  days: DayStat[];
  goalMinutes?: number;
  /** Weekday names under every bar, or the date under every nth. */
  labelEvery: "weekday" | number;
  label: string;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const ticks = axisTicks(
    Math.max(goalMinutes ?? 0, ...days.map((d) => d.total / 60)),
  );
  const top = ticks[ticks.length - 1];
  const at = (minutes: number) => `${(minutes / top) * 100}%`;
  return (
    <div className="pf-plot">
      <div className="pf-yaxis pf-num" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ bottom: at(t) }}>
            {t === 0 ? f.num(0) : f.dur(t * 60)}
          </span>
        ))}
      </div>
      <div className="pf-area" role="img" aria-label={label}>
        {ticks.slice(1).map((t) => (
          <hr key={t} style={{ bottom: at(t) }} />
        ))}
        <div className="pf-bars">
          {days.map((d) => (
            <div key={d.key} data-tip={dayTip(d, f, tr("profile.noReading"))}>
              <i style={{ height: at(d.total / 60) }} />
            </div>
          ))}
        </div>
        {goalMinutes !== undefined && (
          <>
            <hr className="pf-goal-line" style={{ bottom: at(goalMinutes) }} />
            <span
              className="pf-goal-label pf-num"
              style={{ bottom: at(goalMinutes) }}
            >
              {tr("profile.goalLine", { time: f.dur(goalMinutes * 60) })}
            </span>
          </>
        )}
      </div>
      <div className="pf-xaxis pf-num" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.key}>
            {labelEvery === "weekday"
              ? f.date(d.date, { weekday: "short" })
              : i % labelEvery === 0
                ? f.num(d.date.getDate())
                : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One tooltip for everything inside `root` with a `data-tip`. The marks only
 *  carry their text, so a year of days adds no components of its own. */
export function Tips({ root }: { root: RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<{ text: string; at: DOMRect } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const over = (e: Event) => {
      const mark = (e.target as Element).closest<HTMLElement>("[data-tip]");
      setTip(
        mark?.dataset.tip
          ? { text: mark.dataset.tip, at: mark.getBoundingClientRect() }
          : null,
      );
    };
    const hide = () => setTip(null);
    el.addEventListener("pointerover", over);
    el.addEventListener("pointerleave", hide);
    el.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => {
      el.removeEventListener("pointerover", over);
      el.removeEventListener("pointerleave", hide);
      el.removeEventListener("scroll", hide, { capture: true });
    };
  }, [root]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    const { at } = tip;
    const x = at.left + at.width / 2 - el.offsetWidth / 2;
    const above = at.top - el.offsetHeight - 6;
    el.style.transform = `translate(${Math.max(6, Math.min(window.innerWidth - el.offsetWidth - 6, x))}px, ${above < 6 ? at.bottom + 6 : above}px)`;
  }, [tip]);
  if (!tip) return null;
  return createPortal(
    <div
      ref={ref}
      className="pf-tip"
      style={{ zIndex: Z.toast, fontFamily: FONT_STACKS.sans }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}

// ── dialog ────────────────────────────────────────────────────────────────

/** A dialog on desktop, the shared bottom sheet on a phone. Mount it to open;
 *  `onClose` runs when it can be unmounted. `children` get `close`. */
export function ProfileDialog({
  theme: page,
  layout,
  title,
  onClose,
  children,
}: {
  theme: Theme;
  layout: Layout;
  title: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const theme = layout === "mobile" ? onPanel(page) : onCard(page);
  const { tr, dir } = useI18n();
  const [open, setOpen] = useState(true);
  const card = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const phone = layout === "mobile";
  // The sheet slides away before it is gone; the dialog fades by itself.
  const close = useCallback(() => {
    if (phone) setOpen(false);
    else onCloseRef.current();
  }, [phone]);
  // The sheet has its own Escape, and says itself when it has gone.
  useEscapeKey(!phone, close);
  // Focus moves in, and back to what opened it.
  useEffect(() => {
    const before = document.activeElement;
    card.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, []);

  const body = (
    <div
      ref={card as Ref<HTMLDivElement>}
      className={rootClass(layout, "pf-dialog")}
      style={themeVars(theme)}
      dir={dir}
      tabIndex={-1}
      {...(phone
        ? {}
        : { role: "dialog", "aria-modal": true, "aria-label": title })}
    >
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className="pf-round"
          aria-label={tr("common.close")}
          onClick={close}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="pf-dialog-body">{children(close)}</div>
      <Tips root={card} />
    </div>
  );
  return createPortal(
    phone ? (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: Z.modal,
          pointerEvents: open ? "auto" : "none",
        }}
      >
        <MobileSheet
          theme={theme}
          open={open}
          onClose={close}
          onExited={() => onCloseRef.current()}
          fitContent
          label={title}
        >
          {body}
        </MobileSheet>
      </div>
    ) : (
      <Overlay onScrimClick={close} zIndex={Z.modal}>
        {body}
      </Overlay>
    ),
    document.body,
  );
}
