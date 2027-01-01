import { FONT_STACKS, type Theme } from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { Icon } from "./Icon";
import { FIELD_CLASS, fieldBox } from "../styles/surfaces";

/** The outlined search box of the Settings and Downloads pages. */
export function SearchField({
  theme,
  value,
  onChange,
  label,
}: {
  theme: Theme;
  value: string;
  onChange: (value: string) => void;
  /** Placeholder and accessible name. */
  label: string;
}) {
  const { tr } = useI18n();
  return (
    <div
      style={{ position: "relative", display: "flex", alignItems: "center" }}
    >
      <span
        style={{
          position: "absolute",
          insetInlineStart: 11,
          display: "flex",
          color: theme.muted,
          pointerEvents: "none",
        }}
      >
        <Icon name="search" size={16} />
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={label}
        aria-label={label}
        className={FIELD_CLASS}
        style={{
          ...fieldBox(theme),
          width: "100%",
          boxSizing: "border-box",
          paddingInlineStart: 34,
          paddingInlineEnd: 36,
          // The library search's size, whose place this takes.
          height: 37,
          borderRadius: 11,
          fontFamily: FONT_STACKS.sans,
          fontSize: 13,
          outline: "none",
        }}
      />
      {value && (
        <button
          onClick={() => onChange("")}
          aria-label={tr("toc.clearSearch")}
          style={{
            position: "absolute",
            insetInlineEnd: 0,
            width: 36,
            height: 37,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: 0,
            background: "transparent",
            color: theme.muted,
            cursor: "pointer",
          }}
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}
