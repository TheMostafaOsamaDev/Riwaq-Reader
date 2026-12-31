// Design tokens — themes, highlight palette, font stacks.
// Mirrors the prototype's `reader-core.jsx`, but typed.

/** Minimum hit area for a control whose visual bounds are smaller than a
 *  finger: Apple HIG asks for 44pt, Material for 48dp. Used as a floor via
 *  minWidth/minHeight rather than as a size, so a control may be larger.
 *
 *  Named here rather than in any one component because the controls that
 *  need it — icon-only buttons, menu rows — live in different files and
 *  were each carrying their own `44`. */
export const TOUCH_TARGET_MIN = 44;

export type ThemeKey = "light" | "sepia" | "dark" | "oled";

/** Stored theme preference: the four concrete themes plus "system",
 *  which resolves to light/dark from the OS `prefers-color-scheme`. */
export type ThemePref = ThemeKey | "system";

/** Resolve a stored preference to a concrete theme key. "system" maps to
 *  dark/light from the OS setting; the four concrete keys pass through. */
export function resolveTheme(pref: ThemePref, prefersDark: boolean): ThemeKey {
  if (pref === "system") return prefersDark ? "dark" : "light";
  return pref;
}

export interface Theme {
  bg: string;
  paper: string;
  ink: string;
  muted: string;
  rule: string;
  /** A bolder variant of `rule` for edges that need to register against
   *  shadows or larger surfaces (e.g. the mobile bottom-nav top border).
   *  Same hue family as `rule`, ~1.6× the alpha. */
  ruleStrong: string;
  chrome: string;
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
   *  Measured at the shipped value, blur 32, worst pixel anywhere under a bar
   *  laid over dense body text:
   *
   *      dark  -> muted 4.45   chromeInk 7.29
   *      oled  -> muted 4.74   chromeInk 7.01
   *      sepia -> muted 4.72   chromeInk 6.17
   *      light -> muted 4.78   chromeInk 9.99
   *
   *  `dark` is knowingly 0.05 under AA for the 10px subtitle — the bars were
   *  wanted sheerer than `muted` strictly allows on that one theme, chosen
   *  with that number known. It is the only theme the uniform alpha costs
   *  anything: the other three clear AA, and `chromeInk` (the title and icons,
   *  which is what the eye actually goes to) is nowhere near the line on any
   *  of them. If that trade stops being worth it the fix is 0.56 — measured
   *  above AA on every theme — not a per-theme exception.
   *
   *  Re-measure before going lower: 0.50 is where the evidence stops, not a
   *  value shown to be safe. glass.test.ts pins the band.
   *
   *  Only for surfaces that actually carry `backdrop-filter`. Without the blur
   *  this is just a washed-out `chrome` with the raw text showing through it —
   *  use `chrome` for anything opaque. */
  chromeGlass: string;
  chromeInk: string;
  /** Translucent overlay tint for hover/press on surfaces whose base
   *  background is TRANSPARENT (e.g. list rows). Do NOT use it to replace an
   *  opaque `chrome` fill — the element would lose its fill and wash out
   *  against a backdrop. For chrome-filled controls use `chromeHover`. */
  hover: string;
  /** Opaque hover/press fill for controls whose base background is `chrome`
   *  (pills, chips, chrome buttons). A slightly darker (light themes) or
   *  lighter (dark themes) sibling of `chrome`, so the control keeps a solid
   *  fill and the state change stays legible on any background. */
  chromeHover: string;
  /** Destructive-action colour: delete affordances, error glyphs, the
   *  bulk-delete button's fill. Tuned per theme against that theme's
   *  `bg` — the flat #b75050 this replaced measured 3.66:1 on dark's
   *  #1a1614 and 4.17:1 on sepia's #f4ecd8, both under WCAG AA 4.5:1
   *  for the 13px destructive menu labels where colour is the only
   *  signal beyond the trash glyph.
   *
   *  Every value below clears 4.5:1 against its theme's `bg` AND
   *  against `bg` with `hover` composited over it (list rows arm their
   *  trash icon on hover, so the hovered surface is the one that
   *  matters). A solid destructive fill therefore takes `theme.bg` as
   *  its text colour — the ratio is the token's own bg ratio by
   *  construction, so it can never drift out of AA. Mirrors Material
   *  3's error / on-error pairing, where the dark scheme's error is a
   *  LIGHT red carrying dark text. */
  danger: string;
}

