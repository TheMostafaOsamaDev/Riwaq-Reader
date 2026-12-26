import { invoke } from "@tauri-apps/api/core";

const timer = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Wait, on time even while the app is not on screen. A hidden page's own
 *  timers are held to one a second, then to one a minute, which stalls work
 *  that goes on in the background; Rust's are not. */
export function sleep(ms: number): Promise<void> {
  if (typeof document === "undefined" || document.visibilityState !== "hidden")
    return timer(ms);
  return invoke<void>("wait_ms", { ms: Math.max(0, Math.round(ms)) }).catch(
    () => timer(ms),
  );
}
