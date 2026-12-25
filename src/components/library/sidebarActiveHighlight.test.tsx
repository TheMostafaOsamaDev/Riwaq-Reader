// @vitest-environment happy-dom
//
// Exactly one sidebar destination is marked at a time.
//
// `tab` keeps its last value while a shelf is open (it is the Library's own
// filter, not the current destination), so Wishlist, then a shelf, once lit
// both. The mark is one solid bar on the page that is open, a child's row
// included; its group stands in for it only while the children are hidden.
//
// The bar's place is worked out from the rows' sizes rather than measured, so
// it is checked against the rows the sidebar really has.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import type { BookIndexEntry } from "../../store/library";
import type { Shelf } from "../../store/shelves";
import { THEMES } from "../../styles/tokens";
import { GAP, KID, LEAD, ROW } from "../sidebar/parts";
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
    onCreateShelf: async () => "",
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
/** What the open page's row says, without its count. */
const current = () =>
  [...host.querySelectorAll("aside [aria-current=page]")].map(
    (el) => el.querySelector(".sb-label")?.textContent,
  );
const solid = () =>
  [...host.querySelectorAll("aside .on")].map(
    (el) => el.querySelector(".sb-label")?.textContent,
  );
const byLabel = (label: string) =>
  host.querySelector<HTMLElement>(`aside [aria-label="${label}"]`);

/** Where each row starts, by walking the rows as they stack. */
function rowTops(): Map<string, number> {
  const tops = new Map<string, number>();
  let y = 0;
  const name = (el: Element) => el.querySelector(".sb-label")?.textContent;
  for (const el of host.querySelector("aside .sb-nav")?.children ?? []) {
    if (el.matches("[data-sidebar-marker]")) continue;
    tops.set(name(el) ?? "", y);
    y += ROW;
    const tree = el.querySelector(":scope > div:not([inert]) > div > .sb-tree");
    if (tree) {
      y += LEAD;
      for (const kid of tree.children) {
        tops.set(name(kid) ?? "", y);
        y += KID;
      }
    }
    y += GAP;
  }
  return tops;
}
function expectBarOn(label: string) {
  expect(solid()).toEqual([label]);
  expect(rowTops().get(label)).toBeDefined();
  expect(bar()?.style.top).toBe(`${rowTops().get(label)}px`);
}

describe("the bar", () => {
  it("is on the Library's filter while the Library is the destination", () => {
    render({});
    expect(current()).toEqual(["Wishlist"]);
    expectBarOn("Wishlist");
  });

  it("is on the open shelf, not the filter it was opened from", () => {
    render({ activeShelfId: "later" });
    expect(current()).toEqual(["To read"]);
    expectBarOn("To read");
  });

  it("falls back to the filter when the open shelf no longer exists", () => {
    // The detail view renders the library grid for a deleted shelf, so the
    // Library is the destination again.
    render({ activeShelfId: "gone" });
    expectBarOn("Wishlist");
  });

  it("is on a group when its own page is open", () => {
    render({ shelvesActive: true });
    expectBarOn("Shelves");
    render({ tab: "all" });
    expectBarOn("Library");
  });

  it("finds the rows under the groups, open or closed", () => {
    render({ downloadsOpen: true });
    expectBarOn("Downloads");
    expect(host.querySelector("h1")?.textContent).toBe("Downloads");
    act(() => byLabel("Collapse Library")?.click());
    expectBarOn("Downloads");
  });

  it("moves up to the group when its children are hidden", () => {
    render({ activeShelfId: "later" });
    act(() => byLabel("Collapse Shelves")?.click());
    expectBarOn("Shelves");
    expect(bar()?.className).toContain("sb-slide");
    act(() => byLabel("Expand Shelves")?.click());
    expectBarOn("To read");
  });

  it("is nowhere while Profile is open", () => {
    render({ profilePage: "main" });
    expect(bar()).toBeNull();
    expect(solid()).toEqual([]);
  });
});

it("counts the books in each filter and shelf", () => {
  const book = (id: string, over: Partial<BookIndexEntry>) =>
    ({ id, title: id, author: "", progress: 0, ...over }) as BookIndexEntry;
  render({
    tab: "store",
    books: [
      book("a", { status: "finished", shelfIds: ["fav"] }),
      book("b", { status: "finished", shelfIds: ["fav", "later"] }),
    ],
  });
  expect(
    [...host.querySelectorAll("aside .sb-kid")].map((el) => el.textContent),
  ).toEqual([
    "Reading0",
    "Finished2",
    "Wishlist0",
    "Favorites0",
    "Summer2",
    "To read1",
  ]);
});

describe("new shelf", () => {
  const input = () => host.querySelector<HTMLInputElement>("aside form input");
  const start = () =>
    act(() => host.querySelector<HTMLElement>("aside .sb-new")?.click());
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(input(), text);
      input()?.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const submit = () =>
    act(async () => {
      host
        .querySelector("aside form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });

  it("is named in place, then opened", async () => {
    const onCreateShelf = vi.fn(async () => "new-id");
    const onOpenShelf = vi.fn();
    render({ onCreateShelf, onOpenShelf });
    start();
    expect(document.activeElement).toBe(input());
    type("  Travel ");
    await submit();
    expect(onCreateShelf).toHaveBeenCalledWith("Travel");
    expect(onOpenShelf).toHaveBeenCalledWith("new-id");
    expect(input()).toBeNull();
  });

  it("refuses a name another shelf has", async () => {
    const onCreateShelf = vi.fn(async () => "x");
    render({ onCreateShelf });
    start();
    type("summer");
    await submit();
    expect(onCreateShelf).not.toHaveBeenCalled();
    expect(host.querySelector("aside [role=alert]")).not.toBeNull();
  });

  it("keeps the name when it could not be saved", async () => {
    render({
      onCreateShelf: async () => {
        throw new Error("disk");
      },
    });
    start();
    type("Travel");
    await submit();
    expect(input()?.value).toBe("Travel");
  });

  it("Escape gives it up", () => {
    render({});
    start();
    act(() => {
      input()?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(input()).toBeNull();
  });
});