export const THEMES: Record<ThemeKey, Theme> = {
  sepia: {
    bg: "#f4ecd8",
    paper: "#f4ecd8",
    ink: "#3a2f1f",
    // Darkened from #8b7355 to clear WCAG AA (4.5:1) for secondary text on
    // paper/bg/chrome (was ~3.4:1). Same warm hue, lower lightness.
    muted: "#6f5a3d",
    rule: "rgba(58,47,31,0.14)",
    ruleStrong: "rgba(58,47,31,0.22)",
    chrome: "#ebe0c5",
    chromeGlass: "rgba(235,224,197,0.52)",
    chromeInk: "#5a4a2e",
    hover: "rgba(58,47,31,0.06)",
    chromeHover: "#e0d3b2",
    // 5.18:1 on bg, 4.68:1 hovered.
    danger: "#a4433c",
  },
  light: {
    bg: "#faf8f3",
    paper: "#ffffff",
    ink: "#1f1a14",
    // Darkened from #8b7e6a to clear WCAG AA (4.5:1) on paper/bg/chrome.
    muted: "#6e6250",
    rule: "rgba(31,26,20,0.10)",
    ruleStrong: "rgba(31,26,20,0.18)",
    chrome: "#f0ece2",
    chromeGlass: "rgba(240,236,226,0.52)",
    chromeInk: "#3a332a",
    hover: "rgba(31,26,20,0.05)",
    chromeHover: "#e5ded0",
    // 5.74:1 on bg, 5.21:1 hovered.
    danger: "#a4433c",
  },
  dark: {
    bg: "#1a1614",
    paper: "#1a1614",
    ink: "#d8cbb0",
    // Lightened from #887a60 to clear WCAG AA (4.5:1) for secondary text on
    // the dark surfaces (was ~3.9:1). Same warm hue, higher lightness.
    muted: "#9c8e70",
    rule: "rgba(216,203,176,0.14)",
    ruleStrong: "rgba(216,203,176,0.22)",
    chrome: "#24201c",
    chromeGlass: "rgba(36,32,28,0.52)",
    chromeInk: "#c4b89c",
    hover: "rgba(216,203,176,0.06)",
    chromeHover: "#322d27",
    // 5.79:1 on bg, 5.15:1 hovered.
    danger: "#d4796f",
  },
  // On pure black there is no darker shade to set a control into and shadows
  // do not show, so edges and fills carry everything: they are stronger here
  // than on the other dark themes. textColors.test.ts holds the floor.
  oled: {
    bg: "#000000",
    paper: "#000000",
    ink: "#d0c5ab",
    // 6.65:1 on bg, 4.81:1 on chromeHover.
    muted: "#9c9072",
    rule: "rgba(208,197,171,0.22)",
    ruleStrong: "rgba(208,197,171,0.34)",
    chrome: "#161310",
    chromeGlass: "rgba(22,19,16,0.52)",
    chromeInk: "#c2b79d",
    hover: "rgba(208,197,171,0.10)",
    chromeHover: "#2a251e",
    danger: "#e0837a",
  },
};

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
 *  (`readingSurfaces(theme).page`, lifted above `paper` on the near-black
 *  themes) AND against that sheet with each highlight tint laid over it —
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
    { id: "graphite", hex: "#2e3338" },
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
    { id: "moon", hex: "#c8ccd2" },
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

/** The book-text colour for a theme. Anything the theme does not offer —
 *  `default`, or an id that is not in its list — is the theme's own ink. */
export function resolveTextColor(
  themeKey: ThemeKey,
  picks: TextColorPicks,
): string {
  const entry = TEXT_COLORS[themeKey].find((c) => c.id === picks[themeKey]);
  return entry?.hex ?? THEMES[themeKey].ink;
}

/** The book-text colour against a CONCRETE reader theme: the picked hex, or
 *  that theme's own ink for `default`. Differs from `resolveTextColor`, which
 *  falls back to the base `THEMES[themeKey].ink` — wrong once the reader runs
 *  on a named reader theme (e.g. Dracula) whose ink isn't the category base.
 *  Pass the resolved reader `Theme`; `themeKey` still selects the per-category
 *  picks list. */
export function resolveBookTextColor(
  theme: Theme,
  themeKey: ThemeKey,
  picks: TextColorPicks,
): string {
  const entry = TEXT_COLORS[themeKey].find((c) => c.id === picks[themeKey]);
  return entry?.hex ?? theme.ink;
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

export const ACCENT = "#c96442"; // warm copper amber, matches design
/** The accent as a fill under white text: a step darker, for 4.7:1. */
export const ACCENT_FILL = "#b9552f";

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
 *  `ruleStrong` are fixed at 0.10-0.22, which measures under 3:1
 *  against the palest swatches on the pale themes; 0.38 clears it on
 *  all four. Returns the ink untouched if it is not a plain hex. */
export function inkAlpha(theme: Theme, alpha: number): string {
  return withAlpha(theme.ink, alpha);
}

/** The fill of a selected segment sitting in a tinted track — a segmented
 *  control's thumb. It has to read as raised ABOVE the track in every theme.
 *  On the pale themes the page colour does that (the track is the page under
 *  a dark tint). On the dark ones the page colour is darker than its own
 *  track and reads as pressed in, so it is lifted a step toward white. */
export function raisedSurface(theme: Theme): string {
  const rgb = parseHexColor(theme.bg);
  if (!rgb) return theme.bg;
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  if (mean >= 128) return theme.bg;
  return shade(theme.bg, mean < 24 ? 0.16 : 0.1);
}

/** How far the surround sits from the page. Small on purpose — enough to read
 *  as a sheet, not so much that it becomes a frame competing with the text. */
const SURFACE_STEP = 0.06;

export interface ReadingSurfaces {
  /** The sheet the words sit on. */
  page: string;
  /** What sits behind and around the sheet. */
  surround: string;
}

/** Page and surround for a theme.
 *
 *  Three of the four themes set `paper` equal to `bg`, so a page rendered at
 *  the theme's paper colour is indistinguishable from what's behind it — with
 *  no border and no gutter at fit-width, the sheet simply disappears. These
 *  derive a tonal step instead of relying on the tokens differing.
 *
 *  The page is always the more elevated of the two. Normally that means
 *  recessing the surround; on a pure-black theme there is nothing below black
 *  to recess to, so the page is lifted instead. */

export function readingSurfaces(theme: Theme): ReadingSurfaces {
  const rgb = parseHexColor(theme.paper);
  const nearBlack = !rgb || (rgb[0] + rgb[1] + rgb[2]) / 3 < 24;
  return nearBlack
    ? { page: shade(theme.paper, SURFACE_STEP), surround: theme.paper }
    : { page: theme.paper, surround: shade(theme.paper, -SURFACE_STEP) };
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
  /** Focus mode's floating bars, revealed at the page edge. */
  focusBar: 420,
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
