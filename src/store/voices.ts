// Read aloud voices: the catalogue, what's installed, and who reads which
// language. A module store (subscribe + getState, read in React through
// `voices.use()`), fed by the tts_* commands in src-tauri/src/tts.
//
// Rust owns the truth (installed.json and the model folders). After every
// action this store takes the state Rust returns rather than predicting it,
// so a failed delete or install can never leave the page showing something
// that isn't on disk.
//
// Nothing runs at import time. The Read aloud settings page and the reader
// call `refreshVoices()` when they first need it.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ReadAloudLang } from "../readAloud/language";
import {
  availability,
  type Availability,
  type DeviceInfo,
  type ManifestModel,
  type Platform,
  type VoiceManifest,
} from "../readAloud/manifest";
import { revokeEdgeConsent } from "../readAloud/edgeConsent";
import { createStore } from "./updateStore";

export type VoiceRef =
  | { model: string; voice: string }
  | { system: true; voiceURI?: string };

export const SYSTEM_VOICE: VoiceRef = { system: true };

export function isSystemVoice(
  v: VoiceRef,
): v is { system: true; voiceURI?: string } {
  return "system" in v;
}

export interface InstalledModel {
  version: string;
  installedAt: number;
  bytes: number;
}

export interface InstalledState {
  schema: number;
  models: Record<string, InstalledModel>;
  assign: Partial<Record<ReadAloudLang, VoiceRef>>;
}

export interface VoicesSnapshot {
  manifest: VoiceManifest;
  installed: InstalledState;
  platform: string;
  runtimes: string[];
  /** The online Edge voices exist on this build (desktop). */
  edge?: boolean;
  appVersion: string;
  /** Memory in MB. Absent when the system does not say. */
  ramMb?: number;
  installing: string[];
}

export type InstallPhase =
  | "download"
  | "verify"
  | "done"
  | "failed"
  | "cancelled";

/** Short codes Rust returns for a failed install; the page words them. */
export type InstallErrorCode =
  | "cancelled"
  | "checksum"
  | "network"
  | "disk"
  | "invalid"
  | "busy"
  | "unknown"
  | "unsupported";

export interface InstallProgress {
  id: string;
  bytes: number;
  total: number;
  phase: InstallPhase;
  error?: InstallErrorCode;
}

export interface VoicesState {
  snapshot: VoicesSnapshot | null;
  /** In-flight and last-failed installs, by model id. Cleared on success
   *  and on cancel. */
  progress: Record<string, InstallProgress>;
  loadError: string | null;
  /** Arabic and English voices of the online Edge service, once fetched. */
  edgeVoices: EdgeVoice[];
}

export const voices = createStore<VoicesState>(() => ({
  snapshot: null,
  progress: {},
  loadError: null,
  edgeVoices: [],
}));

// ------------------------------------------------------------- Edge voices
//
// Microsoft Edge's read-aloud voices are an optional, online engine. They
// have no files to install, so they live here as one built-in pseudo model
// (`{ model: "edge", voice: "ar-SA-HamedNeural" }`) and everything that
// takes a VoiceRef treats them like any other voice.

export const EDGE_MODEL_ID = "edge";

export interface EdgeVoice {
  /** `ar-SA-HamedNeural`. */
  id: string;
  name: string;
  locale: string;
  lang: ReadAloudLang;
  gender?: "female" | "male";
  /** Reads Arabic as well as its own language. */
  multilingual?: boolean;
}

export const isEdgeRef = (r: VoiceRef): boolean =>
  "model" in r && r.model === EDGE_MODEL_ID;

/** The Edge engine as a manifest entry, so pickers and labels need no
 *  special case. Its voices are the live list. */
export function edgeModel(state: VoicesState): ManifestModel {
  return {
    id: EDGE_MODEL_ID,
    name: "Microsoft Edge",
    family: "Edge",
    version: "online",
    status: "candidate",
    runtime: { kind: "edge", minApp: "0.0.0" },
    languages: [{ tag: "ar" }, { tag: "en" }],
    voices: state.edgeVoices.map((v) => ({
      id: v.id,
      name: v.name,
      gender: v.gender,
      style: v.locale,
      // A multilingual voice belongs to no one language: listed for both.
      lang: v.multilingual ? undefined : v.lang,
    })),
    frontend: {
      arabicDiacritics: "ignored",
      numbersAsWords: false,
      requires: [],
    },
    files: [],
    license: { spdx: "", url: "", attribution: "", commercial: false },
    requirements: { platforms: [], minRamMb: 0, accel: "none" },
    sampleRate: 24000,
  };
}

export async function loadEdgeVoices(): Promise<void> {
  if (voices.state.edgeVoices.length) return;
  try {
    const list = await invoke<EdgeVoice[]>("tts_edge_voices");
    voices.set({ edgeVoices: list });
  } catch {
    // Offline or unsupported: the group just stays empty.
  }
}

// ------------------------------------------------- test: Edge voices only
//
// For trying the online voices as a new reader would: the downloaded
// models are hidden (not deleted), voices chosen in this mode are kept
// apart from the real choices, and the Microsoft consent is reset so its
// question comes up again. Turned on from Settings → Read aloud in a dev
// build; off restores everything as it was.

