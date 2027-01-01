// The boxes that float over a page. One look each, so a new dialog or menu
// starts out like the others.

import type { CSSProperties } from "react";
import { FONT_STACKS, type Theme, themeScope } from "./tokens";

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
    background: theme.raised,
    ...themeScope(theme),
    border: `0.5px solid ${theme.rule}`,
    borderRadius: 14,
    boxShadow: `0 24px 64px ${theme.shadow}`,
    fontFamily: FONT_STACKS.sans,
  };
}

/** A popup menu's box. */
export function menuBox(theme: Theme): CSSProperties {
  return {
    boxSizing: "border-box",
    padding: 4,
    background: theme.raised,
    ...themeScope(theme),
    border: `0.5px solid ${theme.rule}`,
    borderRadius: 11,
    boxShadow: `0 12px 32px ${theme.shadow}`,
    fontFamily: FONT_STACKS.sans,
  };
}

/** The outline of a tile that is all outline: "Add a book", an empty slot.
 *  Nothing else shows where it is, so it takes the 3:1 edge. */
export function dashedEdge(theme: Theme): string {
  return `1.5px dashed ${theme.control}`;
}

/** The look of a text field: its fill, and an edge that can be found. Around
 *  the field, or on it where there is nothing around it. The class gives the
 *  edge its focus colour (global.css), so nothing has to track focus. */
export const FIELD_CLASS = "riwaq-field";
export function fieldBox(theme: Theme, invalid = false): CSSProperties {
  return {
    background: theme.field,
    color: theme.ink,
    border: `1px solid ${invalid ? theme.danger : theme.control}`,
  };
}

/** The edge of a tile in a picker. The picked one is a full pixel thicker, on
 *  the outside so nothing in it moves; with `PickedMark` it does not go by
 *  colour alone. */
export function tileEdge(theme: Theme, on: boolean): CSSProperties {
  return {
    position: "relative",
    border: `1px solid ${on ? theme.ink : theme.control}`,
    boxShadow: on ? `0 0 0 1px ${theme.ink}` : undefined,
  };
}

/** A message about something that went wrong. */
export function alertBox(theme: Theme): CSSProperties {
  return {
    background: `linear-gradient(${theme.dangerSoft}, ${theme.dangerSoft}), ${theme.raised}`,
    border: `0.5px solid ${theme.danger}`,
    color: theme.ink,
  };
}
