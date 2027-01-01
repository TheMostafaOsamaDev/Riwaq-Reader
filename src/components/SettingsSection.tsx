// Shared settings primitives + composite controls.
//
// Extracted so the reader's quick-panel (panels/SettingsPanel.tsx) and the
// full Settings page (components/SettingsPage.tsx) render the SAME controls
// from one source — they can't drift, and both edit the same `Tweaks` state.
//
// Arabic-typography guards (no uppercase / no letter-tracking on `ar`, and the
// tofu-free preview glyph + font swap) live here once instead of in three
// copies.

import {
  createContext,
  Fragment,
  useContext,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { SwitchRow } from "./Switch";
import { Icon, type IconProps } from "./Icon";
import { tileEdge } from "../styles/surfaces";
import { FontSelect } from "./FontSelect";
import { SystemThemeGlyph } from "./SystemThemeGlyph";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type FontFamilyKey,
  readingStack,
  readingSurfaces,
  resolveBookTextColor,
  TEXT_COLORS,
  THEMES,
  type TextColorPicks,
  type Theme,
  type ThemeKey,
  type ThemePref,
  TOUCH_TARGET_MIN,
} from "../styles/tokens";
import {
  READER_CATEGORY_ORDER,
  READER_THEMES,
  type ReaderCategory,
  type ReaderThemeSelection,
  switchReaderCategory,
} from "../styles/readerThemes";
import { useSliderGesture } from "../hooks/useSliderGesture";
import { EASE, MOTION, useReducedMotion } from "../styles/motion";
import type { Tweaks } from "../types/reader";
import { useI18n } from "../i18n/useI18n";
import { formatNum } from "../i18n";
import type { Locale, MsgKey, Tr, UiLangPref } from "../i18n";

type SetTweak = <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void;

/** Fixed-layout viewer zoom bounds, shared by the panel stepper and any
 *  caller that clamps zoom itself. */
export { ZOOM_MAX, ZOOM_MIN } from "../reader/fixed/fixedZoom";
import { ZOOM_MAX, ZOOM_MIN } from "../reader/fixed/fixedZoom";
export const ZOOM_STEP = 0.1;

// ── settings catalog model (categories + searchable entries) ─────────────────

export type CategoryKey =
  | "appearance"
  | "reading"
  | "readAloud"
  | "general"
  | "downloads"
  | "backup"
  | "about";

export const CATEGORY_ORDER: readonly CategoryKey[] = [
  "appearance",
  "reading",
  "readAloud",
  "general",
  "downloads",
  "backup",
  "about",
];

export const CATEGORY_META: Record<
  CategoryKey,
  { icon: IconProps["name"]; labelKey: MsgKey }
> = {
  appearance: { icon: "sun", labelKey: "settings.section.appearance" },
  reading: { icon: "type", labelKey: "settings.section.reading" },
  readAloud: {
    icon: "headphones",
    labelKey: "settings.section.readAloud",
  },
  general: { icon: "sliders", labelKey: "settings.section.general" },
  downloads: { icon: "download", labelKey: "settings.section.downloads" },
  backup: { icon: "archive", labelKey: "settings.section.backup" },
  about: { icon: "info", labelKey: "settings.section.about" },
};

/** One searchable setting: a translated `label` (matched by the settings
 *  search + not necessarily rendered) plus the control `node`. */
export interface SettingEntry {
  id: string;
  label: string;
  node: ReactNode;
  /** Settings this entry renders behind a disclosure. Their own `node`s live
   *  inside this entry's `node`, so rendering a category ignores `children`;
   *  the search index, however, flattens them in so a query can still reach a
   *  control that is one tap away behind a disclosure. */
  children?: SettingEntry[];
}

/** Render a list of entries (used by category pages and search results). */
export function renderEntries(entries: SettingEntry[]): ReactNode {
  return entries.map((e) => <Fragment key={e.id}>{e.node}</Fragment>);
}

/** Flatten entries for the search index: a disclosure container is replaced
 *  by its `children` (the real controls, which render fine standalone), so a
 *  query reaches a setting that is one tap behind a disclosure. Recursive, in
 *  case a disclosure ever nests another. An entry without children is itself. */
export function flattenEntriesForSearch(
  entries: SettingEntry[],
): SettingEntry[] {
  return entries.flatMap((e) =>
    e.children && e.children.length > 0
      ? flattenEntriesForSearch(e.children)
      : [e],
  );
}

// ── data tables ─────────────────────────────────────────────────────────────

/** The four main appearances. High Contrast has a row of its own. */
const THEME_TILES: readonly ThemeKey[] = ["light", "sepia", "dark", "oled"];

// ── shared Arabic-aware preview tokens ──────────────────────────────────────

/** "Aa" reads fine in Latin UIs but is meaningless (and Fraunces has no Arabic
 *  glyphs to fall back on) when the UI is Arabic — swap to an Arabic-capable
 *  font + glyph pair so the theme preview never shows tofu. */
export function useThemePreviewGlyph() {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  return {
    isAr,
    previewGlyph: isAr ? "أب" : "Aa",
    previewFontFamily: FONT_STACKS.sans,
    previewFontStyle: "normal" as const,
  };
}

