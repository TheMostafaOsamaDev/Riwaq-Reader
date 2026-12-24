// Selecting text on a PDF page with the mouse.
//
// The browser's own drag is not used. A text layer is a scatter of spans with
// empty space between them, and a press or a drag on that space — beside a
// line, between two — lands wherever the browser decides, often far from the
// pointer. So both ends are found here, as the text nearest the pointer
// (caretNear, as on the phone), and put on the ordinary window selection:
// copying, the colour toolbar and Shift-click all work from that as before.

import { wordAround, type TextEndpoint } from "../selection/textCaret";
import { caretNear, comesBefore, lineAt } from "./fixedSelection";

/** A press that moves less than this is a click. */
const DRAG_START = 3;
/** A double click selects a word only this close to one. */
const WORD_REACH = 8;
const EDGE_ZONE = 28;
const EDGE_MAX_STEP = 22;

type Span = [TextEndpoint, TextEndpoint];

export interface PdfMouseSelectionInputs {
  scroller: HTMLElement;
  /** The page hosts on screen. */
  hosts: () => HTMLElement[];
  /** What the reader's bars cover of the scroller. */
  insets: () => { top: number; bottom: number };
  /** A selection ended with the button let go outside the scroller. */
  onReleasedOutside: () => void;
  /** The page the selection began on; null once there is no selection. */
  onStartPage: (page: number | null) => void;
}

export function attachPdfMouseSelection({
  scroller,
  hosts,
  insets,
  onReleasedOutside,
  onStartPage,
}: PdfMouseSelectionInputs): () => void {
  let drag: {
    x: number;
    y: number;
    /** What the press selected: a point, a word or a line. */
    from: Span;
    /** Extend by whole words, after a double click. */
    words: boolean;
    moved: boolean;
  } | null = null;
  let last = { x: 0, y: 0 };
  /** Where the last plain press was: what a Shift-click extends from. */
  let pressed: TextEndpoint | null = null;
  let raf = 0;

  const caret = (x: number, y: number, reach?: number) =>
    caretNear(hosts(), "pdf", x, y, reach);
  const wordOf = (at: TextEndpoint): Span => {
    const [s, e] = wordAround(at.node.data, at.offset);
    return [
      { node: at.node, offset: s },
      { node: at.node, offset: e },
    ];
  };
  const select = (a: TextEndpoint, b: TextEndpoint) =>
    window.getSelection()?.setBaseAndExtent(a.node, a.offset, b.node, b.offset);

  const extend = () => {
    if (!drag) return;
    const [start, end] = drag.from;
    // The page was drawn again under the drag: its text is gone.
    if (!start.node.isConnected || !end.node.isConnected) return;
    const at = caret(last.x, last.y);
    if (!at) return;
    const [s, e] = drag.words ? wordOf(at) : [at, at];
    if (comesBefore(s, start)) select(end, s);
    else select(start, comesBefore(end, e) ? e : end);
  };

  /** Once a frame while dragging; keeps going by itself while the pointer is
   *  held at the top or bottom edge, scrolling towards it. */
  const frame = () => {
    raf = 0;
    if (!drag?.moved) return;
    const r = scroller.getBoundingClientRect();
    const { top, bottom } = insets();
    const over = last.y - (r.bottom - bottom - EDGE_ZONE);
    const under = r.top + top + EDGE_ZONE - last.y;
    const depth = over > 0 ? over : under > 0 ? -under : 0;
    const before = scroller.scrollTop;
    if (depth !== 0) {
      const step = Math.min(1, Math.abs(depth) / (2 * EDGE_ZONE));
      scroller.scrollTop =
        before + Math.sign(depth) * Math.ceil(step * EDGE_MAX_STEP);
    }
    extend();
    if (scroller.scrollTop !== before) raf = requestAnimationFrame(frame);
  };

  const onDown = (e: MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey) return;
    if (!(e.target as Element | null)?.closest?.("[data-fixed-host]")) return;
    const at = caret(e.clientX, e.clientY);
    if (!at) return;
    // Ours from here. This also stops the press taking focus from a field,
    // which it should.
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    last = { x: e.clientX, y: e.clientY };
    const sel = window.getSelection();
    let from: Span = [at, at];
    if (e.shiftKey && pressed?.node.isConnected) {
      from = [pressed, pressed];
      select(pressed, at);
    } else {
      pressed = at;
      sel?.removeAllRanges();
      if (e.detail >= 2) {
        const near = caret(e.clientX, e.clientY, WORD_REACH);
        if (near) {
          from = e.detail === 2 ? wordOf(near) : (lineAt(near) ?? wordOf(near));
          select(...from);
        }
      }
    }
    drag = {
      x: e.clientX,
      y: e.clientY,
      from,
      words: e.detail >= 2,
      moved: false,
    };
    const page = from[0].node.parentElement
      ?.closest("[data-page-index]")
      ?.getAttribute("data-page-index");
    onStartPage(page == null ? null : Number(page));
  };
  const onMove = (e: MouseEvent) => {
    if (!drag) return;
    // Let go somewhere we never heard about it.
    if (!(e.buttons & 1)) {
      drag = null;
      return;
    }
    last = { x: e.clientX, y: e.clientY };
    if (Math.hypot(last.x - drag.x, last.y - drag.y) >= DRAG_START)
      drag.moved = true;
    if (drag.moved && !raf) raf = requestAnimationFrame(frame);
  };
  const onUp = (e: MouseEvent) => {
    if (!drag || e.button !== 0) return;
    // The last move may still be waiting for its frame.
    if (drag.moved) extend();
    const { moved } = drag;
    drag = null;
    if (moved && !scroller.contains(e.target as Node | null))
      onReleasedOutside();
  };
  const onSelectionChange = () => {
    if (!drag && window.getSelection()?.isCollapsed !== false)
      onStartPage(null);
  };
  document.addEventListener("selectionchange", onSelectionChange);
  scroller.addEventListener("mousedown", onDown);
  // In the capture phase, so the selection is final before anyone reads it.
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("mouseup", onUp, true);
  return () => {
    if (raf) cancelAnimationFrame(raf);
    onStartPage(null);
    document.removeEventListener("selectionchange", onSelectionChange);
    scroller.removeEventListener("mousedown", onDown);
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("mouseup", onUp, true);
  };
}
