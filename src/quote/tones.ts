// Colours of a quote image: the four fixed sets, and the one taken from the
// book's cover.

import type { Tone, ToneKey } from "./types";

export const PAPER = "#f8f0dc";
export const PAPER_INK = "#33241a";

export const TONES: Record<Exclude<ToneKey, "book">, Tone> = {
  paper: ["#f4ecd8", "#382b1c", "#b75936"],
  clay: ["#a34a2a", "#fffaf0", "#f6dcae"],
  teal: ["#1f5f5e", "#f5ecd6", "#efb64c"],
  night: ["#1c1713", "#f1e3c2", "#e3ae4e"],
};

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
const hex = (c: readonly number[]): string =>
  `#${c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** `a` moved `t` of the way to `b`. */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v * (1 - t) + y[i] * t));
}

export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Dark ink belongs on it. */
export const isLight = (color: string) => luminance(color) > 0.3;

/** Move `color` towards `to` until it stands out from `ground` by `least`. */
function readable(
  color: string,
  ground: string,
  to: string,
  least: number,
): string {
  for (let t = 0; t < 1; t += 0.08) {
    const c = mix(color, to, t);
    if (contrast(c, ground) >= least) return c;
  }
  return to;
}

const CREAM = "#f8ecd4";
const BROWN = "#2a1d12";

/** A cover's colours, from a small copy of its pixels (RGBA). The ground is
 *  the colour there is most of, the accent the strongest one that is not it. */
export function toneFromPixels(data: ArrayLike<number>): Tone {
  const bins = new Map<number, { n: number; sum: Rgb }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const c: Rgb = [data[i], data[i + 1], data[i + 2]];
    const key = ((c[0] >> 5) << 10) | ((c[1] >> 5) << 5) | (c[2] >> 5);
    const bin = bins.get(key);
    if (bin) {
      bin.n++;
      for (let j = 0; j < 3; j++) bin.sum[j] += c[j];
    } else bins.set(key, { n: 1, sum: c });
  }
  const colors = [...bins.values()].map(({ n, sum }) => {
    const c = sum.map((v) => v / n) as Rgb;
    const max = Math.max(...c);
    return { n, c, vivid: max === 0 ? 0 : (max - Math.min(...c)) / max };
  });
  if (colors.length === 0) return TONES.paper;
  const total = colors.reduce((a, b) => a + b.n, 0);
  // Most of it, leaning to a real colour over black, white and grey.
  const best = colors.reduce((a, b) =>
    b.n * (0.35 + b.vivid) > a.n * (0.35 + a.vivid) ? b : a,
  );
  let ground = hex(best.c);
  // Mid-tones carry neither light words nor dark ones well.
  const l = luminance(ground);
  if (l > 0.16 && l <= 0.3) ground = mix(ground, "#000000", 0.3);
  else if (l > 0.3 && l < 0.42) ground = mix(ground, "#ffffff", 0.22);
  const light = isLight(ground);
  const ink = readable(
    mix(light ? BROWN : CREAM, ground, 0.08),
    ground,
    light ? "#000000" : "#ffffff",
    6,
  );
  const far = (c: Rgb) => Math.hypot(...c.map((v, i) => v - best.c[i])) / 441;
  const second = colors
    .filter((x) => x.n > total * 0.004 && far(x.c) > 0.2)
    .reduce<(typeof colors)[number] | null>((a, b) => {
      const score = (x: typeof b) => x.vivid * far(x.c) * x.n ** 0.25;
      return !a || score(b) > score(a) ? b : a;
    }, null);
  const accent = readable(
    second && second.vivid > 0.25
      ? hex(second.c)
      : light
        ? "#8a3a1f"
        : "#e3ae4e",
    ground,
    light ? BROWN : CREAM,
    3,
  );
  return [ground, ink, accent];
}
