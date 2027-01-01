import type { CSSProperties, KeyboardEvent, Ref } from "react";
import { FIELD_CLASS, fieldBox } from "../styles/surfaces";
import type { Theme } from "../styles/tokens";
import { Icon } from "./Icon";

interface Props {
  theme: Theme;
  value: string;
  onChange: (value: string) => void;
  /** The hint in the empty box, and its name for a screen reader. */
  label: string;
  /** What the clear button is called. No name, no button. */
  clearLabel?: string;
  iconSize?: number;
  /** The box: its size, padding and corners. */
  style?: CSSProperties;
  inputStyle?: CSSProperties;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}

/** A box to search in: the magnifier, the words, and a cross to clear them.
 *  Callers give its size; its colours, in every state, are here. */
export function SearchBox({
  theme,
  value,
  onChange,
  label,
  clearLabel,
  iconSize = 14,
  style,
  inputStyle,
  inputRef,
  onKeyDown,
}: Props) {
  return (
    <div
      className={FIELD_CLASS}
      style={{
        ...fieldBox(theme),
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "6px 10px",
        borderRadius: 9,
        boxSizing: "border-box",
        ...style,
      }}
    >
      <Icon
        name="search"
        size={iconSize}
        style={{ color: theme.muted, flexShrink: 0 }}
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={label}
        aria-label={label}
        style={{
          flex: 1,
          minWidth: 0,
          border: "none",
          outline: "none",
          background: "transparent",
          color: theme.ink,
          fontFamily: "inherit",
          fontSize: 13,
          padding: "4px 0",
          // The engine's own clear button would sit beside ours.
          appearance: "none",
          WebkitAppearance: "none",
          ...inputStyle,
        }}
      />
      {clearLabel && value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          style={{
            display: "flex",
            alignItems: "center",
            flexShrink: 0,
            padding: 4,
            border: "none",
            background: "transparent",
            color: theme.muted,
            cursor: "pointer",
          }}
        >
          <Icon name="close" size={iconSize - 2} />
        </button>
      )}
    </div>
  );
}
