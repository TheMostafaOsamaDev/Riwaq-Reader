// @vitest-environment happy-dom
//
// Exactly one sidebar destination is marked at a time.
//
// `tab` keeps its last value while a shelf is open (it is the Library page's
// own filter, not the current destination), so it must not mark the Library
// then. The bar's place is worked out from the rows' sizes, not measured, so it
// is checked against the rows the sidebar really has.
//
// Also here: the filters, which are pills on the library page, and Favorites,
// which leads the Shelves page.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import type { BookIndexEntry } from "../../store/library";
import type { Shelf } from "../../store/shelves";
import { THEMES } from "../../styles/tokens";
import { GAP, ROW } from "../sidebar/parts";
import { DesktopLibrary } from "./DesktopLibrary";
import type { LayoutProps } from "./types";

const noop = () => {};
const noopAsync = async () => {};

const SHELVES: Shelf[] = [
  { id: "fav", name: "Summer", createdAt: 0, order: 0 },
  { id: "later", name: "To read", createdAt: 0, order: 1 },
];

function props(over: Partial<LayoutProps>): LayoutProps {
  return {
    theme: THEMES.dark,
    themeKey: "dark",
    heroStyle: "ambient",
    homeBar: "switch",
    searchOpen: false,
    onOpenSearch: () => {},
    onCloseSearch: () => {},
    downloadsOpen: false,
    settingsTab: null,
    onGoLibrary: () => {},
    books: [],
    covers: {},
    loading: false,
    error: null,
    importing: false,
    tab: "wishlist",
    setTab: noop,
    onOpen: noop,
    onImport: noop,
    onImportFolder: noop,
    onStreamRead: noop,
    onSourceImportComplete: noop,
    sourceDetailView: null,
    onCloseSourceDetailView: noop,
    onOpenSourceDetailRangeDialog: noop,
    onOpenQueue: noop,
    onOpenProfile: noop,
    onOpenSettings: noop,
    profilePage: null,
    onOpenStats: noop,
    shelvesActive: false,
    onOpenShelves: noop,
    shelves: SHELVES,
    onNewShelf: noop,
    onRenameShelf: noopAsync,
    onRequestRenameShelf: noop,
    onDeleteShelf: noopAsync,
    onRequestDeleteShelf: noop,
    onAddBooksToShelf: noopAsync,
    onToggleBookShelf: noopAsync,
    onRemoveBookFromShelf: noop,
    onAddToShelf: noop,
    onOpenShelf: noop,
    activeShelfId: undefined,
    onDelete: noop,
    onEdit: noop,
    onToggleFavorite: noop,
    onCardContextMenu: noop,
    ...over,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(over: Partial<LayoutProps>) {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <DesktopLibrary {...props(over)} />
      </I18nProvider>,
    );
  });
}

const bar = () =>
  host.querySelector<HTMLElement>("aside [data-sidebar-marker]");
/** What the open page's row says. */
const current = () =>
  [...host.querySelectorAll("aside [aria-current=page]")].map(
    (el) => el.querySelector(".sb-label")?.textContent,
  );
const solid = () =>
  [...host.querySelectorAll("aside .on")].map(
    (el) => el.querySelector(".sb-label")?.textContent,
  );
const text = (sel: string) =>
  [...host.querySelectorAll(sel)].map((el) => el.textContent);

function expectBarOn(label: string) {
  expect(current()).toEqual([label]);
  expect(solid()).toEqual([label]);
  const at = text("aside .sb-nav .sb-row .sb-label").indexOf(label);
  expect(bar()?.style.top).toBe(`${at * (ROW + GAP)}px`);
}

describe("the bar", () => {
  it("is on the Library whatever its filter", () => {
    render({});
    expectBarOn("Library");
    render({ tab: "all" });
    expectBarOn("Library");
  });

  it("is on Shelves for the page and for an open shelf", () => {
    render({ shelvesActive: true });
    expectBarOn("Shelves");
    render({ activeShelfId: "later" });
    expectBarOn("Shelves");
  });

  it("falls back to the Library when the open shelf no longer exists", () => {
    render({ activeShelfId: "gone" });
    expectBarOn("Library");
  });

  it("is on the Store and Downloads", () => {
    render({ tab: "store" });
    expectBarOn("Store");
    render({ downloadsOpen: true });
    expectBarOn("Downloads");
    expect(host.querySelector("h1")?.textContent).toBe("Downloads");
  });

  it("is nowhere while Profile is open", () => {
    render({ profilePage: "main" });
    expect(bar()).toBeNull();
    expect(solid()).toEqual([]);
  });
});

const book = (id: string, over: Partial<BookIndexEntry> = {}) =>
  ({ id, title: id, author: "", progress: 0, ...over }) as BookIndexEntry;

describe("the filters", () => {
  const pill = (label: string) =>
    [...host.querySelectorAll<HTMLElement>(".lib-pills button")].find((b) =>
      b.textContent?.startsWith(label),
    );

  it("are on the library page, with their counts, and none in the sidebar", () => {
    const setTab = vi.fn();
    render({ setTab, books: [book("a", { status: "wishlist" })] });
    expect(text(".lib-pills button")).toEqual([
      "All books1",
      "Reading0",
      "Finished0",
      "Wishlist1",
      "Favorites0",
    ]);
    expect(pill("Wishlist")?.getAttribute("aria-pressed")).toBe("true");
    expect(text("aside .sb-nav .sb-label")).toEqual([
      "Library",
      "Shelves",
      "Store",
      "Downloads",
    ]);
    act(() => pill("Favorites")?.click());
    expect(setTab).toHaveBeenCalledWith("favorites");
  });

  it("stay, under the same card, when a filter has no books", () => {
    render({ tab: "finished", books: [book("a", { lastReadAt: 1 })] });
    expect(pill("All books")).toBeDefined();
    expect(host.textContent).toContain("Continue");
  });
});

describe("Favorites on the Shelves page", () => {
  it("leads with the hearted books, newest first, and takes one off", () => {
    const onToggleFavorite = vi.fn();
    const b = book("b", { favoriteAt: 2 });
    render({
      shelvesActive: true,
      onToggleFavorite,
      books: [book("a", { favoriteAt: 1 }), b, book("c")],
    });
    expect(text("h2")).toEqual(["Favorites", "Summer", "To read"]);
    const off = host.querySelectorAll<HTMLElement>(
      "[aria-label='Remove from favorites']",
    );
    expect(off).toHaveLength(2);
    act(() => off[0].click());
    expect(onToggleFavorite).toHaveBeenCalledWith(b);
    expect(host.querySelector("[aria-label='Favorites options']")).toBeNull();
  });

  it("says how to add one while it is empty", () => {
    render({ shelvesActive: true });
    expect(host.textContent).toContain("Right-click a book");
  });
});
