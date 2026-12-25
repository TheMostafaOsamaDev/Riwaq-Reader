// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { dismiss, getState, reportAdded } from "../../store/importProgress";
import {
  createImportReporter,
  finishImportRun,
} from "../../store/importReporter";
import { ImportButton } from "./ImportButton";

let host: HTMLDivElement;
let root: Root;
const books = vi.fn();
const folder = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  dismiss();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <ImportButton
          importing={false}
          onImport={books}
          onImportFolder={folder}
        />
      </I18nProvider>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const main = () => host.querySelector<HTMLElement>(".sb-import-main");

it("is two parts, a book and a folder, each opening at once", () => {
  act(() =>
    host.querySelector<HTMLElement>("[aria-label='Folder of books']")?.click(),
  );
  expect(folder).toHaveBeenCalledOnce();
  expect(books).not.toHaveBeenCalled();
  expect(main()?.getAttribute("aria-label")).toBe("Import book");
  act(() => main()?.click());
  expect(books).toHaveBeenCalledOnce();
});

it("is the import's progress, and opens its details", () => {
  act(() => createImportReporter("Importing…").file(1, 5, "b.epub"));
  expect(main()?.textContent).toBe("Importing 2 of 520%");
  expect(getState().minimized).toBe(true);
  act(() => main()?.click());
  expect(getState().minimized).toBe(false);
  expect(books).not.toHaveBeenCalled();
});

it("says what was added only once it was, then is itself again", () => {
  act(() => {
    createImportReporter("Importing…").file(0, 1, "a.pdf");
    finishImportRun(null);
  });
  // The reader has yet to confirm the title.
  expect(main()?.textContent).toBe("Book");
  act(() => reportAdded(5));
  expect(main()?.textContent).toBe("5 books added");
  act(() => vi.advanceTimersByTime(3000));
  expect(main()?.textContent).toBe("Book");
});
