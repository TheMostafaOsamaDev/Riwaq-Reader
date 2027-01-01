// Hearing a voice before choosing it: one short sample sentence per
// language, made the same way as a paragraph (so the second listen is
// instant from the cache) and played on its own audio element. Reading
// aloud pauses for the sample and picks up again after it.

import { invoke } from "@tauri-apps/api/core";
import { createStore } from "../store/updateStore";
import { isEdgeRef, isSystemVoice, type VoiceRef } from "../store/voices";
import { clipUrl, releaseClip } from "./clipUrl";
import {
  holdEngine,
  pauseReadAloud,
  readAloud,
  releaseEngineSoon,
  resumeReadAloud,
} from "./controller";
import { hasEdgeConsent } from "./edgeConsent";
import type { ReadAloudLang } from "./language";
import { speakSystem, stopSystem } from "./systemVoice";

export const PREVIEW_TEXT: Record<ReadAloudLang, string> = {
  ar: "أهلًا بك. هكذا سأقرأ لك كتابك، جملةً بعد جملة، بهدوء ووضوح.",
  en: "Hello. This is how I will read your book to you, one sentence at a time.",
};

export interface PreviewState {
  /** `refKey` of the voice being previewed, or null. */
  key: string | null;
  phase: "preparing" | "playing" | null;
  error: string | null;
}

export const preview = createStore<PreviewState>(() => ({
  key: null,
  phase: null,
  error: null,
}));

export const refKey = (r: VoiceRef) =>
  isSystemVoice(r) ? "system" : `${r.model}/${r.voice}`;

let audio: HTMLAudioElement | null = null;
let abort: AbortController | null = null;
let resumeAfter = false;
let seq = 0;

/** Play `ref`'s sample in `lang`; calling it again for the same voice stops
 *  it. */
export async function togglePreview(
  ref: VoiceRef,
  lang: ReadAloudLang,
): Promise<void> {
  const key = refKey(ref);
  const wasThis = preview.state.key === key;
  // Moving from one sample to the next keeps reading paused in between.
  stopPreview(wasThis);
  if (wasThis) return;
  // An Edge sample goes to Microsoft too: the picker asks first.
  if (isEdgeRef(ref) && !hasEdgeConsent()) return;
  holdEngine();
  const mine = ++seq;
  if (readAloud.state.playing) {
    resumeAfter = true;
    pauseReadAloud();
  }
  preview.set({ key, phase: "preparing", error: null });
  const ctl = new AbortController();
  abort = ctl;
  try {
    if (isSystemVoice(ref)) {
      preview.set({ phase: "playing" });
      await speakSystem(PREVIEW_TEXT[lang], lang, 1, ctl.signal);
    } else {
      const clip = await invoke<{ path: string }>("tts_synthesize", {
        job: `preview-${mine}`,
        model: ref.model,
        voice: ref.voice,
        lang,
        text: PREVIEW_TEXT[lang],
      });
      if (mine !== seq) return;
      const url = await clipUrl(clip.path);
      if (mine !== seq) {
        releaseClip(url);
        return;
      }
      audio ??= new Audio();
      const a = audio;
      a.src = url;
      preview.set({ phase: "playing" });
      await new Promise<void>((resolve) => {
        const done = () => {
          a.removeEventListener("ended", done);
          a.removeEventListener("error", done);
          ctl.signal.removeEventListener("abort", done);
          resolve();
        };
        a.addEventListener("ended", done);
        a.addEventListener("error", done);
        ctl.signal.addEventListener("abort", done, { once: true });
        void a.play().catch(done);
      });
      releaseClip(url);
    }
  } catch (e) {
    if (mine === seq) preview.set({ error: String(e) });
  }
  if (mine === seq) finish(true);
}

function finish(resume: boolean) {
  preview.set({ key: null, phase: null });
  abort = null;
  releaseEngineSoon();
  if (resume && resumeAfter) {
    resumeAfter = false;
    resumeReadAloud();
  }
}

/** Stop the sample playing, and (unless `resume` is false) let reading
 *  aloud carry on if the sample paused it. */
export function stopPreview(resume = true): void {
  if (!preview.state.key) return;
  seq++;
  abort?.abort();
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
  }
  stopSystem();
  if (preview.state.phase === "preparing") {
    void invoke("tts_cancel", { job: `preview-${seq - 1}` }).catch(
      () => undefined,
    );
  }
  finish(resume);
}

// Development only: a hot reload would orphan a sample still playing.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stopPreview(false);
    audio?.pause();
  });
}
