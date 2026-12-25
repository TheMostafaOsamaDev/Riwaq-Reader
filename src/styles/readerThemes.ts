// Reader themes — the per-book reading palette, separate from the app's
// global appearance (styles/tokens.ts `THEMES`, driven by `Tweaks.theme`).
//
// WHY A SECOND CATALOGUE, NOT A SECOND SYSTEM. The app's four appearances
// (light/sepia/dark/oled) still paint the chrome: navigation, sidebar,
// settings, menus, dialogs, library and cards. Those live in `THEMES` and are
// unchanged. What's new is that the READER no longer borrows that global
// theme — each open book carries its own `ReaderThemeSelection`, resolved here
// to the very same `Theme` shape the reader already consumes. So the reader's
// chrome, highlights, surfaces and text-colour machinery keep working verbatim
// (see isDarkTheme/hlBg/readingSurfaces/resolveTextColor): a reader theme's
// `category` IS a `ThemeKey`, handed to all of that as before, while its
// concrete palette comes from here instead of from `THEMES[themeKey]`.
//
// Each theme therefore produces a full `Theme` (every field the chrome needs)
// plus two reader-only extras — `link` and `selection` — which the app chrome
// never had a use for. The bulk of each palette is DERIVED from a handful of
// core colours by `buildReaderTheme`, so a new theme is ~9 values, not ~14.

import {
  type Theme,
  type ThemeKey,
  isDarkTheme,
  shade,
  THEMES,
  withAlpha,
} from "./tokens";

/** A reader theme is grouped under one of the four appearance families. The
 *  category is a `ThemeKey` on purpose: it feeds the reader's existing
 *  dark/light branching (isDarkTheme), highlight tinting (hlBg) and
 *  book-text-colour lists (TEXT_COLORS) with no change at those sites. */
export type ReaderCategory = ThemeKey;

/** Stable, PERSISTED id of a concrete reader theme (per book, in BookState).
 *  Ids may be retuned but never renamed or removed once shipped. */
export type ReaderThemeId = string;

/** What a book stores: which category, and which theme within it. The two are
 *  kept in step by construction — `sanitizeReaderTheme` repairs any drift. */
export interface ReaderThemeSelection {
  category: ReaderCategory;
  theme: ReaderThemeId;
}

/** A resolved reader theme: a full `Theme` (so every reader surface themes as
 *  before) plus the two reader-only colours. */
export interface ReaderTheme extends Theme {
  /** Colour for links inside book content. */
  link: string;
  /** Text-selection wash over book content. */
  selection: string;
}

/** The nine core colours an author supplies for one theme; everything else is
 *  derived. `selection`/`link` are the reader-only extras. */
interface ReaderThemeCore {
  name: ReaderThemeId;
  /** Human label (English). Arabic comes from i18n, keyed by id. */
  label: string;
  bg: string;
  paper: string;
  ink: string;
  muted: string;
  link: string;
  selection: string;
  chrome: string;
  chromeInk: string;
}

/** Fill a full `ReaderTheme` from the core colours, deriving the fields the
 *  chrome needs (rule, ruleStrong, chromeGlass, hover, chromeHover, danger)
 *  the same way the hand-tuned `THEMES` entries relate them — so a reader
 *  theme is consistent with the app themes without repeating the arithmetic. */
function buildReaderTheme(
  c: ReaderThemeCore,
  category: ReaderCategory,
): {
  id: ReaderThemeId;
  label: string;
  theme: ReaderTheme;
} {
  const dark = isDarkTheme(category);
  // Black needs stronger edges and fills: see THEMES.oled.
  const oled = category === "oled";
  const theme: ReaderTheme = {
    bg: c.bg,
    paper: c.paper,
    ink: c.ink,
    muted: c.muted,
    // Rule/ruleStrong are the theme ink at the alphas the app themes use.
    rule: withAlpha(c.ink, oled ? 0.2 : dark ? 0.14 : 0.1),
    ruleStrong: withAlpha(c.ink, oled ? 0.32 : dark ? 0.22 : 0.18),
    chrome: c.chrome,
    // Sheer chrome for blurred reader bars (see reader/chrome/glass.ts). The
    // app themes bake 0.52 into their chromeGlass; mirror that here.
    chromeGlass: withAlpha(c.chrome, 0.52),
    chromeInk: c.chromeInk,
    hover: withAlpha(c.ink, oled ? 0.1 : dark ? 0.06 : 0.05),
    // A sibling of chrome one step lighter (dark) / darker (light), so a
    // chrome-filled control keeps a solid fill on press.
    chromeHover: shade(c.chrome, dark ? 0.1 : -0.06),
    // Light-carrying red on dark surfaces, dark red on light — matches the
    // app themes' per-mode danger so destructive affordances stay in AA.
    danger: oled ? THEMES.oled.danger : dark ? "#d4796f" : "#a4433c",
    link: c.link,
    selection: c.selection,
  };
  return { id: c.name, label: c.label, theme };
}

