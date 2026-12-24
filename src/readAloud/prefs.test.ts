import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  convertFileSrc: (p: string) => p,
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

const prefs = await import("./prefs");
const controller = await import("./controller");

describe("read aloud playback prefs", () => {
  it("turns the Settings timer default into a timer", () => {
    expect(prefs.sleepFromDefault("off")).toBeNull();
    expect(prefs.sleepFromDefault("chapter")).toEqual({ kind: "chapter" });
    expect(prefs.sleepFromDefault("30")).toEqual({
      kind: "minutes",
      minutes: 30,
    });
  });

  it("keeps a choice", () => {
    prefs.setReadAloudPref("follow", false);
    prefs.setReadAloudPref("sleepDefault", "15");
    expect(prefs.readAloudPrefs.state).toEqual({
      follow: false,
      highlight: true,
      sleepDefault: "15",
    });
    prefs.setReadAloudPref("follow", true);
    prefs.setReadAloudPref("sleepDefault", "off");
  });

  it("hands the library request to Settings once", () => {
    expect(prefs.takeLibraryRequest()).toBe(false);
    prefs.revealVoiceLibrary();
    expect(prefs.takeLibraryRequest()).toBe(true);
    expect(prefs.takeLibraryRequest()).toBe(false);
  });
});

describe("extending the sleep timer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    controller.setSleepTimer(null);
    vi.useRealTimers();
  });

  it("adds five minutes to what is left", () => {
    controller.setSleepTimer({ kind: "minutes", minutes: 15 });
    vi.advanceTimersByTime(10 * 60_000);
    controller.extendSleepTimer(5);
    const t = controller.readAloud.state.sleep;
    expect(t?.kind).toBe("minutes");
    if (t?.kind !== "minutes") return;
    expect(t.endsAt - Date.now()).toBe(10 * 60_000);
    // Still running at the old end, gone after the new one.
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(controller.readAloud.state.sleep).not.toBeNull();
    vi.advanceTimersByTime(5 * 60_000);
    expect(controller.readAloud.state.sleep).toBeNull();
  });

  it("leaves a chapter-end timer alone", () => {
    controller.setSleepTimer({ kind: "chapter" });
    controller.extendSleepTimer(5);
    expect(controller.readAloud.state.sleep).toEqual({ kind: "chapter" });
  });
});
