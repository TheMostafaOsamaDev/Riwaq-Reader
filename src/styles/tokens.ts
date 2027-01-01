// Design tokens — themes, highlight palette, font stacks.
// Mirrors the prototype's `reader-core.jsx`, but typed. The colours themselves
// are in palettes.ts; this file says what they are for.

import type { CSSProperties } from "react";
import { APP_PALETTES, type Palette } from "./palettes";

/** Minimum hit area for a control whose visual bounds are smaller than a
 *  finger: Apple HIG asks for 44pt, Material for 48dp. Used as a floor via
 *  minWidth/minHeight rather than as a size, so a control may be larger.
 *
 *  Named here rather than in any one component because the controls that
 *  need it — icon-only buttons, menu rows — live in different files and
 *  were each carrying their own `44`. */
export const TOUCH_TARGET_MIN = 44;

/** The four families. Everything that branches on light or dark, or keeps a
 *  pick per appearance, goes by family. */
export type ThemeKey = "light" | "sepia" | "dark" | "oled";

/** The app's appearances: one per family, and High Contrast, which belongs to
 *  the light one. PERSISTED in `Tweaks.theme`. */
export type AppThemeKey = ThemeKey | "contrast";

/** Stored theme preference: the concrete themes plus "system", which resolves
 *  to light/dark from the OS `prefers-color-scheme`. */
export type ThemePref = AppThemeKey | "system";

/** Resolve a stored preference to a concrete theme key. "system" maps to
 *  dark/light from the OS setting; the concrete keys pass through. */
export function resolveTheme(
  pref: ThemePref,
  prefersDark: boolean,
): AppThemeKey {
  if (pref === "system") return prefersDark ? "dark" : "light";
  return pref;
}

/** The family an appearance belongs to. */
export function themeFamily(key: AppThemeKey): ThemeKey {
  return key === "contrast" ? "light" : key;
}

/** A palette (palettes.ts) and what is worked out from it. */
export interface Theme extends Palette {
  /** A decorative hairline. Too faint to find a control by: that is
   *  `control`'s job. */
  rule: string;
  /** A bolder `rule`, for edges that need to register against shadows or
   *  larger surfaces (e.g. the mobile bottom-nav top border). */
  ruleStrong: string;
  /** Translucent `chrome`, for reader bars that float over the page and blur
   *  it (see reader/chrome/glass.ts).
   *
   *  The rule is one alpha for every theme: the sheerest the bars were wanted
   *  at, applied uniformly. The four themes previously carried 0.78/0.78/0.78/
   *  0.82, and that 0.82 was never explained — carrying the offset forward
   *  would have meant four numbers that look derived and are not.
   *
   *  The old value came with the reasoning that the thing behind these bars is
   *  body text and the 10px subtitle has to stay legible over the brightest
   *  patch of it, so a "glass" alpha of ~0.6 was assumed not to clear AA.
   *  Rendering every combination and measuring the worst pixel under a bar
   *  says otherwise: across alphas 0.50-0.78 the worst contrast `muted` faces
   *  moves by about a quarter of a ratio point. A blur this wide has already
   *  flattened the page into a near-uniform wash of its own paper colour, and
   *  a wash is what the fill is averaged against no matter how sheer it is.
   *
   *  Note what that does NOT say. Sweeping the blur 24-48 at a fixed alpha
   *  barely moves contrast either, so neither number is load-bearing for the
   *  ratio and it would be wrong to describe the radius as compensating for
   *  the fill. They answer different questions: the alpha sets how much page
   *  shows through, the radius sets whether what shows through is light and
   *  colour or the ghosts of particular words. See styles/global.css.
   *
   *  glass.test.ts pins the band and measures the worst case: `muted` and
   *  `chromeInk` over this fill, with the page blurred behind it.
   *
   *  Only for surfaces that actually carry `backdrop-filter`. Without the blur
   *  this is just a washed-out `chrome` with the raw text showing through it —
   *  use `chrome` for anything opaque. */
  chromeGlass: string;
  /** Translucent tint for hover on surfaces whose base background is
   *  TRANSPARENT (e.g. list rows). Do NOT use it to replace an opaque `chrome`
   *  fill — the element would lose its fill and wash out against a backdrop.
   *  For chrome-filled controls use `chromeHover`. */
  hover: string;
  /** The same, pressed or current. */
  pressed: string;
  /** A wash of the accent, behind something selected. */
  accentSoft: string;
  /** Washes of the state colours, behind a message in that colour. */
  warningSoft: string;
  dangerSoft: string;
}

/** How strong a theme's lines and washes are. A black page has nothing darker
 *  to set a control into and shows no shadows, so its edges and fills carry
 *  everything and are stronger. */
const PALE = {
  rule: 0.12,
  strong: 0.24,
  hover: 0.06,
  pressed: 0.11,
  soft: 0.11,
};
const DARK = {
  rule: 0.14,
  strong: 0.25,
  hover: 0.08,
  pressed: 0.13,
  soft: 0.16,
};
const BLACK = {
  rule: 0.21,
  strong: 0.34,
  hover: 0.12,
  pressed: 0.18,
  soft: 0.16,
};
const PLAIN = { ...PALE, rule: 0.4, strong: 0.75 };

