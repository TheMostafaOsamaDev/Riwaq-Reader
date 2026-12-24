import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ManifestModel } from "../readAloud/manifest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
let emit: ((e: { payload: unknown }) => void) | null = null;
vi.mock("@tauri-apps/api/event", () => ({
  listen: (_name: string, cb: (e: { payload: unknown }) => void) => {
    emit = cb;
    return Promise.resolve(() => {});
  },
}));

const {
  voices,
  refreshVoices,
  installVoice,
  voiceFor,
  modelViews,
  SYSTEM_VOICE,
} = await import("./voices");

const SHA = "a".repeat(64);
function model(
  id: string,
  kind = "f5",
  over: Partial<ManifestModel> = {},
): ManifestModel {
  return {
    id,
    name: id,
    family: "F",
    version: "1.0.0",
    status: "candidate",
    runtime: { kind, minApp: "0.0.0" },
    languages: [{ tag: "ar" }],
    voices: [{ id: "default", name: "Default" }],
    frontend: { arabicDiacritics: "helps", numbersAsWords: true, requires: [] },
    files: [{ path: "m.onnx", url: "https://x/y", sha256: SHA, bytes: 100 }],
    license: { spdx: "MIT", url: "", attribution: "", commercial: true },
    requirements: { platforms: ["macos"], minRamMb: 0, accel: "none" },
    sampleRate: 24000,
    ...over,
  };
}

function snapshot(over = {}) {
  return {
    manifest: {
      schema: 1,
      revision: 1,
      updated: "x",
      models: [
        model("installed-one"),
        model("fresh"),
        model("future", "chatterbox"),
        model("desk", "f5", {
          requirements: { platforms: ["linux"], minRamMb: 0, accel: "none" },
        }),
        model("gone", "f5", { status: "retired" }),
      ],
    },
    installed: {
      schema: 1,
      models: {
        "installed-one": { version: "1.0.0", installedAt: 1, bytes: 100 },
      },
      assign: { ar: { model: "installed-one", voice: "default" } },
    },
    platform: "macos",
    runtimes: ["f5"],
    appVersion: "0.9.0",
    installing: [],
    ...over,
  };
}

beforeEach(() => {
  voices.reset();
  invoke.mockReset();
});

describe("voices store", () => {
  it("loads the snapshot and maps every entry to a view", async () => {
    invoke.mockResolvedValueOnce(snapshot());
    await refreshVoices();
    const kinds = Object.fromEntries(
      modelViews(voices.state).map((v) => [v.model.id, v.kind]),
    );
    expect(kinds).toEqual({
      "installed-one": "installed",
      fresh: "available",
      future: "blocked",
      desk: "blocked",
    });
  });

  it("does not offer a model this device has too little memory for", async () => {
    const small = snapshot({ ramMb: 2048 });
    small.manifest.models = small.manifest.models.map((m) =>
      m.id === "fresh"
        ? { ...m, requirements: { ...m.requirements, minRamMb: 4096 } }
        : m,
    );
    invoke.mockResolvedValueOnce(small);
    await refreshVoices();
    const kind = () =>
      modelViews(voices.state).find((v) => v.model.id === "fresh")?.kind;
    expect(kind()).toBe("unfit");

    // A system that does not report its memory is not a small one.
    invoke.mockResolvedValueOnce({ ...small, ramMb: undefined });
    await refreshVoices();
    expect(kind()).toBe("available");
  });

  it("shows an install already running when the page reopens", async () => {
    invoke.mockResolvedValueOnce(snapshot({ installing: ["fresh"] }));
    await refreshVoices();
    expect(voices.state.progress.fresh?.phase).toBe("download");
  });

  it("tracks streamed progress, then takes Rust's state on success", async () => {
    invoke.mockResolvedValueOnce(snapshot());
    await refreshVoices();
    let finish!: (v: unknown) => void;
    invoke.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const done = installVoice("fresh");
    expect(voices.state.progress.fresh).toMatchObject({
      phase: "download",
      total: 100,
    });
    emit?.({
      payload: { id: "fresh", bytes: 40, total: 100, phase: "download" },
    });
    expect(voices.state.progress.fresh.bytes).toBe(40);
    finish({
      ...snapshot().installed,
      models: {
        ...snapshot().installed.models,
        fresh: { version: "1.0.0", installedAt: 2, bytes: 100 },
      },
    });
    await done;
    expect(voices.state.progress.fresh).toBeUndefined();
    expect(
      modelViews(voices.state).find((v) => v.model.id === "fresh")?.kind,
    ).toBe("installed");
  });

  it("keeps a failed install visible with its reason, and forgets a cancel", async () => {
    invoke.mockResolvedValueOnce(snapshot());
    await refreshVoices();
    invoke.mockRejectedValueOnce("checksum");
    await installVoice("fresh");
    const failed = modelViews(voices.state).find((v) => v.model.id === "fresh");
    expect(failed).toMatchObject({ kind: "failed", error: "checksum" });
    invoke.mockRejectedValueOnce("cancelled");
    await installVoice("fresh");
    expect(voices.state.progress.fresh).toBeUndefined();
  });

  it("falls back to the system voice, except for Arabic", async () => {
    expect(voiceFor(voices.state, "ar")).toBeNull();
    expect(voiceFor(voices.state, "en")).toEqual(SYSTEM_VOICE);
    invoke.mockResolvedValueOnce(snapshot());
    await refreshVoices();
    expect(voiceFor(voices.state, "ar")).toEqual({
      model: "installed-one",
      voice: "default",
    });
    expect(voiceFor(voices.state, "en")).toEqual(SYSTEM_VOICE);
    invoke.mockResolvedValueOnce(
      snapshot({ installed: { ...snapshot().installed, models: {} } }),
    );
    await refreshVoices();
    expect(voiceFor(voices.state, "ar")).toBeNull();
  });

  it("does not name a voice whose model has left the catalogue", async () => {
    // Its files are still here, but nothing can run them.
    const ref = { model: "installed-one", voice: "default" };
    const s = snapshot({
      installed: { ...snapshot().installed, assign: { ar: ref, en: ref } },
    });
    s.manifest.models = s.manifest.models.filter(
      (m) => m.id !== "installed-one",
    );
    invoke.mockResolvedValueOnce(s);
    await refreshVoices();
    expect(voiceFor(voices.state, "ar")).toBeNull();
    expect(voiceFor(voices.state, "en")).toEqual(SYSTEM_VOICE);
  });
});
