// The "A range" part of the Download chapters dialog: the first and last
// chapter as numbers, and one slider over the whole novel with an end for
// each. The slider is for getting near, the numbers and their − + for the
// exact chapter. A dragged end catches on the edges of volumes.

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSliderGesture } from "../../hooks/useSliderGesture";
import { formatNum } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import type { Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { gotStretches, type Plan, positionOf, snapToVolume } from "./plan";
import { FIELD_CLASS, fieldBox } from "../../styles/surfaces";

/** Diameter of the thumb, from the `input[type="range"]` rule in global.css. */
const THUMB = 22;
/** How near, in px, a dragged end is pulled onto the edge of a volume. */
const SNAP_PX = 5;

interface Props {
  theme: Theme;
  plan: Plan;
  from: number;
  to: number;
  onChange: (from: number, to: number) => void;
}

export function ChapterRange({ theme, plan, from, to, onChange }: Props) {
  const { tr } = useI18n();
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <EndField
          theme={theme}
          plan={plan}
          label={tr("downloads.range.from")}
          value={from}
          onChange={(v) => onChange(v, Math.max(v, to))}
        />
        <EndField
          theme={theme}
          plan={plan}
          label={tr("downloads.range.to")}
          value={to}
          onChange={(v) => onChange(Math.min(v, from), v)}
        />
      </div>
      <RangeSlider
        theme={theme}
        plan={plan}
        from={from}
        to={to}
        onChange={onChange}
      />
    </div>
  );
}

// ── one end, as a number ────────────────────────────────────────────────────

function EndField({
  theme,
  plan,
  label,
  value,
  onChange,
}: {
  theme: Theme;
  plan: Plan;
  label: string;
  value: number;
  onChange: (position: number) => void;
}) {
  const { tr, locale } = useI18n();
  const id = useId();
  // What is being typed; null while the field just shows the chapter.
  const [draft, setDraft] = useState<string | null>(null);
  const chapter = plan.chapters[value];
  const last = plan.chapters.length - 1;

  const commit = () => {
    if (draft === null) return;
    const n = parseNumber(draft);
    setDraft(null);
    if (n !== null) onChange(positionOf(plan, n));
  };

  const step = (by: 1 | -1) => (
    <button
      type="button"
      className="riwaq-settings-row"
      disabled={by < 0 ? value <= 0 : value >= last}
      onClick={() => onChange(value + by)}
      aria-label={`${label}: ${tr(by < 0 ? "downloads.range.earlier" : "downloads.range.later")}`}
      style={{
        ["--row-hover" as string]: theme.hover,
        width: 38,
        alignSelf: "stretch",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: 0,
        background: "transparent",
        color: theme.ink,
        opacity: (by < 0 ? value <= 0 : value >= last) ? 0.3 : 1,
        cursor: "pointer",
      }}
    >
      <Icon name={by < 0 ? "minus" : "plus"} size={14} />
    </button>
  );

  return (
    <div style={{ minWidth: 0 }}>
      <label
        htmlFor={id}
        style={{ display: "block", fontSize: 12, color: theme.muted }}
      >
        {label}
      </label>
      <div
        className={FIELD_CLASS}
        style={{
          ...fieldBox(theme),
          display: "flex",
          alignItems: "center",
          height: 44,
          margin: "4px 0 3px",
          borderRadius: 11,
          overflow: "hidden",
        }}
      >
        {step(-1)}
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={draft ?? formatNum(chapter.id, locale)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            else if (e.key === "ArrowUp" && value < last) onChange(value + 1);
            else if (e.key === "ArrowDown" && value > 0) onChange(value - 1);
            else return;
            e.preventDefault();
            setDraft(null);
          }}
          style={{
            flex: 1,
            width: 0,
            height: "100%",
            padding: 0,
            border: 0,
            outline: "none",
            background: "transparent",
            color: theme.ink,
            textAlign: "center",
            fontFamily: "inherit",
            fontSize: 17,
            fontVariantNumeric: "tabular-nums",
          }}
        />
        {step(1)}
      </div>
      <div
        dir="auto"
        title={chapter.title}
        style={{ ...oneLine, fontSize: 12, color: theme.muted }}
      >
        {chapter.title}
      </div>
    </div>
  );
}

