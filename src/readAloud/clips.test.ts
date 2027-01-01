// Read aloud with a model voice: clips made by Rust and played by an <audio>
// element, which on Linux can't open them where they are.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let scheme = "asset://localhost/";
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, a: { text: string }) =>
    cmd === "tts_synthesize" ? { path: a.text.trim() } : undefined,
  ),
  convertFileSrc: (p: string) => scheme + encodeURIComponent(p),
}));
vi.mock("./systemVoice", () => ({
  stopSystem: () => {},
  speakSystem: async () => {},
}));
vi.mock("../store/voices", async (orig) => ({
  ...(await orig<object>()),
  voices: { state: { snapshot: { manifest: { models: [] } } } },
  voiceFor: () => ({ model: "tiny", voice: "a" }),
  isSystemVoice: () => false,
  isEdgeRef: () => false,
}));

import {
  pauseReadAloud,
  readAloud,
  resumeReadAloud,
  startReadAloudPages,
  stopReadAloud,
} from "./controller";

/** What the webview's player was given, and how it behaves. */
const played: string[] = [];
let broken = false;
let manual = false;
let made: FakeAudio | null = null;
class FakeAudio extends EventTarget {
  src = "";
  playbackRate = 1;
  currentTime = 0;
  duration = 1;
  private reject: ((e: Error) => void) | null = null;
  constructor() {
    super();
    made = this;
  }
  play(): Promise<void> {
    played.push(this.src);
    if (broken || this.src.startsWith("asset:"))
      return Promise.reject(new DOMException("no", "NotSupportedError"));
    if (manual) return new Promise((_, rej) => (this.reject = rej));
    setTimeout(() => this.dispatchEvent(new Event("ended")));
    return Promise.resolve();
  }
  pause() {
    this.reject?.(new DOMException("paused", "AbortError"));
    this.reject = null;
  }
  removeAttribute() {}
}

const doc = (lines: string[]) => ({
  id: "doc",
  title: "Doc",
  lang: "en" as const,
  pageCount: 1,
  titleOf: () => "Page 1",
  paragraphs: async () =>
    lines.map((text, index) => ({ index, text, heading: false })),
  startsChapter: () => true,
  owner: {},
});
const until = (f: () => boolean) => vi.waitFor(() => expect(f()).toBe(true));
const revoke = vi.fn();

// The controller keeps one <audio> element for good, so one fake serves all.
vi.stubGlobal("Audio", FakeAudio);

beforeEach(() => {
  scheme = "asset://localhost/";
  broken = false;
  manual = false;
  played.length = 0;
  revoke.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string) => ({ ok: true, blob: async () => u })),
  );
  URL.createObjectURL = ((b: unknown) =>
    `blob:${String(b).split("/").pop()}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = revoke;
});
afterEach(() => stopReadAloud());

it("plays from memory where the player can't open asset://", async () => {
  await startReadAloudPages(doc(["One.", "Two."]), 0);
  await until(() => !readAloud.state.active);
  expect(played).toEqual(["blob:One.", "blob:Two."]);
  expect(revoke.mock.calls.flat()).toEqual(["blob:One.", "blob:Two."]);
});

it("plays the file itself where it can", async () => {
  scheme = "http://asset.localhost/";
  await startReadAloudPages(doc(["One."]), 0);
  await until(() => !readAloud.state.active);
  expect(played).toEqual(["http://asset.localhost/One."]);
  expect(fetch).not.toHaveBeenCalled();
});

it("waits where a clip won't play, and tries it again", async () => {
  broken = true;
  await startReadAloudPages(doc(["One.", "Two."]), 0);
  await until(() => readAloud.state.error === "playback");
  expect(readAloud.state).toMatchObject({ playing: false, pos: 0 });
  expect(played).toEqual(["blob:One."]);
  broken = false;
  resumeReadAloud();
  await until(() => !readAloud.state.active);
  expect(played).toEqual(["blob:One.", "blob:One.", "blob:Two."]);
});

it("keeps its place when paused before the sound starts", async () => {
  manual = true;
  await startReadAloudPages(doc(["One.", "Two."]), 0);
  await until(() => played.length === 1);
  pauseReadAloud();
  await new Promise((r) => setTimeout(r, 20));
  expect(readAloud.state).toMatchObject({ pos: 0, error: null });
  manual = false;
  resumeReadAloud();
  await until(() => !readAloud.state.active);
  expect(played).toEqual(["blob:One.", "blob:One.", "blob:Two."]);
  expect(made).not.toBeNull();
});
