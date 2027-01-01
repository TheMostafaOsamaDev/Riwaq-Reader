interface Parsed {
  parts: [number, number, number];
  /** What follows the hyphen ("beta3"), or null for a release. */
  pre: string | null;
}

/** Parse `major.minor.patch`, with an optional leading `v` and an optional
 *  prerelease suffix. Null for anything else — a truncated download or a
 *  captive-portal HTML page must never parse as a version. */
function parse(v: string): Parsed | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(v.trim());
  if (!m) return null;
  return {
    parts: [Number(m[1]), Number(m[2]), Number(m[3])],
    pre: m[4] ?? null,
  };
}

/** Order two prerelease suffixes by their runs of letters and digits, the
 *  digits as numbers: beta2 < beta10 < rc1. (Semver proper reads "beta10" as
 *  one word and puts it before "beta2"; our tags are named that way.) */
function comparePre(a: string, b: string): number {
  const x = a.match(/\d+|[A-Za-z]+/g) ?? [];
  const y = b.match(/\d+|[A-Za-z]+/g) ?? [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const nx = /^\d/.test(x[i]);
    const ny = /^\d/.test(y[i]);
    if (nx && ny) {
      const d = Number(x[i]) - Number(y[i]);
      if (d !== 0) return d;
    } else if (nx !== ny) return nx ? -1 : 1;
    else return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

/** Negative, zero or positive, as `a` is older than, the same as or newer
 *  than `b`. Null when either is not a version. AppUpdater.compareVersions()
 *  in Kotlin mirrors this exactly; this copy is the tested specification. */
export function compareVersions(a: string, b: string): number | null {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) {
    if (x.parts[i] !== y.parts[i]) return x.parts[i] - y.parts[i];
  }
  // Same numbers: a prerelease is older than its release, never newer.
  if (x.pre === null || y.pre === null) {
    return (x.pre === null ? 1 : 0) - (y.pre === null ? 1 : 0);
  }
  return comparePre(x.pre, y.pre);
}

/** Is `latest` a version worth offering to someone on `current`?
 *
 *  Fails CLOSED: anything unparseable returns false. The cost of a missed
 *  update is one more launch before we notice; the cost of a bogus one is a
 *  user chasing a version that does not exist. */
export function isNewerVersion(latest: string, current: string): boolean {
  const c = compareVersions(latest, current);
  return c !== null && c > 0;
}

/** A beta (or any other version with a suffix), not a release. */
export function isPrerelease(v: string): boolean {
  return (parse(v)?.pre ?? null) !== null;
}
