import { useEffect, useState } from "react";

/** Later than this the reader may have started scrolling: leave the page. */
const SETTLE_MAX_MS = 3000;

/** Goes up once when the fonts a page asked for have arrived after it was
 *  laid out. A book opened first thing after a cold start is measured in the
 *  fallback font; the real one then reflows the text under a scroll position
 *  worked out for the other, and the reader is left paragraphs away. */
export function useFontSettle(key: string): number {
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const fonts = document.fonts as FontFaceSet | undefined;
    if (fonts?.status !== "loading") return;
    let live = true;
    const asked = performance.now();
    void fonts.ready.then(() => {
      if (live && performance.now() - asked < SETTLE_MAX_MS) {
        setRev((r) => r + 1);
      }
    });
    return () => {
      live = false;
    };
  }, [key]);
  return rev;
}
