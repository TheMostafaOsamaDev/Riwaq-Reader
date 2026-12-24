// @vitest-environment happy-dom
//
// The Profile page as a reader meets it, and the sums behind it.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../profile/activityStore", async () => {
  const { createStore } = await import("../../store/updateStore");
  const { emptyLog } = await import("../../profile/activity");
  return {
    activity: createStore(() => ({ loaded: true, log: emptyLog() })),
    loadActivity: async () => {},
  };
});

import type { Locale } from "../../i18n";
import { makeTr } from "../../i18n";
import { I18nProvider } from "../../i18n/I18nProvider";
import { addDays, addTime, emptyLog, dayKey } from "../../profile/activity";
import { activity } from "../../profile/activityStore";
import type { BookIndexEntry } from "../../store/library";
import { getState } from "../../store/navigation";
import { THEMES } from "../../styles/tokens";
import { makeFormat } from "./format";
import { FavoritesPage, ProfilePage } from "./ProfileViews";
import {
  axisTicks,
  currentBook,
  finishedCount,
  finishedIn,
  heatLevel,
} from "./profileData";

const book = (id: string, over: Partial<BookIndexEntry> = {}) =>
  ({
    id,
    title: `Book ${id}`,
    author: "Au",
    addedAt: 1,
    progress: 0,
    ...over,
  }) as BookIndexEntry;

describe("the numbers as written", () => {
  const en = makeFormat(makeTr("en"), "en");
  const ar = makeFormat(makeTr("ar"), "ar");
  it("rounds time down", () => {
    expect(en.dur(1799)).toBe(en.dur(29 * 60));
    expect(en.dur(3600)).not.toContain("0");
  });
  it("uses each language's own plurals", () => {
    expect(en.count(1, "day")).toBe("1 day");
    expect(en.count(3, "book")).toBe("3 books");
    const forms = [1, 2, 3, 11].map((n) =>
      ar.count(n, "day").replace(/[٠-٩\s]/g, ""),
    );
    expect(new Set(forms).size).toBeGreaterThanOrEqual(3);
  });
});

describe("the sums", () => {
  const at = (y: number) => new Date(y, 5, 1).getTime();
  const books = [
    book("a", { status: "finished", finishedAt: at(2026), lastReadAt: 9 }),
    book("b", { status: "finished", finishedAt: at(2025) }),
    // Marked before finish dates were kept.
    book("c", { status: "finished" }),
    book("d", { lastReadAt: 5, progress: 1 }),
  ];
  const log = {
    ...emptyLog(),
    books: { gone: { title: "Gone", author: "" } },
    finished: { gone: at(2026) },
  };
  it("counts this year's finishes, deleted books too", () => {
    expect(finishedIn(2026, books, log).map((b) => b.id)).toEqual([
      "a",
      "gone",
    ]);
    expect(finishedCount(books, log)).toBe(4);
  });
  it("carries on with the last book not finished", () => {
    expect(currentBook(books)?.id).toBe("d");
  });
  it("keeps the axis above the tallest bar", () => {
    for (const m of [0, 14, 30, 44, 89, 200, 600]) {
      const ticks = axisTicks(m);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(m);
      expect(ticks.length).toBeLessThan(9);
    }
  });
  it("colours a day at its goal in the upper half", () => {
    expect([0, 10, 20, 30, 45].map((m) => heatLevel(m * 60, 30))).toEqual([
      0, 1, 2, 3, 4,
    ]);
  });
});

describe("the page", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    activity.set({ log: emptyLog() });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const fns = {
    onOpen: vi.fn(),
    onStats: vi.fn(),
    onContextMenu: vi.fn(),
    onOpenSettings: vi.fn(),
    onGoLibrary: vi.fn(),
  };
  const show = (
    books: BookIndexEntry[],
    { locale = "en", layout = "desktop", Page = ProfilePage } = {} as {
      locale?: Locale;
      layout?: "desktop" | "mobile";
      Page?: typeof ProfilePage;
    },
  ) =>
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <Page
            theme={THEMES.sepia}
            themeKey="sepia"
            layout={layout}
            books={books}
            covers={{}}
            {...fns}
          />
        </I18nProvider>,
      ),
    );
  const favorites = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      book(`f${i}`, { favoriteAt: 1000 + i }),
    );

  it("shows a new reader the charts, empty, and how to fill them", () => {
    show([]);
    expect(host.querySelector(".pf-heat")).not.toBeNull();
    expect(host.querySelector(".pf-bars")).not.toBeNull();
    expect(host.querySelectorAll(".pf-empty").length).toBe(2);
    expect(host.textContent).not.toMatch(/NaN|undefined|\{\w+\}/);
  });

  it.each(["en", "ar"] as const)("shows a reader's history (%s)", (locale) => {
    let log = emptyLog();
    for (let i = 0; i < 40; i++) {
      log = addTime(log, {
        day: dayKey(addDays(new Date(), -i)),
        id: i % 2 ? "a" : "gone",
        kind: i % 3 ? "read" : "listen",
        seconds: 1500,
        title: "Some Book",
        author: "Au",
      });
    }
    activity.set({ log });
    show([book("a", { lastReadAt: 1 })], { locale, layout: "mobile" });
    expect(
      host.querySelectorAll(".pf-heat .pf-cell").length,
    ).toBeGreaterThanOrEqual(365);
    expect(host.querySelectorAll(".pf-row")).toHaveLength(2);
    expect(host.textContent).not.toMatch(/NaN|undefined|\{\w+\}/);
    if (locale === "ar") expect(host.textContent).not.toMatch(/[0-9]/);
  });

  it("shows the latest favorites, and all of them on their own page", () => {
    show(favorites(9));
    const tiles = host.querySelectorAll(".pf-tile");
    expect(tiles).toHaveLength(7);
    expect(tiles[0].textContent).toContain("Book f8");
    const all = [...host.querySelectorAll<HTMLElement>(".pf-link")].find((b) =>
      b.textContent?.includes("9"),
    );
    act(() => all?.click());
    expect(getState().snapshot.base).toEqual({
      screen: "profile",
      page: "favorites",
    });
    show(favorites(9), { Page: FavoritesPage as typeof ProfilePage });
    expect(host.querySelectorAll(".pf-tile")).toHaveLength(9);
  });

  it("right-click on a book opens its menu; a click its stats", () => {
    show(favorites(1));
    const tile = host.querySelector<HTMLElement>(".pf-tile");
    act(() => {
      tile?.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 3,
          clientY: 4,
        }),
      );
    });
    expect(fns.onContextMenu).toHaveBeenCalledWith("f0", 3, 4);
    act(() => tile?.click());
    expect(fns.onStats).toHaveBeenCalledWith("f0");
  });
});
