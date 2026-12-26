// Automatic-retry, error classification, and throttle behaviour of the
// download queue. Companion to downloadQueue.test.ts (which covers
// cooperative cancellation); kept separate so this file can install a
// live snapshot + source that fail on demand without disturbing the
// null-fixtures the cancellation suite is written against.
import { beforeEach, describe, expect, it, vi } from "vitest";

// A source whose getChapterContent fails a configurable number of times
// (with a configurable message) before succeeding, so one case can model a
// transient blip and the next a permanent error. Read at call time.
let failuresLeft = 0;
let failureMessage = "HTTP 503 Service Unavailable for https://x/5";
let contentCalls = 0;
let writeCalls = 0;
let onBeforeThrow: (() => void) | null = null;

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
  // The real marker helper would miss our synthetic messages anyway, but
  // mocking keeps this unit free of the transport import chain.
  isSessionExpiredError: (m: string) => m.includes("SESSION_EXPIRED:"),
  notifySessionExpired: async () => {},
  resetSessionExpiredNotices: () => {},
}));
vi.mock("../sources/host", () => ({
  createHost: () => ({
    log: () => {},
    fetchBytes: async () => new Uint8Array(),
  }),
}));
vi.mock("../sources/registry", () => ({
  ensureExtensions: async () => {},
  getSource: () => ({
    getChapterContent: async () => {
      contentCalls++;
      if (failuresLeft > 0) {
        failuresLeft--;
        onBeforeThrow?.();
        throw new Error(failureMessage);
      }
      // One plain text line, no images.
      return [{ type: "text", content: "hello" }];
    },
  }),
}));
vi.mock("./sourceLibrary", () => ({
  discardStagedImages: async () => {},
  stageChapterImage: async () => "staged",
  readSnapshot: async () => ({
    sourceId: "s1",
    title: "Novel",
    volumes: [
      { id: 1, chapters: [{ id: 5, title: "C5", url: "https://x/5" }] },
    ],
  }),
  writeChapterContent: async () => {
    writeCalls++;
  },
  markChapterDownloaded: async () => {},
}));

import {
  __resetQueueForTests,
  cancel,
  clearJobs,
  enqueue,
  getState,
  isRateLimitError,
  isTransientDownloadError,
  subscribe,
  type DownloadJobStatus,
} from "./downloadQueue";

/** Resolve when the given job reaches a terminal status. */
function waitForTerminal(jobId: string): Promise<DownloadJobStatus> {
  const terminal = (s: DownloadJobStatus) =>
    s === "done" || s === "error" || s === "cancelled";
  return new Promise((resolve) => {
    const check = () => {
      const job = getState().jobs.find((j) => j.id === jobId);
      if (job && terminal(job.status)) {
        resolve(job.status);
        return true;
      }
      return false;
    };
    if (check()) return;
    const off = subscribe(() => {
      if (check()) off();
    });
  });
}

const enqueueChapter = () =>
  enqueue({
    libraryEntryId: "e1",
    chapterId: 5,
    novelTitle: "Novel",
    chapterTitle: "C5",
  });

beforeEach(() => {
  // No spacing (synchronous pump) and zero backoff so retries don't sleep
  // the suite.
  __resetQueueForTests({ requestSpacingMs: 0, retryBaseMs: 0 });
  for (const j of getState().jobs) j.status = "cancelled";
  clearJobs();
  failuresLeft = 0;
  failureMessage = "HTTP 503 Service Unavailable for https://x/5";
  contentCalls = 0;
  writeCalls = 0;
  onBeforeThrow = null;
});

describe("isTransientDownloadError", () => {
  it("treats 5xx / 408 / 429 and connection errors as transient", () => {
    expect(isTransientDownloadError("HTTP 503 for https://x")).toBe(true);
    expect(isTransientDownloadError("HTTP 500 for https://x")).toBe(true);
    expect(isTransientDownloadError("HTTP 429 for https://x")).toBe(true);
    expect(isTransientDownloadError("HTTP 408 for https://x")).toBe(true);
    expect(isTransientDownloadError("operation timed out")).toBe(true);
    expect(isTransientDownloadError("error sending request for url")).toBe(
      true,
    );
    expect(isTransientDownloadError("dns error: no record")).toBe(true);
  });

  it("treats other 4xx, session expiry and unknown messages as permanent", () => {
    expect(isTransientDownloadError("HTTP 404 for https://x")).toBe(false);
    expect(isTransientDownloadError("HTTP 403 for https://x")).toBe(false);
    expect(isTransientDownloadError("SESSION_EXPIRED: x.com")).toBe(false);
    expect(
      isTransientDownloadError("Chapter 5 isn't in this novel's listing."),
    ).toBe(false);
    expect(isTransientDownloadError("some parser blew up")).toBe(false);
  });

  it("flags rate limits for the cooldown", () => {
    expect(isRateLimitError("HTTP 429 for https://x")).toBe(true);
    expect(isRateLimitError("Too Many Requests")).toBe(true);
    expect(isRateLimitError("HTTP 503 for https://x")).toBe(false);
  });
});

describe("automatic retry", () => {
  it("retries a transient failure and lands done", async () => {
    failuresLeft = 2; // fails twice, succeeds on the third attempt
    const id = enqueueChapter();
    const status = await waitForTerminal(id);
    expect(status).toBe("done");
    expect(contentCalls).toBe(3);
    expect(writeCalls).toBe(1); // only the successful attempt persists
  });

  it("does not retry a permanent failure", async () => {
    failuresLeft = 99;
    failureMessage = "HTTP 404 for https://x/5";
    const id = enqueueChapter();
    const status = await waitForTerminal(id);
    expect(status).toBe("error");
    expect(contentCalls).toBe(1); // one shot, no retries
    const job = getState().jobs.find((j) => j.id === id);
    expect(job?.error).toContain("404");
  });

  it("gives up after the attempt budget on a persistent transient error", async () => {
    failuresLeft = 99; // always transient-fails
    const id = enqueueChapter();
    const status = await waitForTerminal(id);
    expect(status).toBe("error");
    expect(contentCalls).toBe(3); // MAX_DOWNLOAD_ATTEMPTS
  });

  it("waits out the rate-limit cooldown before retrying a 429", async () => {
    // A 429 both counts as transient (so it retries) AND arms a shared
    // dispatch cooldown. The retry must honour that cooldown rather than
    // re-hitting the source after only its own (here zero) backoff — else it
    // compounds the rate limit. Short cooldown so the test needn't wait 15s.
    __resetQueueForTests({
      requestSpacingMs: 0,
      retryBaseMs: 0,
      rateLimitCooldownMs: 80,
    });
    failuresLeft = 1;
    failureMessage = "HTTP 429 Too Many Requests for https://x/5";
    const times: number[] = [];
    onBeforeThrow = () => times.push(Date.now());
    const started = Date.now();
    const id = enqueueChapter();
    const status = await waitForTerminal(id);
    expect(status).toBe("done");
    expect(contentCalls).toBe(2);
    // The successful retry landed only after the cooldown had elapsed.
    expect(Date.now() - started).toBeGreaterThanOrEqual(70);
  });

  it("honours a cancel that races a transient failure (no retry, lands cancelled)", async () => {
    failuresLeft = 99;
    const id = enqueueChapter();
    // Cancel the running job the first time its fetch is entered, just
    // before it throws its transient error. The retry loop must see the
    // cancel and stop rather than retry, and the terminal path must call it
    // cancelled, not error.
    onBeforeThrow = () => cancel(id);
    const status = await waitForTerminal(id);
    expect(status).toBe("cancelled");
    expect(contentCalls).toBe(1);
  });
});
