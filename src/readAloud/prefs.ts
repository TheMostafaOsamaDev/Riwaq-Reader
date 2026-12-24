// Read aloud's playback preferences, set from Settings → Read aloud →
// Playback. Speed lives with the controller (it is changed from the player
// too); these are the ones only Settings changes.

import { createStore } from "../store/updateStore";

/** The sleep timer every session starts with. */
export type SleepDefault = "off" | "15" | "30" | "60" | "chapter";

export interface ReadAloudPrefs {
  /** Scroll the page to the paragraph being read. */
  follow: boolean;
  /** Shade the sentence being read. */
  highlight: boolean;
  sleepDefault: SleepDefault;
}

const KEY = "riwaq.readAloud.prefs";
const DEFAULTS: ReadAloudPrefs = {
  follow: true,
  highlight: true,
  sleepDefault: "off",
};
const SLEEP_DEFAULTS: readonly SleepDefault[] = [
  "off",
  "15",
  "30",
  "60",
  "chapter",
];

function load(): ReadAloudPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    return {
      follow: typeof raw.follow === "boolean" ? raw.follow : DEFAULTS.follow,
      highlight:
        typeof raw.highlight === "boolean" ? raw.highlight : DEFAULTS.highlight,
      sleepDefault: SLEEP_DEFAULTS.includes(raw.sleepDefault as SleepDefault)
        ? (raw.sleepDefault as SleepDefault)
        : DEFAULTS.sleepDefault,
    };
  } catch {
    return DEFAULTS;
  }
}

export const readAloudPrefs = createStore<ReadAloudPrefs>(load);

export function setReadAloudPref<K extends keyof ReadAloudPrefs>(
  key: K,
  value: ReadAloudPrefs[K],
): void {
  readAloudPrefs.set({ [key]: value } as Partial<ReadAloudPrefs>);
  try {
    localStorage.setItem(KEY, JSON.stringify(readAloudPrefs.state));
  } catch {
    // Private mode or full storage: the choice lasts this session only.
  }
}

/** The sleep timer a new session starts with, in setSleepTimer's terms. */
export function sleepFromDefault(
  d: SleepDefault,
): { kind: "minutes"; minutes: number } | { kind: "chapter" } | null {
  if (d === "off") return null;
  if (d === "chapter") return { kind: "chapter" };
  return { kind: "minutes", minutes: Number(d) };
}

// "Get more voices" in the player opens Settings → Read aloud with the
// voice library unfolded; Settings takes the request once, on mount.
let libraryWanted = false;
export function revealVoiceLibrary(): void {
  libraryWanted = true;
}
export function takeLibraryRequest(): boolean {
  const w = libraryWanted;
  libraryWanted = false;
  return w;
}
