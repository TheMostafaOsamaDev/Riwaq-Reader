import type { SheetApi } from "../sheet/SheetContext";

/** Show all of a part that just opened: through the sheet on a phone, which
 *  owns its own scrolling, and by scrolling the dialog on desktop. */
export function bringIntoView(el: HTMLElement, sheet: SheetApi | null) {
  if (sheet) sheet.reveal(el);
  else el.scrollIntoView?.({ block: "nearest" });
}
