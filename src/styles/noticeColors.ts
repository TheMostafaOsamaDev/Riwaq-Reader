import type { NoticeTone } from "../store/notices";
import { contrastRatio, mixHex, type Theme } from "./tokens";

export interface NoticeColors {
  bg: string;
  border: string;
  /** The title, and the fill of the main button. */
  title: string;
  detail: string;
  /** The icon: the only part that takes the state's colour. */
  icon: string;
  /** The circle behind it. */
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

/** A card's colours. The card, its text and its buttons are the theme's own;
 *  what happened shows in the icon alone. */
export function noticeColors(theme: Theme, tone: NoticeTone): NoticeColors {
  const dark = contrastRatio(theme.bg, "#ffffff") > 4.5;
  // A black page keeps its cards near black. On dark's raised grey, the two
  // themes' cards look the same.
  const black = contrastRatio(theme.bg, "#000000") < 1.03;
  const bg = black
    ? theme.chrome
    : dark
      ? theme.chromeHover
      : mixHex("#ffffff", theme.bg, 0.5);
  const hue = TONES[tone][dark ? 1 : 0];
  const badge = mixHex(hue, bg, 0.13);
  return {
    bg,
    border: theme.ruleStrong,
    title: theme.ink,
    detail: readable(theme.muted, bg, theme.ink),
    icon: readable(hue, badge, theme.ink),
    badge,
    onTitle: theme.bg,
  };
}
