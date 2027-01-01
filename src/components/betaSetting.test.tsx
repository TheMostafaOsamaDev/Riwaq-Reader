// @vitest-environment happy-dom
//
// Settings → About → "Beta versions": off until the reader turns it on, and
// not there at all where a store decides what to install.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_TWEAKS } from "../hooks/useTweaks";
import { en } from "../i18n/en";
import { I18nProvider } from "../i18n/I18nProvider";
import { THEMES } from "../styles/tokens";
import { SettingsPage } from "./SettingsPage";

let host: HTMLDivElement;
let root: Root;
const setTweak = vi.fn();
const noop = () => {};

function show(updatesItself: boolean) {
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <SettingsPage
          theme={THEMES.sepia}
          themeKey="sepia"
          t={DEFAULT_TWEAKS}
          setTweak={setTweak}
          applyTweaks={noop}
          layout="desktop"
          onClose={noop}
          onCheckUpdates={noop}
          updateChecking={false}
          updateResult={null}
          desktopUpdates
          updatesItself={updatesItself}
          category="about"
        />
      </I18nProvider>,
    ),
  );
}
const toggle = () =>
  [...host.querySelectorAll<HTMLElement>('[role="switch"]')].find((b) =>
    (b.closest("label, div")?.parentElement?.textContent ?? "").includes(
      en["settings.updates.beta"],
    ),
  );

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  setTweak.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("is off at first, and turning it on is saved", () => {
  show(true);
  expect(toggle()?.getAttribute("aria-checked")).toBe("false");
  act(() => toggle()?.click());
  expect(setTweak).toHaveBeenCalledWith("betaUpdates", true);
});

it("is not offered where a store updates the app", () => {
  show(false);
  expect(host.textContent).toContain(en["settings.updates.checkNow"]);
  expect(host.textContent).not.toContain(en["settings.updates.beta"]);
});
