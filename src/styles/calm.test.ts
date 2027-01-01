// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { setReduceMotionOverride } from "./motion";

const calm = () => document.documentElement.hasAttribute("data-calm");

afterEach(() => setReduceMotionOverride("auto"));

// The setting used to reach only components that asked for it, and left every
// stylesheet animation running.
it("marks the page while Reduce animations is on", () => {
  expect(calm()).toBe(false);
  setReduceMotionOverride("on");
  expect(calm()).toBe(true);
  setReduceMotionOverride("off");
  expect(calm()).toBe(false);
});

it("stops animation, transitions and blur for the whole page", () => {
  const css = readFileSync("src/styles/global.css", "utf8");
  const rule = css.match(/\[data-calm\] \*,[^{]*\{([^}]*)\}/)?.[1] ?? "";
  for (const line of ["animation", "transition", "backdrop-filter"])
    expect(rule).toContain(`${line}: none !important`);
  // The system's wish goes through the setting, so that Off can overrule it.
  expect(css).not.toContain("@media (prefers-reduced-motion");
});