/** A full theme from its palette. */
export function buildTheme(p: Palette): Theme {
  const k =
    p === APP_PALETTES.contrast
      ? PLAIN
      : p.bg === "#000000"
        ? BLACK
        : luminance(p.bg) < 0.18
          ? DARK
          : PALE;
  return {
    ...p,
    rule: withAlpha(p.ink, k.rule),
    ruleStrong: withAlpha(p.ink, k.strong),
    chromeGlass: withAlpha(p.chrome, 0.52),
    hover: withAlpha(p.ink, k.hover),
    pressed: withAlpha(p.ink, k.pressed),
    accentSoft: withAlpha(p.accent, k.soft),
    warningSoft: withAlpha(p.warning, k.soft),
    dangerSoft: withAlpha(p.danger, k.soft),
  };
}

export const THEMES: Record<AppThemeKey, Theme> = {
  sepia: buildTheme(APP_PALETTES.sepia),
  light: buildTheme(APP_PALETTES.light),
  dark: buildTheme(APP_PALETTES.dark),
  oled: buildTheme(APP_PALETTES.oled),
  contrast: buildTheme(APP_PALETTES.contrast),
};

/** The brand's copper and the text on it, for a badge that lies on a picture:
 *  a cover looks the same in every theme, and so does what is on it. */
export const BRAND_ACCENT = APP_PALETTES.light.accent;
export const ON_BRAND_ACCENT = APP_PALETTES.light.onAccent;

// ── the same theme, one surface up ──────────────────────────────────────────

const panels = new WeakMap<Theme, Theme>();
const cards = new WeakMap<Theme, Theme>();
const bases = new WeakMap<Theme, Theme>();

/** `theme` for what is drawn on a side panel or a phone sheet: there the
 *  surface underneath is `chrome`, and what would be a chrome fill on the page
 *  lifts off it instead. So a component keeps saying "the background" and "a
 *  filled control" and is right on both. Same object every time, and safe to
 *  apply twice. */
export function onPanel(theme: Theme): Theme {
  const base = bases.get(theme) ?? theme;
  let out = panels.get(base);
  if (!out) {
    out = {
      ...base,
      bg: base.chrome,
      chrome: base.raised,
      chromeHover: mixHex(base.ink, base.raised, 0.08),
      chromeGlass: withAlpha(base.raised, 0.52),
    };
    panels.set(base, out);
    bases.set(out, base);
  }
  return out;
}

/** `theme` for what is drawn in a dialog, a menu or a card. */
export function onCard(theme: Theme): Theme {
  const base = bases.get(theme) ?? theme;
  let out = cards.get(base);
  if (!out) {
    out = { ...base, bg: base.raised };
    cards.set(base, out);
    bases.set(out, base);
  }
  return out;
}

/** What CSS needs to know about the theme, for everything inside the element
 *  this is spread on (or set on, see App): the colour of a placeholder, the
 *  caret, selected text, the focus ring, the scroll thumb, and whether the
 *  browser's own parts are the light or the dark ones.
 *
 *  Put it on the root of anything that wears a theme of its own. A placeholder
 *  can't read the `theme` prop, and used to take the app's colour inside a
 *  book. */
export function themeScope(theme: Theme): CSSProperties {
  const vars: Record<`--${string}`, string> = {
    "--ph": theme.placeholder,
    "--sb-thumb": theme.muted,
    "--caret": theme.accent,
    "--selection": theme.selection,
    "--handle": theme.link,
    "--focus": theme.focus,
    "--danger": theme.danger,
    "--field": theme.field,
    "--field-ink": theme.ink,
    "--shadow": theme.shadow,
    "--scrim": theme.scrim,
  };
  return {
    ...vars,
    color: theme.ink,
    colorScheme: luminance(theme.bg) < 0.18 ? "dark" : "light",
  } as CSSProperties;
}

/** PERSISTED on every stored highlight, so these four keys can never be
 *  renamed or removed — "yellow" | "blue" | "pink" | "green" shipped
 *  first and old books still carry them. New hues are only ever added.
 *
 *  Declared in hue-wheel order, which is the order the selection
 *  toolbar's swatch rail scrolls through. */
export type HighlightColor =
  | "yellow"
  | "orange"
  | "red"
  | "pink"
  | "purple"
  | "blue"
  | "teal"
  | "green";

/** `light`/`dark` are the tint laid UNDER the text, so they stay low-alpha
 *  — the ink has to win. `dot` is the saturated mid used for the swatch
 *  itself and for the spine on a highlight card, where it is drawn on the
 *  chrome rather than behind words.
 *
 *  The whole family is desaturated towards the warm paper the reader is
 *  set on; fully-saturated tints turn Arabic text muddy at these alphas.
 *  Hues are spaced around the wheel so two neighbours never read as the
 *  same marker under a paragraph. */
