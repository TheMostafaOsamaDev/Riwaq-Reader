import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ar } from "../i18n/ar";
import { en } from "../i18n/en";
import { READER_CATEGORY_ORDER, READER_THEMES } from "./readerThemes";
import {
  contrastRatio,
  onCard,
  onPanel,
  raisedSurface,
  THEMES,
  type Theme,
  themeScope,
} from "./tokens";

/**
 * The pairs of colours the app draws one on the other, measured in every
 * theme. A new theme, or a new colour, that can't be read fails here instead
 * of on somebody's phone.
 *
 * 4.5 is WCAG AA for text; 3 is its floor for what isn't text but has to be
 * found: a field's edge, a focus ring, an icon. Main text is held to 7, and so
 * is every text in High Contrast.
 */
const PAIRS: [what: string, fg: keyof Theme, on: string[], min: number][] = [
  ["main text on the page", "ink", ["bg", "paper"], 7],
  ["main text", "ink", ["chrome", "raised", "field"], 4.5],
  ["text on panels", "chromeInk", ["chrome", "bg"], 4.5],
  ["quiet text", "muted", ["bg", "paper", "chrome", "raised", "field"], 4.5],
  [
    "quiet text on a hovered row",
    "muted",
    ["bg+hover", "chrome+hover", "raised+hover", "chromeHover"],
    4.5,
  ],
  [
    "a picked row",
    "ink",
    ["bg+accentSoft", "chrome+accentSoft", "raised+accentSoft", "chromeHover"],
    4.5,
  ],
  ["placeholder", "placeholder", ["field"], 4.5],
  ["field edge", "control", ["bg", "chrome", "raised", "field"], 3],
  ["focus ring", "focus", ["bg", "chrome", "raised", "field"], 3],
  ["accent mark", "accent", ["bg", "chrome", "raised"], 3],
  ["accent text", "accentText", ["bg", "chrome", "raised"], 4.5],
  [
    "accent text on the current row",
    "accentText",
    ["bg+hover", "chrome+hover", "raised+hover", "chromeHover"],
    4.5,
  ],
  ["on accent", "onAccent", ["accent"], 4.5],
  ["success", "success", ["bg", "chrome", "raised", "raised+hover"], 4.5],
  ["warning", "warning", ["bg", "chrome", "raised", "raised+warningSoft"], 4.5],
  ["danger", "danger", ["bg", "chrome", "raised", "raised+dangerSoft"], 4.5],
  ["info", "info", ["bg", "chrome", "raised", "raised+hover"], 4.5],
  ["link", "link", ["paper"], 4.5],
  ["selected text", "ink", ["paper+selection"], 4.5],
  // A solid ink button, and its label in whatever it lies on.
  ["ink button", "bg", ["ink"], 4.5],
  ["danger button", "bg", ["danger"], 4.5],
];

const channels = (color: string): number[] =>
  color[0] === "#"
    ? [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
    : (color.match(/[\d.]+/g) ?? []).map(Number);

/** `tint`, which may be see-through, laid on `base`. */
function over(tint: string, base: string): string {
  const b = channels(base);
  const [r, g, bl, a = 1] = channels(tint);
  return `#${[r, g, bl]
    .map((c, i) =>
      Math.round(c * a + b[i] * (1 - a))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const ALL: [string, Theme][] = [
  ...Object.entries(THEMES),
  ...READER_CATEGORY_ORDER.flatMap((cat) =>
    Object.entries(READER_THEMES[cat].themes).map(
      ([id, t]): [string, Theme] => [`book ${cat}/${id}`, t],
    ),
  ),
];

describe.each(ALL)("%s", (themeName, theme) => {
  it.each([
    ["on the page", theme],
    ["on a panel or a sheet", onPanel(theme)],
    ["in a dialog or a card", onCard(theme)],
  ])("%s, everything can be read", (_where, t) => {
    const bad: string[] = [];
    const strict =
      themeName === "contrast" || themeName === "book light/contrast";
    for (const [what, fg, grounds, floor] of PAIRS) {
      const min = strict && floor === 4.5 ? 7 : floor;
      for (const g of grounds) {
        const [base, tint] = g.split("+") as (keyof Theme)[];
        const on = tint ? over(t[tint], t[base]) : t[base];
        const got = contrastRatio(over(t[fg], on), on);
        if (got < min) bad.push(`${what}: ${fg} on ${g} ${got.toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("the picked tab of a switch stands out from its track", () => {
    for (const t of [theme, onPanel(theme), onCard(theme)]) {
      const track = over(t.hover, t.bg);
      expect(contrastRatio(raisedSurface(t), track)).toBeGreaterThan(1.1);
      expect(contrastRatio(t.ink, raisedSurface(t))).toBeGreaterThan(4.5);
    }
  });

  it("tells the browser which kind of theme it is", () => {
    const pale = contrastRatio(theme.bg, "#000000") > 10;
    expect(themeScope(theme).colorScheme).toBe(pale ? "light" : "dark");
  });
});

describe("a surface", () => {
  it("is the same object every time, and safe to ask for twice", () => {
    const t = THEMES.sepia;
    expect(onPanel(t)).toBe(onPanel(t));
    expect(onPanel(onPanel(t))).toBe(onPanel(t));
    expect(onCard(onPanel(t))).toBe(onCard(t));
  });
});

describe("Android's launch screen", () => {
  const read = (p: string) =>
    readFileSync(
      fileURLToPath(
        new URL(
          `../../src-tauri/gen/android/app/src/main/${p}`,
          import.meta.url,
        ),
      ),
      "utf8",
    );

  // MainActivity.kt picks a style by the app's background, and the style in
  // themes.xml has to be that same colour.
  const kt = read("java/com/riwaq/reader/MainActivity.kt").toLowerCase();
  const xml = read("res/values-v31/themes.xml").toLowerCase();
  const styleColor = (style: string) =>
    xml.match(
      new RegExp(
        `name="theme\\.riwaq\\.splash\\.${style}"[^>]*>\\s*<item name="android:windowsplashscreenbackground">(#[0-9a-f]{6})<`,
      ),
    )?.[1];

  it.each(Object.entries(THEMES))("%s opens on its own colour", (key, t) => {
    expect(styleColor(key)).toBe(t.bg);
    // Sepia is what it falls back to.
    if (key !== "sepia") expect(kt).toContain(`0x${t.bg.slice(1)} ->`);
  });

  it("a fresh install opens on sepia, or dark", () => {
    expect(read("res/values/colors.xml").toLowerCase()).toContain(
      `"riwaq_launch_bg">${THEMES.sepia.bg}<`,
    );
    // With the phone in dark mode, on the dark one.
    expect(read("res/values-night/colors.xml").toLowerCase()).toContain(
      `"riwaq_launch_bg">${THEMES.dark.bg}<`,
    );
  });
});

describe("theme names", () => {
  it("every theme has one in English and Arabic", () => {
    const keys = [
      ...Object.keys(THEMES).map((k) => `settings.theme.${k}`),
      ...READER_CATEGORY_ORDER.flatMap((cat) =>
        Object.keys(READER_THEMES[cat].themes).map((id) => `readerTheme.${id}`),
      ),
    ];
    for (const table of [en, ar] as Record<string, string>[])
      expect(keys.filter((k) => !table[k])).toEqual([]);
  });
});
