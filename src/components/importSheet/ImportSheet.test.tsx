// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const lib = vi.hoisted(() => ({
  importFile: vi.fn(),
  newImportRun: vi.fn(async () => ({})),
  addBookToShelf: vi.fn(),
  getEntry: vi.fn(),
  coverSrcFor: vi.fn(async () => null),
  chooseBookFiles: vi.fn(),
  chooseBookFolder: vi.fn(),
  UNSUPPORTED_FILE: "unsupported",
}));
vi.mock("../../store/library", () => lib);

import { I18nProvider } from "../../i18n/I18nProvider";
import { __resetImportLockForTests, dismiss } from "../../store/importProgress";
import {
  __resetImportSheetForTests,
  getImportSheet,
  openImportSheet,
} from "../../store/importSheet";
import { THEMES } from "../../styles/tokens";
import { ImportSheet } from "./ImportSheet";

let host: HTMLDivElement;
let root: Root;
const onOpenBook = vi.fn();

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
const button = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (b) =>
      b.getAttribute("aria-label") === name || b.textContent?.startsWith(name),
  );
const press = async (name: string) => {
  const b = button(name);
  if (!b) throw new Error(`no "${name}" button`);
  act(() => b.click());
  await settle();
};
const heading = () => document.querySelector("h2")?.textContent;

const FOLDER = {
  name: "Novels",
  files: [
    { path: "u1", name: "One.epub", sub: false },
    { path: "u2", name: "Two.pdf", sub: false },
    { path: "u3", name: "Three.epub", sub: true },
  ],
};

beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  dismiss();
  __resetImportLockForTests();
  lib.importFile.mockImplementation(async (path: string) => ({
    kind: "added",
    entry: {
      id: `id-${path}`,
      title: `Book ${path}`,
      author: "",
      kind: path === "u2" ? "pdf" : undefined,
    },
  }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <ImportSheet theme={THEMES.light} onOpenBook={onOpenBook} />
      </I18nProvider>,
    ),
  );
  act(() => openImportSheet());
  await settle();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  __resetImportSheetForTests();
  vi.clearAllMocks();
});

it("adds only the ticked books of a folder", async () => {
  lib.chooseBookFolder.mockResolvedValue(FOLDER);
  await press("Choose a folder");
  expect(heading()).toBe("2 books found");
  await press("Include folders inside");
  expect(heading()).toBe("3 books found");
  await press("One");
  await press("Add 2 books");
  expect(lib.importFile.mock.calls.map((c) => c[0])).toEqual(["u2", "u3"]);
  expect(heading()).toBe("2 added");
});

it("can't add nothing, and Back returns to the choice", async () => {
  lib.chooseBookFolder.mockResolvedValue(FOLDER);
  await press("Choose a folder");
  await press("Select none");
  expect(button("Add 0 books")).toHaveProperty("disabled", true);
  await press("Back");
  expect(heading()).toBe("Add books");
});

it("shows the books inside at once when a folder has only those", async () => {
  lib.chooseBookFolder.mockResolvedValue({
    name: "Series",
    files: [FOLDER.files[2]],
  });
  await press("Choose a folder");
  expect(heading()).toBe("1 book found");
});

it("stays put when nothing is chosen, and says when a picker fails", async () => {
  lib.chooseBookFiles.mockResolvedValue(null);
  await press("Choose files");
  expect(heading()).toBe("Add books");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  lib.chooseBookFolder.mockRejectedValue(new Error("no"));
  await press("Choose a folder");
  expect(document.querySelector("[role=alert]")?.textContent).toContain(
    "didn't open",
  );
});

it("offers editing only for a PDF, and opens a book", async () => {
  lib.chooseBookFiles.mockResolvedValue(["u1", "u2"]);
  await press("Choose files");
  const [epub, pdf] = document.querySelectorAll("li");
  expect(epub.querySelectorAll("button")).toHaveLength(1);
  expect(pdf.querySelectorAll("button")).toHaveLength(2);
  await press("Open");
  expect(onOpenBook).toHaveBeenCalledWith("id-u1");
  expect(getImportSheet().open).toBe(false);
});
