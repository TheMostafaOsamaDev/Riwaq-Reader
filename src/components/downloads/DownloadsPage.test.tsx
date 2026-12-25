// @vitest-environment happy-dom
//
// The Downloads page against a stand-in queue: what it lists, what it leaves
// out, and which jobs each button acts on.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { THEMES } from "../../styles/tokens";

const q = vi.hoisted(() => ({
  jobs: [] as unknown[],
  listener: null as (() => void) | null,
  cancelling: new Set<string>(),
  retry: vi.fn(),
  retryMany: vi.fn(),
  cancel: vi.fn(),
  cancelMany: vi.fn(),
  clearJobs: vi.fn(),
}));

vi.mock("../../store/downloadQueue", () => ({
  getState: () => ({ jobs: q.jobs }),
  subscribe: (fn: () => void) => {
    q.listener = fn;
    return () => {
      q.listener = null;
    };
  },
  isActive: (j: { status: string }) =>
    j.status === "queued" || j.status === "running",
  isUserJob: (j: { kind: string }) => j.kind !== "library-add",
  isCancelling: (id: string) => q.cancelling.has(id),
  retry: q.retry,
  retryMany: q.retryMany,
  cancel: q.cancel,
  cancelMany: q.cancelMany,
  clearJobs: q.clearJobs,
}));

import { DownloadsPage } from "./DownloadsPage";

function chapter(id: string, status: string, over: object = {}) {
  return {
    id,
    kind: "chapter",
    libraryEntryId: "e1",
    novelTitle: "Novel",
    chapterId: 1,
    chapterTitle: `Chapter ${id}`,
    status,
    error: status === "error" ? "HTTP 500 for https://x" : undefined,
    progress: 0,
    enqueuedAt: 1,
    updatedAt: 1,
    ...over,
  };
}

let host: HTMLDivElement;
let root: Root;
const onOpen = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  q.jobs = [];
  q.cancelling.clear();
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(layout: "desktop" | "mobile" = "desktop") {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <DownloadsPage
          theme={THEMES.sepia}
          layout={layout}
          books={[{ id: "e1", title: "Novel" } as never]}
          covers={{}}
          onOpen={onOpen}
        />
      </I18nProvider>,
    );
  });
}

const buttons = () => [...host.querySelectorAll("button")];
/** A button by its accessible name, or by how its text begins. */
function button(name: string): HTMLButtonElement | undefined {
  return buttons().find(
    (b) =>
      b.getAttribute("aria-label") === name ||
      (b.textContent ?? "").trim().startsWith(name),
  );
}
const click = (name: string) =>
  act(() => {
    const b = button(name);
    if (!b) throw new Error(`no button "${name}"`);
    b.click();
  });
function search(text: string) {
  const input = host.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("DownloadsPage", () => {
  it("is a page on desktop, not a dialog", () => {
    render();
    expect(host.querySelector("[role=dialog]")).toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("Downloads");
  });

  it("says nothing about covers", () => {
    q.jobs = [
      chapter("c", "running", { kind: "library-add", novelTitle: "Added" }),
    ];
    render();
    expect(host.textContent).toContain("No downloads yet");
    expect(host.textContent).not.toMatch(/cover|Added/i);
  });

  it("shows one card per novel, and its chapters once opened", () => {
    q.jobs = [chapter("1", "done"), chapter("2", "error")];
    render();
    expect(host.textContent).toContain("1 chapter downloaded · 1 failed");
    expect(host.querySelectorAll("li")).toHaveLength(0);
    click("Novel");
    expect(host.querySelectorAll("li")).toHaveLength(2);
    click("Open novel");
    expect(onOpen).toHaveBeenCalledWith("e1");
  });

  it("retries, cancels and clears what is on screen", () => {
    q.jobs = [
      chapter("1", "done"),
      chapter("2", "error"),
      chapter("3", "interrupted"),
      chapter("4", "queued"),
      chapter("5", "cancelled"),
    ];
    render();
    click("Retry all");
    expect(q.retryMany).toHaveBeenCalledWith(["2", "3"]);
    click("Cancel all");
    expect(q.cancelMany).toHaveBeenCalledWith(["4"]);
    click("Clear finished");
    expect(q.clearJobs).toHaveBeenCalledWith(["1", "5"]);
    click("Failed");
    expect(button("Cancel all")).toBeUndefined();
    click("Clear failed");
    expect(q.clearJobs).toHaveBeenLastCalledWith(["2", "3"]);
  });

  it("narrows the bulk buttons to the search", () => {
    q.jobs = [
      chapter("1", "error"),
      chapter("2", "error", { libraryEntryId: "e2", novelTitle: "Other" }),
    ];
    render("mobile");
    search("other");
    // Found chapters show without opening the card.
    expect(host.querySelectorAll("li")).toHaveLength(1);
    click("Retry all");
    expect(q.retryMany).toHaveBeenCalledWith(["2"]);
    search("zzz");
    expect(host.textContent).toContain("Nothing here matches “zzz”.");
  });

  it("acts on a single chapter", () => {
    q.jobs = [chapter("1", "queued"), chapter("2", "error")];
    render();
    click("Novel");
    click("Cancel Chapter 1");
    expect(q.cancel).toHaveBeenCalledWith("1");
    click("Retry Chapter 2");
    expect(q.retry).toHaveBeenCalledWith("2");
    click("Clear Chapter 2 from the list");
    expect(q.clearJobs).toHaveBeenCalledWith(["2"]);
  });

  it("says a running chapter is being cancelled, and offers it no more", () => {
    q.jobs = [chapter("1", "running")];
    q.cancelling.add("1");
    render();
    expect(host.textContent).toContain("Cancelling…");
    expect(button("Cancel all")).toBeUndefined();
  });

  it("opens a long novel a stretch at a time", () => {
    q.jobs = Array.from({ length: 150 }, (_, i) => chapter(`${i}`, "queued"));
    render();
    click("Novel");
    expect(host.querySelectorAll("li")).toHaveLength(60);
    click("Show 90 more");
    expect(host.querySelectorAll("li")).toHaveLength(120);
  });

  it("follows the queue, a few times a second at most", () => {
    vi.useFakeTimers();
    try {
      const job = chapter("1", "running");
      q.jobs = [job];
      render();
      const tick = (p: number) =>
        act(() => {
          job.progress = p;
          q.listener?.();
        });
      tick(0.1);
      expect(host.textContent).toContain("10%");
      tick(0.2);
      tick(0.3);
      expect(host.textContent).toContain("10%");
      act(() => vi.advanceTimersByTime(200));
      expect(host.textContent).toContain("30%");
    } finally {
      vi.useRealTimers();
    }
  });
});
