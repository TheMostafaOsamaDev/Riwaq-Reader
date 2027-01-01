import type { NoticeTone } from "../store/notices";
import { mixHex, readable, type Theme } from "./tokens";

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

/** Each state's colour is one of the theme's own. */
const TONES: Record<NoticeTone, "warning" | "success" | "danger" | "info"> = {
  working: "warning",
  success: "success",
  warn: "warning",
  error: "danger",
  removed: "info",
  info: "info",
};

/** A card's colours. The card, its text and its buttons are the theme's own;
 *  what happened shows in the icon alone. */
export function noticeColors(theme: Theme, tone: NoticeTone): NoticeColors {
  const bg = theme.raised;
  const hue = theme[TONES[tone]];
  const badge = mixHex(hue, bg, 0.13);
  return {
    bg,
    border: theme.ruleStrong,
    title: theme.ink,
    detail: readable(theme.muted, bg, theme.ink),
    icon: readable(hue, badge, theme.ink),
    badge,
    onTitle: theme.raised,
  };
}
