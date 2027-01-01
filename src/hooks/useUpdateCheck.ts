import { useCallback, useEffect, useRef, useState } from "react";
import { onScreen } from "../lib/onScreen";
import type { Tweaks } from "../types/reader";
import { type ChannelEnv, resolveChannel } from "../store/updateChannel";
import { isPrerelease } from "../store/updateVersion";
import { shouldCheck } from "../store/updateThrottle";
import { type CheckResult, fetchLatest, resolveCheck } from "../store/updates";

/** Ask the platform what it is.
 *
 *  Everything is dynamically imported so the Android bundle never eagerly
 *  pulls a desktop-only path, and every failure degrades to `{ os: "" }` —
 *  which `resolveChannel` maps to the manual channel. Guessing wrong in that
 *  direction costs a user one extra tap; guessing wrong the other way offers
 *  an install that cannot happen.
 *
 *  Both flags degrade to false, the safe answer for each, though not for the
 *  same reason. A false isAppImage withholds the self-update button. A false
 *  isFlatpak withholds nothing, and that is the point: a wrongly TRUE one
 *  silences every update offer, so a non-Flatpak user would stop hearing about
 *  releases with nothing to show why, whereas a Flatpak user wrongly told
 *  "false" only sees a redundant link. Each probe fails on its own so one
 *  broken command cannot hide the other's answer, and every OS but Linux is
 *  false outright because Flatpak does not exist there.
 */
async function readEnv(): Promise<ChannelEnv> {
  try {
    const { type } = await import("@tauri-apps/plugin-os");
    const os = type() as string;
    if (os !== "linux") return { os, isAppImage: false, isFlatpak: false };
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const probe = (command: string) =>
        invoke<boolean>(command).catch(() => false);
      const [isAppImage, isFlatpak] = await Promise.all([
        probe("is_appimage"),
        probe("is_flatpak"),
      ]);
      return { os, isAppImage, isFlatpak };
    } catch {
      // Can't tell — treat it as a package install and offer the download.
      return { os, isAppImage: false, isFlatpak: false };
    }
  } catch {
    return { os: "", isAppImage: false, isFlatpak: false };
  }
}

/** Check at launch and whenever the app is looked at again (subject to the
 *  hourly throttle), plus on demand. Launch alone is not enough: Android
 *  keeps the app alive for days, and a desktop window can stay open as long.
 *
 *  Inside the throttle, a launch still offers what the last check found.
 *  Without that the update showed once, then not again until the next check.
 *
 *  Deliberately does not block or delay launch: it is fired from an effect
 *  and nothing waits on it. */
export function useUpdateCheck(
  t: Tweaks,
  setTweak: <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void,
) {
  // Null until a check in this session has finished.
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // A ref, not state: the guard has to be set synchronously or a double
  // render starts two fetches before either has re-rendered.
  const inFlight = useRef(false);
  // Read through a ref so `run` does not change identity every time a tweak
  // does — otherwise the launch effect would want to re-fire.
  const latest = useRef(t);
  latest.current = t;
  // This session has an answer, from GitHub or from the last check's.
  const answered = useRef(false);

  const runRef = useRef<((manual: boolean) => Promise<void>) | null>(null);
  const run = useCallback(
    async (manual: boolean) => {
      if (inFlight.current) return;
      const tw = latest.current;
      const due = shouldCheck({
        lastCheck: tw.lastUpdateCheck,
        now: Date.now(),
        manual,
      });
      const betas = tw.betaUpdates;
      const remembered = tw.foundUpdateVersion;
      // A beta found before betas were turned off is no longer on offer.
      const found =
        remembered && !betas && isPrerelease(remembered)
          ? undefined
          : remembered;
      if (!due && (answered.current || !found)) return;
      inFlight.current = true;
      if (due) setChecking(true);
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const [env, current] = await Promise.all([
          readEnv(),
          import("@tauri-apps/api/app")
            .then((m) => m.getVersion())
            .catch(() => ""),
        ]);
        const manifest =
          due || !found
            ? await fetchLatest(invoke, { betas, current })
            : { version: found };
        // The choice changed while GitHub was being asked: this answers the
        // old one. The finally below asks again.
        if (latest.current.betaUpdates !== betas) return;
        const r = resolveCheck({ latest: manifest, current, env });
        if (!due) {
          // Already on it (or past it) says nothing about today's newest.
          if (r.kind === "update") setResult(r);
          answered.current = true;
          return;
        }
        // A failed check nobody asked for must not take away a known update.
        setResult((prev) =>
          r.kind === "failed" && !manual && prev ? prev : r,
        );
        // Stamp whenever GitHub actually answered, update or not: the
        // throttle is about how often we ask. But NOT on a failure — an
        // offline launch should try again as soon as it can.
        if (r.kind !== "failed") {
          answered.current = true;
          setTweak("lastUpdateCheck", Date.now());
          setTweak(
            "foundUpdateVersion",
            r.kind === "update" ? r.info.version : undefined,
          );
        }
      } catch {
        setResult((prev) => (!manual && prev ? prev : { kind: "failed" }));
      } finally {
        inFlight.current = false;
        setChecking(false);
        if (latest.current.betaUpdates !== betas) void runRef.current?.(true);
      }
    },
    [setTweak],
  );

  runRef.current = run;

  // Turning betas on or off asks GitHub at once: the reader is looking at
  // the setting, and an answer to the other choice no longer stands.
  const betasWere = useRef(t.betaUpdates);
  useEffect(() => {
    if (betasWere.current === t.betaUpdates) return;
    betasWere.current = t.betaUpdates;
    setDismissed(false);
    void run(true);
  }, [t.betaUpdates, run]);

  // False in a Flatpak, where the store decides what to offer.
  const [updatesItself, setUpdatesItself] = useState(true);
  useEffect(() => {
    void readEnv().then((e) => setUpdatesItself(resolveChannel(e) !== "none"));
  }, []);

  useEffect(() => {
    void run(false);
    const again = () => {
      if (onScreen()) void run(false);
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    window.addEventListener("online", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
      window.removeEventListener("online", again);
    };
  }, [run]);

  return {
    info: !dismissed && result?.kind === "update" ? result.info : null,
    result,
    checking,
    updatesItself,
    // A manual check un-dismisses: pressing "Check now" is asking to be told,
    // so an update found by it must show even after an earlier "Later".
    check: useCallback(() => {
      setDismissed(false);
      void run(true);
    }, [run]),
    dismiss: useCallback(() => setDismissed(true), []),
  };
}
