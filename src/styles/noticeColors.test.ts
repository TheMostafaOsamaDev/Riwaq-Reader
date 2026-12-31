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
      expect(contrastRatio(c.icon, c.badge), `${tone} icon`).toBeGreaterThan(
        4.5,
      );
      expect(
        contrastRatio(c.onTitle, c.title),
        `${tone} button`,
      ).toBeGreaterThan(4.5);
    }
  });

  it("only the icon changes with the state", () => {
    const states = ["working", "success", "error", "removed"] as const;
    const all = states.map((t) => noticeColors(THEMES.sepia, t));
    expect(new Set(all.map((c) => c.icon)).size).toBe(states.length);
    for (const part of ["bg", "border", "title", "detail"] as const) {
      expect(new Set(all.map((c) => c[part])).size, part).toBe(1);
    }
  });

  it("OLED's card stays near black, plainly darker than dark's", () => {
    const oled = noticeColors(THEMES.oled, "success").bg;
    const dark = noticeColors(THEMES.dark, "success").bg;
    expect(contrastRatio(oled, "#000000")).toBeLessThan(1.2);
    expect(contrastRatio(dark, oled)).toBeGreaterThan(1.3);
  });
});
