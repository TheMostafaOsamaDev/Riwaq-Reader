import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PHOENIX_BODY, PHOENIX_GOLD } from "./phoenixPaths";

/**
 * In the app the phoenix is drawn from phoenixPaths.ts. Android's launch
 * window comes before the webview and cannot, so it keeps a bitmap of its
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
    expect(d).toMatch(/^(M[\d. ]+[LC][\d. LC]+Z)+$/);
  });
});

describe("the Android launch window's icon", () => {
  // drawable-nodpi, so it is not decoded upscaled: an unqualified
  // `res/drawable/` is treated as mdpi, and a 3x device would decode it at
  // three times its size only for setLayerSize to scale it back down.
  it("exists", () => {
    expect(existsSync(`${RES}res/drawable-nodpi/boot_icon.webp`)).toBe(true);
    expect(
      readFileSync(`${RES}java/com/riwaq/reader/MainActivity.kt`, "utf8"),
    ).toContain("R.drawable.boot_icon");
  });
});