interface ReaderCategoryDef {
  /** English label for the category tab. Arabic from i18n. */
  label: string;
  /** The id a book lands on when this category is first selected. */
  default: ReaderThemeId;
  order: ReaderThemeId[];
  themes: Record<ReaderThemeId, { label: string; theme: ReaderTheme }>;
}

function category(
  label: string,
  defaultId: ReaderThemeId,
  cores: ReaderThemeCore[],
  key: ReaderCategory,
): ReaderCategoryDef {
  const themes: Record<string, { label: string; theme: ReaderTheme }> = {};
  for (const core of cores) {
    const built = buildReaderTheme(core, key);
    themes[built.id] = { label: built.label, theme: built.theme };
  }
  return { label, default: defaultId, order: cores.map((c) => c.name), themes };
}

// ── the catalogue ───────────────────────────────────────────────────────────

export const READER_THEMES: Record<ReaderCategory, ReaderCategoryDef> = {
  dark: category(
    "Dark",
    "midnight",
    [
      {
        name: "midnight",
        label: "Midnight",
        bg: "#12151c",
        paper: "#161a23",
        ink: "#d7dae3",
        muted: "#8a92a3",
        link: "#7aa2f7",
        selection: "rgba(122,162,247,0.26)",
        chrome: "#1b2029",
        chromeInk: "#c3c9d6",
      },
      {
        name: "dracula",
        label: "Dracula",
        bg: "#282a36",
        paper: "#282a36",
        ink: "#f8f8f2",
        muted: "#9ea3bd",
        link: "#bd93f9",
        selection: "rgba(189,147,249,0.30)",
        chrome: "#21222c",
        chromeInk: "#e6e6ef",
      },
      {
        name: "nord",
        label: "Nord Dark",
        bg: "#2e3440",
        paper: "#2e3440",
        ink: "#e5e9f0",
        muted: "#9aa4b8",
        link: "#88c0d0",
        selection: "rgba(136,192,208,0.28)",
        chrome: "#272c36",
        chromeInk: "#d8dee9",
      },
      {
        name: "mocha",
        label: "Catppuccin Mocha",
        bg: "#1e1e2e",
        paper: "#1e1e2e",
        ink: "#cdd6f4",
        muted: "#9399b2",
        link: "#89b4fa",
        selection: "rgba(137,180,250,0.28)",
        chrome: "#181825",
        chromeInk: "#bac2de",
      },
      {
        name: "gruvbox",
        label: "Gruvbox Dark",
        bg: "#282828",
        paper: "#282828",
        ink: "#ebdbb2",
        muted: "#a89984",
        link: "#83a598",
        selection: "rgba(131,165,152,0.30)",
        chrome: "#1d2021",
        chromeInk: "#d5c4a1",
      },
    ],
    "dark",
  ),
  oled: category(
    "OLED",
    "pureblack",
    [
      {
        name: "pureblack",
        label: "Pure Black",
        bg: "#000000",
        paper: "#000000",
        ink: "#d8d2c4",
        muted: "#8a8372",
        link: "#7aa2f7",
        selection: "rgba(122,162,247,0.30)",
        chrome: "#151515",
        chromeInk: "#c4bfb2",
      },
      {
        name: "purpleglow",
        label: "Purple Glow",
        bg: "#000000",
        paper: "#060009",
        ink: "#e6d6f5",
        muted: "#9a86b0",
        link: "#c792ea",
        selection: "rgba(199,146,234,0.30)",
        chrome: "#190c21",
        chromeInk: "#d6c4ea",
      },
      {
        name: "blueoled",
        label: "Blue OLED",
        bg: "#000000",
        paper: "#00040a",
        ink: "#cfe0f5",
        muted: "#7f93ab",
        link: "#64b5f6",
        selection: "rgba(100,181,246,0.30)",
        chrome: "#0b1421",
        chromeInk: "#bcd2ec",
      },
      {
        name: "greenoled",
        label: "Green OLED",
        bg: "#000000",
        paper: "#000603",
        ink: "#cfe9d4",
        muted: "#7fa589",
        link: "#81c784",
        selection: "rgba(129,199,132,0.30)",
        chrome: "#0a180e",
        chromeInk: "#bcdcc2",
      },
    ],
    "oled",
  ),
  light: category(
    "Light",
    "classicwhite",
    [
      {
        name: "classicwhite",
        label: "Classic White",
        bg: "#ffffff",
        paper: "#ffffff",
        ink: "#1f2328",
        muted: "#5a6472",
        link: "#0a66c2",
        selection: "rgba(10,102,194,0.14)",
        chrome: "#f4f5f7",
        chromeInk: "#2b3138",
      },
      {
        name: "snow",
        label: "Snow",
        bg: "#f7f9fc",
        paper: "#ffffff",
        ink: "#222831",
        muted: "#5c6675",
        link: "#2563eb",
        selection: "rgba(37,99,235,0.12)",
        chrome: "#eef2f7",
        chromeInk: "#2b323c",
      },
      {
        name: "softgray",
        label: "Soft Gray",
        bg: "#eceff1",
        paper: "#f7f8f9",
        ink: "#263238",
        muted: "#546069",
        link: "#00695c",
        selection: "rgba(0,105,92,0.12)",
        chrome: "#e2e6e9",
        chromeInk: "#303a40",
      },
      {
        name: "minimal",
        label: "Minimal",
        bg: "#fafafa",
        paper: "#fdfdfd",
        ink: "#2b2b2b",
        muted: "#6b6b6b",
        link: "#1a56c4",
        selection: "rgba(0,0,0,0.10)",
        chrome: "#f0f0f0",
        chromeInk: "#333333",
      },
    ],
    "light",
  ),
  sepia: category(
    "Sepia",
    "classicsepia",
    [
      {
        name: "classicsepia",
        label: "Classic Sepia",
        bg: "#f4ecd8",
        paper: "#f4ecd8",
        ink: "#3a2f1f",
        muted: "#6f5a3d",
        link: "#8a5a2b",
        selection: "rgba(138,90,43,0.16)",
        chrome: "#ebe0c5",
        chromeInk: "#5a4a2e",
      },
      {
        name: "vintage",
        label: "Vintage Paper",
        bg: "#efe3c8",
        paper: "#f1e7cf",
        ink: "#41351f",
        muted: "#6e5c3a",
        link: "#9c5a24",
        selection: "rgba(156,90,36,0.16)",
        chrome: "#e6d8b8",
        chromeInk: "#5c4a28",
      },
      {
        name: "antique",
        label: "Antique",
        bg: "#e8d9b5",
        paper: "#ece0c2",
        ink: "#3c3016",
        muted: "#6a5631",
        link: "#8a4f1f",
        selection: "rgba(138,79,31,0.16)",
        chrome: "#ddcba0",
        chromeInk: "#574525",
      },
      {
        name: "cream",
        label: "Cream",
        bg: "#faf3e0",
        paper: "#fdf8ea",
        ink: "#40382a",
        muted: "#726648",
        link: "#a06a2c",
        selection: "rgba(160,106,44,0.14)",
        chrome: "#f2e9d2",
        chromeInk: "#574d39",
      },
    ],
    "sepia",
  ),
};

