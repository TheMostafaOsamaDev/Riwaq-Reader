import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { READER_CATEGORY_ORDER, READER_THEMES } from "./readerThemes";
import {
  contrastRatio,
  onCard,
  onPanel,
  THEMES,
  type Theme,
  themeScope,
} from "./tokens";

/**
 * Every pair of colours the app draws one on the other, measured in every
 * theme. A new theme, or a new colour, that can't be read fails here instead
 * of on somebody's phone.
 *
 * 4.5 is WCAG AA for text; 3 is its floor for what isn't text but has to be
 * found: a field's edge, a focus ring, an icon. Main text is held to 7.
 */
const PAIRS: [what: string, fg: keyof Theme, on: string[], min: number][] = [
  ["main text on the page", "ink", ["bg", "paper"], 7],
  ["main text", "ink", ["chrome", "raised", "field"], 4.5],
  ["text on panels", "chromeInk", ["chrome", "bg"], 4.5],
  ["quiet text", "muted", ["bg", "paper", "chrome", "raised", "field"], 4.5],
  [
    "quiet text on a hovered row",
    "muted",
    ["bg+hover", "chrome+hover", "raised+hover"],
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
    ["bg+hover", "chrome+hover", "raised+hover"],
    4.5,
  ],
  ["on accent", "onAccent", ["accent", "accentHover", "accentPressed"], 4.5],
  ["success", "success", ["bg", "chrome", "raised", "raised+successSoft"], 4.5],
  ["warning", "warning", ["bg", "chrome", "raised", "raised+warningSoft"], 4.5],
  ["danger", "danger", ["bg", "chrome", "raised", "raised+dangerSoft"], 4.5],
  ["info", "info", ["bg", "chrome", "raised", "raised+infoSoft"], 4.5],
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

describe.each(ALL)("%s", (_name, theme) => {
  it.each([
    ["on the page", theme],
    ["on a panel or a sheet", onPanel(theme)],
    ["in a dialog or a card", onCard(theme)],
  ])("%s, everything can be read", (_where, t) => {
    const bad: string[] = [];
    for (const [what, fg, grounds, min] of PAIRS) {
      for (const g of grounds) {
        const [base, tint] = g.split("+") as (keyof Theme)[];
        const on = tint ? over(t[tint], t[base]) : t[base];
        const got = contrastRatio(over(t[fg], on), on);
        if (got < min) bad.push(`${what}: ${fg} on ${g} ${got.toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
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

  it("has a style for every background the app starts on", () => {
    // The app hands Android its background; one with no style there opens on
    // the wrong colour (MainActivity.kt, splashTheme).
    const kt = read("java/com/riwaq/reader/MainActivity.kt").toLowerCase();
    for (const [key, t] of Object.entries(THEMES)) {
      if (key === "sepia") continue; // the default there
      expect(kt, key).toContain(`0x${t.bg.slice(1)} ->`);
    }
  });
});
