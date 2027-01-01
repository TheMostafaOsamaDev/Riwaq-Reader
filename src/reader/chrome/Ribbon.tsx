// The ribbon that hangs over the page while its chapter is bookmarked.

import type { CSSProperties } from "react";
import { MOTION, transition } from "../../styles/motion";
import type { Theme } from "../../styles/tokens";

const W = 20;
const H = 44;

export function Ribbon({
  theme,
  on,
  style,
}: {
  theme: Theme;
  on: boolean;
  /** Where its top edge sits. */
  style: CSSProperties;
}) {
  return (
    // Clipped at the top edge, so it slides out from behind the bar.
    <div
      aria-hidden
      data-ribbon={on ? "on" : "off"}
      style={{
        position: "absolute",
        width: W,
        height: H,
        overflow: "hidden",
        pointerEvents: "none",
        ...style,
      }}
    >
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{
          display: "block",
          transform: on ? "none" : `translateY(-${H}px)`,
          // Away and hidden once it has slid up.
          visibility: on ? "visible" : "hidden",
          transition: `${transition("transform", "fast", "out")}, visibility 0s ${on ? 0 : MOTION.fast}ms`,
        }}
      >
        <path
          d={`M0 0H${W}V${H}L${W / 2} ${H - 9}L0 ${H}Z`}
          fill={theme.accent}
        />
      </svg>
    </div>
  );
}
