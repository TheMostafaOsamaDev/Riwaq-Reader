import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_ORDER,
  inkAlpha,
  type HighlightColor,
  type Theme,
} from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { useReducedMotion } from "../styles/motion";
import { Icon } from "./Icon";
import type { MsgKey } from "../i18n";

/** Localized colour name, interpolated into the swatch labels. */
const COLOR_NAME_KEY: Record<HighlightColor, MsgKey> = {
  yellow: "color.yellow",
  orange: "color.orange",
  red: "color.red",
  pink: "color.pink",
  purple: "color.purple",
  blue: "color.blue",
  teal: "color.teal",
  green: "color.green",
};

/** Sized for a finger, not for the dot: the swatch inside is smaller than the
 *  thing you tap. */
const SWATCH_HIT = 48;
const SWATCH_DOT = 30;
const ROW_H = 52;
/** In sight between the arrows. The half one shows that there are more. */
const IN_SIGHT = 3.5;
/** How long an arrow's scroll takes, at the most. */
const GLIDE_MS = 500;
const FADE = 18;
/** Alpha for the hairline around every swatch. Measured: the palest
 *  swatch (yellow) sits at 1.88:1 against sepia paper with no edge, so
 *  a bare dot is a UI element you cannot see the shape of. Inking the
 *  rim at 0.38 puts the worst case at 3.43:1 in the worst theme, which
 *  clears the 3:1 asked of a non-text control — without touching the
 *  colour itself, which is the one thing a swatch cannot fake. */
export const EDGE_ALPHA = 0.38;

interface Props {
  theme: Theme;
  /** The colour a pending choice is on, ringed to show it. Left out
   *  where a tap is an immediate action rather than a choice — then no
   *  swatch is "current" and ringing one would be a lie. */
  selected?: HighlightColor;
  onPick: (c: HighlightColor) => void;
  /** Three and a half at a time, with an arrow at each end for the rest: a
   *  mouse has nothing to flick a row with. */
  arrows?: boolean;
}

/** How wide each target is in a rail `width` wide. Where they don't all fit,
 *  the last one in sight is cut in half, so it is clear there are more. */
export function swatchWidth(width: number): number {
  const all = HIGHLIGHT_COLOR_ORDER.length;
  if (width <= 0 || width >= all * SWATCH_HIT) return SWATCH_HIT;
  return width / (Math.floor(width / SWATCH_HIT - 0.5) + 0.5);
}

/**
 * Every highlight colour, in one row that scrolls where it has to.
 *
 * Eight touch-sized swatches do not fit across a narrow phone, and a swatch
 * too small to hit is worse than one you have to scroll to. The fades at the
 * ends say that there is more, so they appear only on a
 * side that actually has more, and they follow the writing direction
 * rather than the screen: in Arabic the rail starts at the right and
 * the colours you have not reached yet are off to the left.
 */
