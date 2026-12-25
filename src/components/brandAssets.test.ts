import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PHOENIX_BODY, PHOENIX_GOLD } from "./phoenixPaths";

/**
 * In the app the phoenix is drawn from phoenixPaths.ts. Android's launch
 * window comes before the webview and cannot, so it keeps two bitmaps of its
 * own, named only in Kotlin.
 */

const RES = fileURLToPath(
  new URL("../../src-tauri/gen/android/app/src/main/", import.meta.url),
);

describe("the in-app phoenix", () => {
  it.each([
    ["body", PHOENIX_BODY],
    ["gold", PHOENIX_GOLD],
  ])("%s is one well-formed path", (_name, d) => {
    expect(d).toMatch(/^(M\d+ \d+l[-\d. ]+z)+$/);
  });
});

describe("the Android launch window's mark", () => {
  // drawable-nodpi, so they are not decoded upscaled. An unqualified
  // `res/drawable/` is treated as mdpi, so a 3x device decodes the 136x147
  // mark to ~408x441 (~720KB) and setLayerSize then scales it back down — two
  // resamples and a large allocation on the very first statement of the
  // activity lifecycle.
  it.each(["boot_mark_ink", "boot_mark_cream"])("%s exists", (name) => {
    expect(existsSync(`${RES}res/drawable-nodpi/${name}.webp`)).toBe(true);
    expect(
      readFileSync(`${RES}java/com/riwaq/reader/MainActivity.kt`, "utf8"),
    ).toContain(`R.drawable.${name}`);
  });
});
