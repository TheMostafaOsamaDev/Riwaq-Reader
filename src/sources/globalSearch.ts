// One search over every installed website.
//
// Each website is asked on its own and answers in its own time, so results
// arrive in pieces: `found` keeps them in the order they came, and a novel
// already on screen never moves because a slower website answered.
//
// The state lives here rather than in the page because the Store unmounts its
// pages: opening a novel and coming back must not ask every website again.
//
// `off` is the reader's choice of websites. A website that is off is not
// asked; turning it on asks it then. Its answer is kept when it goes off
// again, so switching it back is instant.

import { useSyncExternalStore } from "react";
import { appendPage, type SearchPage } from "../components/searchPaging";
import { getSource } from "./registry";
import type { NovelCard } from "./types";

/** After this long a website is shown as not answering. A late answer still
 *  counts: on desktop the reader may be busy passing a site's own check. */
const PATIENCE_MS = 45_000;

export interface SiteResult {
  status: "waiting" | "done" | "failed";
  page: SearchPage | null;
  loadingMore: boolean;
}

export interface Found {
  sourceId: string;
  card: NovelCard;
}

export interface GlobalSearch {
  query: string;
  sites: Readonly<Record<string, SiteResult>>;
  found: readonly Found[];
  off: ReadonlySet<string>;
  /** Only websites in this language; null is all of them. */
  language: string | null;
}

const EMPTY: GlobalSearch = {
  query: "",
  sites: {},
  found: [],
  off: new Set(),
  language: null,
};

let state = EMPTY;
// Which search an answer belongs to; an older one's is dropped.
let run = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<GlobalSearch>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function setSite(id: string, patch: Partial<SiteResult>): void {
  const before = state.sites[id] ?? {
    status: "waiting",
    page: null,
    loadingMore: false,
  };
  set({ sites: { ...state.sites, [id]: { ...before, ...patch } } });
}

export function getGlobalSearch(): GlobalSearch {
  return state;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useGlobalSearch(): GlobalSearch {
  return useSyncExternalStore(subscribe, getGlobalSearch, getGlobalSearch);
}

/** Fetch one page from one website and add what is new. */
async function fetchPage(id: string, page: number): Promise<void> {
  const mine = run;
  const source = getSource(id);
  if (!source) throw new Error(`${id} is not installed`);
  const res = await source.search(state.query, page);
  if (mine !== run) return;
  // Given up on, asked again, and then both answers came.
  if (page === 1 && state.sites[id]?.status === "done") return;
  const before = page > 1 ? (state.sites[id]?.page ?? null) : null;
  const merged = appendPage(before, res);
  const fresh = merged.cards.slice(before?.cards.length ?? 0);
  set({
    found: [...state.found, ...fresh.map((card) => ({ sourceId: id, card }))],
  });
  setSite(id, { status: "done", page: merged, loadingMore: false });
}

function ask(id: string): void {
  const mine = run;
  setSite(id, { status: "waiting", page: null });
  const giveUp = () => {
    if (mine === run && state.sites[id]?.status === "waiting") {
      setSite(id, { status: "failed" });
    }
  };
  const timer = setTimeout(giveUp, PATIENCE_MS);
  fetchPage(id, 1)
    .catch((e) => {
      console.warn(`[search] ${id}:`, e);
      giveUp();
    })
    .finally(() => clearTimeout(timer));
}

/** The websites the language leaves are asked by the page, through
 *  startSearch, which is given their ids. */
export function setSearchLanguage(language: string | null): void {
  if (language !== state.language) set({ language });
}

/** Search `ids` for `query`. The same query again only asks websites not
 *  asked yet (one just installed), unless `fresh`. */
export function startSearch(
  query: string,
  ids: readonly string[],
  opts?: { fresh?: boolean },
): void {
  const q = query.trim();
  if (q !== state.query || opts?.fresh) {
    run += 1;
    // A new search with every website off could only come back empty.
    const none = ids.every((id) => state.off.has(id));
    set({
      query: q,
      sites: {},
      found: [],
      off: none ? without(state.off, ids) : state.off,
    });
  }
  askMissing(ids);
}

function without(off: ReadonlySet<string>, ids: readonly string[]) {
  const left = new Set(off);
  for (const id of ids) left.delete(id);
  return left;
}

function askMissing(ids: readonly string[]): void {
  if (!state.query) return;
  for (const id of ids) {
    if (!state.off.has(id) && !state.sites[id]) ask(id);
  }
}

export function toggleSite(id: string): void {
  const off = new Set(state.off);
  if (!off.delete(id)) off.add(id);
  set({ off });
  askMissing([id]);
}

/** `ids` are the websites listed: another language's keep their switches. */
export function selectAllSites(ids: readonly string[]): void {
  set({ off: without(state.off, ids) });
  askMissing(ids);
}

export function clearSites(ids: readonly string[]): void {
  set({ off: new Set([...state.off, ...ids]) });
}

export function retrySites(ids: readonly string[]): void {
  for (const id of ids) ask(id);
}

/** The next page of every one of `ids` that has one. A website that fails
 *  here keeps what it already gave, and can be asked again. */
export async function loadMore(ids: readonly string[]): Promise<void> {
  const mine = run;
  await Promise.all(
    ids.map(async (id) => {
      const site = state.sites[id];
      if (site?.status !== "done" || !site.page?.hasMore || site.loadingMore) {
        return;
      }
      setSite(id, { loadingMore: true });
      try {
        await fetchPage(id, site.page.page + 1);
      } catch (e) {
        console.warn(`[search] ${id}, more:`, e);
        if (mine === run) setSite(id, { loadingMore: false });
      }
    }),
  );
}

// ── joining the same novel ───────────────────────────────────────────────

/** A title as compared between websites: without case, punctuation, Arabic
 *  vowel marks, the spellings Arabic sites mix freely, or a leading "رواية"
 *  ("novel"), which some put before every title. */
export function titleKey(title: string): string {
  return title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}\u0640]/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/^\s*روايه\s+(?=\S)/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export interface NovelGroup {
  key: string;
  title: string;
  coverUrl?: string;
  /** One per website that has it, in the order they answered. */
  offers: Found[];
}

/** Results as covers: the same title on several websites is one. Two results
 *  of ONE website stay apart, since it lists them as different novels. */
export function groupFound(found: readonly Found[]): NovelGroup[] {
  const groups = new Map<string, NovelGroup>();
  for (const f of found) {
    const base = titleKey(f.card.title) || f.card.url;
    let n = 0;
    let key = base;
    while (groups.get(key)?.offers.some((o) => o.sourceId === f.sourceId)) {
      n += 1;
      key = `${base}#${n}`;
    }
    const group = groups.get(key);
    if (group) {
      group.offers.push(f);
      group.coverUrl ??= f.card.coverUrl;
    } else {
      groups.set(key, {
        key,
        title: f.card.title,
        coverUrl: f.card.coverUrl,
        offers: [f],
      });
    }
  }
  return [...groups.values()];
}

/** Test-only: the module outlives component mounts. */
export function __resetForTests(): void {
  run += 1;
  state = EMPTY;
}
