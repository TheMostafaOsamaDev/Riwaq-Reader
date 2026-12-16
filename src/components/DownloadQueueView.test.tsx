// @vitest-environment happy-dom
//
// The Downloads page's handling of FAILED jobs: errored downloads get their
// own retryable section (individually + in bulk) instead of sitting inert
// among the done/cancelled rows, on both the desktop (dialog) and mobile
// (tab) layouts. The queue could already retry an errored job; these cover
// that the page now exposes it.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { THEMES } from "../styles/tokens";

// Controllable queue: the view snapshots getState().jobs on mount, so set
// `q.jobs` before rendering. retry / retryAll are spies. Hoisted so the
// vi.mock factory (itself hoisted to the top of the file) can close over
// them without a "cannot access before initialization".
const q = vi.hoisted(() => ({
  jobs: [] as unknown[],
  retry: vi.fn(),
  retryAll: vi.fn(),
  cancel: vi.fn(),
  clearTerminals: vi.fn(),
}));

vi.mock("../store/downloadQueue", () => ({
  getState: () => ({ jobs: q.jobs }),
  subscribe: () => () => {},
  retry: q.retry,
  retryAll: q.retryAll,
  cancel: q.cancel,
  clearTerminals: q.clearTerminals,
  activeLibraryAddJobs: () => [],
}));

import { DownloadQueueView } from "./DownloadQueueView";

function errorJob(id: string, chapterId: number) {
  return {
    id,
    kind: "chapter",
    libraryEntryId: "e1",
    novelTitle: "Novel",
    chapterId,
    chapterTitle: `Chapter ${chapterId}`,
    status: "error",
    error: "HTTP 500 for https://x",
    progress: 0,
    enqueuedAt: 1,
    updatedAt: id === "j1" ? 2 : 1,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  q.jobs = [];
  q.retry.mockClear();
  q.retryAll.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function render(layout: "desktop" | "mobile") {
  await act(async () => {
    root.render(
      <I18nProvider locale="en">
        <DownloadQueueView
          theme={THEMES.sepia}
          layout={layout}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
  });
}

const buttonsByText = (text: string) =>
  [...document.querySelectorAll("button")].filter((b) =>
    (b.textContent ?? "").includes(text),
  );

describe("DownloadQueueView — failed jobs", () => {
  for (const layout of ["desktop", "mobile"] as const) {
    it(`shows a Failed section with a per-row Retry on ${layout}`, async () => {
      q.jobs = [errorJob("j1", 7)];
      await render(layout);

      // The Failed section heading renders.
      const headings = [...document.querySelectorAll("h3")].map(
        (h) => h.textContent,
      );
      expect(headings).toContain("Failed");

      // A per-row Retry button is present and targets the job.
      const retryButtons = buttonsByText("Retry");
      expect(retryButtons.length).toBeGreaterThan(0);
      act(() => retryButtons[0].click());
      expect(q.retry).toHaveBeenCalledWith("j1");
    });
  }

  it("offers a bulk 'Retry all' for failed, scoped to errors", async () => {
    q.jobs = [errorJob("j1", 7), errorJob("j2", 8)];
    await render("mobile");

    const retryAllBtn = buttonsByText("Retry all");
    expect(retryAllBtn).toHaveLength(1);
    act(() => retryAllBtn[0].click());
    // Scoped so this button doesn't also re-arm interrupted jobs.
    expect(q.retryAll).toHaveBeenCalledWith("error");
  });

  it("does not render a Failed section when nothing has failed", async () => {
    q.jobs = [{ ...errorJob("j1", 7), status: "done" }];
    await render("mobile");
    const headings = [...document.querySelectorAll("h3")].map(
      (h) => h.textContent,
    );
    expect(headings).not.toContain("Failed");
  });
});
