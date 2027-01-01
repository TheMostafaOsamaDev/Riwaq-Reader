// The backgrounds that come with the app: backgrounds/<name>.webp, and a small
// copy of each in backgrounds/tiles/. WebKitGTK gathers pictures of up to 512px
// a side, and paints those black where two graphics cards share the work, so
// the small ones are taller than that.

/** In the order they are shown, and whether dark words go on it. */
const ALL: readonly [name: string, pale: boolean][] = [
  ["storm", false],
  ["moon", false],
  ["canal", false],
  ["library", false],
  ["lattice", false],
  ["leather", false],
  ["kelp", false],
  ["pool", false],
  ["steel", false],
  ["ice", false],
  ["bowl", false],
  ["tea", false],
  ["petals", true],
  ["dome", true],
  ["dune", true],
  ["salt", true],
  ["ink", true],
  ["snow", true],
];

const urls = import.meta.glob<string>(
  ["./backgrounds/*.webp", "./backgrounds/tiles/*.jpg"],
  {
    eager: true,
    query: "?url",
    import: "default",
  },
);

interface BuiltIn {
  full: string;
  tile: string;
  pale: boolean;
}
/** By the name they are remembered by, which no upload can have. */
const byName = new Map<string, BuiltIn>(
  ALL.map(([name, pale]) => [
    `riwaq-${name}`,
    {
      full: urls[`./backgrounds/${name}.webp`],
      tile: urls[`./backgrounds/tiles/${name}.jpg`],
      pale,
    },
  ]),
);

export const BUILT_IN: readonly string[] = [...byName.keys()];
export const builtIn = (name: string) => byName.get(name);
