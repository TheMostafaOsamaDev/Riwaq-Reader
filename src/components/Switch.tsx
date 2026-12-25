// An on/off setting as one tappable row: its name, a line under it, and the
// switch at the end.

import { FONT_STACKS, type Theme, TOUCH_TARGET_MIN } from "../styles/tokens";

export function SwitchRow({
  theme,
  label,
  hint,
  on,
  onChange,
}: {
  theme: Theme;
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        width: "100%",
        minHeight: TOUCH_TARGET_MIN,
        padding: 0,
        border: "none",
        background: "transparent",
        color: theme.ink,
        cursor: "pointer",
        textAlign: "start",
        fontFamily: FONT_STACKS.sans,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14.5, fontWeight: 500 }}>
          {label}
        </span>
        {hint && (
          <span
            style={{
              display: "block",
              marginTop: 2,
              fontSize: 12.5,
              lineHeight: 1.45,
              color: theme.muted,
            }}
          >
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden
        style={{
          position: "relative",
          width: 40,
          height: 24,
          borderRadius: 12,
          flexShrink: 0,
          background: on ? theme.ink : theme.ruleStrong,
          transition: "background 0.15s",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 3,
            insetInlineStart: on ? 19 : 3,
            width: 18,
            height: 18,
            borderRadius: 9,
            background: theme.paper,
            boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
            transition: "inset-inline-start 0.15s",
          }}
        />
      </span>
    </button>
  );
}
