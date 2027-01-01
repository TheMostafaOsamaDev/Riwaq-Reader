// Pure decisions for the Android update flow. No React, no IPC — every rule
// here is a function of plain inputs, so each one is tested on its own.

import { compareVersions, isNewerVersion } from "./updateVersion";

export type AndroidChannel =
  | { kind: "in-app" }
  | { kind: "managed"; pkg: string; label: string; storeInstalled: boolean }
  | { kind: "manual" };

export interface InstallSource {
  installer: string;
  label: string;
  storeInstalled: boolean;
}

/** Stores that update Riwaq themselves, and whose rules leave updating to
 *  them. Only these silence the in-app update. Everyone else updates from
 *  inside Riwaq (decided with the user, 2027-01-01): a tapped APK, adb, a
 *  browser, file manager or phone maker's own installer, and Obtainium and
 *  Orion too, which install this same signed APK from GitHub. An allow-list
 *  of SIDELOADS instead would leave every installer nobody thought of with
 *  no update at all.
 *
 *  Each of these is also in AndroidManifest.xml's <queries>, so its name can
 *  be shown. A store missing here costs little: it ships the same APK. */
const STORES = new Set([
  "org.fdroid.fdroid",
  "org.fdroid.fdroid.privileged",
  "org.fdroid.basic",
  "com.looker.droidify",
  "com.machiav3lli.fdroid",
  "in.sunilpaulmathew.izzyondroid",
  "com.android.vending",
  "com.aurora.store",
]);

export function androidChannel(src: InstallSource | null): AndroidChannel {
  if (!src) return { kind: "manual" };
  if (!STORES.has(src.installer)) return { kind: "in-app" };
  return {
    kind: "managed",
    pkg: src.installer,
    label: src.label,
    storeInstalled: src.storeInstalled,
  };
}

/** Whether AppUpdater may install the APK it downloaded over the running app.
 *  A higher versionCode, or the same one and a newer version: 0.9.0-beta2,
 *  0.9.0-beta3 and 0.9.0 all have 9000, and Android allows that install.
 *  AppUpdater.supersedes() in Kotlin mirrors this exactly; this copy is the
 *  tested specification. */
export function supersedes(
  apk: { code: number; name: string },
  running: { code: number; name: string },
): boolean {
  if (apk.code !== running.code) return apk.code > running.code;
  return isNewerVersion(apk.name, running.name);
}

const STATES = [
  "idle",
  "waiting",
  "downloading",
  "verifying",
  "ready",
  "installing",
  "failed",
] as const;
export type NativeState = (typeof STATES)[number];
export interface NativeStatus {
  state: NativeState;
  version?: string;
  bytes: number;
  total: number;
  error: string | null;
}

/** AppUpdater.status() as JSON. Anything unreadable is "idle": a status poll
 *  must never throw into the UI. */
export function parseNativeStatus(json: string): NativeStatus {
  const idle: NativeStatus = { state: "idle", bytes: 0, total: 0, error: null };
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (!o || !STATES.includes(o.state as NativeState)) return idle;
    return {
      state: o.state as NativeState,
      ...(typeof o.version === "string" ? { version: o.version } : {}),
      bytes: typeof o.bytes === "number" ? o.bytes : 0,
      total: typeof o.total === "number" ? o.total : 0,
      error: typeof o.error === "string" ? o.error : null,
    };
  } catch {
    return idle;
  }
}

/** Whether the APK cached for `cached` is stale. Once the running version is
 *  at or past it — whoever did the update — it goes. AppUpdater.cleanupAsync
 *  in Kotlin mirrors this exactly; this copy is the tested specification. */
export function cleanupDecision(
  running: string,
  cached: string | undefined,
): "keep" | "delete" {
  if (!cached) return "keep";
  // Unreadable: keep. Deleting an APK that is still wanted costs a download.
  const c = compareVersions(running, cached);
  return c !== null && c >= 0 ? "delete" : "keep";
}

