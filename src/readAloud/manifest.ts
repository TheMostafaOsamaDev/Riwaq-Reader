// The voice catalogue: what models exist, where their files live, and what
// they need. The schema is specified in
// docs/superpowers/specs/2026-12-17-read-aloud-voices-design.md ("The
// manifest"). Rust fetches, verifies and caches it. These types mirror what
// Rust hands the webview, and `validateManifest` is the rule set CI enforces
// on the published manifest file.

import type { ReadAloudLang } from "./language";

export type ModelStatus = "recommended" | "candidate" | "retired";
export type Platform = "macos" | "windows" | "linux" | "android";
export type Accel = "none" | "recommended" | "required";
export type ArabicDiacritics = "required" | "helps" | "ignored";

export interface ManifestFile {
  /** Relative path inside the model's folder. */
  path: string;
  url: string;
  sha256: string;
  bytes: number;
}

export interface ManifestVoice {
  id: string;
  name: string;
  /** Shown in the voice picker. */
  gender?: "female" | "male";
  /** A short delivery style ("Story", "News"…), shown in the picker. */
  style?: string;
  /** The language this voice speaks natively, for a model that reads
   *  several: the picker lists it first for that language. */
  lang?: ReadAloudLang;
  /** Model-specific data for this voice. For a reference-clip model (F5,
   *  SILMA) it names the clip file and its transcript. */
  ref?: { file: string; text: string };
}

export interface ManifestModel {
  id: string;
  name: string;
  family: string;
  version: string;
  status: ModelStatus;
  runtime: { kind: string; minApp: string };
  languages: { tag: ReadAloudLang; variety?: string; region?: string }[];
  voices: ManifestVoice[];
  frontend: {
    arabicDiacritics: ArabicDiacritics;
    numbersAsWords: boolean;
    requires: string[];
  };
  files: ManifestFile[];
  license: {
    spdx: string;
    url: string;
    attribution: string;
    commercial: boolean;
  };
  requirements: { platforms: Platform[]; minRamMb: number; accel: Accel };
  perf?: { rtfDesktop?: number; rtfAndroid?: number };
  sampleRate: number;
}

export interface VoiceManifest {
  schema: number;
  revision: number;
  updated: string;
  models: ManifestModel[];
}

/** The schema major this app understands. A manifest with a higher one is
 *  ignored in favour of the bundled copy. */
export const MANIFEST_SCHEMA = 1;

/** Licences we accept for model weights. Anything else needs a deliberate
 *  edit here, which is the point: a weights licence is read by hand before a
 *  model is listed. */
const ALLOWED_LICENSES = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC0-1.0",
  "CC-BY-4.0",
]);

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256 = /^[0-9a-f]{64}$/;
// A pinned upstream revision: a 40-hex commit in the URL path.
const PINNED = /\/[0-9a-f]{40}\//;

/** Every rule a published manifest must pass. Returns human-readable
 *  problems; an empty list means valid. */
export function validateManifest(m: VoiceManifest): string[] {
  const errors: string[] = [];
  if (m.schema !== MANIFEST_SCHEMA)
    errors.push(`schema ${m.schema} is not ${MANIFEST_SCHEMA}`);
  if (!Number.isInteger(m.revision) || m.revision < 1)
    errors.push("revision must be a positive integer");
  const ids = new Set<string>();
  for (const model of m.models) {
    const at = `model ${model.id}`;
    if (!ID.test(model.id)) errors.push(`${at}: id is not kebab-case`);
    if (ids.has(model.id)) errors.push(`${at}: duplicate id`);
    ids.add(model.id);
    if (model.languages.length === 0) errors.push(`${at}: no languages`);
    if (model.voices.length === 0) errors.push(`${at}: no voices`);
    if (model.files.length === 0) errors.push(`${at}: no files`);
    if (!model.license.commercial)
      errors.push(`${at}: weights licence forbids commercial use`);
    if (!ALLOWED_LICENSES.has(model.license.spdx))
      errors.push(`${at}: licence ${model.license.spdx} is not on the list`);
    const paths = new Set<string>();
    for (const f of model.files) {
      if (!f.url.startsWith("https://"))
        errors.push(`${at}: ${f.path} is not https`);
      if (!PINNED.test(f.url))
        errors.push(`${at}: ${f.path} URL is not pinned to a commit`);
      if (!SHA256.test(f.sha256))
        errors.push(`${at}: ${f.path} has no valid sha256`);
      if (!Number.isInteger(f.bytes) || f.bytes <= 0)
        errors.push(`${at}: ${f.path} has no size`);
      if (f.path.includes("..") || f.path.startsWith("/"))
        errors.push(`${at}: ${f.path} escapes the model folder`);
      if (paths.has(f.path)) errors.push(`${at}: ${f.path} listed twice`);
      paths.add(f.path);
    }
    for (const v of model.voices) {
      if (v.ref && !paths.has(v.ref.file))
        errors.push(`${at}: voice ${v.id} clip ${v.ref.file} is not a file`);
    }
  }
  for (const model of m.models) {
    for (const dep of model.frontend.requires) {
      if (!ids.has(dep))
        errors.push(`model ${model.id}: requires unknown ${dep}`);
    }
  }
  const cycle = findRequiresCycle(m.models);
  if (cycle) errors.push(`requires cycle: ${cycle.join(" → ")}`);
  return errors;
}

function findRequiresCycle(models: ManifestModel[]): string[] | null {
  const byId = new Map(models.map((m) => [m.id, m]));
  const state = new Map<string, "visiting" | "done">();
  const path: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === "done") return null;
    if (state.get(id) === "visiting")
      return [...path.slice(path.indexOf(id)), id];
    state.set(id, "visiting");
    path.push(id);
    for (const dep of byId.get(id)?.frontend.requires ?? []) {
      const found = visit(dep);
      if (found) return found;
    }
    path.pop();
    state.set(id, "done");
    return null;
  };
  for (const m of models) {
    const found = visit(m.id);
    if (found) return found;
  }
  return null;
}

/** Compare dotted versions numerically ("0.10.0" > "0.9.3"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

export type Availability =
  /** Can be installed and run here. */
  | "available"
  /** This app has no runtime for it yet: "Needs a newer Riwaq". */
  | "unsupported"
  /** Not built for this platform: "Desktop only" / "Not available on phones". */
  | "platform"
  /** Runs here, but this device has less memory than it asks for. */
  | "unfit";

export interface DeviceInfo {
  platform: Platform;
  appVersion: string;
  ramMb: number;
  /** Runtime kinds compiled into this build. */
  runtimes: readonly string[];
}

export function availability(
  model: ManifestModel,
  device: DeviceInfo,
): Availability {
  if (
    !device.runtimes.includes(model.runtime.kind) ||
    compareVersions(device.appVersion, model.runtime.minApp) < 0
  )
    return "unsupported";
  if (!model.requirements.platforms.includes(device.platform))
    return "platform";
  if (device.ramMb < model.requirements.minRamMb) return "unfit";
  return "available";
}

export function modelBytes(model: ManifestModel): number {
  return model.files.reduce((sum, f) => sum + f.bytes, 0);
}
