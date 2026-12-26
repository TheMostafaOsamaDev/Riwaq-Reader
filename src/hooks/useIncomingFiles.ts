// Drains files handed to Riwaq from outside — an "Open with" launch, an
// Android share — into the incoming-files queue.
//
// Three triggers for one drain, because no single one covers every case:
// mount catches a cold launch (the paths were queued before any JS ran),
// the app://opened event catches a warm desktop launch, and
// visibilitychange catches Android's warm delivery, where the Kotlin side
// sets a static field rather than emitting. Draining is idempotent, so
// overlapping triggers are harmless.

import { onScreen } from "../lib/onScreen";
import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { pushIncoming } from "../store/incomingFiles";

async function drainOnce(): Promise<void> {
  try {
    const desktop = (await invoke("take_pending_opens")) as string[] | null;
    if (desktop && desktop.length > 0) pushIncoming(desktop);
  } catch {
    // Command unavailable or transient — the next trigger retries.
  }
  try {
    const uri = (await invoke("consume_open_uri")) as string | null;
    if (uri) {
      // CROSS-LANGUAGE CONTRACT with MainActivity.kt's rememberLaunchIntent:
      // a SEND_MULTIPLE share (a multi-select "share to Riwaq") joins every
      // URI into this one field with "\n" — a character that cannot occur
      // inside a content:// URI. A single VIEW/SEND still round-trips
      // unchanged, since splitting a string with no "\n" yields one
      // element.
      pushIncoming(uri.split("\n"));
    }
  } catch {
    // Non-Android or transient — silent, same as useLaunchIntent.
  }
  // No acknowledgement here. The background importer's toast says
  // "Importing <name>" the moment the file is queued, on whatever screen is
  // up — the job the full-window "received" flash used to do, before there
  // was anything on screen that could report the import itself.
}

export function useIncomingFiles(): void {
  useEffect(() => {
    void drainOnce();

    // StrictMode (and a fast unmount in general) can tear this effect down
    // before listen()'s promise resolves. Without the `disposed` flag,
    // `unlisten` would still be undefined when cleanup runs, the `.then`
    // below would write the real unlisten function into an already-
    // detached closure, and that subscription would leak for the app's
    // lifetime. Checking `disposed` in the `.then` unregisters it
    // immediately instead.
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen("app://opened", () => {
      void drainOnce();
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    const onVisible = () => {
      if (onScreen()) void drainOnce();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      unlisten?.();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}