// ── primitives ──────────────────────────────────────────────────────────────

/** Which look the settings below wear. The Settings page gives each one its
 *  own outlined row; the reader's side panel, narrow and over a page, keeps
 *  them as a compact ruled list. The same controls serve both. */
const SettingsRows = createContext(false);

export function SettingsRowsLook({ children }: { children: ReactNode }) {
  return <SettingsRows.Provider value={true}>{children}</SettingsRows.Provider>;
}

/** The outlined row the Settings page is made of. */
export function settingsRow(theme: Theme): CSSProperties {
  return {
    boxSizing: "border-box",
    width: "100%",
    border: `1px solid ${theme.rule}`,
    borderRadius: 13,
    marginBottom: 9,
    background: "transparent",
    color: theme.ink,
  };
}
const ROW_MIN_H = 58;

/** One labelled control row. Tracking + uppercasing are a Latin convention:
 *  extra letter-spacing breaks Arabic glyph joining and uppercase is a no-op
 *  on Arabic — skip both when the UI is Arabic. */
export function Field({
  label,
  hint,
  theme,
  children,
}: {
  label: string;
  /** Plain-case note at the end of the label line (e.g. which theme a
   *  per-theme setting is editing). */
  hint?: string;
  theme: Theme;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const rows = useContext(SettingsRows);
  const caps = !rows && locale !== "ar";
  return (
    <div
      style={
        rows
          ? { ...settingsRow(theme), padding: "15px 16px 16px" }
          : {
              padding: "12px 18px",
              borderBottom: `0.5px solid ${theme.rule}`,
            }
      }
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          // A long note goes under the label, never beside a squeezed one.
          flexWrap: rows ? "wrap" : "nowrap",
          gap: rows ? "2px 8px" : 8,
          fontSize: rows ? 14.5 : 10.5,
          fontWeight: rows ? 500 : 600,
          color: rows ? theme.ink : theme.muted,
          marginBottom: rows ? 12 : 10,
        }}
      >
        <span
          style={{
            letterSpacing: caps ? "0.08em" : "normal",
            textTransform: caps ? "uppercase" : "none",
          }}
        >
          {label}
        </span>
        {hint && (
          <span
            style={{
              fontWeight: 400,
              ...(rows && { fontSize: 12.5, color: theme.muted }),
            }}
          >
            {hint}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** The line of explanation under a control. */
export function FieldNote({
  theme,
  children,
}: {
  theme: Theme;
  children: ReactNode;
}) {
  const rows = useContext(SettingsRows);
  return (
    <p
      style={{
        margin: "8px 2px 0",
        fontSize: rows ? 12.5 : 10.5,
        color: theme.muted,
        lineHeight: 1.5,
      }}
    >
      {children}
    </p>
  );
}

/** An on/off setting: a switch at the end of its row on the Settings page,
 *  an On / Off pair in the reader's panel. */
export function ToggleField({
  theme,
  label,
  hint,
  value,
  onChange,
}: {
  theme: Theme;
  label: string;
  hint?: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  const { tr } = useI18n();
  const rows = useContext(SettingsRows);
  if (rows) {
    return (
      <div style={{ ...settingsRow(theme), padding: "6px 16px" }}>
        <SwitchRow
          theme={theme}
          label={label}
          hint={hint}
          on={value}
          onChange={onChange}
        />
      </div>
    );
  }
  return (
    <Field label={label} theme={theme}>
      <SegRow<"on" | "off">
        theme={theme}
        value={value ? "on" : "off"}
        onChange={(v) => onChange(v === "on")}
        options={[
          {
            value: "on",
            label: <span style={{ fontSize: 11 }}>{tr("settings.on")}</span>,
          },
          {
            value: "off",
            label: <span style={{ fontSize: 11 }}>{tr("settings.off")}</span>,
          },
        ]}
      />
      {hint && <FieldNote theme={theme}>{hint}</FieldNote>}
    </Field>
  );
}

/** A heading between rows of the Settings page: a section in the search
 *  results, or a group within a long section. */
export function SectionHeader({
  theme,
  label,
  first = false,
}: {
  theme: Theme;
  label: string;
  /** Nothing above it to stand clear of. */
  first?: boolean;
}) {
  return (
    <h2
      style={{
        margin: first ? "0 4px 10px" : "24px 4px 10px",
        fontSize: 13,
        fontWeight: 500,
        lineHeight: 1.4,
        color: theme.muted,
      }}
    >
      {label}
    </h2>
  );
}

/** A collapsible row: a tappable header that reveals its children. Used for
 *  the "Personalize the app" and "Diagnostics" groups — advanced controls
 *  that stay out of the way until asked for. Holds its own open state so it
 *  can live as a single entry in the flat settings list. */
export function Disclosure({
  theme,
  label,
  icon,
  children,
  defaultOpen = false,
}: {
  theme: Theme;
  label: string;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <ActionRow
        theme={theme}
        label={label}
        icon={icon}
        expanded={open}
        onClick={() => setOpen((o) => !o)}
        trailing={
          <Icon
            name="chevronR"
            size={16}
            className="rtl-flip-x"
            style={{
              color: theme.muted,
              transform: open ? "rotate(90deg)" : "none",
              transition: "transform 160ms ease",
            }}
          />
        }
      />
      {open && <div>{children}</div>}
    </div>
  );
}

interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible name — required when `label` is a glyph/icon with no text. */
  ariaLabel?: string;
}

/** Generic segmented control, drawn as separate outlined chips.
 *
 *  Was a single recessed track with the selected item as a white pill. That
 *  packed the options at ~31px tall — under the 44px touch minimum — and
 *  leaned on fill alone to signal state. Chips give each option its own 44px
 *  target with an 8px gap, mark selection with BOTH an accent border and a
 *  weight change (not colour alone), and stay legible past three options. */
export function SegRow<T extends string>({
  theme,
  value,
  onChange,
  options,
}: {
  theme: Theme;
  value: T;
  onChange: (next: T) => void;
  options: SegOption<T>[];
}) {
  const reduced = useReducedMotion();
  return (
    <div style={{ display: "flex", gap: 8 }}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            aria-pressed={selected}
            aria-label={o.ariaLabel}
            style={{
              flex: 1,
              minHeight: 44,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "6px 4px",
              borderRadius: 10,
              border: `1.5px solid ${selected ? theme.accent : theme.control}`,
              background: selected ? theme.accentSoft : "transparent",
              color: selected ? theme.ink : theme.muted,
              cursor: "pointer",
              fontFamily: FONT_STACKS.sans,
              fontSize: 12,
              fontWeight: selected ? 600 : 500,
              transition: reduced
                ? "none"
                : `border-color ${MOTION.fast}ms ${EASE.out}, background-color ${MOTION.fast}ms ${EASE.out}, color ${MOTION.fast}ms ${EASE.out}`,
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Thumb diameter, mirrored from the `input[type="range"]` rule in global.css.
 *  The tick row is inset by its radius so the end marks line up with where the
 *  thumb's CENTRE can actually reach, not with its outer overhang. */
const SLIDER_THUMB = 22;

/** A full-width range slider: a 44px hit area over a 4px rail whose travelled
 *  portion is filled in the accent, with evenly-spaced ticks beneath it.
 *
 *  The visual treatment lives in global.css under an `input[type="range"]`
 *  selector (see the note there about specificity); everything theme- or
 *  value-dependent is passed down as custom properties. */
export function Slider({
  theme,
  min,
  max,
  step,
  value,
  onChange,
  ariaLabel,
  ticks = 7,
}: {
  theme: Theme;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (n: number) => void;
  ariaLabel?: string;
  /** Evenly-spaced marks under the rail; 0 hides them. They divide the range
   *  into equal fractions rather than marking every step — at 14–42px that
   *  would be 29 marks and read as noise. */
  ticks?: number;
}) {
  const span = max - min;
  const pct = span > 0 ? ((value - min) / span) * 100 : 0;
  const { track } = useSliderGesture({
    min,
    max,
    step,
    value,
    thumb: SLIDER_THUMB,
    onSlide: onChange,
    onCancel: onChange,
  });
  return (
    <div {...track} style={{ position: "relative", flex: 1, minWidth: 0 }}>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        style={
          {
            color: theme.ink,
            "--rng-pct": `${pct}%`,
            "--rng-fill": theme.accent,
            "--rng-track": theme.ruleStrong,
            "--rng-thumb": theme.ink,
            "--rng-thumb-ring": theme.paper,
            "--rng-thumb-shadow": theme.shadow,
          } as CSSProperties
        }
      />
      {ticks > 0 && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            insetInline: SLIDER_THUMB / 2,
            // The rail sits centred in the 44px box (20–24px); park the ticks
            // just clear of its underside.
            top: 27,
            display: "flex",
            justifyContent: "space-between",
            pointerEvents: "none",
          }}
        >
          {Array.from({ length: ticks }, (_, i) => (
            <span
              key={i}
              style={{
                width: 1,
                height: 5,
                borderRadius: 1,
                background: theme.rule,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** A labelled slider row — the Field's label doubles as the slider's
 *  accessible name (range inputs otherwise announce only their value). */
function SliderField({
  theme,
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  theme: Theme;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <Field label={label} theme={theme}>
      <Slider
        theme={theme}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        ariaLabel={label}
      />
    </Field>
  );
}

// ── composite controls (shared by the reader panel and the page) ────────────

export function LanguageField({
  theme,
  value,
  onChange,
}: {
  theme: Theme;
  value: UiLangPref;
  onChange: (v: UiLangPref) => void;
}) {
  const { tr } = useI18n();
  return (
    <Field label={tr("settings.language")} theme={theme}>
      <SegRow<UiLangPref>
        theme={theme}
        value={value}
        onChange={onChange}
        options={[
          { value: "system", label: tr("settings.language.auto") },
          { value: "en", label: "English" },
          { value: "ar", label: "العربية" },
        ]}
      />
    </Field>
  );
}

/** The tick in the corner of the picked tile. */
function PickedMark({ theme }: { theme: Theme }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: "absolute",
        top: 2,
        insetInlineEnd: 2,
        width: 13,
        height: 13,
        borderRadius: 7,
        display: "grid",
        placeItems: "center",
        background: theme.ink,
        color: theme.bg,
      }}
    >
      <Icon name="check" size={9} stroke={3} />
    </span>
  );
}

/** A choice as wide as the picker, under its tiles. */
function wideTile(theme: Theme, on: boolean): CSSProperties {
  return {
    marginTop: 6,
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 8,
    ...tileEdge(theme, on),
    cursor: "pointer",
    fontFamily: FONT_STACKS.sans,
    textAlign: "start",
  };
}

export function ThemeField({
  theme,
  pref,
  onChange,
  columns = 4,
}: {
  theme: Theme;
  pref: ThemePref;
  onChange: (p: ThemePref) => void;
  columns?: number;
}) {
  const { tr } = useI18n();
  return (
    <Field
      label={tr("settings.theme")}
      hint={tr("settings.theme.hint")}
      theme={theme}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gap: 6,
        }}
      >
        {THEME_TILES.map((key) => (
          <button
            key={key}
            onClick={() => onChange(key)}
            aria-pressed={pref === key}
            style={{
              ...tileEdge(theme, pref === key),
              background: THEMES[key].bg,
              color: THEMES[key].ink,
              borderRadius: 8,
              padding: "14px 0 8px",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            {/* A contrast half-disc, NOT the "Aa" glyph — "Aa" now marks the
                per-book READER theme (see ReaderThemeField). This control is
                the app's own appearance, so it wears an appearance mark. */}
            <span
              aria-hidden="true"
              style={{
                fontSize: 18,
                lineHeight: 1,
              }}
            >
              ◐
            </span>
            <span
              style={{
                fontFamily: FONT_STACKS.sans,
                fontSize: 9.5,
                color: THEMES[key].muted,
              }}
            >
              {tr(`settings.theme.${key}` as MsgKey)}
            </span>
            {pref === key && <PickedMark theme={theme} />}
          </button>
        ))}
      </div>
      <button
        onClick={() => onChange("contrast")}
        aria-pressed={pref === "contrast"}
        style={{
          ...wideTile(theme, pref === "contrast"),
          background: THEMES.contrast.bg,
          color: THEMES.contrast.ink,
        }}
      >
        <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>
          ◐
        </span>
        <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>
            {tr("settings.theme.contrast")}
          </span>
          <span style={{ fontSize: 10, color: THEMES.contrast.muted }}>
            {tr("settings.theme.contrastHint")}
          </span>
        </span>
        {pref === "contrast" && <PickedMark theme={theme} />}
      </button>
      <button
        onClick={() => onChange("system")}
        aria-pressed={pref === "system"}
        style={{
          ...wideTile(theme, pref === "system"),
          background: theme.hover,
          color: theme.ink,
        }}
      >
        <SystemThemeGlyph size={22} />
        <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>
            {tr("settings.theme.system")}
          </span>
          <span style={{ fontSize: 10, color: theme.muted }}>
            {tr("settings.theme.systemHint")}
          </span>
        </span>
        {pref === "system" && <PickedMark theme={theme} />}
      </button>
    </Field>
  );
}

const READER_CAT_MSG: Record<ReaderCategory, MsgKey> = {
  dark: "settings.readerTheme.cat.dark",
  oled: "settings.readerTheme.cat.oled",
  light: "settings.readerTheme.cat.light",
  sepia: "settings.readerTheme.cat.sepia",
};

/** The PER-BOOK reader theme picker — the reader's own appearance, kept apart
 *  from the app's global `ThemeField` (which paints the chrome). Two rows:
 *  category tabs, then the themes in the active category, each tile a real
 *  scrap of that theme's page (its paper + ink + link). Switching category
 *  resets to that category's default (switchReaderCategory); picking a theme
 *  within a category just sets it. Shown only inside the reader, so `theme`
 *  here is already the resolved reader theme. */
export function ReaderThemeField({
  theme,
  sel,
  onChange,
  mainOnly = false,
}: {
  theme: Theme;
  /** Offer the four categories alone, without the themes inside them. Used
   *  for PDF and DOCX pages. */
  mainOnly?: boolean;
  sel: ReaderThemeSelection;
  onChange: (next: ReaderThemeSelection) => void;
}) {
  const { tr } = useI18n();
  const { previewGlyph } = useThemePreviewGlyph();
  const cat = sel.category;
  const def = READER_THEMES[cat];
  return (
    <Field
      label={tr("settings.readerTheme")}
      hint={tr(
        mainOnly
          ? "settings.readerTheme.hint.fixed"
          : "settings.readerTheme.hint",
      )}
      theme={theme}
    >
      <div
        role="group"
        aria-label={tr("settings.readerTheme.category")}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 6,
          marginBottom: mainOnly ? 0 : 8,
        }}
      >
        {READER_CATEGORY_ORDER.map((c) => {
          const on = c === cat;
          return (
            <button
              key={c}
              type="button"
              onClick={() => {
                if (c !== cat) onChange(switchReaderCategory(sel, c));
              }}
              aria-pressed={on}
              style={{
                minHeight: TOUCH_TARGET_MIN,
                ...tileEdge(theme, on),
                background: on ? theme.hover : "transparent",
                color: theme.ink,
                borderRadius: 8,
                padding: "8px 4px",
                cursor: "pointer",
                fontFamily: FONT_STACKS.sans,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              {tr(READER_CAT_MSG[c])}
            </button>
          );
        })}
      </div>
      {!mainOnly && (
        <div
          role="group"
          aria-label={tr("settings.readerTheme")}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: 6,
          }}
        >
          {def.order.map((id) => {
            const rt = def.themes[id];
            const name = tr(`readerTheme.${id}` as MsgKey);
            const on = sel.theme === id;
            const isDef = def.default === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange({ category: cat, theme: id })}
                aria-pressed={on}
                aria-label={name}
                style={{
                  ...tileEdge(theme, on),
                  background: rt.paper,
                  color: rt.ink,
                  borderRadius: 8,
                  padding: "10px 10px 8px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  minWidth: 0,
                  textAlign: "start",
                }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      fontFamily: FONT_STACKS.sans,
                      fontSize: 16,
                      fontWeight: 700,
                      lineHeight: 1,
                      color: rt.ink,
                    }}
                  >
                    {previewGlyph}
                  </span>
                  <span
                    aria-hidden="true"
                    style={{ fontSize: 11, lineHeight: 1, color: rt.link }}
                  >
                    ●
                  </span>
                </span>
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontFamily: FONT_STACKS.sans,
                      fontSize: 11,
                      fontWeight: 600,
                      color: rt.ink,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {name}
                  </span>
                  {isDef && (
                    <span
                      style={{
                        fontFamily: FONT_STACKS.sans,
                        fontSize: 8.5,
                        fontWeight: 700,
                        letterSpacing: "0.04em",
                        color: rt.muted,
                        border: `1px solid ${rt.rule}`,
                        borderRadius: 4,
                        padding: "1px 4px",
                        flex: "0 0 auto",
                      }}
                    >
                      {tr("settings.readerTheme.default")}
                    </span>
                  )}
                </span>
                {on && <PickedMark theme={theme} />}
              </button>
            );
          })}
        </div>
      )}
    </Field>
  );
}

/** The book-text colour for the theme on screen: five chips, each a scrap of
 *  that theme's page with the preview glyph set in the reading font and drawn
 *  in its colour. `themeKey` is the RESOLVED theme, so under System the row
 *  edits (and names) whichever theme System landed on. */
export function TextColorField({
  theme,
  pageTheme = theme,
  themeKey,
  picks,
  fontFamily,
  onChange,
}: {
  theme: Theme;
  /** The page's theme, where it isn't the panel's. */
  pageTheme?: Theme;
  themeKey: ThemeKey;
  picks: TextColorPicks;
  fontFamily: FontFamilyKey;
  onChange: (next: TextColorPicks) => void;
}) {
  const { tr } = useI18n();
  const { previewGlyph } = useThemePreviewGlyph();
  const page = readingSurfaces(pageTheme).page;
  const current = picks[themeKey];
  return (
    <Field
      label={tr("settings.textColor")}
      hint={tr("settings.textColor.for", {
        theme: tr(`settings.theme.${themeKey}` as MsgKey),
      })}
      theme={theme}
    >
      <div
        role="group"
        aria-label={tr("settings.textColor")}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: 6,
        }}
      >
        {TEXT_COLORS[themeKey].map(({ id }) => {
          const on = current === id;
          const name = tr(`settings.textColor.${id}` as MsgKey);
          return (
            <button
              key={id}
              onClick={() => onChange({ ...picks, [themeKey]: id })}
              aria-pressed={on}
              aria-label={name}
              style={{
                minHeight: TOUCH_TARGET_MIN,
                ...tileEdge(theme, on),
                background: page,
                borderRadius: 8,
                padding: "10px 0 7px",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  fontFamily: readingStack(fontFamily),
                  fontSize: 18,
                  lineHeight: 1,
                  color: resolveBookTextColor(pageTheme, themeKey, {
                    ...picks,
                    [themeKey]: id,
                  }),
                }}
              >
                {previewGlyph}
              </span>
              <span
                aria-hidden="true"
                style={{
                  fontFamily: FONT_STACKS.sans,
                  fontSize: 9,
                  color: pageTheme.muted,
                  whiteSpace: "nowrap",
                }}
              >
                {name}
              </span>
              {on && <PickedMark theme={theme} />}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

/** The reading typography/layout controls as individually-searchable entries,
 *  shared by the reader quick-panel and the Settings page's Reading section.
 *  `showPageTurn` surfaces the page-flip toggle (desktop paginated only —
 *  mobile is scroll-only). */
export function readingItems(ctx: {
  theme: Theme;
  t: Tweaks;
  setTweak: SetTweak;
  tr: Tr;
  showPageTurn: boolean;
  /** Split the list into Typography / Layout / While-reading groups with
   *  heading rows. On for the full Settings page's Reading section; off
   *  for the reader quick-panel, which stays a single compact list. */
  grouped?: boolean;
}): SettingEntry[] {
  const { theme, t, setTweak, tr, showPageTurn, grouped = false } = ctx;
  const onOff = (
    id: string,
    label: string,
    value: boolean,
    onChange: (on: boolean) => void,
    hint?: string,
  ): SettingEntry => ({
    id,
    label,
    node: (
      <ToggleField
        theme={theme}
        label={label}
        hint={hint}
        value={value}
        onChange={onChange}
      />
    ),
  });

  const slider = (
    id: string,
    label: string,
    min: number,
    max: number,
    step: number | undefined,
    value: number,
    onChange: (n: number) => void,
  ): SettingEntry => ({
    id,
    label,
    node: (
      <SliderField
        theme={theme}
        label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
      />
    ),
  });

  const items: SettingEntry[] = [
    {
      id: "font",
      label: tr("settings.font"),
      node: (
        // Goes through Field like every other row so it inherits the panel's
        // 18px inset and bottom rule. A bespoke wrapper made it wider than its
        // neighbours and hung its label inside the control instead of above it.
        <Field label={tr("settings.font")} theme={theme}>
          <FontSelect
            theme={theme}
            value={t.fontFamily}
            onChange={(v) => setTweak("fontFamily", v)}
          />
        </Field>
      ),
    },
    {
      id: "fontSize",
      label: tr("settings.fontSize", { n: t.fontSize }),
      node: (
        <Field label={tr("settings.fontSize", { n: t.fontSize })} theme={theme}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: theme.ink,
            }}
          >
            <span
              style={{
                fontFamily: FONT_SERIF_DISPLAY,
                fontSize: 12,
                color: theme.muted,
              }}
            >
              A
            </span>
            <Slider
              theme={theme}
              min={14}
              max={42}
              value={t.fontSize}
              onChange={(n) => setTweak("fontSize", n)}
              ariaLabel={tr("settings.fontSize", { n: t.fontSize })}
            />
            <span
              style={{
                fontFamily: FONT_SERIF_DISPLAY,
                fontSize: 22,
                color: theme.ink,
              }}
            >
              A
            </span>
          </div>
        </Field>
      ),
    },
    slider(
      "lineHeight",
      tr("settings.lineHeight", { n: t.lineHeight.toFixed(2) }),
      1.3,
      2.0,
      0.05,
      t.lineHeight,
      (n) => setTweak("lineHeight", n),
    ),
    slider(
      "letterSpacing",
      tr("settings.letterSpacing", { n: t.letterSpacing.toFixed(2) }),
      -0.02,
      0.08,
      0.005,
      t.letterSpacing,
      (n) => setTweak("letterSpacing", n),
    ),
    slider(
      "paragraphSpacing",
      tr("settings.paragraphSpacing", { n: t.paragraphSpacing.toFixed(1) }),
      0.4,
      2.4,
      0.1,
      t.paragraphSpacing,
      (n) => setTweak("paragraphSpacing", n),
    ),
    slider(
      "contentWidth",
      tr("settings.contentWidth", { n: t.contentWidth }),
      50,
      100,
      1,
      t.contentWidth,
      (n) => setTweak("contentWidth", n),
    ),
    {
      id: "alignment",
      label: tr("settings.alignment"),
      node: (
        <Field label={tr("settings.alignment")} theme={theme}>
          <SegRow<Tweaks["textAlign"]>
            theme={theme}
            value={t.textAlign}
            onChange={(v) => setTweak("textAlign", v)}
            options={[
              {
                value: "auto",
                label: (
                  <span style={{ fontSize: 11 }}>
                    {tr("settings.align.auto")}
                  </span>
                ),
              },
              {
                value: "left",
                ariaLabel: tr("settings.align.left"),
                label: (
                  <Icon
                    name="alignLeft"
                    size={16}
                    style={{ display: "block", margin: "0 auto" }}
                  />
                ),
              },
              {
                value: "justify",
                ariaLabel: tr("settings.align.justify"),
                label: (
                  <Icon
                    name="alignJustify"
                    size={16}
                    style={{ display: "block", margin: "0 auto" }}
                  />
                ),
              },
              {
                value: "right",
                ariaLabel: tr("settings.align.right"),
                label: (
                  <Icon
                    name="alignRight"
                    size={16}
                    style={{ display: "block", margin: "0 auto" }}
                  />
                ),
              },
            ]}
          />
        </Field>
      ),
    },
    {
      id: "readingMode",
      label: tr("settings.readingMode"),
      node: (
        <Field label={tr("settings.readingMode")} theme={theme}>
          <SegRow<Tweaks["readingMode"]>
            theme={theme}
            value={t.readingMode}
            onChange={(v) => setTweak("readingMode", v)}
            options={[
              { value: "paginated-2", label: tr("settings.mode.paginated2") },
              { value: "paginated-1", label: tr("settings.mode.paginated1") },
              { value: "scroll", label: tr("settings.mode.scroll") },
            ]}
          />
        </Field>
      ),
    },
    onOff("hyphenation", tr("settings.hyphenation"), t.hyphenation, (on) =>
      setTweak("hyphenation", on),
    ),
  ];

  if (showPageTurn) {
    items.push(
      onOff(
        "pageTurnAnimation",
        tr("settings.pageTurnAnimation"),
        t.pageTurnAnimation,
        (on) => setTweak("pageTurnAnimation", on),
      ),
    );
  }
  items.push(
    onOff(
      "keepScreenAwake",
      tr("settings.keepScreenAwake"),
      t.keepScreenAwake,
      (on) => setTweak("keepScreenAwake", on),
      tr("settings.keepScreenAwake.hint"),
    ),
  );

  if (!grouped) return items;

  // Split into scannable groups for the full Settings page. Items are matched
  // by id so an absent one (e.g. the desktop-only page-turn toggle) just
  // leaves its slot empty rather than breaking the layout. The header entries
  // carry a `grp-` id so the settings search can skip them.
  const GROUPS: ReadonlyArray<{ key: string; ids: readonly string[] }> = [
    {
      key: "settings.reading.group.typography",
      ids: [
        "font",
        "fontSize",
        "lineHeight",
        "letterSpacing",
        "paragraphSpacing",
      ],
    },
    {
      key: "settings.reading.group.layout",
      ids: ["contentWidth", "alignment", "readingMode"],
    },
    {
      key: "settings.reading.group.whileReading",
      ids: ["hyphenation", "pageTurnAnimation", "keepScreenAwake"],
    },
  ];
  const byId = new Map(items.map((e) => [e.id, e] as const));
  const out: SettingEntry[] = [];
  GROUPS.forEach((g, gi) => {
    const present = g.ids
      .map((id) => byId.get(id))
      .filter(Boolean) as SettingEntry[];
    if (present.length === 0) return;
    out.push({
      id: `grp-${g.key}`,
      label: tr(g.key as MsgKey),
      node: (
        <SectionHeader
          theme={theme}
          label={tr(g.key as MsgKey)}
          first={gi === 0}
        />
      ),
    });
    out.push(...present);
  });
  return out;
}

/** Reader quick-panel reading controls — renders the shared `readingItems`. */
export function ReadingControls({
  theme,
  t,
  setTweak,
  showPageTurn = true,
}: {
  theme: Theme;
  t: Tweaks;
  setTweak: SetTweak;
  showPageTurn?: boolean;
}) {
  const { tr } = useI18n();
  return (
    <>{renderEntries(readingItems({ theme, t, setTweak, tr, showPageTurn }))}</>
  );
}

/** Zoom stepper button. Sized to the platform's touch minimum on mobile
 *  (44pt, Apple HIG) and to the panel's denser desktop rhythm otherwise. */
function zoomStepStyle(theme: Theme, mobile: boolean): CSSProperties {
  const size = mobile ? 44 : 34;
  return {
    width: size,
    height: size,
    borderRadius: 8,
    border: `1px solid ${theme.control}`,
    background: theme.hover,
    color: theme.ink,
    cursor: "pointer",
    fontSize: 18,
    lineHeight: 1,
    display: "grid",
    placeItems: "center",
    touchAction: "manipulation",
    flexShrink: 0,
  };
}

/** Fixed-layout (PDF / DOCX) page controls, as searchable entries.
 *
 *  The reflow counterpart is `readingItems()` above. A fixed-layout page is a
 *  rendered image — font size, line height and alignment are baked in — so
 *  this list swaps typography for the knobs that DO apply: how pages advance,
 *  how they're scaled, and how they're tinted.
 *
 *  `zoom` is deliberately NOT a `Tweaks` field: it's per-session viewer state
 *  owned by FixedPageReader, so it arrives as an explicit value + setter. */
export function fixedItems(ctx: {
  theme: Theme;
  t: Tweaks;
  setTweak: SetTweak;
  tr: Tr;
  locale: Locale;
  zoom: number;
  onZoomChange: (next: number) => void;
  mobile: boolean;
  /** DOCX pages are real HTML text, so they can honour the reading font the
   *  way the reflowable reader does. A PDF page is a rendered bitmap and
   *  cannot, which is why this is opt-in rather than always on. */
  typography?: boolean;
}): SettingEntry[] {
  const { theme, t, setTweak, tr, locale, zoom, onZoomChange, mobile } = ctx;
  // Reused verbatim from the reflowable control set rather than rebuilt, so
  // the two readers cannot drift apart on the same two settings.
  const typographyRows = ctx.typography
    ? readingItems({ theme, t, setTweak, tr, showPageTurn: false }).filter(
        (e) => e.id === "font" || e.id === "fontSize",
      )
    : [];
  const step = (delta: number) =>
    onZoomChange(
      Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +(zoom + delta).toFixed(2))),
    );
  return [
    ...typographyRows,
    {
      id: "fixedFlow",
      label: tr("settings.flow"),
      node: (
        <Field label={tr("settings.flow")} theme={theme}>
          <SegRow<Tweaks["fixedFlow"]>
            theme={theme}
            value={t.fixedFlow}
            onChange={(v) => setTweak("fixedFlow", v)}
            options={[
              { value: "scroll", label: tr("settings.flow.scroll") },
              { value: "paged", label: tr("settings.flow.paged") },
            ]}
          />
        </Field>
      ),
    },
    {
      id: "fixedFit",
      label: tr("settings.fit"),
      node: (
        <Field label={tr("settings.fit")} theme={theme}>
          <SegRow<Tweaks["fixedFit"]>
            theme={theme}
            value={t.fixedFit}
            onChange={(v) => setTweak("fixedFit", v)}
            options={[
              { value: "width", label: tr("settings.fit.width") },
              { value: "page", label: tr("settings.fit.page") },
            ]}
          />
        </Field>
      ),
    },
    {
      id: "fixedPageTint",
      label: tr("settings.pageTint"),
      node: (
        <Field label={tr("settings.pageTint")} theme={theme}>
          <SegRow<Tweaks["fixedPageTint"]>
            theme={theme}
            value={t.fixedPageTint}
            onChange={(v) => setTweak("fixedPageTint", v)}
            options={[
              { value: "none", label: tr("settings.pageTint.none") },
              { value: "dim", label: tr("settings.pageTint.dim") },
              { value: "invert", label: tr("settings.pageTint.invert") },
            ]}
          />
        </Field>
      ),
    },
    {
      id: "fixedZoom",
      label: tr("settings.zoom"),
      node: (
        <Field label={tr("settings.zoom")} theme={theme}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={() => step(-ZOOM_STEP)}
              disabled={zoom <= ZOOM_MIN}
              aria-label={tr("settings.zoom.out")}
              style={{
                ...zoomStepStyle(theme, mobile),
                opacity: zoom <= ZOOM_MIN ? 0.4 : 1,
                cursor: zoom <= ZOOM_MIN ? "default" : "pointer",
              }}
            >
              −
            </button>
            <span
              style={{
                flex: 1,
                textAlign: "center",
                fontVariantNumeric: "tabular-nums",
                color: theme.ink,
                fontSize: 13,
              }}
            >
              {formatNum(Math.round(zoom * 100), locale)}%
            </span>
            <button
              onClick={() => step(ZOOM_STEP)}
              disabled={zoom >= ZOOM_MAX}
              aria-label={tr("settings.zoom.in")}
              style={{
                ...zoomStepStyle(theme, mobile),
                opacity: zoom >= ZOOM_MAX ? 0.4 : 1,
                cursor: zoom >= ZOOM_MAX ? "default" : "pointer",
              }}
            >
              +
            </button>
          </div>
        </Field>
      ),
    },
  ];
}

/** Reader quick-panel controls for fixed-layout books — the `fixedItems`
 *  counterpart to `ReadingControls`. */
export function FixedPageControls(props: {
  theme: Theme;
  t: Tweaks;
  setTweak: SetTweak;
  zoom: number;
  onZoomChange: (next: number) => void;
  mobile?: boolean;
  typography?: boolean;
}) {
  const { tr, locale } = useI18n();
  return (
    <>
      {renderEntries(
        fixedItems({ ...props, tr, locale, mobile: props.mobile ?? false }),
      )}
    </>
  );
}

/** A tappable full-width row (used for "All settings" in the reader panel and
 *  the Data/About actions on the page). */
export function ActionRow({
  theme,
  icon,
  label,
  hint,
  onClick,
  trailing,
  danger = false,
  expanded,
}: {
  theme: Theme;
  icon?: ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  trailing?: ReactNode;
  danger?: boolean;
  /** For a row that opens something under it. */
  expanded?: boolean;
}) {
  const rows = useContext(SettingsRows);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className={rows ? "riwaq-settings-row" : undefined}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: 12,
        ...(rows
          ? {
              ...settingsRow(theme),
              ["--row-hover" as string]: theme.hover,
              minHeight: ROW_MIN_H,
              padding: "10px 16px",
            }
          : {
              padding: "12px 18px",
              background: "transparent",
              border: "none",
              borderBottom: `0.5px solid ${theme.rule}`,
            }),
        color: danger ? theme.danger : theme.ink,
        cursor: "pointer",
        fontFamily: FONT_STACKS.sans,
        textAlign: "start",
      }}
    >
      {icon && (
        <span
          style={{
            display: "flex",
            color: danger ? theme.danger : theme.chromeInk,
          }}
        >
          {icon}
        </span>
      )}
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          flex: 1,
          minWidth: 0,
        }}
      >
        <span
          style={
            rows
              ? { fontSize: 14.5, fontWeight: 500 }
              : { fontSize: 13, fontWeight: 600 }
          }
        >
          {label}
        </span>
        {hint && (
          <span style={{ fontSize: rows ? 12.5 : 11, color: theme.muted }}>
            {hint}
          </span>
        )}
      </span>
      {trailing}
    </button>
  );
}
