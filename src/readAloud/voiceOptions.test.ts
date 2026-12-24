import { describe, expect, it, vi } from "vitest";
import type { ManifestModel } from "./manifest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

const { voiceOptions } = await import("./VoicePicker");
const { refKey } = await import("./preview");
type State = import("../store/voices").VoicesState;

const tr = ((k: string) => k) as never;

function model(
  id: string,
  langs: string[],
  voices: { id: string; lang?: string }[],
): ManifestModel {
  return {
    id,
    name: id,
    family: id.split("-")[0],
    version: "1.0.0",
    status: "candidate",
    runtime: { kind: "x", minApp: "0.0.0" },
    languages: langs.map((tag) => ({ tag })),
    voices: voices.map((v) => ({ ...v, name: v.id })),
    frontend: { arabicDiacritics: "helps", numbersAsWords: true, requires: [] },
    files: [],
    license: { spdx: "MIT", url: "", attribution: "", commercial: true },
    requirements: { platforms: [], minRamMb: 0, accel: "none" },
    sampleRate: 24000,
  } as ManifestModel;
}

function state(): State {
  const models = [
    model(
      "tiny-voca-arabic",
      ["ar"],
      [
        { id: "sf1", lang: "ar" },
        { id: "nm2", lang: "ar" },
      ],
    ),
    model("tiny-voca-saudi", ["ar"], [{ id: "a000", lang: "ar" }]),
    model(
      "moss-tts-nano",
      ["en", "ar"],
      [
        { id: "Ava", lang: "en" },
        { id: "Adam", lang: "en" },
        { id: "Bella", lang: "en" },
        { id: "ar-f", lang: "ar" },
        { id: "ar-m", lang: "ar" },
      ],
    ),
  ];
  return {
    snapshot: {
      manifest: { schema: 1, revision: 1, updated: "x", models },
      installed: {
        schema: 1,
        models: Object.fromEntries(
          models.map((m) => [m.id, { version: "1.0.0" }]),
        ),
        assign: {},
      },
      platform: "android",
      runtimes: [],
      edge: true,
      appVersion: "1.0.0",
      installing: [],
    },
    progress: {},
    loadError: null,
    edgeVoices: [
      {
        id: "ar-SA-ZariyahNeural",
        name: "Zariyah",
        locale: "ar-SA",
        lang: "ar",
      },
      { id: "ar-SA-HamedNeural", name: "Hamed", locale: "ar-SA", lang: "ar" },
      { id: "en-US-AriaNeural", name: "Aria", locale: "en-US", lang: "en" },
      {
        id: "en-AU-WilliamMultilingualNeural",
        name: "William (multilingual)",
        locale: "en-AU",
        lang: "en",
        multilingual: true,
      },
    ],
  } as unknown as State;
}

const keys = (lang: "ar" | "en") =>
  voiceOptions(state(), lang, tr).map((g) => ({
    key: g.key,
    voices: g.options.map((o) => refKey(o.ref)),
  }));

describe("the voice list", () => {
  it("leads with suggestions for the language, then models best first", () => {
    const ar = keys("ar");
    expect(ar[0]).toEqual({
      key: "suggested",
      voices: [
        "edge/ar-SA-ZariyahNeural",
        "edge/ar-SA-HamedNeural",
        "moss-tts-nano/ar-f",
        "moss-tts-nano/ar-m",
      ],
    });
    expect(ar.slice(1).map((g) => g.key)).toEqual([
      "tiny-voca-arabic",
      "tiny-voca-saudi",
      "edge",
    ]);
  });

  it("lists no voice twice", () => {
    for (const lang of ["ar", "en"] as const) {
      const all = keys(lang).flatMap((g) => g.voices);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it("keeps English-only voices out of an Arabic book", () => {
    const all = keys("ar").flatMap((g) => g.voices);
    expect(all).not.toContain("moss-tts-nano/Ava");
    expect(all).not.toContain("moss-tts-nano/Bella");
    expect(all).not.toContain("edge/en-US-AriaNeural");
    expect(all).not.toContain("system");
  });

  it("offers the multilingual Edge voice in both languages", () => {
    for (const lang of ["ar", "en"] as const)
      expect(keys(lang).flatMap((g) => g.voices)).toContain(
        "edge/en-AU-WilliamMultilingualNeural",
      );
  });

  it("drops a suggestion that isn't installed for the next one", () => {
    const st = state();
    st.edgeVoices = [];
    expect(
      voiceOptions(st, "ar", tr)[0].options.map((o) => refKey(o.ref)),
    ).toEqual([
      "moss-tts-nano/ar-f",
      "moss-tts-nano/ar-m",
      "tiny-voca-arabic/sf1",
    ]);
  });
});
