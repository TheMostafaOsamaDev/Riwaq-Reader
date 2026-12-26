// The queue as the Downloads page drives it: many jobs at once, clearing,
// and what survives the app being killed.
import { beforeEach, describe, expect, it, vi } from "vitest";

let file: string | null = null;
let hold: Promise<void> | null = null;
const covers: string[] = [];

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 13 },
  exists: async () => file !== null,
  mkdir: async () => {},
  readTextFile: async () => file ?? "{}",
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
vi.mock("../sources/host", () => ({ createHost: () => ({ log: () => {} }) }));
vi.mock("../sources/registry", () => ({
  ensureExtensions: async () => {},
  getSource: () => ({
    getChapterContent: async () => {
      if (hold) await hold;
      return [{ type: "text", content: "hi" }];
    },
  }),
}));
vi.mock("./sourceLibrary", () => ({
  discardStagedImages: async () => {},
  stageChapterImage: async () => "staged",
  readSnapshot: async () => ({
    sourceId: "s",
    title: "Novel",
    volumes: [
      {
        id: 1,
        chapters: Array.from({ length: 700 }, (_, i) => ({
          id: i + 1,
          title: `C${i + 1}`,
          url: `https://x/${i + 1}`,
        })),
      },
    ],
  }),
  writeChapterContent: async () => {},
  markChapterDownloaded: async () => {},
}));
vi.mock("./library", () => ({
  saveNovelCover: async (id: string) => {
    covers.push(id);
  },
}));

type Queue = typeof import("./downloadQueue");
let q: Queue;

const add = (n: number) =>
  q.enqueue({
    libraryEntryId: "e1",
    chapterId: n,
    novelTitle: "Novel",
    chapterTitle: `C${n}`,
  });
const tally = () => {
  const out: Record<string, number> = {};
  for (const j of q.getState().jobs) out[j.status] = (out[j.status] ?? 0) + 1;
  return out;
};

beforeEach(async () => {
  file = null;
  covers.length = 0;
  hold = new Promise(() => {});
  vi.resetModules();
  q = await import("./downloadQueue");
  q.__resetQueueForTests();
});

const saved = (status: string, count: number, extra: object = {}) =>
  Array.from({ length: count }, (_, i) => ({
    id: `dl-${i + 1}-x`,
    kind: "chapter",
    libraryEntryId: "e1",
    novelTitle: "Novel",
    chapterId: i + 1,
    chapterTitle: `C${i + 1}`,
    status,
    progress: 0,
    enqueuedAt: 1,
    updatedAt: i + 1,
    ...extra,
  }));

describe("many jobs at once", () => {
  it("tells listeners once for a whole batch", () => {
    const seen = vi.fn();
    q.subscribe(seen);
    q.batch(() => {
      for (let i = 1; i <= 200; i++) add(i);
    });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(q.getState().jobs).toHaveLength(200);
  });

  it("cancels the waiting ones and marks the running ones as cancelling", () => {
    const ids = [1, 2, 3, 4].map(add);
    const seen = vi.fn();
    q.subscribe(seen);
    q.cancelMany(ids);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(tally()).toEqual({ running: 2, cancelled: 2 });
    expect(ids.map(q.isCancelling)).toEqual([true, true, false, false]);
  });

  it("can retry what was cancelled", () => {
    const ids = [1, 2, 3].map(add);
    q.cancel(ids[2]);
    expect(tally().cancelled).toBe(1);
    q.retryMany(ids);
    expect(tally()).toEqual({ running: 2, queued: 1 });
  });

  it("replaces a chapter's old entry when it is queued again", () => {
    const ids = [1, 2, 3].map(add);
    q.cancel(ids[2]);
    add(3);
    expect(q.getState().jobs).toHaveLength(3);
    expect(tally().cancelled).toBeUndefined();
  });
});

describe("clearing", () => {
  it("takes only the given jobs, and never a working one", () => {
    const ids = [1, 2, 3, 4].map(add);
    q.cancel(ids[2]);
    q.cancel(ids[3]);
    q.clearJobs([ids[0], ids[3]]);
    expect(q.getState().jobs.map((j) => j.id)).toEqual([
      ids[0],
      ids[1],
      ids[2],
    ]);
  });
});

describe("after the app was killed", () => {
  it("keeps every interrupted chapter when one of them finishes", async () => {
    // They used to count as history, of which only 50 were kept.
    file = JSON.stringify({ version: 1, jobs: saved("queued", 300) });
    hold = null;
    await q.loadPersistedQueue();
    expect(tally()).toEqual({ interrupted: 300 });
    q.retry("dl-1-x");
    await vi.waitFor(() => expect(tally().done).toBe(1));
    expect(tally().interrupted).toBe(299);
  });

  it("keeps a bounded history", async () => {
    file = JSON.stringify({
      version: 1,
      jobs: [...saved("done", 600), ...saved("error", 1, { id: "dl-900-x" })],
    });
    hold = null;
    await q.loadPersistedQueue();
    q.retry("dl-900-x");
    await vi.waitFor(() => expect(tally()).toEqual({ done: 500 }));
  });

  it("fetches missing covers again by itself", async () => {
    const cover = { kind: "library-add", coverUrl: "u", sourceId: "s" };
    file = JSON.stringify({
      version: 1,
      jobs: [
        ...saved("error", 1, { ...cover, libraryEntryId: "failed" }),
        ...saved("done", 1, { ...cover, id: "dl-2-x", libraryEntryId: "ok" }),
      ],
    });
    await q.loadPersistedQueue();
    await vi.waitFor(() => expect(covers).toEqual(["failed"]));
  });
});

it("a whole novel of thousands of chapters queues at once, without repeats", () => {
  const chapters = Array.from({ length: 6000 }, (_, i) => ({
    id: i + 1,
    title: `C${i + 1}`,
    ...(i < 10 ? { downloadedAt: 1 } : {}),
  }));
  const novel = { title: "Novel", volumes: [{ chapters }] };
  const all = new Set(chapters.map((c) => c.id));
  let heard = 0;
  const off = q.subscribe(() => heard++);
  expect(q.enqueueChapters(novel, all, "big")).toBe(5990);
  off();
  // Queued, and the first downloads started: not once per chapter.
  expect(heard).toBeLessThan(10);
  expect(q.enqueueChapters(novel, all, "big")).toBe(0);
});