export function HighlightColorRail({ theme, selected, onPick, arrows }: Props) {
  const { tr, dir } = useI18n();
  const railRef = useRef<HTMLDivElement>(null);
  // Which PHYSICAL end needs a fade. Resolved from the logical ends
  // plus the UI direction, because `mask-image` gradients only speak
  // physical. Direction comes from i18n rather than a computed style
  // so the scroll handler stays free of style recalcs.
  const [fades, setFades] = useState({ left: false, right: false });
  const [hit, setHit] = useState(SWATCH_HIT);
  const calm = useReducedMotion();

  // Where the last arrow press is going. A second one goes on from there, not
  // from wherever the first has got to.
  const goal = useRef({ at: 0, until: 0 });
  const step = (by: 1 | -1) => {
    const el = railRef.current;
    if (!el) return;
    const now = performance.now();
    const from =
      now < goal.current.until ? goal.current.at : Math.abs(el.scrollLeft);
    const to = Math.round(from / hit + by * Math.floor(IN_SIGHT)) * hit;
    const at = Math.max(0, Math.min(to, el.scrollWidth - el.clientWidth));
    goal.current = { at, until: now + GLIDE_MS };
    el.scrollTo({
      left: dir === "rtl" ? -at : at,
      behavior: calm ? "auto" : "smooth",
    });
  };

  // Opens with the current colour in sight. Once: a tap must not move the
  // swatches under the finger.
  useLayoutEffect(() => {
    const el = railRef.current;
    const on = el?.querySelector('[aria-pressed="true"]');
    if (!el || !on) return;
    const [a, b] = [el.getBoundingClientRect(), on.getBoundingClientRect()];
    if (b.left < a.left || b.right > a.right) {
      const to = el.scrollLeft + b.left + b.width / 2 - (a.left + a.width / 2);
      // Between the arrows, whole colours from the start, as a step leaves it.
      el.scrollLeft = arrows ? Math.round(to / SWATCH_HIT) * SWATCH_HIT : to;
    }
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const sync = () => {
      setHit(swatchWidth(el.clientWidth));
      // `scrollLeft` counts up leftward in RTL (negative in WebKit and
      // Chromium), so distance travelled is its magnitude either way.
      const max = el.scrollWidth - el.clientWidth;
      const travelled = Math.abs(el.scrollLeft);
      const atStart = travelled <= 2;
      const atEnd = travelled >= max - 2;
      const start = !atStart;
      const end = !atEnd;
      setFades((prev) => {
        const next =
          dir === "rtl"
            ? { left: end, right: start }
            : { left: start, right: end };
        return prev.left === next.left && prev.right === next.right
          ? prev
          : next;
      });
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [dir]);

  const mask = `linear-gradient(to right, ${[
    fades.left ? `transparent 0, #000 ${FADE}px` : "#000 0",
    fades.right ? `#000 calc(100% - ${FADE}px), transparent 100%` : "#000 100%",
  ].join(", ")})`;

  const rail = (
    <div
      ref={railRef}
      role="group"
      aria-label={tr("selection.colorsAriaLabel")}
      style={{
        display: "flex",
        // "safe": what doesn't fit stays within reach of a scroll.
        justifyContent: "safe center",
        width: arrows ? IN_SIGHT * SWATCH_HIT : undefined,
        overflowX: "auto",
        overflowY: "hidden",
        scrollbarWidth: "none",
        WebkitOverflowScrolling: "touch",
        // Keeps a flicked rail from also turning the page.
        overscrollBehaviorX: "contain",
        touchAction: "pan-x",
        // Not between arrows, which say it, and where it would dim a whole one.
        maskImage: arrows ? undefined : mask,
        WebkitMaskImage: arrows ? undefined : mask,
      }}
    >
      {HIGHLIGHT_COLOR_ORDER.map((c) => {
        const isSelected = selected === c;
        return (
          <button
            key={c}
            onClick={() => onPick(c)}
            aria-label={tr(
              selected
                ? "selection.colorPickAriaLabel"
                : "selection.colorAriaLabel",
              { color: tr(COLOR_NAME_KEY[c]) },
            )}
            // Only a real choice gets pressed-state semantics.
            aria-pressed={selected ? isSelected : undefined}
            style={{
              flex: `0 0 ${hit}px`,
              height: ROW_H,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "none",
              background: "transparent",
              padding: 0,
              cursor: "pointer",
            }}
          >
            <span
              style={{
                width: SWATCH_DOT,
                height: SWATCH_DOT,
                borderRadius: SWATCH_DOT / 2,
                background: HIGHLIGHT_COLORS[c].dot,
                // A ring, not a size change: growing the swatch would
                // reflow the rail and shift every colour under the
                // finger already on its way to one.
                boxShadow: [
                  `inset 0 0 0 1.5px ${inkAlpha(theme, EDGE_ALPHA)}`,
                  isSelected
                    ? `0 0 0 2px ${theme.bg}, 0 0 0 3.5px ${theme.ink}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(", "),
                transition: "box-shadow 160ms ease-out",
              }}
            />
          </button>
        );
      })}
    </div>
  );

  if (!arrows) return rail;
  const rtl = dir === "rtl";
  // Nothing for a keyboard or a screen reader: the colours themselves are.
  const arrow = (by: 1 | -1) => {
    const right = (by === 1) !== rtl;
    return (
      <button
        type="button"
        className="pp-arrow"
        tabIndex={-1}
        aria-hidden
        disabled={!(right ? fades.right : fades.left)}
        onClick={() => step(by)}
      >
        <Icon name={right ? "arrowR" : "arrowL"} size={18} />
      </button>
    );
  };
  return (
    <div className="pp-rail">
      {arrow(-1)}
      {rail}
      {arrow(1)}
    </div>
  );
}
