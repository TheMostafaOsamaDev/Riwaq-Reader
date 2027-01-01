// What the reader and read aloud's player tell each other about their chrome.
//
// While read aloud runs, the player takes the place of the reader's bottom
// bar (Player.tsx). The reader still decides when its bars are away — a tap
// on the page, focus mode — and the player follows: a full bar when the
// bars are up, only a small play button when they are not. It makes room for
// a side panel the way the reader's own bars do, too.

import type { CSSProperties } from "react";
import { createStore } from "../store/updateStore";

export interface ReaderChrome {
  /** The reader's bars are hidden (a tap on the page, focus mode). */
  barsHidden: boolean;
  /** A side panel lies over the page in the reader (desktop). */
  overlayOpen: boolean;
  /** Where a bar along the bottom sits while a side panel is there; null when
   *  none is, and always on a phone. */
  besidePanel: CSSProperties | null;
  /** Set by the player: px its voices panel takes at the trailing edge, for
   *  the reader's top bar to stop short of. */
  voicesWidth: number;
  /** Set by the player: its voices panel is open. */
  voicesOpen: boolean;
}

export const readerChrome = createStore<ReaderChrome>(() => ({
  barsHidden: false,
  overlayOpen: false,
  besidePanel: null,
  voicesWidth: 0,
  voicesOpen: false,
}));