/** What AppUpdater.status() does with a state.json the process may have
 *  outlived. Kotlin mirrors this exactly; this copy is the tested
 *  specification.
 *  - "downloading"/"verifying" with no live worker: the download was
 *    interrupted — "fail" (offline), so the UI offers a retry that resumes.
 *  - "waiting" with no parked network callback: the process died while
 *    waiting for Wi-Fi (swiped away). Nothing failed; the wait resumes —
 *    "repark" from the job state.json holds (the start path with
 *    waitForUnmetered, which never downloads on a metered network). Only a
 *    file that no longer holds the job (version, url, sha256) is a "fail".
 *  - anything else: "keep". */
export function staleStatusDecision(s: {
  state: string;
  working: boolean;
  parked: boolean;
  hasJob: boolean;
}): "keep" | "fail" | "repark" {
  if (s.state === "downloading" || s.state === "verifying") {
    return s.working ? "keep" : "fail";
  }
  if (s.state === "waiting" && !s.parked) return s.hasJob ? "repark" : "fail";
  return "keep";
}

export type Pill =
  | { kind: "available" }
  | { kind: "progress"; pct: number }
  | { kind: "waiting" }
  | { kind: "ready" }
  | { kind: "failed" }
  | null;

export interface FlowInput {
  offered: string | null;
  running: string;
  native: NativeStatus;
  skipped: string | undefined;
  laterThisSession: boolean;
  channel: AndroidChannel["kind"];
  /** The offered APK's details (checksum line, size) could not be fetched:
   *  no checksum, no offer. A job already under way is still shown. */
  unverified?: boolean;
}

/** Everything is keyed on the RUNNING version: if Orion, Obtainium, F-Droid
 *  or adb already put the offered version (or newer) on the device, there is
 *  nothing to show, whatever state our own download was in. */
function pending({ offered, running }: FlowInput): boolean {
  return offered !== null && isNewerVersion(offered, running);
}

export function pillFor(i: FlowInput): Pill {
  if (!pending(i) || i.channel === "managed" || i.channel === "manual") {
    return null;
  }
  // A file for an OLDER offer (0.6.0 ready, 0.6.1 now published) is stale:
  // show the new offer, never an install of the superseded APK. The store's
  // offer() cancels it natively, which deletes the file.
  const stale =
    i.native.version !== undefined && i.native.version !== i.offered;
  switch (stale ? "idle" : i.native.state) {
    case "downloading":
    case "verifying":
      return {
        kind: "progress",
        pct: i.native.total
          ? Math.min(100, Math.floor((i.native.bytes / i.native.total) * 100))
          : 0,
      };
    case "waiting":
      return { kind: "waiting" };
    case "ready":
    case "installing":
      return { kind: "ready" };
    case "failed":
      return { kind: "failed" };
    default:
      if (i.skipped === i.offered || i.laterThisSession || i.unverified) {
        return null;
      }
      return { kind: "available" };
  }
}

export function attentionDot(i: FlowInput): boolean {
  if (!pending(i) || i.channel === "managed" || i.channel === "manual") {
    return false;
  }
  return i.skipped !== i.offered;
}

export type MobilePref = "ask" | "always" | "wifi";

export function decideStart({
  metered,
  pref,
}: {
  metered: boolean;
  pref: MobilePref;
}): "start" | "ask" | "wait" {
  if (!metered || pref === "always") return "start";
  return pref === "wifi" ? "wait" : "ask";
}

/** A skip covers one version only: clear it once the device is at or past
 *  it, or once something newer than it is offered. */
export function clearSkip(
  skipped: string | undefined,
  offered: string | null,
  running: string,
): boolean {
  if (!skipped) return false;
  const c = compareVersions(running, skipped);
  return (
    (c !== null && c >= 0) ||
    (offered !== null && isNewerVersion(offered, skipped))
  );
}

/** Settings' "Over mobile data" row: only an in-app install downloads the
 *  APK itself, so only it has anything for that setting to govern. Unknown
 *  (the lookup still out) hides it rather than showing and then pulling it. */
export function showsMobileDataSetting(c: AndroidChannel | null): boolean {
  return c?.kind === "in-app";
}
