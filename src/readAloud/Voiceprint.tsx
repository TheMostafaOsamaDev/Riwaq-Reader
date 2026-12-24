// A voice's mark: the same small bar signature for the same voice
// everywhere it appears (settings, picker, player).

import { useMemo } from "react";

/** A voice's mark: a mirrored bar signature derived from its name, so the
 *  same voice looks the same on the settings page and in the capsule. It
 *  breathes while the voice speaks. */
export function Voiceprint({
  seed,
  active = false,
  color,
  size = 28,
}: {
  seed: string;
  active?: boolean;
  color: string;
  size?: number;
}) {
  const bars = useMemo(() => voiceprintBars(seed), [seed]);
  const w = size;
  const h = size;
  const step = w / bars.length;
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden
      style={{ flexShrink: 0 }}
    >
      {bars.map((v, i) => {
        const bh = Math.max(2, v * (h - 6));
        return (
          <rect
            key={i}
            x={i * step + step * 0.25}
            y={(h - bh) / 2}
            width={step * 0.5}
            height={bh}
            rx={step * 0.25}
            fill={color}
            opacity={0.35 + v * 0.65}
            style={
              active
                ? {
                    transformOrigin: "center",
                    transformBox: "fill-box",
                    animation: `riwaq-vp 0.9s ease-in-out ${(i % 4) * 0.12}s infinite alternate`,
                  }
                : undefined
            }
          />
        );
      })}
      <style>
        {
          "@keyframes riwaq-vp { from { transform: scaleY(0.55); } to { transform: scaleY(1); } }"
        }
      </style>
    </svg>
  );
}

export function voiceprintBars(seed: string, n = 7): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const half: number[] = [];
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    half.push(0.3 + (((h >>> 0) % 1000) / 1000) * 0.7);
  }
  // Mirrored around the middle bar.
  return [...half.slice(1).reverse(), ...half].slice(0, n);
}
