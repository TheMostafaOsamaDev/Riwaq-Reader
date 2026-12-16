// Session-scoped cache of source scrape results.
//
// `getHomeSections()` and `getNovel()` are network calls, and the Store's
// pages are UNMOUNTED on navigation (see the header of components/Store.tsx —
// opening a novel tears down the source's home view, and backing out mounts a
// fresh one). With the result held only in component state, backing out of a
// novel re-scraped the whole homepage every time; opening the streaming reader
// re-fetched a novel the detail page had already loaded a second earlier.
//
// This memoises those two calls for the life of the session, with a short TTL:
// a cached value is served INSTANTLY on the next mount, then refreshed in the
// background once it is older than `TTL_MS`, so newly published chapters and
// homepage sections still appear. Callers peek() for an immediate value and,
// when it comes back `stale`, kick a background load() whose result they fold
// in when it lands.
//
// Invalidation: a source's entries are dropped when that source's installed
// identity (`id@version`) changes or the source is removed. That is detected
// by diffing listSources() on every registry commit — crucially NOT by the
// commit itself, because the Store re-runs initExtensions() (which bumps the
// registry revision and fires listeners) on EVERY visit without anything
// having changed. Keying invalidation on identity, not on the bare revision,
// is what lets the cache survive ordinary navigation, which is the whole
// point of it existing.

import { listSources, subscribeExtensions } from "./registry";
import type { Source, SourceNovel, SourceSection } from "./types";

/** How long a cached value is served before a background refresh is due. */
const TTL_MS = 5 * 60_000;

interface Entry<T> {
  value: T;
  fetchedAt: number;
}

export interface Cached<T> {
  value: T;
  /** Older than the TTL — the caller should refresh in the background and
   *  fold the result in when it lands. */
  stale: boolean;
}

/** A tiny TTL cache with in-flight de-duplication. One instance per call
 *  shape (home sections, novels). An optional `maxEntries` bounds how many
 *  values are held: once over the cap, the least-recently-used entry is
 *  evicted on write. Insertion order of a Map is its LRU order here —
 *  `set`/`load` re-insert the touched key at the end, and `peek` promotes
 *  the key it reads, so the oldest-untouched key is always `keys().next()`.
 *  The sections cache leaves it unset (one entry per installed source, a
 *  tiny fixed set); the novels cache caps it so a long browsing session
 *  can't retain every novel ever opened. */
class ResultCache<T> {
  private values = new Map<string, Entry<T>>();
  private inFlight = new Map<string, Promise<T>>();

  constructor(private readonly maxEntries = Infinity) {}

  /** The cached value if present (even when stale), or null. Reading
   *  promotes the key to most-recently-used so a frequently-read-but-never-
   *  rewritten value isn't evicted out from under an active reader. */
  peek(key: string): Cached<T> | null {
    const e = this.values.get(key);
    if (!e) return null;
    // Re-insert to move to the end (most-recently-used).
    this.values.delete(key);
    this.values.set(key, e);
    return { value: e.value, stale: Date.now() - e.fetchedAt >= TTL_MS };
  }

  /** Overwrite the cached value and restamp its age — used both by a
   *  completed load and by callers that patch the value out of band (a
   *  lazy volume's chapters arriving into a cached novel). Evicts the
   *  least-recently-used entry if this write pushes past `maxEntries`. */
  set(key: string, value: T): void {
    // Delete-then-set so an existing key moves to the end rather than
    // keeping its old (older) position.
    this.values.delete(key);
    this.values.set(key, { value, fetchedAt: Date.now() });
    while (this.values.size > this.maxEntries) {
      const oldest = this.values.keys().next().value;
      if (oldest === undefined) break;
      this.values.delete(oldest);
    }
  }

  /** Fetch through `fetcher`, store, and return. Concurrent calls for the
   *  same key share one in-flight promise. A rejection is NOT cached: the
   *  prior value (if any) stays, and the next call retries. */
  load(key: string, fetcher: () => Promise<T>): Promise<T> {
    const flying = this.inFlight.get(key);
    if (flying) return flying;
    const p = fetcher().then(
      (value) => {
        this.set(key, value);
        this.inFlight.delete(key);
        return value;
      },
      (err) => {
        this.inFlight.delete(key);
        throw err;
      },
    );
    this.inFlight.set(key, p);
    return p;
  }

