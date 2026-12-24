// What the reader tells read aloud's player about its own chrome.
//
// While read aloud runs, the player takes the place of the reader's bottom
// bar (Player.tsx). The reader still decides when its bars are away — a tap
// on the page, focus mode — and the player follows: a full bar when the
// bars are up, a hairline and a small play button when they are not.

import { createStore } from "../store/updateStore";

export interface ReaderChrome {
  /** The reader's bars are hidden (a tap on the page, focus mode). */
  barsHidden: boolean;
}

export const readerChrome = createStore<ReaderChrome>(() => ({
  barsHidden: false,
}));
