// A row of choices in one track, the chosen one solid ink: speed and the
// sleep timer, in the player and in Settings → Read aloud.

import type { Theme } from "../styles/tokens";

export function Segmented({
  theme,
  options,
  value,
  onChange,
}: {
  theme: Theme;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      style={{
        display: "flex",
        padding: 3,
        gap: 2,
        borderRadius: 12,
        background: `color-mix(in srgb, ${theme.chromeInk} 7%, transparent)`,
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            style={{
              // Sized by label, so a long one ("Chapter end") gets the room.
              flex: "1 1 auto",
              padding: "8px 6px",
              borderRadius: 9,
              border: "none",
              // The chosen one is solid ink, as everywhere in the player.
              background: on ? theme.chromeInk : "transparent",
              color: on ? theme.chrome : theme.chromeInk,
              transition: "background 0.15s, color 0.15s",
              fontSize: 12,
              fontWeight: on ? 650 : 500,
              fontVariantNumeric: "tabular-nums",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