export const HIGHLIGHT_COLORS: Record<
  HighlightColor,
  { light: string; dark: string; dot: string }
> = {
  yellow: {
    light: "rgba(232,197,78,0.32)",
    dark: "rgba(232,197,78,0.26)",
    dot: "#d4a84a",
  },
  orange: {
    light: "rgba(226,150,80,0.30)",
    dark: "rgba(226,150,80,0.26)",
    dot: "#cf8f4e",
  },
  red: {
    // Deliberately cooler than `orange` rather than a darker version of
    // it: at these alphas a brick red and a tan read as the same marker
    // under a paragraph, which defeats having both.
    light: "rgba(206,88,88,0.28)",
    dark: "rgba(206,88,88,0.26)",
    dot: "#c25a5a",
  },
  pink: {
    light: "rgba(220,140,170,0.32)",
    dark: "rgba(220,140,170,0.28)",
    dot: "#c2708c",
  },
  purple: {
    light: "rgba(178,150,210,0.30)",
    dark: "rgba(178,150,210,0.28)",
    dot: "#9c7bb5",
  },
  blue: {
    light: "rgba(120,160,210,0.32)",
    dark: "rgba(120,160,210,0.28)",
    dot: "#6b8cb5",
  },
  teal: {
    light: "rgba(110,180,175,0.30)",
    dark: "rgba(110,180,175,0.26)",
    dot: "#5f9d99",
  },
  green: {
    light: "rgba(140,180,130,0.32)",
    dark: "rgba(140,180,130,0.26)",
    dot: "#7ba570",
  },
};

/** The two themes whose paper is darker than their ink. Every per-theme
 *  colour choice branches on this, so it is one predicate rather than
 *  the same comparison written at each site. */
export function isDarkTheme(themeKey: ThemeKey): boolean {
  return themeKey === "dark" || themeKey === "oled";
}

export function hlBg(color: HighlightColor, themeKey: ThemeKey): string {
  return HIGHLIGHT_COLORS[color][isDarkTheme(themeKey) ? "dark" : "light"];
}

/**
 * The colour a note marker is drawn in — the bar in the margin beside an
 * annotated passage, and the spine on the note popover itself. Lives
 * beside `hlBg` because it is the same kind of thing: one palette entry
 * resolved against the theme.
 *
 * Measured: the palette's `dot` untouched sits at 1.68:1 against its own
 * tint on sepia paper, which is invisible for the one mark saying a note
 * exists; 28% toward black takes the worst case to 3.11:1. On the dark
 * themes that same darkening would hide it instead (pink falls to
 * 1.81:1) while the untouched dot already clears 3:1, so those lift
 * slightly. Anything drawing a note marker must come through here rather
 * than reach for `dot`, or the marker and the popover disagree.
 */
export function hlMark(color: HighlightColor, themeKey: ThemeKey): string {
  return shade(
    HIGHLIGHT_COLORS[color].dot,
    isDarkTheme(themeKey) ? 0.2 : -0.28,
  );
}

/** Swatch order for any picker: the record's own declaration order,
 *  which is the hue wheel. Derived rather than repeated, so a new hue is
 *  one edit and cannot go missing from a picker. */
export const HIGHLIGHT_COLOR_ORDER = Object.keys(
  HIGHLIGHT_COLORS,
) as readonly HighlightColor[];

// ── book text colour ────────────────────────────────────────────────────────

/** PERSISTED (per theme, in `Tweaks.textColor`), so an id can be retuned but
 *  never renamed or removed. One id used by two themes (`amber`, `sage`)
 *  shares one translated name. */
export type TextColorId =
  | "default"
  | "soft"
  | "graphite"
  | "navy"
  | "brown"
  | "deep"
  | "coffee"
  | "olive"
  | "plum"
  | "paper"
  | "silver"
  | "amber"
  | "sage"
  | "coral"
  | "moon";

export const TEXT_COLOR_IDS: readonly TextColorId[] = [
  "default",
  "soft",
  "graphite",
  "navy",
  "brown",
  "deep",
  "coffee",
  "olive",
  "plum",
  "paper",
  "silver",
  "amber",
  "sage",
  "coral",
  "moon",
];

/** The colours the book text can take, per theme, in picker order.
 *
 *  A short fixed list rather than a free picker: the free Text/Page pickers
 *  were removed because they let you choose pairs that cannot be read. Every
 *  entry here clears 4.5:1 against the sheet the words sit on
 *  in every reading theme of the family AND against that sheet with each highlight tint laid over it —
 *  textColors.test.ts holds the line. A colour that stops clearing it gets
 *  retuned (lightness first, keeping its hue); the threshold does not move.
 *
 *  `default` carries no hex: it is the theme's own `ink`, read from THEMES,
 *  so retuning a theme's ink retunes its default text colour with it. */
export const TEXT_COLORS: Record<
  ThemeKey,
  ReadonlyArray<{ id: TextColorId; hex: string | null }>
