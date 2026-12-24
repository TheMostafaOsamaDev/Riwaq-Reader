// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { addDays, addTime, dayKey, emptyLog } from "../../profile/activity";
import { activity } from "../../profile/activityStore";
import { defaultProfile, profile } from "../../profile/profileStore";
import { THEMES } from "../../styles/tokens";
import { SidebarProfile } from "./SidebarProfile";

let host: HTMLDivElement;
let root: Root;
const openProfile = vi.fn();
const openSettings = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

/** `minutes`: today's first, then back a day at a time. */
function show(name: string, minutes: number[], track = true) {
  let log = emptyLog();
  minutes.forEach((m, i) => {
    log = addTime(log, {
      day: dayKey(addDays(new Date(), -i)),
      id: "a",
      kind: "read",
      seconds: m * 60,
      title: "A",
      author: "",
    });
  });
  profile.set({ data: { ...defaultProfile(), name, track } });
  activity.set({ loaded: true, log });
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <SidebarProfile
          theme={THEMES.sepia}
          active={false}
          settingsActive={false}
          updateDot={false}
          onOpenProfile={openProfile}
          onOpenSettings={openSettings}
        />
      </I18nProvider>,
    ),
  );
}
const ring = () => host.querySelector("[data-goal-ring]");

it("shows today against the goal", () => {
  show("Mona", [24]);
  expect(host.textContent).toContain("Mona");
  expect(host.textContent).toContain("24 of 30 min today");
  expect(ring()).not.toBeNull();
});

it("says the goal is met, with the streak", () => {
  show("Mona", [36, 20, 10]);
  expect(host.textContent).toContain("Goal met · 3 days");
});

it("invites a new reader, with an empty ring", () => {
  show("", []);
  expect(host.textContent).toContain("Set up your profile");
  expect(ring()).toBeNull();
});

it("claims no progress while recording is off", () => {
  show("Mona", [24], false);
  expect(host.textContent).not.toContain("min");
  expect(host.querySelector("circle")).toBeNull();
});

it("the card opens Profile and the gear opens Settings", () => {
  show("Mona", [24]);
  const [card, gear] = host.querySelectorAll("button");
  act(() => card.click());
  expect(openProfile).toHaveBeenCalledOnce();
  expect(openSettings).not.toHaveBeenCalled();
  act(() => gear.click());
  expect(openSettings).toHaveBeenCalledOnce();
});
