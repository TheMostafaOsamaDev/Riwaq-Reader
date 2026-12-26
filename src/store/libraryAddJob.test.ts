// The cover is the only part of adding a novel that needs the network, so
// it is the only part that is a queue job. Its payload is three strings,
// which is what lets a job reloaded as "interrupted" after an app kill
// resume without refetching anything.
import { beforeEach, describe, expect, it, vi } from "vitest";

let coverCalls: { entryId: string; coverUrl: string }[] = [];
let coverShouldFail = false;

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 13 },
  exists: async () => false,
  mkdir: async () => {},
  readTextFile: async () => "{}",
  writeTextFile: async () => {},
}));
vi.mock("./legacyRoot", () => ({
  ROOT: "riwaq",
  LEGACY_ROOT: "leaflet",
  migrateLegacyRoot: async () => {},
}));
vi.mock("./sessionExpiry", () => ({
  isSessionExpiredError: () => false,
  notifySessionExpired: async () => {},
  resetSessionExpiredNotices: () => {},
}));
vi.mock("../sources/host", () => ({ createHost: () => ({}) }));
vi.mock("../sources/registry", () => ({
  ensureExtensions: async () => {},
  getSource: () => null,
}));
vi.mock("./sourceLibrary", () => ({
  discardStagedImages: async () => {},
  stageChapterImage: async () => "staged",
  readSnapshot: async () => null,
  writeChapterContent: async () => {},
  markChapterDownloaded: async () => {},
}));
vi.mock("./library", () => ({
  saveNovelCover: async (entryId: string, coverUrl: string) => {
    coverCalls.push({ entryId, coverUrl });
    if (coverShouldFail) throw new Error("HTTP 403 for cover");
  },
}));

import {
  __resetQueueForTests,
  clearJobs,
  enqueueLibraryAdd,
  getResolvedCounters,
  getState,
  isUserJob,
  retry,
  setDownloadConcurrency,
  type EnqueueLibraryAddDescriptor,
} from "./downloadQueue";

import { activeQueueCount } from "./backgroundTasks";

/** The queue pumps asynchronously; let its microtasks and the dynamic
 *  import inside the worker settle. */
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

function descriptor(
  overrides: Partial<EnqueueLibraryAddDescriptor> = {},
): EnqueueLibraryAddDescriptor {
  return {
    libraryEntryId: "entry-1",
    novelTitle: "القس المجنون",
    sourceId: "kolnovel",
    novelUrl: "https://kolnovel.test/novel/1",
    coverUrl: "https://kolnovel.test/cover.webp",
    ...overrides,
  };
}

beforeEach(async () => {
  // Synchronous pump, no backoff: settle() only drains microtasks, so the
  // request-spacing throttle and retry sleeps must be off for these timing
  // assumptions to hold.
  __resetQueueForTests();
  for (const j of getState().jobs) j.status = "cancelled";
  clearJobs();
  coverCalls = [];
  coverShouldFail = false;
});

describe("library-add jobs", () => {
  it("runs the cover save and lands done", async () => {
    const id = enqueueLibraryAdd(descriptor());
    await settle();
    const job = getState().jobs.find((j) => j.id === id);
    expect(job?.status).toBe("done");
    expect(coverCalls).toEqual([
      {
        entryId: "entry-1",
        coverUrl: "https://kolnovel.test/cover.webp",
      },
    ]);
  });

  it("does not queue a second job for the same entry", async () => {
    const a = enqueueLibraryAdd(descriptor());
    const b = enqueueLibraryAdd(descriptor());
    expect(b).toBe(a);
    await settle();
    expect(coverCalls).toHaveLength(1);
  });

  it("queues separately for a different entry", async () => {
    // Force the two jobs to run one after another rather than both
    // starting in the same pump tick. Two library-add jobs racing to the
    // same still-unresolved "./library" specifier trip a real Vitest
    // limitation (vitest-dev/vitest#7040): the second concurrent dynamic
    // import of a module mocked with vi.mock can silently resolve to the
    // real, unmocked module instead of the mock. Concurrency 1 sidesteps
    // that without touching production code, and still proves both
    // entries queue and both covers get fetched.
    setDownloadConcurrency(1);
    try {
      enqueueLibraryAdd(descriptor());
      enqueueLibraryAdd(descriptor({ libraryEntryId: "entry-2" }));
      await settle();
      expect(coverCalls.map((c) => c.entryId).sort()).toEqual([
        "entry-1",
        "entry-2",
      ]);
    } finally {
      setDownloadConcurrency(2); // restore the default so sibling tests
      // in this file aren't left serialized behind this one.
    }
  });

  it("leaves the counters the user's summaries are made of alone", async () => {
    const before = getResolvedCounters();
    coverShouldFail = true;
    enqueueLibraryAdd(descriptor());
    await settle();
    expect(getResolvedCounters()).toEqual(before);
  });

  it("carries everything it needs to resume after a kill", async () => {
    const id = enqueueLibraryAdd(descriptor());
    const job = getState().jobs.find((j) => j.id === id);
    expect(job?.kind).toBe("library-add");
    // No parsed novel, no in-memory handle: three strings and the entry id.
    expect(job).toMatchObject({
      libraryEntryId: "entry-1",
      sourceId: "kolnovel",
      novelUrl: "https://kolnovel.test/novel/1",
      coverUrl: "https://kolnovel.test/cover.webp",
    });
    await settle();
  });

  it("retries a failed cover fetch and completes", async () => {
    coverShouldFail = true;
    const id = enqueueLibraryAdd(descriptor());
    await settle();
    expect(getState().jobs.find((j) => j.id === id)?.status).toBe("error");

    coverShouldFail = false;
    retry(id);
    await settle();
    expect(getState().jobs.find((j) => j.id === id)?.status).toBe("done");
    expect(coverCalls).toHaveLength(2);
  });

  it("is not something the user is told about", () => {
    enqueueLibraryAdd(descriptor());
    const [cover] = getState().jobs;
    expect(isUserJob(cover)).toBe(false);
    // Not background work either: it would put up the Android service's
    // notification.
    expect(activeQueueCount(getState().jobs)).toBe(0);
  });
});
