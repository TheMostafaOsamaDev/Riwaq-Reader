// The box that searches every website for a novel: the Store's front page
// and the results page. It searches on Enter, not as you type — each search
// is a request to every website.

import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import type { Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { FIELD_CLASS, fieldBox } from "../../styles/surfaces";

export function NovelSearchField({
  theme,
  initial = "",
  onSearch,
}: {
  theme: Theme;
  initial?: string;
  onSearch: (query: string) => void;
}) {
  const { tr } = useI18n();
  const [text, setText] = useState(initial);
  const label = tr("store.search.box");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        // Puts the phone's keyboard away, off the results.
        (document.activeElement as HTMLElement | null)?.blur?.();
        onSearch(text.trim());
      }}
      className={FIELD_CLASS}
      style={{
        ...fieldBox(theme),
        flex: "1 1 240px",
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        gap: 10,
        height: 44,
        boxSizing: "border-box",
        paddingInline: "13px 0",
        borderRadius: 11,
      }}
    >
      <Icon
        name="search"
        size={16}
        style={{ color: theme.muted, flexShrink: 0 }}
      />
      <input
        // Not type="search": WebKit draws its own clear button beside ours.
        type="text"
        role="searchbox"
        inputMode="search"
        // Names of novels are not spelling mistakes.
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={label}
        aria-label={label}
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          padding: 0,
          border: 0,
          outline: "none",
          background: "transparent",
          font: "inherit",
          fontSize: 16,
          color: theme.ink,
          appearance: "none",
          WebkitAppearance: "none",
        }}
      />
      {text ? (
        <button
          type="button"
          onClick={() => setText("")}
          aria-label={tr("store.clear")}
          style={{
            width: 42,
            height: "100%",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: 0,
            background: "transparent",
            color: theme.muted,
            cursor: "pointer",
          }}
        >
          <Icon name="close" size={15} />
        </button>
      ) : (
        <span style={{ width: 13 }} />
      )}
    </form>
  );
}