/** A typed chapter number, in Western or Arabic digits. */
function parseNumber(text: string): number | null {
  const latin = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  const n = Number.parseInt(latin.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

// ── both ends on one line ───────────────────────────────────────────────────

function RangeSlider({ theme, plan, from, to, onChange }: Props) {
  const { tr, locale } = useI18n();
  const max = plan.chapters.length - 1;
  const box = useRef<HTMLDivElement | null>(null);
  // The drag in progress: the end that stays put, and where the moving one
  // started. Which end moves can change on the way, when they cross.
  const drag = useRef({ fixed: to, value: from });

  const move = (raw: number, snap: boolean) => {
    const { fixed } = drag.current;
    let v = raw;
    if (snap) {
      const run = (box.current?.clientWidth ?? 0) - THUMB;
      const perPx = run > 0 ? max / run : 0;
      // Where a chapter has a pixel to itself there is nothing to help with.
      if (perPx > 1)
        v = snapToVolume(
          plan,
          raw,
          raw <= fixed ? "from" : "to",
          perPx * SNAP_PX,
        );
    }
    onChange(Math.min(v, fixed), Math.max(v, fixed));
  };

  const { track } = useSliderGesture({
    min: 0,
    max,
    thumb: THUMB,
    // Read when the press lands, after `grab` has picked the end.
    get value() {
      return drag.current.value;
    },
    onSlide: (v) => move(v, true),
    onCancel: (v) => move(v, false),
  });

  /** Take the end nearest the press. */
  const grab = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const run = r.width - THUMB;
    const along = run > 0 ? (e.clientX - r.left - THUMB / 2) / run : 0;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const at = (rtl ? 1 - along : along) * max;
    const first = Math.abs(at - from) <= Math.abs(at - to);
    drag.current = first
      ? { fixed: to, value: from }
      : { fixed: from, value: to };
    track.onPointerDown(e);
    if (e.pointerType === "mouse")
      e.currentTarget
        .querySelectorAll("input")
        [first ? 0 : 1]?.focus({ preventScroll: true });
  };

  const stretches = useMemo(() => gotStretches(plan), [plan]);
  const pct = (i: number) => (max > 0 ? (i / max) * 100 : 0);
  const thumb = {
    position: "absolute",
    inset: 0,
    // The line itself is drawn below, once for both.
    "--rng-fill": "transparent",
    "--rng-track": "transparent",
    "--rng-thumb": theme.ink,
    "--rng-thumb-ring": theme.bg,
    "--rng-thumb-shadow": theme.rule,
  } as CSSProperties;
  const input = (end: "from" | "to") => {
    const value = end === "from" ? from : to;
    return (
      <input
        type="range"
        min={0}
        max={max}
        value={value}
        aria-label={tr(
          end === "from" ? "downloads.range.from" : "downloads.range.to",
        )}
        aria-valuetext={`${formatNum(plan.chapters[value].id, locale)}. ${plan.chapters[value].title}`}
        onChange={(e) => {
          const v = +e.target.value;
          if (end === "from") onChange(Math.min(v, to), to);
          else onChange(from, Math.max(v, from));
        }}
        style={thumb}
      />
    );
  };

  return (
    <div style={{ marginTop: 6 }}>
      <div
        {...track}
        ref={box}
        onPointerDown={grab}
        style={{ position: "relative", height: 44 }}
      >
        <div
          aria-hidden
          style={{
            position: "absolute",
            insetInline: THUMB / 2,
            top: 18,
            height: 8,
            borderRadius: 4,
            overflow: "hidden",
            background: theme.rule,
          }}
        >
          <span
            style={{
              ...bar,
              insetInlineStart: `${pct(from)}%`,
              width: `${pct(to) - pct(from)}%`,
              background: theme.accent,
            }}
          />
          {stretches.map((s) => (
            <span
              key={s.start}
              style={{
                ...bar,
                insetInlineStart: `${s.start * 100}%`,
                width: `${(s.end - s.start) * 100}%`,
                background: hatch(theme),
              }}
            />
          ))}
        </div>
        {input("from")}
        {input("to")}
      </div>
      {stretches.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            fontSize: 12,
            color: theme.muted,
          }}
        >
          <span
            aria-hidden
            style={{
              width: 18,
              height: 8,
              borderRadius: 3,
              background: `${hatch(theme)}, ${theme.rule}`,
            }}
          />
          {tr("downloads.range.onDevice")}
        </div>
      )}
    </div>
  );
}

const bar: CSSProperties = { position: "absolute", insetBlock: 0 };
const hatch = (theme: Theme) =>
  `repeating-linear-gradient(115deg, ${theme.ink} 0 1.5px, transparent 1.5px 5px)`;

const oneLine: CSSProperties = {
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  textAlign: "start",
};
