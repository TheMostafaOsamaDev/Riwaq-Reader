// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { passages } from "../../profile/passages";
import { quote } from "../../quote/quoteStore";
import type { BookIndexEntry, Highlight } from "../../store/library";
import { THEMES } from "../../styles/tokens";
import { HighlightsPage } from "./HighlightsPage";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const all = vi.hoisted(() => ({}) as Record<string, unknown[]>);
vi.mock("../../store/library", async (real) => ({
  ...(await real<object>()),
  readHighlights: async (id: string) => all[id] ?? [],
}));

const h = (id: string, ts: number, text: string, note?: string) =>
  ({
    id,
    ts,
    text,
    note,
    chapter: 0,
    chapterTitle: "Chapter name",
    paragraphIndex: 0,
    charStart: 0,
    charEnd: 5,
    color: "yellow",
  }) as Highlight;
const books = ["a", "b"].map(
  (id) => ({ id, title: `Book ${id}`, author: "Someone" }) as BookIndexEntry,
);

let host: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  passages.reset();
  all.a = [h("1", 1, "The cat sat"), h("2", 2, "A dog ran", "good dog")];
  all.b = [h("3", 3, "مُحَمَّدٌ قرأ")];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <I18nProvider locale="en">
        <HighlightsPage
          theme={THEMES.sepia}
          themeKey="sepia"
          layout="desktop"
          books={books}
          covers={{}}
        />
      </I18nProvider>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const cards = () =>
  [...host.querySelectorAll("article mark")].map((e) => e.textContent);
const click = (label: string) =>
  act(async () => {
    const b = [...host.querySelectorAll("button")].find(
      (x) => x.getAttribute("aria-label") === label || x.textContent === label,
    );
    if (!b) throw new Error(`no button: ${label}`);
    b.click();
  });
const search = (q: string) =>
  act(async () => {
    const box = host.querySelector("input") as HTMLInputElement;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(box, q);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });

it("lists every book's highlights and narrows them", async () => {
  expect(cards()).toHaveLength(3);
  expect(host.textContent).toContain("Chapter name");
  await click("With notes 1");
  expect(cards()).toEqual(["A dog ran"]);
  await click("All 3");
  await click("Book b");
  expect(cards()).toEqual(["مُحَمَّدٌ قرأ"]);
});

it("searches words, notes and titles, without vowel marks or case", async () => {
  await search("محمد");
  expect(cards()).toHaveLength(1);
  await search("GOOD");
  expect(cards()).toEqual(["A dog ran"]);
  await search("book a");
  expect(cards()).toHaveLength(2);
  await search("nothing like it");
  expect(host.textContent).toContain("Nothing matches.");
});

it("makes a quote image of one", async () => {
  await click("Make a quote image");
  expect(quote.state.source).toMatchObject({
    bookId: "b",
    title: "Book b",
    chapter: "Chapter name",
  });
  quote.reset();
});