> = {
  light: [
    { id: "default", hex: null },
    { id: "soft", hex: "#4a4238" },
    { id: "graphite", hex: "#43525f" },
    { id: "navy", hex: "#1f3a5f" },
    { id: "brown", hex: "#5b3a1e" },
  ],
  sepia: [
    { id: "default", hex: null },
    { id: "deep", hex: "#22190e" },
    { id: "coffee", hex: "#5b3a1e" },
    { id: "olive", hex: "#3d4a2a" },
    { id: "plum", hex: "#4a2a3a" },
  ],
  dark: [
    { id: "default", hex: null },
    { id: "paper", hex: "#ece6da" },
    { id: "silver", hex: "#c9c1b7" },
    { id: "amber", hex: "#eabb70" },
    { id: "sage", hex: "#b8c8a8" },
  ],
  // No "dim": OLED's own ink is already as dim as text gets and still reads,
  // so a readable dim was indistinguishable from it.
  oled: [
    { id: "default", hex: null },
    { id: "sage", hex: "#9fc0a0" },
    { id: "amber", hex: "#d5a357" },
    { id: "coral", hex: "#ff8a75" },
    { id: "moon", hex: "#e2e4e8" },
  ],
};

/** The text colour picked for each theme. Each theme keeps its own, so
 *  switching away and back brings the pick back. */
export type TextColorPicks = Record<ThemeKey, TextColorId>;

export const DEFAULT_TEXT_COLORS: TextColorPicks = {
  light: "default",
  sepia: "default",
  dark: "default",
  oled: "default",
};

/** The book-text colour on a theme: the picked one, or the theme's own ink for
 *  `default` and for an id its family does not offer.
 *
 *  The colours were chosen on the app's own page of each family, and a family
 *  has several. On one where the pick would be hard to read, plain or under a
 *  highlight, it moves toward that page's ink, only as far as it takes. */
export function resolveBookTextColor(
  theme: Theme,
  themeKey: ThemeKey,
  picks: TextColorPicks,
): string {
  const entry = TEXT_COLORS[themeKey].find((c) => c.id === picks[themeKey]);
  if (!entry?.hex) return theme.ink;
  const grounds = [
    theme.paper,
    ...HIGHLIGHT_COLOR_ORDER.map((c) =>
      overlay(hlBg(c, themeKey), theme.paper),
    ),
  ];
  return grounds.reduce((c, on) => readable(c, on, theme.ink), entry.hex);
}

/** A stored or imported `textColor` made safe: a fresh record holding each
 *  theme's pick only if that theme offers it, `default` otherwise. Anything
 *  that is not a plain object is the defaults; unknown keys are dropped. */
export function sanitizeTextColors(v: unknown): TextColorPicks {
  const src =
    v && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  const out = { ...DEFAULT_TEXT_COLORS };
  for (const k of Object.keys(out) as ThemeKey[]) {
    const id = TEXT_COLORS[k].find((c) => c.id === src[k])?.id;
    if (id) out[k] = id;
  }
  return out;
}

/** Every value `Tweaks.fontFamily` can hold.
 *
 *  `serif` / `sans` / `dyslexic` are LEGACY. They predate the font library and
 *  are no longer offered in the picker (see READING_FONTS), but they stay in
 *  the union for two reasons: `FONT_STACKS.sans` is the app-chrome stack used
 *  by ~100 call sites, and `FONT_STACKS.serif` is what the fixed DOCX
 *  paginator sets its pages in. Persisted values are migrated away on load
 *  (see hooks/useTweaks). */
export type FontFamilyKey =
  | "serif"
  | "sans"
  | "dyslexic"
  // ── the reading library ──
  | "readex"
  | "cairo"
  | "tajawal"
  | "almarai"
  | "ibmplex"
  | "alexandria"
  | "vazirmatn"
  | "elmessiri"
  | "notonaskh"
  | "scheherazade"
  | "markazi"
  | "mirza"
  | "lateef"
  | "notokufi"
  | "changa"
  | "lalezar";

/** Typographic style, used to group the picker. One selector drives both
 *  scripts, so grouping by script would be meaningless. */
export type FontGroup = "naskh" | "modern" | "kufi" | "display";

// UI sans is Readex Pro — a variable Latin+Arabic family, so Arabic glyphs
// render in the same family instead of falling through to an OS default.
// Serif reading/display stacks still list Readex Pro after their Latin
// primary so Arabic titles/body text pick it up via per-glyph fallback.
//
// Cairo / Lateef / Tajawal are Arabic reading fonts self-hosted under
// /public/fonts/reading/. Each lists an Amiri/Readex/system sans fallback
// so Latin glyphs interleaved in the text render in a compatible family
// instead of the browser default.
/** The literal Readex-Pro sans stack. Used by BOOK CONTENT — the reader's
 *  "Sans" reading option and the generated cover's author line — so it stays
 *  fixed regardless of the chosen UI/chrome font. `FONT_STACKS.sans`, by
 *  contrast, resolves to the user-selectable chrome font via `--ui-font`. */
