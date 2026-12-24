// @vitest-environment happy-dom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { DEFAULT_TWEAKS } from "../hooks/useTweaks";
import { en } from "../i18n/en";
import { I18nProvider } from "../i18n/I18nProvider";
import { getState, goSettings, useNav } from "../store/navigation";
import { THEMES } from "../styles/tokens";
import { SettingsNav, SettingsSearchBox } from "./SettingsNav";
import { SettingsPage } from "./SettingsPage";

let host: HTMLDivElement;
let root: Root;
const theme = THEMES.sepia;
const noop = () => {};

/** The sidebar's part and the page, side by side as the shell has them. */
function Shell() {
  const { base } = useNav().snapshot;
  return (
    <>
      <aside>
        <SettingsSearchBox theme={theme} />
        <SettingsNav theme={theme} />
      </aside>
      <main>
        <SettingsPage
          theme={theme}
          themeKey="sepia"
          t={DEFAULT_TWEAKS}
          setTweak={noop}
          applyTweaks={noop}
          layout="desktop"
          onClose={noop}
          onCheckUpdates={noop}
          updateChecking={false}
          updateResult={null}
          category={base.screen === "settings" ? base.category : undefined}
        />
      </main>
    </>
  );
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => goSettings());
  // Strict, as the app runs in development: effects are set up twice.
  act(() =>
    root.render(
      <StrictMode>
        <I18nProvider locale="en">
          <Shell />
        </I18nProvider>
      </StrictMode>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const title = () => host.querySelector("main h1")?.textContent;
const box = () => host.querySelector<HTMLInputElement>("aside input");
const row = (label: string) =>
  [...host.querySelectorAll<HTMLElement>("aside button")].find(
    (b) => b.textContent === label,
  );
function type(text: string) {
  const input = box();
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, text);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("a section in the sidebar opens on the page, as one history entry", () => {
  expect(title()).toBe(en["settings.section.appearance"]);
  const at = window.history.length;
  act(() => row(en["settings.section.backup"])?.click());
  expect(title()).toBe(en["settings.section.backup"]);
  expect(window.history.length).toBe(at);
  expect(getState().snapshot.base).toEqual({
    screen: "settings",
    category: "backup",
  });
});

it("typing in the sidebar searches the page, and a section ends it", () => {
  type("export reading");
  expect(box()?.value).toBe("export reading");
  expect(title()).toBe(en["sidebar.settings"]);
  expect(host.querySelector("main")?.textContent).toContain(
    en["settings.history.export"],
  );
  expect(host.querySelector("aside [aria-current]")).toBeNull();
  act(() => row(en["settings.section.about"])?.click());
  expect(box()?.value).toBe("");
  expect(title()).toBe(en["settings.section.about"]);
});
