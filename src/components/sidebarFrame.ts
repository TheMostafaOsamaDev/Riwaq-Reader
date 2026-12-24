// The desktop sidebar's frame, and how far its rows sit inside it.

import type { CSSProperties } from "react";
import type { Theme } from "../styles/tokens";

/** Inline padding of the frame itself. */
const FRAME_PAD_INLINE = 12;

/** How far rows sit inside the frame's padding: each block (search, nav,
 *  import) is inset by this much, inside its own scroller, so a focus ring at
 *  a row's edge has room. */
export const SIDEBAR_ROW_INSET = 4;

export function sidebarFrame(theme: Theme): CSSProperties {
  return {
    width: 252,
    flexShrink: 0,
    boxSizing: "border-box",
    margin: 12,
    padding: `16px ${FRAME_PAD_INLINE}px 14px`,
    background: theme.chrome,
    border: `1.5px solid ${theme.rule}`,
    borderRadius: 16,
    display: "flex",
    flexDirection: "column",
  };
}
