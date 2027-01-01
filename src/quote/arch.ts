// The four arches: their outlines as SVG paths, on a picture 360 wide. Plain
// geometry, so it can be tested without a canvas.

import { type Arch, BASE_W, type Shape } from "./types";

const C = BASE_W / 2;
const n = (x: number) => Math.round(x * 10) / 10;
const { PI, sqrt, cos, sin } = Math;

export interface ArchShape {
  /** Half the opening's width. */
  a: number;
  /** Where the arch springs from, where its opening peaks, and the floor. */
  spring: number;
  top: number;
  floor: number;
  /** The opening. */
  open: string;
  /** Frames around it, outermost first. */
  frames: string[];
  /** Horseshoe only: its stones, light and dark by turns, and their edges. */
  stones?: { light: string; dark: string; edges: [string, string] };
  columns?: { shaft: string; capital: string; base: string };
  lamp?: string;
  /** The star lattice on the wall. */
  lattice: string;
}

/** Height of the floor under the columns. */
export const FLOOR_H = 30;

export function archShape(kind: Arch, shape: Shape, height: number): ArchShape {
  const sq = shape === "square";
  const a = sq ? 126 : 118;
  const floor = height - FLOOR_H;
  const extra = shape === "story" ? 46 : 0;
  const base = { a, floor, lattice: lattice(height) };

  if (kind === "horseshoe") {
    const dip = ((sq ? 14 : 24) * PI) / 180;
    const r = a / cos(dip);
    const w = sq ? 24 : 30;
    const cy = (sq ? 14 : 24) + extra + r + w;
    const spring = cy + r * sin(dip);
    const at = (R: number, t: number) =>
      `${n(C + R * cos(t))} ${n(cy - R * sin(t))}`;
    const N = sq ? 19 : 21;
    let light = "";
    let dark = "";
    for (let i = 0; i < N; i++) {
      const t0 = PI + dip - ((PI + 2 * dip) * i) / N;
      const t1 = PI + dip - ((PI + 2 * dip) * (i + 1)) / N;
      const stone = `M${at(r, t0)} A${n(r)} ${n(r)} 0 0 1 ${at(r, t1)} L${at(r + w, t1)} A${n(r + w)} ${n(r + w)} 0 0 0 ${at(r + w, t0)} Z `;
      if (i % 2) light += stone;
      else dark += stone;
    }
    const edge = (R: number, z: number) =>
      `M${at(R, PI + z)} A${n(R)} ${n(R)} 0 1 1 ${at(R, -z)}`;
    const cap = 18;
    const column = (x: number) => ({
      shaft: `M${x - 8} ${n(spring + 27)} H${x + 8} V${floor - 11} H${x - 8} Z`,
      capital: `M${x - cap} ${n(spring - 1)} H${x + cap} V${n(spring + 14)} L${x + 10} ${n(spring + 26)} H${x - 10} L${x - cap} ${n(spring + 14)} Z M${x - 11} ${n(spring + 28)} H${x + 11} V${n(spring + 31)} H${x - 11} Z`,
      base: foot(x, floor),
    });
    const off = a + cap - 1;
    return {
      ...base,
      spring,
      top: cy - r,
      open: `M${n(C - a)} ${floor} V${n(spring)} A${n(r)} ${n(r)} 0 1 1 ${n(C + a)} ${n(spring)} V${floor} Z`,
      frames: [],
      stones: {
        light,
        dark,
        edges: [edge(r + w + 4, dip * 0.86), edge(r, dip)],
      },
      columns: both(column(C - off), column(C + off)),
    };
  }

  const column = (x: number, spring: number) => ({
    shaft: `M${x - 7} ${n(spring + 15)} H${x + 7} V${floor - 11} H${x - 7} Z`,
    capital: `M${x - 13} ${n(spring - 1)} H${x + 13} V${n(spring + 4)} L${x + 8} ${n(spring + 15)} H${x - 8} L${x - 13} ${n(spring + 4)} Z M${x - 9} ${n(spring + 17)} H${x + 9} V${n(spring + 20)} H${x - 9} Z`,
    base: foot(x, floor),
  });
  const columnsAt = (spring: number) =>
    both(column(C - a - 13, spring), column(C + a + 13, spring));

  if (kind === "scallop") {
    const lobes = 9;
    const r = a - 2;
    const chord = 2 * r * sin(PI / 2 / lobes);
    const spring = (sq ? 24 : 34) + extra + r + 34;
    const outline = (d: number) => {
      const R = r + d;
      const lobe = n(chord * 0.56 + d * 0.55);
      let p = `M${n(C - R)} ${floor} V${n(spring)}`;
      for (let i = 1; i <= lobes; i++) {
        const t = PI - (PI * i) / lobes;
        p += ` A${lobe} ${lobe} 0 0 1 ${n(C + R * cos(t))} ${n(spring - R * sin(t))}`;
      }
      return `${p} V${floor} Z`;
    };
    return {
      ...base,
      spring,
      top: spring - r - 12,
      open: outline(0),
      frames: [outline(21), outline(9)],
      columns: columnsAt(spring),
    };
  }

  // Pointed: two arcs struck from beyond the centre line.
  const hall = kind === "hall";
  const e = a * (sq ? 0.1 : hall ? 0.5 : 0.34);
  const reach = a + e + (hall ? 46 : 24);
  const spring =
    (hall ? (sq ? 4 : 14) : sq ? 16 : 26) + extra + sqrt(reach ** 2 - e * e);
  const outline = (d: number, foot: number) => {
    const R = a + e + d;
    const peak = spring - sqrt(R * R - e * e);
    return `M${n(C - a - d)} ${foot} V${n(spring)} A${n(R)} ${n(R)} 0 0 1 ${C} ${n(peak)} A${n(R)} ${n(R)} 0 0 1 ${n(C + a + d)} ${n(spring)} V${foot} Z`;
  };
  const top = spring - sqrt((a + e) ** 2 - e * e);
  const shared = { ...base, spring, top, open: outline(0, floor) };
  if (!hall) {
    return {
      ...shared,
      frames: [outline(24, floor), outline(8, floor)],
      columns: columnsAt(spring),
    };
  }
  const y = n(top);
  return {
    ...shared,
    // One arch behind another, each on a lower step.
    frames: [
      outline(46, height),
      outline(31, height - 8),
      outline(17, height - 17),
      outline(5, height - 25),
    ],
    lamp: sq
      ? undefined
      : `M179.4 ${y} H180.6 V${y + 24} H179.4 Z M174 ${y + 24} H186 L189 ${y + 30} H171 Z M172 ${y + 31} H188 L191 ${y + 41} L184 ${y + 52} H176 L169 ${y + 41} Z M177 ${y + 53} H183 L180 ${y + 59} Z`,
  };
}

const foot = (x: number, floor: number) =>
  `M${x - 9} ${floor - 15} H${x + 9} V${floor - 11} H${x + 13} V${floor} H${x - 13} V${floor - 11} H${x - 9} Z`;

const both = (
  l: NonNullable<ArchShape["columns"]>,
  r: NonNullable<ArchShape["columns"]>,
) => ({
  shaft: l.shaft + r.shaft,
  capital: l.capital + r.capital,
  base: l.base + r.base,
});

/** Eight-pointed stars, joined into a lattice. */
function lattice(height: number): string {
  const step = 36;
  const k = 10.5;
  let d = "";
  for (let y = 18; y < height; y += step) {
    for (let x = 0; x <= BASE_W; x += step) {
      const points = Array.from({ length: 16 }, (_, i) => {
        const r = i % 2 ? k * 0.765 : k;
        return `${n(x + r * cos((PI * i) / 8))} ${n(y + r * sin((PI * i) / 8))}`;
      });
      d += `M${points.join("L")}Z M${n(x + k)} ${y}H${n(x + step - k)} M${x} ${n(y + k)}V${n(y + step - k)} `;
    }
  }
  return d;
}
