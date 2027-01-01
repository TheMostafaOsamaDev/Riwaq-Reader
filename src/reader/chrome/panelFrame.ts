// How the reader's bars make room for a side panel, so the two read as one
// frame: the panel runs the full height of the window and the bars stop beside
// it, on the same level.
//
// Panels used to sit between the bars instead, placed by two fixed heights.
// The bars come in six styles of different heights, three of them with no bar
// at all, so the page showed through in a strip above or below the panel.
//
// Pure rules, shared by both readers and read aloud's player. focusChrome.tsx
// applies them.

import { EASE, MOTION } from "../../styles/motion";
import { DOCK_WIDTH, shouldDockContents } from "./dockContents";

/** Logical edge: "left" = the reader's leading edge, "right" = trailing. */
export type PanelSide = "left" | "right";

/** Contents and Highlights lead; the tools, settings and progress, trail. */
export function sidePanelEdge(panel: string): PanelSide {
  return panel === "settings" || panel === "progress" ? "right" : "left";
}

/** The open side panel, as far as the bars care. */
export interface SidePanelFrame {
  side: PanelSide;
  /** Beside the page rather than over it (dockContents.ts). */
  docked: boolean;
  /** Px the bars give up on the panel's side. 0 on a window too narrow to
   *  hold both: there the panel covers the bars' end instead. */
  width: number;
}

export function sidePanelFrame(
  panel: string | null,
  roomBeside: boolean,
): SidePanelFrame | null {
  if (panel === null) return null;
  return {
    side: sidePanelEdge(panel),
    docked: shouldDockContents(panel, roomBeside),
    width: roomBeside ? DOCK_WIDTH : 0,
  };
}

/** What stands beside the bars: nothing, docked Contents, a panel over the
 *  page, or read aloud's voices panel. */
export type Beside = "none" | "docked" | "overlay" | "voices";

/** How the bars' ends travel from one arrangement to the next, as a CSS
 *  transition, or null to go at once. They move only with a panel that slides:
 *  a docked one takes its width in a single frame, the voices panel leaves in
 *  one, and going from panel to panel swaps them in place. */
export function barGlide(from: Beside, to: Beside): string | null {
  if (from === "none" && (to === "overlay" || to === "voices"))
    return travel(`${MOTION.med}ms ${EASE.enter}`);
  if (from === "overlay" && to === "none")
    return travel(`${MOTION.fast}ms ${EASE.exit}`);
  return null;
}

// Physical sides: that is what the logical insets resolve to, in both
// directions, and every engine animates them.
const travel = (timing: string) => `left ${timing}, right ${timing}`;
