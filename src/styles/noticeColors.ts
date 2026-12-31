import type { NoticeTone } from "../store/notices";
import { contrastRatio, mixHex, type Theme } from "./tokens";

export interface NoticeColors {
  bg: string;
  border: string;
  /** The title, the icon, and the fill of the main button. */
  title: string;
  detail: string;
  /** Behind the icon. */
  badge: string;
  /** Text on the main button. */
  onTitle: string;
}

/** [on the pale themes, on the dark ones] */
const TONES: Record<NoticeTone, readonly [string, string]> = {
  working: ["#875510", "#dcab5e"],
  success: ["#35694a", "#8cc299"],
  warn: ["#9a4a14", "#eba172"],
  error: ["#a4362e", "#ea8d83"],
  removed: ["#43607f", "#9dbbdb"],
  info: ["#43607f", "#9dbbdb"],
};

/** AA for text, with a little room for rounding. */
const READABLE = 4.6;

/** `color`, moved toward `ink` only as far as it takes to read on `on`. */
function readable(color: string, on: string, ink: string): string {
  let c = color;
  for (let k = 0.1; contrastRatio(c, on) < READABLE && k <= 1; k += 0.1) {
    c = mixHex(color, ink, 1 - k);
  }
  return c;
}

/** A card's colours: the state's hue worked into the theme's own surface, so
 *  "added" is green on every theme and still belongs to sepia on sepia. */
export function noticeColors(theme: Theme, tone: NoticeTone): NoticeColors {
  const dark = contrastRatio(theme.bg, "#ffffff") > 4.5;
  const hue = TONES[tone][dark ? 1 : 0];
  // A black page keeps its cards black too, told apart by a tint and their
  // edge. Raised to a grey like dark's, the two themes' cards look the same.
  const black = contrastRatio(theme.bg, "#000000") < 1.03;
  const surface = black
    ? theme.bg
    : dark
      ? theme.chromeHover
      : mixHex("#ffffff", theme.bg, 0.4);
  const bg = mixHex(hue, surface, dark ? 0.16 : 0.15);
  const title = readable(hue, bg, theme.ink);
  return {
    bg,
    border: mixHex(hue, surface, 0.42),
    title,
    detail: readable(mixHex(hue, theme.ink, 0.35), bg, theme.ink),
    badge: mixHex(hue, bg, 0.14),
    onTitle: dark ? theme.bg : "#ffffff",
  };
}
