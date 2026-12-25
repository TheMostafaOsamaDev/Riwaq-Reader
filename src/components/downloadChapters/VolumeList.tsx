// The "By volume" part of the Download chapters dialog: a checklist of the
// novel's volumes. Any mix can be picked, next to each other or not.

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { formatNum } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import { MOTION } from "../../styles/motion";
import type { Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { SearchField } from "../SearchField";
import { type Plan, volumeAt } from "./plan";

/** Volumes before the list gets a search. */
const SEARCH_FROM = 12;
const ROW_H = 54;

export function VolumeList({
  theme,
  plan,
  picked,
  onChange,
}: {
  theme: Theme;
  plan: Plan;
  /** Positions in `plan.volumes`. */
  picked: ReadonlySet<number>;
  onChange: (picked: ReadonlySet<number>) => void;
}) {
  const { tr, locale } = useI18n();
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const num = (n: number) => formatNum(n, locale);

  // Start at the volume being read, which can be far down the list.
  useEffect(() => {
    const at = volumeAt(plan, Math.max(0, plan.lastRead));
    if (listRef.current) listRef.current.scrollTop = Math.max(0, at) * ROW_H;
  }, [plan]);

  const q = query.trim().toLowerCase();
  const shown = plan.volumes
    .map((v, i) => ({ v, i }))
    .filter(({ v }) => !q || v.title.toLowerCase().includes(q));
  // What "Select all" covers: under a search, only what it left.
  const open = shown.filter(({ v }) => v.need > 0);
  const allOn = open.length > 0 && open.every(({ i }) => picked.has(i));

  const toggle = (which: number[], on: boolean) => {
    const next = new Set(picked);
    for (const i of which) {
      if (on) next.add(i);
      else next.delete(i);
    }
    onChange(next);
  };

  return (
    <div>
      {plan.volumes.length > SEARCH_FROM && (
        <SearchField
          theme={theme}
          value={query}
          onChange={setQuery}
          label={tr("downloads.range.searchVolumes")}
        />
      )}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 40,
          fontSize: 12.5,
          color: theme.muted,
        }}
      >
        <span aria-live="polite" style={{ fontVariantNumeric: "tabular-nums" }}>
          {tr("downloads.range.volumesPicked", {
            n: num(picked.size),
            total: num(plan.volumes.length),
          })}
        </span>
        <button
          type="button"
          disabled={open.length === 0}
          onClick={() =>
            toggle(
              open.map(({ i }) => i),
              !allOn,
            )
          }
          style={{
            minHeight: 40,
            padding: "0 2px",
            border: 0,
            background: "transparent",
            color: theme.ink,
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 500,
            opacity: open.length === 0 ? 0.4 : 1,
            cursor: "pointer",
          }}
        >
          {tr(
            allOn ? "downloads.range.unselectAll" : "downloads.range.selectAll",
          )}
        </button>
      </div>
      <div
        ref={listRef}
        style={{
          // Ends mid-row, so a longer list shows that it goes on.
          maxHeight: ROW_H * 4.5,
          overflowY: "auto",
          overscrollBehaviorY: "contain",
          border: `1px solid ${theme.rule}`,
          borderRadius: 11,
        }}
      >
        {shown.length === 0 && (
          <div
            style={{
              padding: 16,
              textAlign: "center",
              fontSize: 13,
              color: theme.muted,
            }}
          >
            {tr("downloads.range.noVolumes")}
          </div>
        )}
        {shown.map(({ v, i }, at) => {
          const on = picked.has(i);
          const none = v.need === 0;
          return (
            <button
              key={i}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={none}
              className={none ? undefined : "riwaq-settings-row"}
              onClick={() => toggle([i], !on)}
              style={{
                ["--row-hover" as string]: theme.hover,
                boxSizing: "border-box",
                width: "100%",
                height: ROW_H,
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "0 12px",
                border: 0,
                borderTop: at > 0 ? `1px solid ${theme.rule}` : 0,
                background: on ? theme.hover : "transparent",
                color: theme.ink,
                fontFamily: "inherit",
                textAlign: "start",
                cursor: none ? "default" : "pointer",
                // Rows out of sight cost nothing in a long list.
                contentVisibility: "auto",
                containIntrinsicSize: `auto ${ROW_H}px`,
              }}
            >
              <span aria-hidden style={box(theme, on, none)}>
                {(on || none) && <Icon name="check" size={13} stroke={2.4} />}
              </span>
              <span style={{ flex: 1, minWidth: 0, opacity: none ? 0.6 : 1 }}>
                <span
                  title={v.title}
                  style={{ ...oneLine, display: "block", fontSize: 14 }}
                >
                  <bdi>{v.title}</bdi>
                </span>
                <span
                  style={{
                    ...oneLine,
                    display: "block",
                    marginTop: 1,
                    fontSize: 12,
                    color: theme.muted,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {tr("downloads.range.span", {
                    from: num(plan.chapters[v.from].id),
                    to: num(plan.chapters[v.to].id),
                  })}
                  {!none &&
                    v.got > 0 &&
                    ` · ${tr("downloads.range.downloaded", { n: num(v.got) })}`}
                </span>
              </span>
              {none && (
                <span
                  style={{ flexShrink: 0, fontSize: 12, color: theme.muted }}
                >
                  {tr(
                    v.got > v.to - v.from
                      ? "downloads.range.onDevice"
                      : "downloads.range.inQueue",
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Filled when picked; a bare tick when there is nothing left to pick. */
function box(theme: Theme, on: boolean, none: boolean): CSSProperties {
  return {
    boxSizing: "border-box",
    width: 21,
    height: 21,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 7,
    border: none ? 0 : `1.5px solid ${on ? theme.ink : theme.muted}`,
    background: on ? theme.ink : "transparent",
    color: on ? theme.bg : theme.muted,
    transition: `background-color ${MOTION.fast}ms ease-out`,
  };
}

const oneLine: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
