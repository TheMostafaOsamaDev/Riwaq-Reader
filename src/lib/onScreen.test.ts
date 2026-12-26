// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { onScreen } from "./onScreen";

const show = (state: string) =>
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
const bridge = (away?: () => boolean) => {
  window.RiwaqLaunch = { restored: () => false, keepPicture: () => {}, away };
};
afterEach(() => {
  show("visible");
  window.RiwaqLaunch = undefined;
});

it("is the page's own word where there is no Android half", () => {
  show("visible");
  expect(onScreen()).toBe(true);
  show("hidden");
  expect(onScreen()).toBe(false);
});

it("is not fooled by a page kept running for downloads", () => {
  show("visible");
  bridge(() => true);
  expect(onScreen()).toBe(false);
  bridge(() => false);
  expect(onScreen()).toBe(true);
  bridge();
  expect(onScreen()).toBe(true);
});
