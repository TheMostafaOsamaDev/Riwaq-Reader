import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  getState as getProgress,
  subscribe as subscribeProgress,
} from "../../store/importProgress";
import { closeNotice, type Notice } from "../../store/notices";
import { EASE, MOTION, useReducedMotion } from "../../styles/motion";
import { noticeColors } from "../../styles/noticeColors";
import type { Theme } from "../../styles/tokens";
import { Icon, type IconProps } from "../Icon";
import { Spinner } from "../Spinner";

const BADGE = 28;
/** Before this the finger may still be scrolling or tapping. */
const SLOP_PX = 8;
/** A flick: this fast (px per ms), and moved at least FLICK_PX. */
const FLICK_SPEED = 0.25;
const FLICK_PX = 30;

/** One message. The card is the theme's; the icon's colour says
 *  what happened (noticeColors). A finger can throw it off either side. */
export function NoticeCard({
  theme,
  notice,
  touch,
  more,
}: {
  theme: Theme;
  notice: Notice;
  /** Phone layout: taller buttons. */
  touch: boolean;
  /** "+2 more", on the last card when others are waiting. */
  more?: string;
}) {
  const { tr } = useI18n();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const c = noticeColors(theme, notice.tone);
  const closable = notice.closable !== false;
  const actions = notice.actions ?? [];

  // It moves by transition and only transform, so it is readable from its
  // first frame: WebKit can skip or hold a mount keyframe.
  const [entered, setEntered] = useState(reduced);
  useEffect(() => {
    const r = requestAnimationFrame(() =>
      requestAnimationFrame(() => setEntered(true)),
    );
    return () => cancelAnimationFrame(r);
  }, []);

  // Goes on its own, but not while someone is pointing at it or in it.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (notice.ttl === null || held) return;
    const t = window.setTimeout(() => closeNotice(notice.id), notice.ttl);
    return () => window.clearTimeout(t);
  }, [notice.id, notice.rev, notice.ttl, held]);

  // Written straight to the node: a drag must not re-render per move.
  const drag = useRef<{ x: number; y: number; t: number; dx: number } | null>(
    null,
  );
  const dragging = useRef(false);
  const place = (dx: number, animate: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition =
      animate && !reduced
        ? `transform ${MOTION.fast}ms ${EASE.enter}, opacity ${MOTION.fast}ms`
        : "none";
    el.style.transform = `translateX(${dx}px)`;
    el.style.opacity = String(
      1 - Math.min(0.7, Math.abs(dx) / (el.offsetWidth || 1)),
    );
  };
  const onDown = (e: ReactPointerEvent) => {
    dragging.current = false;
    if (!closable || e.pointerType === "mouse" || !e.isPrimary) return;
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0 };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.dx = e.clientX - d.x;
    if (!dragging.current) {
      const far = Math.abs(d.dx);
      if (far < SLOP_PX || far < Math.abs(e.clientY - d.y)) return;
      dragging.current = true;
      ref.current?.setPointerCapture?.(e.pointerId);
    }
    place(d.dx, false);
  };
  const onEnd = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !dragging.current) return;
    const width = ref.current?.offsetWidth ?? 0;
    const far = Math.abs(d.dx);
    const flicked =
      far > FLICK_PX && far / Math.max(1, e.timeStamp - d.t) > FLICK_SPEED;
    if (e.type === "pointerup" && (flicked || far > width / 3)) {
      place(Math.sign(d.dx) * (width + 40), true);
      window.setTimeout(
        () => closeNotice(notice.id),
        reduced ? 0 : MOTION.fast,
      );
    } else {
      place(0, true);
    }
  };

  const button: CSSProperties = {
    height: touch ? 38 : 32,
    paddingInline: 13,
    borderRadius: 9,
    font: "inherit",
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: "nowrap",
    cursor: "pointer",
  };

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-notice={notice.tone}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setHeld(false);
        }
      }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
      // The click that ends a swipe is not a press on the button under it.
      onClickCapture={(e) => {
        if (!dragging.current) return;
        dragging.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      style={{
        pointerEvents: "auto",
        touchAction: "pan-y",
        boxSizing: "border-box",
        display: "grid",
        gridTemplateColumns: "auto minmax(0, 1fr) auto",
        columnGap: 11,
        alignItems: "start",
        padding: 12,
        borderRadius: 13,
        background: c.bg,
        color: c.detail,
        border: `1px solid ${c.border}`,
        boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
        fontSize: 13.5,
        lineHeight: 1.4,
        transform: entered ? "translateY(0)" : "translateY(12px)",
        transition: reduced
          ? "none"
          : `transform ${MOTION.med}ms ${EASE.enter}`,
        // A dragged selection over the reader must not start in here.
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    >
      {notice.tone === "working" ? (
        <ProgressRing color={c.icon} />
      ) : (
        <div
          aria-hidden="true"
          style={{
            width: BADGE,
            height: BADGE,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            color: c.icon,
            background: c.badge,
          }}
        >
          <Icon name={iconFor(notice)} size={16} stroke={1.8} />
        </div>
      )}
      <div style={{ minWidth: 0, paddingTop: 4 }}>
        <div style={{ color: c.title, fontWeight: 600, ...clamp }}>
          {notice.title}
        </div>
        {notice.detail && (
          <div style={{ fontSize: 12.5, ...clamp }}>{notice.detail}</div>
        )}
        {more && <div style={{ fontSize: 12, marginTop: 2 }}>{more}</div>}
      </div>
      {closable && (
        <button
          type="button"
          aria-label={notice.closeLabel ?? tr("common.close")}
          title={notice.closeLabel ?? tr("common.close")}
          onClick={() => closeNotice(notice.id)}
          style={{
            width: 32,
            height: 32,
            marginBlockStart: -2,
            marginInlineEnd: -4,
            display: "grid",
            placeItems: "center",
            border: 0,
            borderRadius: 8,
            background: "transparent",
            color: c.detail,
            cursor: "pointer",
          }}
        >
          <Icon name="close" size={16} />
        </button>
      )}
      {actions.length > 0 && (
        <div
          style={{
            gridColumn: "2 / 4",
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            marginTop: 9,
          }}
        >
          {actions.map((a, i) => (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                closeNotice(notice.id);
                a.onClick();
              }}
              style={{
                ...button,
                border: `1px solid ${i === 0 ? c.title : c.border}`,
                background: i === 0 ? c.title : "transparent",
                color: i === 0 ? c.onTitle : c.title,
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function iconFor(n: Notice): IconProps["name"] {
  switch (n.tone) {
    case "success":
      return "check";
    case "error":
    case "warn":
      return "bang";
    case "removed":
      return n.actions?.length ? "undo" : "minus";
    default:
      return "clock";
  }
}

/** Two lines, then an ellipsis — a long title must never push the close
 *  button off the card. `anywhere` because a file name has no spaces. */
const clamp = {
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  overflowWrap: "anywhere",
} as const;

/** The running import's ring: the same number the + button shows. Subscribed
 *  here, so a progress tick re-renders the ring and not the card. */
function ProgressRing({ color }: { color: string }) {
  const ratio = useSyncExternalStore(
    subscribeProgress,
    () => getProgress().overall,
  );
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      style={{ width: BADGE, height: BADGE, color }}
    >
      {/* A sliver even at 0%, so the ring reads as started. */}
      <Spinner size={BADGE} strokeWidth={2.5} value={Math.max(0.03, ratio)} />
    </div>
  );
}
