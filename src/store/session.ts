// Where the reader was when Android ended the app in the background.
//
// Android does that to any app it needs the memory from, and brings it back
// as if it had never gone: the reader left a book open and expects the book.
// The page's history is ours to rebuild, so it is written down on the way out
// and read back only when the activity says this start is such a return
// (MainActivity, `RiwaqLaunch.restored`). A start of the reader's own opens on
// the library as before.

import type { NavSnapshot } from "./navigation";

declare global {
  interface Window {
    RiwaqLaunch?: {
      /** This start brings back an app Android had ended. */
      restored(): boolean;
      /** Whether the page on screen will look the same when it comes back,
       *  so a picture of it can stand in until it is drawn. */
      keepPicture(keep: boolean): void;
      /** The page is kept running with the app away. See lib/onScreen.ts. */
      away?(): boolean;
    };
  }
}

const KEY = "riwaq:session:v1";

/** Set once a session has been put back. */
let restored = false;
export function wasRestored(): boolean {
  return restored;
}

/** The entries as they can be opened again: no overlay that only makes sense
 *  live, and no steps that go nowhere. */
export function reopenable(
  entries: readonly (NavSnapshot | undefined)[],
): NavSnapshot[] {
  const out: NavSnapshot[] = [];
  for (const e of entries) {
    if (!e) continue;
    let overlay = e.overlay?.kind === "stream" ? e.overlay : null;
    const { base } = e;
    if (
      overlay &&
      base.screen === "library" &&
      base.view.kind === "novel" &&
      base.view.libraryEntryId
    ) {
      // The library knows the chapter reached; this is the one it began on.
      overlay = { ...overlay, chapterId: undefined };
    }
    const next: NavSnapshot = { base, overlay };
    const prev = out[out.length - 1];
    if (!prev || JSON.stringify(prev) !== JSON.stringify(next)) out.push(next);
  }
  return out;
}

export function saveSession(
  entries: readonly (NavSnapshot | undefined)[],
  layered: boolean,
): void {
  const bridge = typeof window === "undefined" ? undefined : window.RiwaqLaunch;
  if (!bridge) return;
  const list = reopenable(entries);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // It opens on the library instead.
  }
  const here = entries[entries.length - 1];
  const same =
    !layered &&
    !!here &&
    !here.overlay &&
    (here.base.screen === "reader" || !scrolledDown());
  bridge.keepPicture(same);
}

/** The session to put back, oldest entry first, or null on a normal start. */
export function takeSession(): NavSnapshot[] | null {
  if (typeof window === "undefined" || !window.RiwaqLaunch) return null;
  try {
    if (!window.RiwaqLaunch.restored()) return null;
    const list = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(list) || list.length === 0) return null;
    if (!list.every((e) => typeof e?.base?.screen === "string")) return null;
    restored = true;
    return list as NavSnapshot[];
  } catch {
    return null;
  }
}

// A library page opens at its top. Left further down, it would come back
// looking different from its picture.
const scrolled = new Set<Element>();
if (typeof document !== "undefined") {
  document.addEventListener(
    "scroll",
    (e) => {
      if (!(e.target instanceof Element)) return;
      if (e.target.scrollTop > 4) scrolled.add(e.target);
      else scrolled.delete(e.target);
    },
    { capture: true, passive: true },
  );
}
function scrolledDown(): boolean {
  for (const el of scrolled) {
    if (el.isConnected) return true;
    scrolled.delete(el);
  }
  return false;
}
