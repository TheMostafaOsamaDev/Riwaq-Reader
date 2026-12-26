// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { en } from "../../i18n/en";
import { THEMES } from "../../styles/tokens";
import type { HomeBarStyle } from "../../types/reader";
import {
  HOME_BAR_STYLES,
  homeBarHasImport,
} from "../../reader/chrome/barStyles";
import { HOME_BAR_HEIGHT, MobileBottomNav } from "./MobileBottomNav";
import type { LibraryTab } from "./tabs";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => undefined),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(style: HomeBarStyle, tab: LibraryTab = "all") {
  const fns = {
    onOpenShelves: vi.fn(),
    onSetStore: vi.fn(),
    onOpenQueue: vi.fn(),
    onImport: vi.fn(),
    onOpenProfile: vi.fn(),
    onGoLibrary: vi.fn(),
  };
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <MobileBottomNav
          theme={THEMES.sepia}
          importing={false}
          tab={tab}
          shelvesActive={false}
          style={style}
          current={tab === "store" ? "store" : "library"}
          homeTab={tab === "store" ? "store" : "library"}
          {...fns}
        />
      </I18nProvider>,
    ),
  );
  return fns;
}

/** Tap, and let the page open: that waits until the bar has been drawn. */
const tap = (el: HTMLElement | null | undefined) =>
  act(async () => {
    el?.click();
    await new Promise((r) => setTimeout(r, 60));
  });

const named = (name: string) =>
  [...host.querySelectorAll("button")].find(
    (b) =>
      b.getAttribute("aria-label") === name || b.textContent?.trim() === name,
  ) ?? null;

describe("the home bar styles", () => {
  it.each(HOME_BAR_STYLES)(
    "%s is a fixed height, so the update pill still clears it",
    (style) => {
      render(style);
      const bar = host.firstElementChild as HTMLElement;
      expect(bar.style.height).toBe(`${HOME_BAR_HEIGHT}px`);
    },
  );

  it.each(HOME_BAR_STYLES)(
    "%s goes to the library, the store, downloads and the profile",
    async (style) => {
      const fns = render(style, "store");
      await tap(named(en["sidebar.library"]));
      expect(fns.onGoLibrary).toHaveBeenCalledTimes(1);
      await tap(named(en["sidebar.downloads"]));
      expect(fns.onOpenQueue).toHaveBeenCalledTimes(1);
      await tap(named(en["sidebar.profile"]));
      expect(fns.onOpenProfile).toHaveBeenCalledTimes(1);
      // Already on the Store: tapping it again must not toggle back out, the
      // way the classic bar's globe does.
      await tap(named(en["sidebar.store"]));
      expect(fns.onSetStore).not.toHaveBeenCalled();

      const fresh = render(style, "all");
      await tap(named(en["sidebar.store"]));
      expect(fresh.onSetStore).toHaveBeenCalledTimes(1);
    },
  );

  it.each(HOME_BAR_STYLES)("%s carries import only when it should", (style) => {
    const fns = render(style);
    const add = named(en["library.importEpub"]);
    expect(add !== null).toBe(homeBarHasImport(style));
    if (add) {
      act(() => add.click());
      expect(fns.onImport).toHaveBeenCalledTimes(1);
    }
  });

  it("marks the screen you are on", () => {
    render("expanding", "all");
    expect(named(en["sidebar.library"])?.getAttribute("aria-current")).toBe(
      "page",
    );
    // Every tab's name is rendered so it can unroll; only the current one
    // is open. The others are clipped to nothing and hidden from readers.
    const name = (label: string) =>
      [...host.querySelectorAll("span")].find(
        (sp) => sp.textContent === label && sp.children.length === 0,
      );
    expect(
      Number.parseFloat(name(en["sidebar.library"])?.style.maxWidth ?? "0"),
    ).toBeGreaterThan(0);
    expect(
      Number.parseFloat(name(en["sidebar.store"])?.style.maxWidth ?? "1"),
    ).toBe(0);
    expect(name(en["sidebar.store"])?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each(HOME_BAR_STYLES)(
    "%s shows the tapped tab before it opens",
    (style) => {
      const fns = render(style, "all");
      act(() => named(en["sidebar.store"])?.click());
      expect(named(en["sidebar.store"])?.getAttribute("aria-current")).toBe(
        "page",
      );
      expect(named(en["sidebar.library"])?.hasAttribute("aria-current")).toBe(
        false,
      );
      expect(fns.onSetStore).not.toHaveBeenCalled();
    },
  );

  it("a quick second tap replaces the first", async () => {
    const fns = render("switch", "all");
    act(() => named(en["sidebar.store"])?.click());
    await tap(named(en["sidebar.downloads"]));
    expect(fns.onSetStore).not.toHaveBeenCalled();
    expect(fns.onOpenQueue).toHaveBeenCalledTimes(1);
  });

  it("the switch's label changes colour by opacity, with the thumb", () => {
    render("switch", "all");
    const layers = (label: string) =>
      [
        ...(named(label)?.querySelectorAll<HTMLElement>("[data-ink]") ?? []),
      ].map((el) => el.style.opacity);
    expect(layers(en["sidebar.library"])).toEqual(["0", "1"]);
    expect(layers(en["sidebar.store"])).toEqual(["1", "0"]);
    act(() => named(en["sidebar.store"])?.click());
    expect(layers(en["sidebar.library"])).toEqual(["1", "0"]);
    expect(layers(en["sidebar.store"])).toEqual(["0", "1"]);
  });
});