/** Category tabs in display order (matches the reader picker). */
export const READER_CATEGORY_ORDER: readonly ReaderCategory[] = [
  "dark",
  "oled",
  "light",
  "sepia",
];

/** The theme a category opens on. */
export function categoryDefault(cat: ReaderCategory): ReaderThemeSelection {
  return { category: cat, theme: READER_THEMES[cat].default };
}

/** Does `cat` offer a theme with this id? */
function categoryHas(cat: ReaderCategory, id: ReaderThemeId): boolean {
  return id in READER_THEMES[cat].themes;
}

/** Resolve a selection to its concrete `ReaderTheme`. A selection that has
 *  drifted (unknown category or theme) falls back to the category default,
 *  then to the global dark default — never throws, so a hand-edited or
 *  newer-build state can't leave the reader unstyled. */
export function resolveReaderTheme(sel: ReaderThemeSelection): {
  theme: ReaderTheme;
  themeKey: ThemeKey;
} {
  const cat: ReaderCategory =
    sel.category in READER_THEMES ? sel.category : "dark";
  const def = READER_THEMES[cat];
  const entry = def.themes[sel.theme] ?? def.themes[def.default];
  return { theme: entry.theme, themeKey: cat };
}

/** Apply a category switch: ALWAYS reset to that category's default theme.
 *  Switching category is the one move that discards the within-category pick
 *  (per the product spec). Selecting a theme inside a category is just
 *  `{ category, theme }` and does not come through here. */
export function switchReaderCategory(
  _prev: ReaderThemeSelection,
  cat: ReaderCategory,
): ReaderThemeSelection {
  return categoryDefault(cat);
}

/** A stored/imported selection made safe. Anything that isn't a known
 *  category → the given fallback's category (or dark). A known category with
 *  an unknown theme → that category's default theme. */
export function sanitizeReaderTheme(
  v: unknown,
  fallback?: ReaderThemeSelection,
): ReaderThemeSelection {
  const base = fallback ?? categoryDefault("dark");
  if (!v || typeof v !== "object") return base;
  const o = v as Record<string, unknown>;
  const cat: ReaderCategory =
    typeof o.category === "string" && o.category in READER_THEMES
      ? (o.category as ReaderCategory)
      : base.category;
  const id =
    typeof o.theme === "string" && categoryHas(cat, o.theme)
      ? o.theme
      : READER_THEMES[cat].default;
  return { category: cat, theme: id };
}

/** The reader theme a freshly opened book should get when it has none stored.
 *  Seeded from the app appearance so today's behaviour carries over: a reader
 *  whose app theme is Sepia opens new books on Classic Sepia, Dark → Midnight,
 *  and so on — then it becomes the book's own, independent of the app. */
export function defaultReaderThemeFor(
  appThemeKey: ThemeKey,
): ReaderThemeSelection {
  return categoryDefault(appThemeKey);
}
