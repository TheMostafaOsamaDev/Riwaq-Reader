// The boxes that float over a page. One look each, so a new dialog or menu
// starts out like the others.

import type { CSSProperties } from "react";
import { FONT_STACKS, inkAlpha, type Theme } from "./tokens";

/** A dialog's card: as wide as `width` where the window allows, scrolling
 *  inside itself rather than growing past the window. */
export function dialogCard(theme: Theme, width: number): CSSProperties {
  return {
    boxSizing: "border-box",
    width: `min(${width}px, calc(100vw - 32px))`,
    maxHeight: "calc(100vh - 32px)",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: theme.bg,
    color: theme.ink,
    border: `0.5px solid ${theme.rule}`,
    borderRadius: 14,
    boxShadow: "0 24px 64px rgba(0,0,0,0.35)",
    fontFamily: FONT_STACKS.sans,
  };
}

/** A popup menu's box. */
export function menuBox(theme: Theme): CSSProperties {
  return {
    boxSizing: "border-box",
    padding: 4,
    background: theme.bg,
    color: theme.ink,
    border: `0.5px solid ${theme.rule}`,
    borderRadius: 11,
    boxShadow: "0 12px 32px rgba(0,0,0,0.25)",
    fontFamily: FONT_STACKS.sans,
  };
}

/** The outline of a tile that is all outline: "Add a book", an empty slot.
 *  Nothing else shows where it is, so it clears 3:1 in every theme, which
 *  `rule` and `ruleStrong` do not. */
export function dashedEdge(theme: Theme): string {
  return `1.5px dashed ${inkAlpha(theme, 0.55)}`;
}
