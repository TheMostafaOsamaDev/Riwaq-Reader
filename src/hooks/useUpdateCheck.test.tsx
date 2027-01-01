// @vitest-environment happy-dom
//
// The update check shipped for five releases without ever working: it was a
// webview fetch() of a GitHub release asset, GitHub sends no CORS headers for
// those, and the blocked response was swallowed as "no update". The unit tests
// passed throughout because they injected a fetch that has no CORS. These run
// the real hook and pin the two things that hid the bug — where the request
// is made, and that a failure is not recorded as a successful check.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TWEAKS } from "./useTweaks";
import type { Tweaks } from "../types/reader";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/plugin-os", () => ({ type: () => "macos" }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "0.5.0" }));

const { useUpdateCheck } = await import("./useUpdateCheck");

type Hook = ReturnType<typeof useUpdateCheck>;
let root: Root;
let host: HTMLElement;
let hook: Hook;
let setTweak: ReturnType<typeof vi.fn>;

function Probe({ t }: { t: Tweaks }) {
  hook = useUpdateCheck(t, setTweak as never);
  return null;
}

async function mount(over: Partial<Tweaks> = {}) {
  await act(async () => {
    root.render(
      <Probe t={{ ...DEFAULT_TWEAKS, lastUpdateCheck: undefined, ...over }} />,
    );
  });
  await settle();
}

/** Let the dynamic imports and the invoke promise settle. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function comeBack() {
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
}

beforeEach(() => {
  invoke.mockReset();
  setTweak = vi.fn();
  host = document.createElement("div");
  root = createRoot(host);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("the update check must not use the webview's fetch");
    }),
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe("useUpdateCheck", () => {
  it("asks the Rust side, never the webview's fetch", async () => {
    invoke.mockResolvedValue({ version: "0.6.0" });
    await mount();
    expect(invoke).toHaveBeenCalledWith("check_update_manifest");
    expect(fetch).not.toHaveBeenCalled();
    expect(hook.info).toEqual({
      version: "0.6.0",
      notes: undefined,
      channel: "auto",
    });
    expect(setTweak).toHaveBeenCalledWith(
      "lastUpdateCheck",
      expect.any(Number),
    );
  });

  it("reports a failure, and does not stamp the throttle on one", async () => {
    invoke.mockRejectedValue("HTTP 503");
    await mount();
    expect(hook.result).toEqual({ kind: "failed" });
    expect(hook.info).toBeNull();
    // Stamping here would turn one offline launch into an hour of silence.
    expect(setTweak).not.toHaveBeenCalledWith(
      "lastUpdateCheck",
      expect.anything(),
    );
  });

  it("says up to date only when GitHub answered", async () => {
    invoke.mockResolvedValue({ version: "0.5.0" });
    await mount();
    expect(hook.result).toEqual({ kind: "upToDate", current: "0.5.0" });
  });

  it("remembers what it found, and forgets it once there is nothing", async () => {
    invoke.mockResolvedValue({ version: "0.6.0" });
    await mount();
    expect(setTweak).toHaveBeenCalledWith("foundUpdateVersion", "0.6.0");
    invoke.mockResolvedValue({ version: "0.5.0" });
    await act(async () => hook.check());
    await settle();
    expect(setTweak).toHaveBeenLastCalledWith("foundUpdateVersion", undefined);
  });

  it("offers a known update again on the next launch, without asking GitHub", async () => {
    // The bug: found once, then hidden until the throttle ran out.
    await mount({
      lastUpdateCheck: Date.now() - 1000,
      foundUpdateVersion: "0.6.0",
    });
    expect(hook.info?.version).toBe("0.6.0");
    expect(invoke).not.toHaveBeenCalledWith("check_update_manifest");
    expect(setTweak).not.toHaveBeenCalled();
  });

  it("does not offer a remembered version that is already installed", async () => {
    await mount({
      lastUpdateCheck: Date.now() - 1000,
      foundUpdateVersion: "0.5.0",
    });
    expect(hook.info).toBeNull();
  });

  it("checks again when the app comes back, for a session that lasts days", async () => {
    invoke.mockRejectedValueOnce("offline");
    await mount();
    expect(hook.info).toBeNull();
    invoke.mockResolvedValue({ version: "0.6.0" });
    await comeBack();
    expect(hook.info?.version).toBe("0.6.0");
    // A later check that fails on its own does not take the update away.
    invoke.mockRejectedValue("offline");
    await comeBack();
    expect(hook.info?.version).toBe("0.6.0");
  });

  it("coming back inside the throttle asks nothing", async () => {
    await mount({ lastUpdateCheck: Date.now() - 1000 });
    await comeBack();
    expect(invoke).not.toHaveBeenCalled();
  });

  describe("betas", () => {
    const github = () =>
      invoke.mockImplementation(async (cmd: string) =>
        cmd === "check_beta_manifest"
          ? { version: "0.7.0-beta2" }
          : { version: "0.5.0" },
      );

    it("are off by default, and never asked about", async () => {
      expect(DEFAULT_TWEAKS.betaUpdates).toBe(false);
      github();
      await mount();
      expect(hook.result?.kind).toBe("upToDate");
      expect(invoke).not.toHaveBeenCalledWith("check_beta_manifest");
    });

    it("turning them on checks at once, inside the throttle; off takes it back", async () => {
      github();
      const lastUpdateCheck = Date.now() - 1000;
      await mount({ lastUpdateCheck });
      expect(hook.info).toBeNull();
      await mount({ lastUpdateCheck, betaUpdates: true });
      expect(hook.info?.version).toBe("0.7.0-beta2");
      await mount({ lastUpdateCheck, betaUpdates: false });
      expect(hook.info).toBeNull();
    });

    it("a remembered beta is not offered once they are off", async () => {
      await mount({
        lastUpdateCheck: Date.now() - 1000,
        foundUpdateVersion: "0.7.0-beta2",
      });
      expect(hook.info).toBeNull();
    });

    it("drops an answer that arrives after the choice changed, and asks again", async () => {
      let answer!: (v: unknown) => void;
      invoke.mockImplementation((cmd: string) =>
        cmd === "check_beta_manifest"
          ? new Promise((r) => {
              answer = r;
            })
          : Promise.resolve({ version: "0.5.0" }),
      );
      await mount({ betaUpdates: true });
      await mount({ betaUpdates: false });
      await act(async () => answer({ version: "0.7.0-beta2" }));
      await settle();
      expect(hook.result?.kind).toBe("upToDate");
    });
  });
});
