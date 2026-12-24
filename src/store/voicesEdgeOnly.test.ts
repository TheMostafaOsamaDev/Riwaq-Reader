import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});

const { voices, setEdgeOnlyTest, installVoice, deleteVoice, assignVoice } =
  await import("./voices");

const realInstalled = {
  schema: 1,
  models: {
    moss: { version: "1", installedAt: 0, bytes: 100 },
    tiny: { version: "1", installedAt: 0, bytes: 50 },
  },
  assign: { ar: { model: "moss", voice: "ar-f" } },
};

beforeEach(() => {
  mem.clear();
  invoke.mockReset();
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === "tts_voices")
      return {
        manifest: { schema: 1, revision: 1, updated: "", models: [] },
        installed: realInstalled,
        platform: "macos",
        runtimes: [],
        edge: true,
        appVersion: "1.0.0",
        installing: [],
      };
    if (cmd === "tts_install") return realInstalled;
    throw new Error(`unexpected ${cmd}`);
  });
});

describe("Edge-only test mode", () => {
  it("hides the downloaded voices and the real choices", async () => {
    await setEdgeOnlyTest(true);
    expect(voices.state.snapshot?.installed.models).toEqual({});
    expect(voices.state.snapshot?.installed.assign).toEqual({});
  });

  it("keeps test choices apart from the real ones", async () => {
    await setEdgeOnlyTest(true);
    await assignVoice("ar", { model: "edge", voice: "ar-SA-ZariyahNeural" });
    expect(invoke).not.toHaveBeenCalledWith("tts_assign", expect.anything());
    await setEdgeOnlyTest(false);
    expect(voices.state.snapshot?.installed.assign).toEqual(
      realInstalled.assign,
    );
  });

  it("shows a model again once downloaded, and never deletes files", async () => {
    await setEdgeOnlyTest(true);
    await installVoice("tiny");
    expect(Object.keys(voices.state.snapshot?.installed.models ?? {})).toEqual([
      "tiny",
    ]);
    await deleteVoice("tiny");
    expect(invoke).not.toHaveBeenCalledWith("tts_delete", expect.anything());
    expect(voices.state.snapshot?.installed.models).toEqual({});
  });
});
