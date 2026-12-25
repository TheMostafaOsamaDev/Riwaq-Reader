import { beforeEach, expect, it, vi } from "vitest";

const q = vi.hoisted(() => ({
  jobs: [] as { kind: string; status: string }[],
  counters: { chDone: 0, chFailed: 0, chCancelled: 0, cvDone: 0, cvFailed: 0 },
  emit: () => {},
}));
vi.mock("./downloadQueue", () => ({
  getState: () => ({ jobs: q.jobs }),
  getResolvedCounters: () => ({ ...q.counters }),
  isActive: (j: { status: string }) =>
    j.status === "queued" || j.status === "running",
  isUserJob: (j: { kind: string }) => j.kind !== "library-add",
  subscribe: (fn: () => void) => {
    q.emit = fn;
    return () => {};
  },
}));

let status: typeof import("./downloadsStatus");

beforeEach(async () => {
  vi.useFakeTimers();
  q.jobs = [];
  // A run earlier in the session: the count must start from here.
  q.counters = {
    chDone: 7,
    chFailed: 1,
    chCancelled: 0,
    cvDone: 0,
    cvFailed: 0,
  };
  vi.resetModules();
  status = await import("./downloadsStatus");
});

const say = (...statuses: string[]) => {
  q.jobs = statuses.map((s) => ({ kind: "chapter", status: s }));
  q.emit();
  return status.getDownloadsStatus();
};

it("counts a run, then says Done for a moment", () => {
  expect(say("running", "queued", "queued")).toEqual({
    kind: "active",
    resolved: 0,
    total: 3,
  });
  q.counters.chDone = 9;
  expect(say("done", "done", "running")).toEqual({
    kind: "active",
    resolved: 2,
    total: 3,
  });
  q.counters.chDone = 10;
  expect(say("done", "done", "done")).toEqual({ kind: "done" });
  vi.advanceTimersByTime(status.DONE_MS);
  expect(status.getDownloadsStatus()).toEqual({ kind: "idle" });
});

it("a cancelled job leaves the total, and is not Done", () => {
  say("running", "queued");
  q.counters.chCancelled = 1;
  expect(say("running", "cancelled")).toEqual({
    kind: "active",
    resolved: 0,
    total: 1,
  });
  q.counters.chCancelled = 2;
  expect(say("cancelled", "cancelled")).toEqual({ kind: "idle" });
});

it("failures stay until they are retried or cleared", () => {
  say("running", "running");
  q.counters.chDone = 8;
  q.counters.chFailed = 2;
  const failed = { kind: "attention", failed: 1, stopped: 0 };
  expect(say("done", "error")).toEqual(failed);
  vi.advanceTimersByTime(60_000);
  expect(status.getDownloadsStatus()).toEqual(failed);
  q.counters.chFailed = 1;
  expect(say("done", "running")).toEqual({
    kind: "active",
    resolved: 0,
    total: 1,
  });
  q.jobs = [];
  q.emit();
  expect(status.getDownloadsStatus()).toEqual({ kind: "idle" });
});

it("reports downloads cut off when the app closed", () => {
  expect(say("interrupted", "interrupted")).toEqual({
    kind: "attention",
    failed: 0,
    stopped: 2,
  });
});

it("never mentions the app's own jobs", () => {
  q.jobs = [{ kind: "library-add", status: "running" }];
  q.emit();
  expect(status.getDownloadsStatus()).toEqual({ kind: "idle" });
});
