// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const recorded: { kind: string; seconds: number }[] = [];
vi.mock("./activityStore", () => ({
  recordTime: (c: { kind: string; seconds: number }) => recorded.push(c),
  flushActivity: async () => {},
  loadActivity: async () => {},
}));
vi.mock("./profileStore", () => ({
  loadProfile: async () => {},
  profile: { state: { data: { track: true } } },
}));
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => p,
  invoke: async () => null,
}));

import { readAloud } from "../readAloud/controller";
import { startReadingTracker } from "./tracker";

const seconds = (kind: string) =>
  recorded.filter((c) => c.kind === kind).reduce((n, c) => n + c.seconds, 0);

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  recorded.length = 0;
  readAloud.reset();
  stop = startReadingTracker();
});
afterEach(() => {
  stop();
  readAloud.reset();
  vi.useRealTimers();
});

it("counts listening from the first sound, not while the voice is prepared", () => {
  readAloud.set({
    active: true,
    playing: true,
    bookId: "b",
  });
  // The chapter is loading, or the online voice is asking for consent.
  vi.advanceTimersByTime(30_000);
  readAloud.set({ index: 3, system: false, ahead: { 3: "preparing" } });
  vi.advanceTimersByTime(60_000);
  expect(seconds("listen")).toBe(0);

  readAloud.set({ ahead: { 3: "ready" } });
  vi.advanceTimersByTime(20_000);
  readAloud.set({ playing: false });
  vi.advanceTimersByTime(20_000);
  expect(seconds("listen")).toBe(20);
});

it("counts the system voice, which needs no preparing", () => {
  readAloud.set({
    active: true,
    playing: true,
    bookId: "b",
    index: 0,
    system: true,
  });
  vi.advanceTimersByTime(10_000);
  readAloud.set({ playing: false });
  expect(seconds("listen")).toBe(10);
});
