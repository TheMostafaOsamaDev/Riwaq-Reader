// The one loading state the app shows while a book or chapter is on its way:
// a small ring, the title of what is loading, and a word under it ("Opening…",
// "Loading chapter…"). Chosen from the loading mockups (option B).
//
// The timing is the point:
//   - Nothing shows for the first DELAY_MS. Most opens finish inside that,
//     and a ring that flashes for a frame reads as a glitch, not as progress.
//   - Then it fades in over FADE_IN_MS.
//   - When loading ends it is simply gone, and the page is there. Opening a
//     book plays no animation.
//
// The ring's content is invisible before the delay by design; it is an
// indicator, not content, so a webview that never runs the fade leaves a
// plain page surface — what was there before — not hidden text. Transitions
// are flipped by a timer after mount, never by a mount keyframe (see the
// WebKit mount-animation note).

import { type CSSProperties, useEffect, useState } from "react";
import { Spinner } from "./Spinner";
import { FONT_SERIF_DISPLAY, FONT_STACKS, type Theme } from "../styles/tokens";
import { useReducedMotion } from "../styles/motion";

export const DELAY_MS = 150;
const FADE_IN_MS = 120;

export function LoadingRing({
  theme,
  title,
  label,
  surface,
  delayMs = DELAY_MS,
}: {
  theme: Theme;
  /** What is loading — the book's or chapter's title — when known. */
  title?: string;
  /** The short line under it: "Opening…", "Loading chapter…". */
  label: string;
  /** The surface the ring sits on — position, inset, background, layer.
   *  It is there from the first frame (it may be covering a swap of views
   *  underneath); only the ring itself waits for the delay. */
  surface: CSSProperties;
  delayMs?: number;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return;
    const t = window.setTimeout(() => setShown(true), delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...surface,
      }}
    >
      <div
        style={{
          display: "grid",
          justifyItems: "center",
          gap: 12,
          padding: "0 32px 64px",
          maxWidth: "100%",
          opacity: shown ? 1 : 0,
          transition: reduced ? "none" : `opacity ${FADE_IN_MS}ms ease-out`,
          color: theme.ink,
          textAlign: "center",
        }}
      >
        <span style={{ color: theme.ink, display: "inline-flex" }}>
          <Spinner size={30} strokeWidth={2.5} />
        </span>
        {title && (
          <span
            dir="auto"
            style={{
              fontFamily: FONT_SERIF_DISPLAY,
              fontSize: 17,
              fontWeight: 600,
              lineHeight: 1.35,
              maxWidth: 280,
              overflow: "hidden",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {title}
          </span>
        )}
        <span
          style={{
            fontFamily: FONT_STACKS.sans,
            fontSize: 12.5,
            color: theme.muted,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {label}
        </span>
      </div>
    </div>
  );
}
