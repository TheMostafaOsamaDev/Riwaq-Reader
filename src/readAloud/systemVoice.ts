// The system voice: whatever text-to-speech the device already has.
//
// Desktop webviews have `speechSynthesis`. The Android WebView does not (it
// is a Chrome feature the WebView never shipped), so on Android the activity
// exposes the platform TextToSpeech as `window.RiwaqSpeech` (SpeechBridge.kt)
// and reports back through `riwaq-speech` window events.
//
// One call speaks one sentence. The caller paces sentences itself: boundary
// events are unreliable for Arabic on several engines, and a sentence at a
// time is also what makes the highlight exact.

import type { ReadAloudLang } from "./language";

interface AndroidSpeech {
  isReady(): boolean;
  hasLanguage(lang: string): boolean;
  speak(id: string, text: string, lang: string, rate: number): boolean;
  stop(): void;
}

function android(): AndroidSpeech | null {
  const w = window as unknown as { RiwaqSpeech?: AndroidSpeech };
  return w.RiwaqSpeech ?? null;
}

function web(): SpeechSynthesis | null {
  return typeof speechSynthesis === "undefined" ? null : speechSynthesis;
}

/** Whether this device has any system voice at all. */
export function systemVoiceAvailable(): boolean {
  return android() !== null || web() !== null;
}

function webVoiceFor(lang: ReadAloudLang): SpeechSynthesisVoice | undefined {
  const all = web()?.getVoices() ?? [];
  const mine = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
  // Prefer the higher-quality voices some platforms flag by name.
  return (
    mine.find((v) => /premium|enhanced|natural|neural/i.test(v.name)) ??
    mine.find((v) => v.default) ??
    mine[0]
  );
}

/** Whether the system has a voice for `lang`. Unknown counts as yes: the
 *  engine may still have one it hasn't listed yet. */
export function systemHasLanguage(lang: ReadAloudLang): boolean {
  const a = android();
  if (a) return !a.isReady() || a.hasLanguage(lang);
  const w = web();
  if (!w) return false;
  const all = w.getVoices();
  return all.length === 0 || webVoiceFor(lang) !== undefined;
}

let nextId = 0;

/** Speak one sentence. Resolves when it has been said, or at once when
 *  `signal` aborts (the speech is stopped). Rejects if the engine can't. */
export function speakSystem(
  text: string,
  lang: ReadAloudLang,
  rate: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  const a = android();
  if (a) return speakAndroid(a, text, lang, rate, signal);
  const w = web();
  if (!w) return Promise.reject(new Error("no system voice"));
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === "ar" ? "ar-SA" : "en-US";
    const voice = webVoiceFor(lang);
    if (voice) u.voice = voice;
    u.rate = rate;
    const done = () => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      w.cancel();
      done();
    };
    u.onend = done;
    u.onerror = (e) => {
      signal.removeEventListener("abort", onAbort);
      // "interrupted"/"canceled" are us stopping it.
      if (e.error === "interrupted" || e.error === "canceled") resolve();
      else reject(new Error(e.error));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    w.speak(u);
  });
}

function speakAndroid(
  a: AndroidSpeech,
  text: string,
  lang: ReadAloudLang,
  rate: number,
  signal: AbortSignal,
): Promise<void> {
  const id = `s${++nextId}`;
  return new Promise((resolve, reject) => {
    const finish = (err?: Error) => {
      window.removeEventListener("riwaq-speech", onEvent);
      signal.removeEventListener("abort", onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onEvent = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; type: string }>).detail;
      if (d.id !== id) return;
      if (d.type === "done") finish();
      else if (d.type === "error") finish(new Error("system voice failed"));
    };
    const onAbort = () => {
      a.stop();
      finish();
    };
    window.addEventListener("riwaq-speech", onEvent);
    signal.addEventListener("abort", onAbort, { once: true });
    if (!a.speak(id, text, lang, rate)) {
      finish(new Error("system voice is not ready"));
    }
  });
}

export function stopSystem(): void {
  android()?.stop();
  web()?.cancel();
}
