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
  /** What the clear button is called. */
  clearLabel: string;
  /** Which way the box is written, when the page around it does not say. */
  dir?: "ltr" | "rtl";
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
  dir,
  iconSize = 14,
  style,
  inputStyle,
  inputRef,
  onKeyDown,
}: Props) {
  return (
    // A label, so a click on the magnifier or the padding lands in the field.
    <label
      className={FIELD_CLASS}
      style={{
        ...fieldBox(theme),
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "6px 10px",
        borderRadius: 9,
        boxSizing: "border-box",
        cursor: "text",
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
        dir={dir}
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
          appearance: "none",
          WebkitAppearance: "none",
          ...inputStyle,
        }}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          title={clearLabel}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            // 32px to hit, without making the box any taller.
            width: 32,
            height: 32,
            marginBlock: -8,
            marginInlineEnd: -8,
            border: "none",
            background: "transparent",
            color: theme.muted,
            cursor: "pointer",
          }}
        >
          <Icon name="close" size={iconSize} />
        </button>
      )}
    </label>
  );
}
