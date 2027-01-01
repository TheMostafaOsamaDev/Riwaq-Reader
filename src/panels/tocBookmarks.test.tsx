// @vitest-environment happy-dom
//
// The Contents panel's Bookmarks tab, and the phone reader's ribbon.

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { makeBook } from "../components/desktopReaderTestHarness";
import { mobileReader } from "../components/mobileReaderTestHarness";
import type { Bookmark } from "../reader/bookmarks";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => undefined),
  convertFileSrc: (p: string) => p,
}));

// @ts-expect-error React's switch for act() outside its own test tools.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (name: string | RegExp) => {
  const all = [...document.querySelectorAll<HTMLButtonElement>("button")];
  const found = all.find((b) => {
    const label = b.getAttribute("aria-label") ?? b.textContent ?? "";
    return typeof name === "string" ? label === name : name.test(label);
  });
  if (!found) throw new Error(`no button ${name}`);
  return found;
};
const press = (el: HTMLElement) => act(() => el.click());
const ribbon = () =>
  host.querySelector<HTMLElement>("[data-ribbon]")?.dataset.ribbon;

function Reader({ jumped }: { jumped: (chapter: number) => void }) {
  const [book] = useState(() => makeBook("en", 3, 4));
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  return mobileReader({
    book,
    locale: "en",
    state: {
      bookId: book.id,
      currentChapter: 0,
      paragraphIndex: 0,
      highlights: [],
      bookmarks,
    },
    onBookmarksChange: setBookmarks,
    onJumpToHighlight: (p) => jumped(p.chapter),
  });
}

test("bookmark a chapter, find it in Contents, go to it, take it away", () => {
  const jumped = vi.fn();
  act(() => root.render(<Reader jumped={jumped} />));
  expect(ribbon()).toBe("off");

  press(button("Bookmark this chapter"));
  expect(ribbon()).toBe("on");

  press(button("Table of contents"));
  press(button("Bookmarks · 1"));
  const remove = button(/^Remove the bookmark/);
  press(remove.previousElementSibling as HTMLElement);
  expect(jumped).toHaveBeenCalledWith(0);

  press(button("Remove this bookmark"));
  expect(ribbon()).toBe("off");
});

test("without somewhere to keep them, the reader offers no bookmarks", () => {
  act(() =>
    root.render(mobileReader({ book: makeBook("en", 2, 2), locale: "en" })),
  );
  expect(ribbon()).toBeUndefined();
});
