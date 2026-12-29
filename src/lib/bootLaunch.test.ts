// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdFirstFrame, showFirstFrame } from "./bootReveal";

/**
 * How a launch reaches its first frame. This lives in inline HTML and Kotlin,
 * so nothing in the toolchain checks it; these tests run the shipped inline
 * scripts and read the native half.
 */

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const html = read("../../index.html");
const KOTLIN = read(
  "../../src-tauri/gen/android/app/src/main/java/com/riwaq/reader/MainActivity.kt",
);

/** The two inline scripts: the theme bootstrap, then the wait for a render. */
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (m) => m[1],
);
const root = document.documentElement;

function boot(userAgent: string) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  document.body.innerHTML = '<div id="root"></div>';
  for (const code of scripts) new Function(code)();
}
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/120";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  root.removeAttribute("data-boot-wait");
  root.removeAttribute("data-boot-hold");
});

describe("the launch page", () => {
  it("has no splash to stand in front of the library", () => {
    expect(scripts).toHaveLength(2);
    expect(html).not.toContain("boot-splash");
  });

  it("preloads nothing: a preload holds back the page's load event", () => {
    // The first file call waits for `load` so it stays clear of the native
    // page-load window (deferPastPageLoad.ts). Anything that stretches that
    // window works against it.
    expect(html).not.toMatch(/<link[^>]+rel="preload"/);
  });

  it("is see-through on Android until React's first commit", async () => {
    boot(ANDROID);
    expect(root.hasAttribute("data-boot-wait")).toBe(true);
    document.getElementById("root")?.append(document.createElement("div"));
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(root.hasAttribute("data-boot-wait")).toBe(false);
  });

  it("waits for the app while the app holds the first frame", async () => {
    boot(ANDROID);
    holdFirstFrame();
    document.getElementById("root")?.append(document.createElement("div"));
    await new Promise((r) => setTimeout(r, 0));
    expect(root.hasAttribute("data-boot-wait")).toBe(true);
    await showFirstFrame();
    expect(root.hasAttribute("data-boot-wait")).toBe(false);
    expect(root.hasAttribute("data-boot-hold")).toBe(false);
  });

  it("shows a held frame on its own when the app never does", () => {
    vi.useFakeTimers();
    boot(ANDROID);
    holdFirstFrame();
    vi.advanceTimersByTime(4000);
    expect(root.hasAttribute("data-boot-hold")).toBe(false);
    expect(root.hasAttribute("data-boot-wait")).toBe(false);
  });

  it("turns opaque on its own when nothing ever renders", () => {
    vi.useFakeTimers();
    boot(ANDROID);
    vi.advanceTimersByTime(15000);
    expect(root.hasAttribute("data-boot-wait")).toBe(false);
  });

  it("is never see-through on the desktop, where white is behind it", () => {
    boot(MAC);
    expect(root.hasAttribute("data-boot-wait")).toBe(false);
    expect(root.style.backgroundColor).not.toBe("");
  });
});

describe("the Android launch window behind it", () => {
  it("shows through the webview", () => {
    expect(KOTLIN).toContain("webView.setBackgroundColor(Color.TRANSPARENT)");
  });

  it("draws the whole app icon, whatever the theme", () => {
    // A bare phoenix chosen by theme came up cream on a white page.
    expect(KOTLIN).toContain("R.drawable.boot_icon");
    expect(KOTLIN).not.toContain("boot_mark");
  });
});
