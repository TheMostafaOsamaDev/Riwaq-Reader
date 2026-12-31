import { describe, expect, it } from "vitest";
import type { NoticeTone } from "../store/notices";
import { noticeColors } from "./noticeColors";
import { READER_THEMES } from "./readerThemes";
import { contrastRatio, THEMES, type Theme } from "./tokens";

const TONES: NoticeTone[] = [
  "working",
  "success",
  "warn",
  "error",
  "removed",
  "info",
];
const ALL: [string, Theme][] = [
  ...Object.entries(THEMES),
  ...Object.entries(READER_THEMES).flatMap(([k, set]) =>
    Object.entries(set.themes).map(([id, t]): [string, Theme] => [
      `reader ${k}/${id}`,
      t.theme,
    ]),
  ),
];

describe("noticeColors", () => {
  it.each(ALL)("%s: every state's text reads on its own card", (_k, theme) => {
    for (const tone of TONES) {
      const c = noticeColors(theme, tone);
      expect(contrastRatio(c.title, c.bg), `${tone} title`).toBeGreaterThan(
        4.5,
      );
      expect(contrastRatio(c.detail, c.bg), `${tone} detail`).toBeGreaterThan(
        4.5,
      );
      expect(
        contrastRatio(c.onTitle, c.title),
        `${tone} button`,
      ).toBeGreaterThan(4.5);
    }
  });

  it("differs by state on one theme, and by theme for one state", () => {
    const states = ["working", "success", "error", "removed"] as const;
    expect(
      new Set(states.map((t) => noticeColors(THEMES.sepia, t).bg)).size,
    ).toBe(states.length);
    expect(
      new Set(Object.values(THEMES).map((t) => noticeColors(t, "success").bg))
        .size,
    ).toBe(Object.keys(THEMES).length);
  });

  it("OLED's cards stay near black, plainly darker than dark's", () => {
    for (const tone of TONES) {
      const oled = noticeColors(THEMES.oled, tone);
      const dark = noticeColors(THEMES.dark, tone);
      expect(contrastRatio(oled.bg, "#000000"), tone).toBeLessThan(1.3);
      expect(contrastRatio(dark.bg, oled.bg), tone).toBeGreaterThan(1.5);
      // The edge is what separates the card from the page.
      expect(contrastRatio(oled.border, "#000000"), tone).toBeGreaterThan(2);
    }
  });
});