  drop(predicate: (key: string) => boolean): void {
    for (const k of [...this.values.keys()]) {
      if (predicate(k)) this.values.delete(k);
    }
    for (const k of [...this.inFlight.keys()]) {
      if (predicate(k)) this.inFlight.delete(k);
    }
  }
}

const sectionsCache = new ResultCache<SourceSection[]>();
/** Cap the novels cache: one per novel opened, and a session can browse a
 *  great many. 60 is far more than a reader revisits in one sitting, so the
 *  stale-while-revalidate win is kept while memory stays bounded. */
const novelsCache = new ResultCache<SourceNovel>(60);

// A NUL byte can't appear in a sourceId or URL, so it is an unambiguous
// separator for the composite novel key.
const SEP = "\u0000";
const novelKey = (sourceId: string, novelUrl: string) =>
  `${sourceId}${SEP}${novelUrl}`;

// ── home sections ────────────────────────────────────────────────────────

export function peekHomeSections(
  sourceId: string,
): Cached<SourceSection[]> | null {
  return sectionsCache.peek(sourceId);
}

export function loadHomeSections(
  source: Source,
  sourceId: string,
): Promise<SourceSection[]> {
  ensureSubscribed();
  return sectionsCache.load(sourceId, () => source.getHomeSections());
}

// ── novels ───────────────────────────────────────────────────────────────

export function peekNovel(
  sourceId: string,
  novelUrl: string,
): Cached<SourceNovel> | null {
  return novelsCache.peek(novelKey(sourceId, novelUrl));
}

export function loadNovel(
  source: Source,
  sourceId: string,
  novelUrl: string,
): Promise<SourceNovel> {
  ensureSubscribed();
  return novelsCache.load(novelKey(sourceId, novelUrl), () =>
    source.getNovel(novelUrl),
  );
}

/** Write a novel into the cache directly. The novel detail view calls this
 *  after a lazy volume's chapters arrive (so the streaming reader opened
 *  moments later sees them), and the streaming reader calls it as it fills
 *  the spine — the two share one up-to-date copy. */
export function setNovel(
  sourceId: string,
  novelUrl: string,
  novel: SourceNovel,
): void {
  ensureSubscribed();
  novelsCache.set(novelKey(sourceId, novelUrl), novel);
}

// ── invalidation ─────────────────────────────────────────────────────────

/** Drop every cached result for one source. */
export function invalidateSource(sourceId: string): void {
  sectionsCache.drop((k) => k === sourceId);
  novelsCache.drop((k) => k.startsWith(`${sourceId}${SEP}`));
}

/** Test-only: empty the cache so one test's results can't leak into the
 *  next. The cache is a module singleton that deliberately outlives
 *  component mounts, so a test suite that mounts the same novel twice must
 *  clear it between cases. */
export function __resetForTests(): void {
  sectionsCache.drop(() => true);
  novelsCache.drop(() => true);
  fingerprints = new Map();
  subscribed = false;
}

/** `id → version` for every currently-loaded source. */
function fingerprint(): Map<string, string> {
  const m = new Map<string, string>();
  for (const s of listSources()) m.set(s.id, s.version);
  return m;
}

let fingerprints = new Map<string, string>();

/** On each registry commit, drop the cache for any source whose installed
 *  identity changed or that is now gone. A new source has nothing cached, so
 *  additions need no action. */
function onRegistryCommit(): void {
  const next = fingerprint();
  for (const [id, version] of fingerprints) {
    if (next.get(id) !== version) invalidateSource(id);
  }
  fingerprints = next;
}

// Subscribe lazily, on the first cache write, rather than at module load:
// nothing can be invalidated before anything is cached, and deferring it
// keeps this module free of import-time side effects (a unit test that only
// partially mocks the registry has no listSources/subscribeExtensions, and
// must still be able to import anything that imports this).
let subscribed = false;
function ensureSubscribed(): void {
  if (subscribed) return;
  subscribed = true;
  try {
    fingerprints = fingerprint();
    subscribeExtensions(onRegistryCommit);
  } catch {
    // Registry not available in this environment. The cache still works; it
    // just won't auto-invalidate. `subscribed` stays set so we don't retry
    // on every call.
  }
}
