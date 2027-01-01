// Reader themes — the per-book reading palette, separate from the app's
// global appearance (styles/tokens.ts `THEMES`, driven by `Tweaks.theme`).
//
// The app's appearances paint the chrome: navigation, sidebar, settings,
// menus, dialogs, library and cards. The READER doesn't borrow that theme:
// each open book carries its own `ReaderThemeSelection`, resolved here to the
// very same `Theme` shape. A reader theme's `category` IS a `ThemeKey` (the
// family), handed to everything that branches on one, while its colours come
// from READER_PALETTES (styles/palettes.ts).

import { READER_PALETTES } from "./palettes";
import {
  type AppThemeKey,
  buildTheme,
  type Theme,
  type ThemeKey,
  themeFamily,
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

interface ReaderCategoryDef {
  /** The id a book lands on when this category is first selected. */
  default: ReaderThemeId;
  /** Every id, in the picker's order. Names are in i18n, keyed by id. */
  order: ReaderThemeId[];
  themes: Record<ReaderThemeId, Theme>;
}

function category<C extends ReaderCategory>(
  key: C,
  defaultId: keyof (typeof READER_PALETTES)[C] & string,
): ReaderCategoryDef {
  const palettes = Object.entries(READER_PALETTES[key]);
  return {
    default: defaultId,
    order: palettes.map(([id]) => id),
    themes: Object.fromEntries(palettes.map(([id, p]) => [id, buildTheme(p)])),
  };
}

export const READER_THEMES: Record<ReaderCategory, ReaderCategoryDef> = {
  dark: category("dark", "midnight"),
  oled: category("oled", "pureblack"),
  light: category("light", "classicwhite"),
  sepia: category("sepia", "classicsepia"),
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

/** Resolve a selection to its concrete theme. A selection that has
 *  drifted (unknown category or theme) falls back to the category default,
 *  then to the global dark default — never throws, so a hand-edited or
 *  newer-build state can't leave the reader unstyled. */
export function resolveReaderTheme(sel: ReaderThemeSelection): {
  theme: Theme;
  themeKey: ThemeKey;
} {
  const cat: ReaderCategory =
    sel.category in READER_THEMES ? sel.category : "dark";
  const def = READER_THEMES[cat];
  return {
    theme: def.themes[sel.theme] ?? def.themes[def.default],
    themeKey: cat,
  };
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
 *  Seeded from the app appearance: a reader whose app theme is Sepia opens new
 *  books on Classic Sepia, Dark on Midnight, High Contrast on High Contrast —
 *  then it becomes the book's own, independent of the app. */
export function defaultReaderThemeFor(
  appThemeKey: AppThemeKey,
): ReaderThemeSelection {
  if (appThemeKey === "contrast")
    return { category: "light", theme: "contrast" };
  return categoryDefault(themeFamily(appThemeKey));
}
