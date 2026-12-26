// What a download asks of the page while it runs: pictures stay out of it,
// progress is gathered, and pacing does not lean on a hidden page's timers.
// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const invoke = vi.fn(async (_cmd: string, _args?: unknown) => {});
let imageFails = false;
const files: unknown[] = [];
let discarded = 0;
let extensionsLoaded = false;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: unknown) => invoke(cmd, args),
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 13 },
  exists: async () => true,
  mkdir: async () => {},
  readTextFile: async () => "{}",
  writeTextFile: async () => {},
}));
vi.mock("./legacyRoot", () => ({ migrateLegacyRoot: async () => {} }));
vi.mock("./sessionExpiry", () => ({
  isSessionExpiredError: () => false,
  notifySessionExpired: async () => {},
  resetSessionExpiredNotices: () => {},
}));
vi.mock("../sources/host", () => ({ createHost: () => ({ log: () => {} }) }));
vi.mock("../sources/registry", () => ({
  ensureExtensions: async () => {
    extensionsLoaded = true;
  },
  getSource: () =>
    extensionsLoaded
      ? {
          getChapterContent: async () => [
            { type: "text", content: "hello" },
            { type: "image", content: "https://x/a.png" },
          ],
        }
      : null,
}));
vi.mock("./sourceLibrary", () => ({
  readSnapshot: async () => ({
    sourceId: "s1",
    volumes: [
      { id: 1, chapters: [{ id: 5, title: "C5", url: "https://x/5" }] },
    ],
  }),
  stageChapterImage: async (_e: string, _c: number, name: string) => {
    if (imageFails) throw new Error("HTTP 404");
    return `staging/${name}`;
  },
  discardStagedImages: async () => {
    discarded++;
  },
  writeChapterContent: async (...args: unknown[]) => {
    files.push(args[2], args[3]);
  },
  markChapterDownloaded: async () => {},
}));

import { sleep } from "../lib/sleep";
import {
  __resetQueueForTests,
  clearJobs,
  downloadChapter,
  enqueue,
  getState,
  subscribe,
} from "./downloadQueue";

const hide = (hidden: boolean) =>
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (hidden ? "hidden" : "visible"),
  });

beforeEach(() => {
  __resetQueueForTests();
  clearJobs();
  files.length = 0;
  imageFails = false;
  discarded = 0;
  invoke.mockClear();
});
afterEach(() => hide(false));

it("loads the extensions itself, so a retry works before the Store is opened", async () => {
  extensionsLoaded = false;
  await expect(downloadChapter("e1", 5)).resolves.toBeUndefined();
});

it("hands over the picture as a staged file, not as bytes", async () => {
  await downloadChapter("e1", 5);
  expect(files).toEqual([
    [
      { type: "text", content: "hello" },
      { type: "image", content: "img-001.png" },
    ],
    [{ basename: "img-001.png", staged: "staging/img-001.png" }],
  ]);
});

it("keeps the address of a picture it could not fetch", async () => {
  imageFails = true;
  await downloadChapter("e1", 5);
  expect(files[0]).toContainEqual({
    type: "image",
    content: "https://x/a.png",
  });
  expect(files[1]).toEqual([]);
});

it("clears the staged pictures of a chapter cancelled before it is written", async () => {
  await expect(
    downloadChapter("e1", 5, (p) => {
      if (p >= 0.9) throw new Error("cancelled");
    }),
  ).rejects.toThrow("cancelled");
  expect(files).toEqual([]);
  expect(discarded).toBe(1);
});

it("tells listeners of a chapter's start and end, not of each step", async () => {
  let calls = 0;
  const off = subscribe(() => calls++);
  enqueue({
    libraryEntryId: "e1",
    chapterId: 5,
    novelTitle: "N",
    chapterTitle: "C",
  });
  await vi.waitFor(() => expect(getState().jobs[0].status).toBe("done"));
  off();
  expect(calls).toBe(3); // queued, running, done
});

it("waits in Rust while the page is hidden", async () => {
  await sleep(1);
  expect(invoke).not.toHaveBeenCalled();
  hide(true);
  await sleep(300);
  expect(invoke).toHaveBeenCalledWith("wait_ms", { ms: 300 });
});