const EDGE_ONLY_KEY = "riwaq.test.edgeOnly";
const EDGE_ONLY_ASSIGN_KEY = "riwaq.test.edgeOnly.assign";
/** Models downloaded during the test: shown as installed again. A download
 *  in the test is a real one (Rust fetches a fresh copy and swaps it in), so
 *  the download itself can be tried; the files were never removed. */
const EDGE_ONLY_MODELS_KEY = "riwaq.test.edgeOnly.models";

export function edgeOnlyTest(): boolean {
  try {
    return localStorage.getItem(EDGE_ONLY_KEY) === "1";
  } catch {
    return false;
  }
}

function testAssign(): InstalledState["assign"] {
  try {
    return JSON.parse(localStorage.getItem(EDGE_ONLY_ASSIGN_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function testModels(): string[] {
  try {
    return JSON.parse(localStorage.getItem(EDGE_ONLY_MODELS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function setTestModels(ids: string[]): void {
  try {
    localStorage.setItem(EDGE_ONLY_MODELS_KEY, JSON.stringify(ids));
  } catch {
    // Held for this session only.
  }
}

/** What the page sees of `installed` in test mode: only the models
 *  downloaded during the test, and the test's own choices. */
function seenInstalled(installed: InstalledState): InstalledState {
  if (!edgeOnlyTest()) return installed;
  const shown = new Set(testModels());
  return {
    ...installed,
    models: Object.fromEntries(
      Object.entries(installed.models).filter(([id]) => shown.has(id)),
    ),
    assign: testAssign(),
  };
}

function asSeen(snapshot: VoicesSnapshot): VoicesSnapshot {
  return { ...snapshot, installed: seenInstalled(snapshot.installed) };
}

export async function setEdgeOnlyTest(on: boolean): Promise<void> {
  try {
    if (on) localStorage.setItem(EDGE_ONLY_KEY, "1");
    else localStorage.removeItem(EDGE_ONLY_KEY);
    localStorage.removeItem(EDGE_ONLY_ASSIGN_KEY);
    localStorage.removeItem(EDGE_ONLY_MODELS_KEY);
  } catch {
    // No storage: nothing to switch.
  }
  // Both ways, so each run of the test starts from the first question.
  revokeEdgeConsent();
  await refreshVoices();
}

let listening: Promise<unknown> | null = null;

function listenOnce(): void {
  if (listening) return;
  listening = listen<InstallProgress>("tts://install", ({ payload }) => {
    const progress = { ...voices.state.progress };
    if (payload.phase === "done" || payload.phase === "cancelled") {
      delete progress[payload.id];
    } else {
      progress[payload.id] = payload;
    }
    voices.set({ progress });
  }).catch(() => {
    // No event bridge (tests, a plain browser): progress just won't stream.
    listening = null;
  });
}

export async function refreshVoices(): Promise<void> {
  listenOnce();
  try {
    const snapshot = await invoke<VoicesSnapshot>("tts_voices");
    const progress = { ...voices.state.progress };
    // An install started before this page was (re)opened keeps showing
    // as in progress until its next event fills in the numbers.
    for (const id of snapshot.installing) {
      progress[id] ??= { id, bytes: 0, total: 0, phase: "download" };
    }
    voices.set({ snapshot: asSeen(snapshot), progress, loadError: null });
  } catch (e) {
    voices.set({ loadError: String(e) });
  }
}

function setInstalled(installed: InstalledState): void {
  const snapshot = voices.state.snapshot;
  if (snapshot)
    voices.set({
      snapshot: { ...snapshot, installed: seenInstalled(installed) },
    });
}

export async function installVoice(id: string): Promise<void> {
  const model = voices.state.snapshot?.manifest.models.find((m) => m.id === id);
  voices.set({
    progress: {
      ...voices.state.progress,
      [id]: {
        id,
        bytes: 0,
        total: model ? model.files.reduce((s, f) => s + f.bytes, 0) : 0,
        phase: "download",
      },
    },
  });
  try {
    const installed = await invoke<InstalledState>("tts_install", { id });
    // In the test, a finished download shows the model again.
    if (edgeOnlyTest()) setTestModels([...new Set([...testModels(), id])]);
    setInstalled(installed);
    const { [id]: _, ...rest } = voices.state.progress;
    voices.set({ progress: rest });
  } catch (e) {
    const code = String(e) as InstallErrorCode;
    const { [id]: current, ...rest } = voices.state.progress;
    voices.set({
      progress:
        code === "cancelled"
          ? rest
          : {
              ...rest,
              [id]: {
                ...(current ?? { id, bytes: 0, total: 0 }),
                phase: "failed",
                error: code,
              },
            },
    });
  }
}

export function cancelVoiceInstall(id: string): Promise<void> {
  return invoke("tts_cancel_install", { id });
}

export interface DeleteResult {
  freedBytes: number;
  reassigned: ReadAloudLang[];
}

export async function deleteVoice(id: string): Promise<DeleteResult> {
  if (edgeOnlyTest()) {
    // The test never deletes real files: the model is only hidden again,
    // and a language it read goes back to having no voice.
    setTestModels(testModels().filter((m) => m !== id));
    const assign = testAssign();
    const reassigned = (Object.keys(assign) as ReadAloudLang[]).filter((l) => {
      const r = assign[l];
      return !!r && !isSystemVoice(r) && r.model === id;
    });
    for (const l of reassigned) delete assign[l];
    try {
      localStorage.setItem(EDGE_ONLY_ASSIGN_KEY, JSON.stringify(assign));
    } catch {
      // Held for this session only.
    }
    await refreshVoices();
    return { freedBytes: 0, reassigned };
  }
  const result = await invoke<DeleteResult>("tts_delete", { id });
  await refreshVoices();
  return result;
}

export async function assignVoice(
  lang: ReadAloudLang,
  voice: VoiceRef,
): Promise<void> {
  if (edgeOnlyTest()) {
    // Kept apart, so the real choices are as they were after the test.
    const assign = { ...testAssign(), [lang]: voice };
    try {
      localStorage.setItem(EDGE_ONLY_ASSIGN_KEY, JSON.stringify(assign));
    } catch {
      // Held for this session only.
    }
    const snapshot = voices.state.snapshot;
    if (snapshot)
      voices.set({
        snapshot: { ...snapshot, installed: { ...snapshot.installed, assign } },
      });
    return;
  }
  setInstalled(await invoke<InstalledState>("tts_assign", { lang, voice }));
}

export interface VoiceStorage {
  modelsBytes: number;
  cacheBytes: number;
}

export async function voiceStorage(): Promise<VoiceStorage> {
  const s = await invoke<VoiceStorage>("tts_storage");
  if (!edgeOnlyTest()) return s;
  const shown = voices.state.snapshot?.installed.models ?? {};
  return {
    ...s,
    modelsBytes: Object.values(shown).reduce((n, m) => n + m.bytes, 0),
  };
}

export function clearVoiceCache(): Promise<void> {
  return invoke("tts_clear_cache");
}

// ---------------------------------------------------------------- reads

/** Languages the device's own voice is allowed to read.
 *
 *  Arabic is left out on purpose (decided 2026-12-17, after listening on
 *  Android): the system Arabic voices sound too poor to read a book with,
 *  so an Arabic paragraph is read by a downloaded voice or not at all. */
export const SYSTEM_VOICE_LANGS: readonly ReadAloudLang[] = ["en"];

/** Who reads `lang`: the assigned model while it is installed and still in
 *  the catalogue (Rust runs only what is listed there), else the system
 *  voice where that language allows it, else nobody (null). */
export function voiceFor(
  state: VoicesState,
  lang: ReadAloudLang,
): VoiceRef | null {
  const ref = state.snapshot?.installed.assign[lang];
  if (ref && isEdgeRef(ref) && state.snapshot?.edge) return ref;
  if (
    ref &&
    !isSystemVoice(ref) &&
    state.snapshot?.installed.models[ref.model] &&
    state.snapshot.manifest.models.some((m) => m.id === ref.model)
  )
    return ref;
  return SYSTEM_VOICE_LANGS.includes(lang) ? SYSTEM_VOICE : null;
}

const PLATFORMS: readonly string[] = ["macos", "windows", "linux", "android"];

export function deviceInfo(snapshot: VoicesSnapshot): DeviceInfo {
  return {
    platform: (PLATFORMS.includes(snapshot.platform)
      ? snapshot.platform
      : "linux") as Platform,
    appVersion: snapshot.appVersion,
    // Unknown is not "too little": that would mark every model "unfit".
    ramMb: snapshot.ramMb || Number.POSITIVE_INFINITY,
    runtimes: snapshot.runtimes,
  };
}

/** What the voices page shows for one catalogue entry. */
export type ModelView =
  | { kind: "installed"; model: ManifestModel; installed: InstalledModel }
  | { kind: "installing"; model: ManifestModel; progress: InstallProgress }
  | { kind: "failed"; model: ManifestModel; error: InstallErrorCode }
  | { kind: "available"; model: ManifestModel }
  | {
      kind: "blocked";
      model: ManifestModel;
      reason: Exclude<Availability, "available" | "unfit">;
    }
  | { kind: "unfit"; model: ManifestModel };

export function modelViews(state: VoicesState): ModelView[] {
  const snapshot = state.snapshot;
  if (!snapshot) return [];
  const device = deviceInfo(snapshot);
  return snapshot.manifest.models
    .filter((m) => m.status !== "retired" || snapshot.installed.models[m.id])
    .map((model): ModelView => {
      const installed = snapshot.installed.models[model.id];
      const progress = state.progress[model.id];
      if (progress?.phase === "failed")
        return { kind: "failed", model, error: progress.error ?? "network" };
      if (progress) return { kind: "installing", model, progress };
      if (installed) return { kind: "installed", model, installed };
      const a = availability(model, device);
      if (a === "available") return { kind: "available", model };
      if (a === "unfit") return { kind: "unfit", model };
      return { kind: "blocked", model, reason: a };
    });
}
