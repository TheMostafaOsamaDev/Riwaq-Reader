// Asking before anything is sent to Microsoft. Edge voices are spoken on
// Microsoft's servers, so the text being read (or a voice's sample) leaves
// the device. Every way in — choosing an Edge voice, hearing its sample,
// reading with one assigned before — waits on `requestEdgeConsent()`, which
// opens one in-app dialog (EdgeConsentDialog, mounted once in App) and
// settles with the reader's answer. The answer "yes" is remembered; "not
// now" is not, so the next Edge voice asks again.

import { createStore } from "../store/updateStore";

const KEY = "riwaq.readAloud.edgeConsent";

export function hasEdgeConsent(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export interface EdgeConsentState {
  /** The dialog is up, waiting for an answer. */
  asking: boolean;
  /** Mirrors the stored answer, so Settings can show and withdraw it. */
  given: boolean;
}

export const edgeConsent = createStore<EdgeConsentState>(() => ({
  asking: false,
  given: hasEdgeConsent(),
}));

let waiting: ((ok: boolean) => void)[] = [];

/** Resolves true once the reader has agreed (at once if they already have),
 *  false if they decline. Calls made while the dialog is up share it. */
export function requestEdgeConsent(): Promise<boolean> {
  if (hasEdgeConsent()) return Promise.resolve(true);
  return new Promise((resolve) => {
    waiting.push(resolve);
    edgeConsent.set({ asking: true });
  });
}

/** The dialog's answer. */
export function answerEdgeConsent(ok: boolean): void {
  if (ok) {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Not persisted: asked again next launch.
    }
  }
  edgeConsent.set({ asking: false, given: ok || hasEdgeConsent() });
  const settle = waiting;
  waiting = [];
  for (const w of settle) w(ok);
}

/** Withdraw the agreement: the next Edge voice asks again. */
export function revokeEdgeConsent(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored to remove.
  }
  edgeConsent.set({ given: false });
}
