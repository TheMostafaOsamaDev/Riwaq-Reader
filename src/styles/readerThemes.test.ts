import { describe, it, expect } from "vitest";
import {
  categoryDefault,
  defaultReaderThemeFor,
  READER_CATEGORY_ORDER,
  READER_THEMES,
  resolveReaderTheme,
  sanitizeReaderTheme,
  switchReaderCategory,
} from "./readerThemes";
import type { Theme, ThemeKey } from "./tokens";

const THEME_FIELDS: (keyof Theme)[] = [
  "bg",
  "paper",
  "ink",
  "muted",
  "rule",
  "ruleStrong",
  "chrome",
  "chromeGlass",
  "chromeInk",
  "hover",
  "chromeHover",
  "danger",
];

describe("reader theme catalogue", () => {
  it("every theme carries a full Theme palette plus link + selection", () => {
    for (const cat of READER_CATEGORY_ORDER) {
      const def = READER_THEMES[cat];
      for (const id of def.order) {
        const { theme } = def.themes[id];
        for (const f of THEME_FIELDS) {
          expect(typeof theme[f], `${cat}/${id}.${f}`).toBe("string");
          expect((theme[f] as string).length).toBeGreaterThan(0);
        }
        expect(typeof theme.link).toBe("string");
        expect(typeof theme.selection).toBe("string");
      }
    }
  });

  it("each category's default id exists in that category", () => {
    for (const cat of READER_CATEGORY_ORDER) {
      expect(READER_THEMES[cat].order).toContain(READER_THEMES[cat].default);
    }
  });

  it("order and themes keys agree (no stray or missing entries)", () => {
    for (const cat of READER_CATEGORY_ORDER) {
      const def = READER_THEMES[cat];
      expect([...def.order].sort()).toEqual(Object.keys(def.themes).sort());
    }
  });
});

describe("resolveReaderTheme", () => {
  it("resolves a concrete selection to its theme, with themeKey = category", () => {
    const { theme, themeKey } = resolveReaderTheme({
      category: "dark",
      theme: "dracula",
    });
    expect(themeKey).toBe<ThemeKey>("dark");
    expect(theme.paper).toBe(READER_THEMES.dark.themes.dracula.theme.paper);
  });

  it("falls back to the category default for an unknown theme id", () => {
    const { theme } = resolveReaderTheme({ category: "sepia", theme: "nope" });
    const def = READER_THEMES.sepia;
    expect(theme.paper).toBe(def.themes[def.default].theme.paper);
  });

  it("falls back to dark for an unknown category, never throwing", () => {
    const { themeKey } = resolveReaderTheme({
      category: "mauve" as ThemeKey,
      theme: "x",
    });
    expect(themeKey).toBe<ThemeKey>("dark");
  });
});

describe("switchReaderCategory", () => {
  it("ALWAYS resets to the new category's default, discarding the prior pick", () => {
    const prev = { category: "dark" as ThemeKey, theme: "dracula" };
    const next = switchReaderCategory(prev, "sepia");
    expect(next).toEqual(categoryDefault("sepia"));
    expect(next.theme).toBe(READER_THEMES.sepia.default);
  });

  it("switching back to a category returns its default, not the old pick", () => {
    // dark → dracula, dark → sepia, sepia → dark should land on dark's
    // default (midnight), not dracula.
    let sel = { category: "dark" as ThemeKey, theme: "dracula" };
    sel = switchReaderCategory(sel, "sepia");
    sel = switchReaderCategory(sel, "dark");
    expect(sel.theme).toBe(READER_THEMES.dark.default);
    expect(sel.theme).not.toBe("dracula");
  });
});

describe("sanitizeReaderTheme", () => {
  it("passes a valid selection through unchanged", () => {
    const sel = { category: "oled" as ThemeKey, theme: "blueoled" };
    expect(sanitizeReaderTheme(sel)).toEqual(sel);
  });

  it("repairs an unknown theme to the category default", () => {
    expect(sanitizeReaderTheme({ category: "light", theme: "zzz" })).toEqual(
      categoryDefault("light"),
    );
  });

  it("repairs an unknown category to the fallback's category", () => {
    const out = sanitizeReaderTheme(
      { category: "bogus", theme: "x" },
      { category: "sepia", theme: "cream" },
    );
    expect(out.category).toBe<ThemeKey>("sepia");
  });

  it("non-objects become the fallback (or dark default)", () => {
    expect(sanitizeReaderTheme(null)).toEqual(categoryDefault("dark"));
    expect(sanitizeReaderTheme("sepia")).toEqual(categoryDefault("dark"));
    expect(sanitizeReaderTheme(42, categoryDefault("light"))).toEqual(
      categoryDefault("light"),
    );
  });
});

describe("defaultReaderThemeFor", () => {
  it("seeds a new book from the app appearance category", () => {
    const keys: ThemeKey[] = ["light", "dark", "oled", "sepia"];
    for (const k of keys) {
      expect(defaultReaderThemeFor(k)).toEqual(categoryDefault(k));
    }
  });
});
