import { describe, expect, it } from "vitest";
import type { EpubChapter } from "../epub/types";
import {
  availability,
  compareVersions,
  type DeviceInfo,
  type ManifestModel,
  modelBytes,
  validateManifest,
  type VoiceManifest,
} from "./manifest";
import { chapterJobs } from "./paragraphs";

const COMMIT = "226dd7a65cadf51f9a6dbe3953fc89003b3844d5";
const SHA = "a".repeat(64);

function model(over: Partial<ManifestModel> = {}): ManifestModel {
  return {
    id: "silma-tts-v1",
    name: "SILMA",
    family: "SILMA TTS",
    version: "1.0.0",
    status: "candidate",
    runtime: { kind: "f5", minApp: "0.9.0" },
    languages: [{ tag: "ar" }, { tag: "en" }],
    voices: [
      { id: "default", name: "Default", ref: { file: "ref.wav", text: "x" } },
    ],
    frontend: { arabicDiacritics: "helps", numbersAsWords: true, requires: [] },
    files: [
      {
        path: "model.onnx",
        url: `https://huggingface.co/x/y/resolve/${COMMIT}/model.onnx`,
        sha256: SHA,
        bytes: 300,
      },
      {
        path: "ref.wav",
        url: `https://huggingface.co/x/y/resolve/${COMMIT}/ref.wav`,
        sha256: SHA,
        bytes: 20,
      },
    ],
    license: {
      spdx: "Apache-2.0",
      url: "https://example.com",
      attribution: "SILMA AI",
      commercial: true,
    },
    requirements: {
      platforms: ["macos", "windows", "linux"],
      minRamMb: 4096,
      accel: "none",
    },
    sampleRate: 24000,
    ...over,
  };
}

const manifest = (models: ManifestModel[]): VoiceManifest => ({
  schema: 1,
  revision: 1,
  updated: "2026-12-17",
  models,
});

describe("validateManifest", () => {
  it("accepts a well-formed manifest", () => {
    expect(validateManifest(manifest([model()]))).toEqual([]);
  });

  it("rejects non-commercial weights and unlisted licences", () => {
    const errs = validateManifest(
      manifest([
        model({
          license: {
            spdx: "CC-BY-NC-4.0",
            url: "",
            attribution: "",
            commercial: false,
          },
        }),
      ]),
    );
    expect(errs.some((e) => e.includes("commercial"))).toBe(true);
    expect(errs.some((e) => e.includes("not on the list"))).toBe(true);
  });

  it("rejects unpinned, insecure and escaping file entries", () => {
    const m = model();
    m.files[0] = {
      ...m.files[0],
      path: "../evil.onnx",
      url: "http://huggingface.co/x/y/resolve/main/model.onnx",
    };
    const errs = validateManifest(manifest([m]));
    expect(errs.some((e) => e.includes("not https"))).toBe(true);
    expect(errs.some((e) => e.includes("not pinned"))).toBe(true);
    expect(errs.some((e) => e.includes("escapes"))).toBe(true);
  });

  it("rejects a voice clip that is not one of the files", () => {
    const m = model({
      voices: [{ id: "v", name: "V", ref: { file: "missing.wav", text: "" } }],
    });
    expect(validateManifest(manifest([m])).join()).toContain("missing.wav");
  });

  it("checks requires: unknown ids and cycles", () => {
    const a = model({
      id: "a",
      frontend: {
        arabicDiacritics: "required",
        numbersAsWords: true,
        requires: ["b"],
      },
    });
    const b = model({
      id: "b",
      frontend: {
        arabicDiacritics: "ignored",
        numbersAsWords: true,
        requires: ["a"],
      },
    });
    expect(validateManifest(manifest([a, b])).join()).toContain("cycle");
    expect(validateManifest(manifest([a])).join()).toContain("unknown b");
  });

  it("rejects duplicate ids", () => {
    expect(validateManifest(manifest([model(), model()])).join()).toContain(
      "duplicate",
    );
  });
});

describe("availability", () => {
  const mac: DeviceInfo = {
    platform: "macos",
    appVersion: "0.9.0",
    ramMb: 16384,
    runtimes: ["f5"],
  };

  it("is available when runtime, platform and memory all fit", () => {
    expect(availability(model(), mac)).toBe("available");
  });

  it("needs a newer app when the runtime is missing or too new", () => {
    expect(availability(model(), { ...mac, runtimes: [] })).toBe("unsupported");
    expect(availability(model(), { ...mac, appVersion: "0.8.9" })).toBe(
      "unsupported",
    );
  });

  it("reports platform before memory", () => {
    expect(
      availability(model(), { ...mac, platform: "android", ramMb: 1 }),
    ).toBe("platform");
    expect(availability(model(), { ...mac, ramMb: 2048 })).toBe("unfit");
  });

  it("sums file sizes and compares versions numerically", () => {
    expect(modelBytes(model())).toBe(320);
    expect(compareVersions("0.10.0", "0.9.3")).toBe(1);
    expect(compareVersions("1.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.8.2", "0.9.0")).toBe(-1);
  });
});

describe("chapterJobs", () => {
  const chapter: EpubChapter = {
    id: "c3",
    href: "c3.xhtml",
    title: "The Night Ferry",
    order: 2,
    paragraphs: [
      { text: "The Night Ferry", level: 1 },
      { text: "The ferry was late." },
      { src: "images/map.png" },
      { text: "   " },
      { text: "«عُد إلى البيت قبل أن تنطفئ القناديل»" },
      { text: "Part Two", level: 2 },
    ],
  };

  it("keeps original indices, skips the title echo, images and blanks", () => {
    const jobs = chapterJobs(chapter, 2, "en");
    expect(jobs.map((j) => j.index)).toEqual([1, 4, 5]);
    expect(jobs.map((j) => j.lang)).toEqual(["en", "ar", "en"]);
    expect(jobs.map((j) => j.heading)).toEqual([false, false, true]);
    expect(jobs.every((j) => j.chapter === 2)).toBe(true);
  });
});
