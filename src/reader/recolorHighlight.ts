import type { Highlight } from "../store/library";
import type { HighlightColor } from "../styles/tokens";

/** `highlights` with one of them in a new colour, along with every part of
 *  the same selection: a selection across paragraphs is stored as one
 *  highlight per paragraph sharing a `groupId`. */
export function recolorHighlight(
  highlights: Highlight[],
  id: string,
  color: HighlightColor,
): Highlight[] {
  const group = highlights.find((h) => h.id === id)?.groupId;
  return highlights.map((h) =>
    h.id === id || (group !== undefined && h.groupId === group)
      ? { ...h, color }
      : h,
  );
}
