// A voice's round icon: its voiceprint on a tinted disc, with a ring that
// breathes while it speaks and turns while its audio is being prepared. The
// player, its panel and the voice list all use it, so "this one is talking"
// looks the same everywhere.

import { Voiceprint } from "./Voiceprint";
import { withAlpha } from "../styles/tokens";

export function Avatar({
  seed,
  size,
  speaking,
  busy,
  color,
  tint = 9,
}: {
  seed: string;
  size: number;
  speaking: boolean;
  busy: boolean;
  color: string;
  /** How much of `color` fills the disc, in percent. */
  tint?: number;
}) {
  return (
    <span
      aria-hidden
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: size / 2,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        background: withAlpha(color, tint / 100),
      }}
    >
      {/* A ring that breathes while the voice speaks, and turns while the
          next paragraph is being prepared. */}
      <span
        style={{
          position: "absolute",
          inset: -2,
          borderRadius: "50%",
          border: `1.5px solid ${color}`,
          borderTopColor: busy ? "transparent" : color,
          opacity: speaking || busy ? 0.55 : 0,
          animation: busy
            ? "riwaq-ra-spin 1s linear infinite"
            : speaking
              ? "riwaq-ra-breathe 1.8s ease-in-out infinite"
              : undefined,
          transition: "opacity 0.3s",
        }}
      />
      <Voiceprint
        seed={seed}
        color={color}
        size={size * 0.56}
        active={speaking}
      />
      <style>
        {
          "@keyframes riwaq-ra-spin { to { transform: rotate(360deg); } } @keyframes riwaq-ra-breathe { 50% { transform: scale(1.07); opacity: 0.25; } }"
        }
      </style>
    </span>
  );
}