export const FONT_READING_SANS =
  '"Readex Pro", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

// The reading-font picker is live again (the UI/chrome font stays Readex Pro
// — that picker is gone). `sans` is the odd one out: it is the CHROME stack,
// resolved through `--ui-font`, and is what every app surface uses via
// `FONT_STACKS.sans`. Book content asking for "Sans" goes through
// FONT_READING_SANS instead, so reading text never rides on the chrome font.
// Every reading stack ends in Readex Pro before the generic family: one
// selector drives BOTH scripts, so a family carrying only Arabic still needs
// somewhere sane for Latin runs to land (and vice versa). The picker's
// two-script preview makes that fallback visible rather than hiding it.
export const FONT_STACKS: Record<FontFamilyKey, string> = {
  serif:
    '"Literata", "Iowan Old Style", "Source Serif Pro", "Readex Pro", Georgia, serif',
  // Chrome/UI sans — resolves to `--ui-font`, which App sets from
  // UI_FONT_STACKS and which defaults to Readex Pro when unset.
  sans: 'var(--ui-font, "Readex Pro", -apple-system, BlinkMacSystemFont, system-ui, sans-serif)',
  dyslexic:
    '"Atkinson Hyperlegible", "Lexend", "Readex Pro", system-ui, sans-serif',

  readex: FONT_READING_SANS,
  cairo: '"Cairo", "Readex Pro", system-ui, sans-serif',
  tajawal: '"Tajawal", "Readex Pro", system-ui, sans-serif',
  almarai: '"Almarai", "Readex Pro", system-ui, sans-serif',
  ibmplex: '"IBM Plex Sans Arabic", "Readex Pro", system-ui, sans-serif',
  alexandria: '"Alexandria", "Readex Pro", system-ui, sans-serif',
  vazirmatn: '"Vazirmatn", "Readex Pro", system-ui, sans-serif',
  elmessiri: '"El Messiri", "Readex Pro", system-ui, sans-serif',
  notonaskh: '"Noto Naskh Arabic", "Readex Pro", serif',
  scheherazade: '"Scheherazade New", "Readex Pro", serif',
  markazi: '"Markazi Text", "Readex Pro", serif',
  mirza: '"Mirza", "Readex Pro", serif',
  lateef: '"Lateef", "Amiri", "Readex Pro", serif',
  notokufi: '"Noto Kufi Arabic", "Readex Pro", sans-serif',
  changa: '"Changa", "Readex Pro", system-ui, sans-serif',
  lalezar: '"Lalezar", "Readex Pro", system-ui, sans-serif',
};

export const FONT_FAMILY_LABELS: Record<FontFamilyKey, string> = {
  serif: "Serif",
  sans: "Sans",
  dyslexic: "Dyslexic",
  readex: "Readex Pro",
  cairo: "Cairo",
  tajawal: "Tajawal",
  almarai: "Almarai",
  ibmplex: "IBM Plex Sans Arabic",
  alexandria: "Alexandria",
  vazirmatn: "Vazirmatn",
  elmessiri: "El Messiri",
  notonaskh: "Noto Naskh Arabic",
  scheherazade: "Scheherazade New",
  markazi: "Markazi Text",
  mirza: "Mirza",
  lateef: "Lateef",
  notokufi: "Noto Kufi Arabic",
  changa: "Changa",
  lalezar: "Lalezar",
};

/** The pickable reading library, in picker order. Excludes the legacy
 *  serif/sans/dyslexic keys, which name faces that were never bundled (they
 *  silently resolved to Readex Pro or a system fallback). */
export const READING_FONTS: ReadonlyArray<{
  key: FontFamilyKey;
  group: FontGroup;
}> = [
  { key: "notonaskh", group: "naskh" },
  { key: "scheherazade", group: "naskh" },
  { key: "markazi", group: "naskh" },
  { key: "mirza", group: "naskh" },
  { key: "lateef", group: "naskh" },

  { key: "readex", group: "modern" },
  { key: "cairo", group: "modern" },
  { key: "tajawal", group: "modern" },
  { key: "almarai", group: "modern" },
  { key: "ibmplex", group: "modern" },
  { key: "alexandria", group: "modern" },
  { key: "vazirmatn", group: "modern" },
  { key: "elmessiri", group: "modern" },

  { key: "notokufi", group: "kufi" },

  { key: "changa", group: "display" },
  { key: "lalezar", group: "display" },
];

export const FONT_GROUP_ORDER: ReadonlyArray<FontGroup> = [
  "naskh",
  "modern",
  "kufi",
  "display",
];

/** Legacy `fontFamily` values → the closest bundled family. `serif` and
 *  `dyslexic` named faces that were never shipped, so they were already
 *  rendering as Readex Pro on Android; `markazi` gives `serif` a real serif
 *  for the first time. */
