// A search field with a language filter beside it — the one control row
// over both lists of sites: the Store's installed sources and the
// Extensions manager's catalogue. The state and what "matches" means live
// in sources/filter.ts (useSiteFilter); this only draws the controls.
//
// The language chips appear only when the list holds more than one
// language. With one, "All" and that language would always show the same
// thing, so the row would offer a choice that changes nothing.
//
// The row wraps rather than squeezing: on a phone the chips drop under the
// field instead of shrinking it below a usable width. Flexbox mirrors the
// order under `dir="rtl"`, so nothing here is hand-flipped.

import { useI18n } from "../i18n/useI18n";
import type { SiteFilter } from "../sources/filter";
import type { Theme } from "../styles/tokens";
import { SearchBox } from "./SearchBox";

interface Props {
  theme: Theme;
  filter: SiteFilter;
  placeholder: string;
}

export function SiteFilterBar({ theme, filter, placeholder }: Props) {
  const { tr } = useI18n();
  const { query, setQuery } = filter;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
        marginBottom: 22,
      }}
    >
      <SearchBox
        theme={theme}
        value={query}
        onChange={setQuery}
        label={placeholder}
        clearLabel={tr("store.clear")}
        iconSize={16}
        style={{
          flex: "1 1 240px",
          minWidth: 0,
          gap: 10,
          borderRadius: 11,
          padding: "10px 13px",
          minHeight: 44,
        }}
        inputStyle={{ fontSize: 14, padding: 0 }}
      />

      <LanguageChips theme={theme} filter={filter} />
    </div>
  );
}

/** "All" and one chip per language; nothing when there is only one. */
export function LanguageChips({
  theme,
  filter: { languages, language, setLanguage },
}: {
  theme: Theme;
  filter: Pick<SiteFilter, "languages" | "language" | "setLanguage">;
}) {
  const { tr } = useI18n();
  if (languages.length < 2) return null;
  return (
    <div
      role="group"
      aria-label={tr("store.languageFilter")}
      style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
    >
      <LanguageChip
        theme={theme}
        label={tr("store.allLanguages")}
        selected={language === null}
        onSelect={() => setLanguage(null)}
      />
      {languages.map((l) => (
        <LanguageChip
          key={l.code}
          theme={theme}
          label={l.name}
          selected={language === l.code}
          onSelect={() => setLanguage(l.code)}
        />
      ))}
    </div>
  );
}

function LanguageChip({
  theme,
  label,
  selected,
  onSelect,
}: {
  theme: Theme;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{
        // 44px tall, the same as the field beside it: this ships on
        // Android, where a smaller chip is a miss as often as a hit.
        minHeight: 44,
        paddingInline: 16,
        borderRadius: 999,
        border: selected ? `1px solid ${theme.ink}` : `1px solid ${theme.rule}`,
        background: selected ? theme.ink : theme.bg,
        color: selected ? theme.bg : theme.ink,
        font: "inherit",
        fontSize: 13,
        fontWeight: selected ? 600 : 500,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </button>
  );
}