export const LEGACY_FONT_FAMILY: Record<string, FontFamilyKey | undefined> = {
  sans: "readex",
  dyslexic: "readex",
  serif: "markazi",
  // Thmanyah Serif Display was dropped: it shipped without a license
  // file, so it could not be redistributed. Markazi is the closest
  // bundled face — the same editorial-serif role, carrying both
  // scripts. Keyed by `string`, not `FontFamilyKey`, precisely so a
  // retired key can still name its successor here.
  thmanyah: "markazi",
};

/** Selectable UI (app-chrome) font — distinct from the per-book reading
 *  `FontFamilyKey`. Applied through the `--ui-font` CSS variable that
 *  `FONT_STACKS.sans` falls back through. All families are Latin+Arabic. */
export type UiFontKey =
  | "readex"
  | "alexandria"
  | "almarai"
  | "ibmplex"
  | "vazirmatn";

export const UI_FONT_STACKS: Record<UiFontKey, string> = {
  readex: FONT_READING_SANS,
  alexandria: FONT_READING_SANS,
  almarai: FONT_READING_SANS,
  ibmplex: FONT_READING_SANS,
  vazirmatn: FONT_READING_SANS,
};

export const UI_FONT_LABELS: Record<UiFontKey, string> = {
  readex: "Readex Pro",
  alexandria: "Alexandria",
  almarai: "Almarai",
  ibmplex: "IBM Plex Sans Arabic",
  vazirmatn: "Vazirmatn",
};

/** Per-font `font-size-adjust` so every UI font renders at a consistent
 *  apparent size while the LAYOUT stays identical — font-size-adjust only
 *  scales glyph rendering; fixed px paddings/gaps/margins/heights don't move,
 *  so switching UI font never resizes the UI. Values are calibrated so each
 *  font's apparent Arabic size matches Readex. Applied to the chrome via the
 *  `--ui-font-adjust` variable; book content opts out (font-size-adjust:none). */
export const UI_FONT_ADJUST: Record<UiFontKey, number> = {
  readex: 0.525,
  alexandria: 0.525,
  almarai: 0.525,
  ibmplex: 0.525,
  vazirmatn: 0.525,
};

// Titles are no longer set in a serif — display text is Readex Pro too.
export const FONT_SERIF_DISPLAY = FONT_READING_SANS;

/** The face a CHAPTER'S OPENING TITLE is set in — see ChapterOpener.
 *
 *  Deliberately not `FONT_SERIF_DISPLAY`, which the line above collapsed onto
 *  the reading sans and which ~everything else still resolves through
 *  (`titleFontFor`, the reader's top bar, generated covers). Widening that
 *  alias would re-face all of them at once.
 *
 *  Markazi Text is the bundled editorial serif that carries BOTH scripts, so
 *  an Arabic or Latin chapter name opens in a display face instead of in the
 *  body sans — which is what removed the original reason titles were dropped
 *  onto the sans. It is variable across 400–700 and the opener asks for 400.
 *
 *  This was Thmanyah Serif Display until that family was dropped for shipping
 *  without a license file (see LEGACY_FONT_FAMILY). Markazi is also reachable
 *  as a user-selectable READING font; nothing else resolves through here. */
/** The stack a reading-font key resolves to.
 *
 *  "sans" is the one key that does NOT take `FONT_STACKS.sans` — that is the
 *  app-chrome stack, and book content asking for "Sans" must not ride on the
 *  chrome font (see the note on FONT_READING_SANS). Lives here because three
 *  call sites need the same answer: the body, the chapter opening's title and
 *  the end-of-chapter card's, which are all set in the reader's chosen face
 *  and would drift apart if each resolved it for itself. */
export function readingStack(key: FontFamilyKey): string {
  return key === "sans" ? FONT_READING_SANS : FONT_STACKS[key];
}

export const FONT_CHAPTER_DISPLAY = FONT_STACKS.markazi;

// Match anything in the Arabic Unicode blocks (base, supplement, extended-A,
// presentation forms A & B). Book titles no longer branch on this — see
// `titleFontFor` — but callers that tune fontStyle per script still do.
const ARABIC_RANGE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

export function isArabicTitle(title: string): boolean {
  return ARABIC_RANGE.test(title);
}

/** Book-title display stack. Titles are set in the reading sans in both
 *  scripts — FONT_SERIF_DISPLAY has resolved to FONT_READING_SANS since
 *  display text stopped being a serif, so this takes no title argument and
 *  branches on nothing. A chapter's OPENING title is the exception and goes
 *  through FONT_CHAPTER_DISPLAY instead. `isArabicTitle` stays exported for
 *  callers that still tune fontStyle (italic vs upright). */
export function titleFontFor(_title: string): string {
  return FONT_SERIF_DISPLAY;
}

// BCP-47 language subtags whose script is right-to-left. We only check the
// primary subtag (before the first hyphen), so `ar-EG`, `fa-IR`, etc. all
// resolve correctly.
const RTL_LANGS = new Set(["ar", "he", "fa", "ur", "ps", "sd", "ug", "yi"]);

/** True when the book's language tag indicates an RTL script. Used to
 *  auto-flip column / text direction without making the user toggle it. */
export function isRtlLanguage(language: string | undefined | null): boolean {
  if (!language) return false;
  const primary = language.toLowerCase().split(/[-_]/)[0];
  return RTL_LANGS.has(primary);
}
export const FONT_ARABIC =
  '"Amiri", "Noto Naskh Arabic", "Scheherazade New", serif';

// ── reading surfaces ────────────────────────────────────────────────────────

/** Parse "#rgb"/"#rrggbb" to 8-bit RGB, or null if it isn't a hex colour. */
function parseHexColor(hex: string): [number, number, number] | null {
  let h = hex.trim();
  if (h[0] !== "#") return null;
  h = h.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length !== 6 || /[^0-9a-fA-F]/.test(h)) return null;
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` and `b` mixed, `share` (0..1) of it `a`. Worked out here rather than by
 *  CSS color-mix(), which older Android WebViews don't have. */
export function mixHex(a: string, b: string, share: number): string {
  const x = parseHexColor(a);
  const y = parseHexColor(b);
  if (!x || !y) return a;
  return toHex(
    x.map((c, i) => c * share + y[i] * (1 - share)) as [number, number, number],
  );
}

function luminance(hex: string): number {
  const [r, g, b] = (parseHexColor(hex) ?? [0, 0, 0]).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two hex colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** What a translucent `rgba(...)` looks like laid on `base`. */
function overlay(tint: string, base: string): string {
  const [r, g, b, a = 1] = (tint.match(/[\d.]+/g) ?? []).map(Number);
  return mixHex(toHex([r, g, b]), base, a);
}

/** AA for text, with a little room for rounding. */
const READABLE = 4.6;

/** `color`, moved toward `ink` only as far as it takes to read on `on`. */
export function readable(
  color: string,
  on: string,
  ink: string,
  min = READABLE,
): string {
  let c = color;
  for (let k = 0.1; contrastRatio(c, on) < min && k <= 1; k += 0.1) {
    c = mixHex(color, ink, 1 - k);
  }
  return c;
}

/** Move a colour `amount` (0..1) of the way toward black (negative) or white. */
export function shade(hex: string, amount: number): string {
  const rgb = parseHexColor(hex);
  if (!rgb) return hex;
  const target = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  return toHex(
    rgb.map((c) => c + (target - c) * k) as [number, number, number],
  );
}

/** A hex colour at an arbitrary alpha. Returns it untouched if it is not a
 *  plain hex, so a caller handed a token that is already `rgba(...)` degrades
 *  to the opaque colour rather than to an invalid declaration.
 *
 *  Chiefly for gradient stops. A gradient written to the CSS keyword
 *  `transparent` is interpolated in premultiplied space by some engines and
 *  through transparent BLACK by others, which puts a grey bruise through the
 *  middle of a fade on the pale themes — so the far stop of a fade has to be
 *  the surface's own colour at alpha 0, not `transparent`. */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHexColor(hex);
  if (!rgb) return hex;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/** The theme's ink at an arbitrary alpha.
 *
 *  For hairlines that have to hold contrast over a fill we do not
 *  control — the edge of a highlight swatch, say. `rule` and
 *  `ruleStrong` are too faint for that outside High Contrast; 0.38
 *  clears 3:1 against the palest swatches. Returns the ink untouched if it is not a plain hex. */
export function inkAlpha(theme: Theme, alpha: number): string {
  return withAlpha(theme.ink, alpha);
}

/** The fill of a selected segment sitting in a tinted track — a segmented
 *  control's thumb. It has to read as raised ABOVE the track in every theme:
 *  on the pale ones the lightest surface does that, on the dark ones it is the
 *  track's own tint (`hover`) twice over, since black has further to climb. */
export function raisedSurface(theme: Theme): string {
  if (luminance(theme.bg) >= 0.18) return theme.raised;
  return overlay(theme.hover, overlay(theme.hover, theme.bg));
}

export interface ReadingSurfaces {
  /** The sheet the words sit on. */
  page: string;
  /** What sits behind and around the sheet. */
  surround: string;
}

/** Page and surround for a theme. On the black themes both are black, so a
 *  sheet there needs an edge of its own (FixedPageViewer). */
export function readingSurfaces(theme: Theme): ReadingSurfaces {
  return { page: theme.paper, surround: theme.surround };
}
/* ── Stacking order ────────────────────────────────────────────────────────
 *
 *  Every z-index in the app comes from here. Before this existed the values
 *  were tuned one at a time at the point of use and had drifted to thirty-one
 *  distinct numbers between 0 and 11000 — including pairs like 8999/9000 and
 *  9499/9500, which are not two layers but one layer and the scrim under it,
 *  written as a number nudged by one. The comments had drifted too: the focus
 *  chrome still claimed to sit "above SideSheet's overlay (40)" long after
 *  SideSheet's panel had moved to 1 inside its own stacking context.
 *
 *  The numbers below are arbitrary; only their ORDER carries meaning, and no
 *  call site should read one. Add a rung rather than nudging a neighbour, and
 *  name it for what the thing is, not for how high it sits.
 *
 *  Two bands, and they never mix.
 *
 *  `Z_LOCAL` orders siblings INSIDE one component's own stacking context — a
 *  label over its own button's hover wash, a scrub chip over its own track.
 *  Its values are not comparable with the app band: a component that needs to
 *  out-rank something outside itself belongs in the app band instead.
 *
 *  `Z` is the real ladder — one screen-wide stack, bottom to top, where any
 *  rung can be on screen at the same time as the ones near it. */

export const Z_LOCAL = {
  /** Behind the component's own content — a hover wash under a button label. */
  under: 0,
  /** The default: content sitting on top of that wash. */
  base: 1,
  /** One step up, for a sibling that has to cover `base`. */
  raised: 2,
  /** Top of a component's internal stack. */
  top: 3,
  /** A page overlay inside the fixed-layout viewer's own transform context. */
  page: 5,
} as const;

/** The title at the top of each phone tab — Library, Store, Downloads,
 *  Settings — so moving between them along the bottom bar the heading stays
 *  put. Colour and margins are the caller's. */
export const PHONE_TAB_TITLE = {
  fontFamily: FONT_SERIF_DISPLAY,
  fontWeight: 400,
  fontSize: 28,
  letterSpacing: "-0.02em",
} as const;

/** Bottom padding that lets a page's last row scroll clear of the phone's
 *  floating home bar: `extra` px of the page's own, plus the bar. The bar's
 *  share is a CSS variable the phone shell sets (MobileLibrary) and nothing
 *  else does, so on desktop this is just `extra`. */
export function homeBarInset(extra = 0): string {
  return extra
    ? `calc(${extra}px + var(--home-bar-inset, 0px))`
    : "var(--home-bar-inset, 0px)";
}

export const Z = {
  /** Focus mode's progress rail. Over the page, under the bars, so
   *  a bar sliding back in covers it rather than interleaving with it. */
  focusRail: 90,
  /** Reader bars pinned over the page. */
  readerChrome: 100,
  /** Read aloud's player bar, standing in for the reader's bottom bar. */
  readAloudCapsule: 102,
  /** The phone home shell's bottom bar, floating over its pages. */
  homeBar: 105,
  /** Sidebar, mobile sheet, detail-view header — furniture beside content. */
  panel: 200,
  /** The stream-reader slot, held over the Library through its cross-fade. */
  streamLayer: 300,
  /** Floats over the page but under any overlay: side sheets, the font-select
   *  dropdown, the full-page cover shown while a book loads. */
  floating: 400,
  /** The desktop reader's bars: pinned, or revealed at the page edge in focus
   *  mode. Over a side panel's scrim, so they stay lit and usable. */
  focusBar: 420,
  /** A desktop side panel. Over the reader's bars: they stop beside it, and
   *  where the window is too narrow for that it covers their end. */
  sidePanel: 425,
  /** Transient centred hints, and the app's inline error strip. */
  hint: 430,
  /** The update banner. */
  banner: 440,
  /** Full-screen animated views. */
  fullScreen: 450,
  /** Ordinary dialogs, and the reader's error boundary. */
  dialog: 460,
  /** A dialog raised over another dialog — Settings' reset confirmation. */
  dialogAbove: 470,
  /** Search, taking the whole screen. */
  overlay: 500,
  /** A dialog opened from inside that overlay. */
  overlayDialog: 510,
  /** The reader's text-selection layer. */
  selection: 600,
  /** Modals, over everything above. */
  modal: 700,
  /** Context menus and popovers, which can open from inside a modal. */
  menu: 800,
  /** A dialog raised by one of those menus. */
  menuDialog: 810,
  /** A menu raised by that dialog. */
  menuMenu: 820,
  /** Toasts: above anything the user can dismiss. */
  toast: 900,
  /** Import progress. */
  progress: 910,
  /** The dev-build diagnostics panel. Level with `progress`, as it was. */
  diagnostics: 910,
  /** The dev-build log marker, one step over that panel. */
  logMarker: 920,
  /** The image lightbox. */
  lightbox: 930,
  /** The drag-and-drop target. It has to clear the lightbox — a drag begun
   *  while an image is open still has to read. Nothing else goes above it. */
  drop: 940,
  /** The overlay-scrollbar host, and only it. It sits above every layer above
   *  deliberately, so a scroll area inside a modal still gets its bar.
   *  Mirrored in `global.css` on `#riwaq-scrollbars` — change both or neither. */
  /** The app-wide error boundary's crash screen. Above every layer the app
   *  draws — once the tree has thrown, whatever is still painted underneath
   *  must not obscure the message saying what broke — but still under
   *  `scrollbars`, which stays on top by design. */
  appError: 1000,
  scrollbars: 2147483000,
} as const;

/** A scrim sits one step under the surface it dims, so the two always move
 *  together. This is the relationship the old 8999 and 9499 literals were
 *  spelling out by hand. */
export function scrimUnder(layer: number): number {
  return layer - 1;
}
