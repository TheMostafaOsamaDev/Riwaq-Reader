// @vitest-environment happy-dom
//
// The Download chapters dialog: the whole novel is one press, long novels stay
// usable, and a novel that is not in the library yet is added on the way.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { setReduceMotionOverride } from "../styles/motion";
import { THEMES } from "../styles/tokens";
import { DownloadRangeDialog } from "./DownloadRangeDialog";

interface Vol {
  id: number;
  title: string;
  chapters: { id: number; title: string; url: string; downloadedAt?: number }[];
  chaptersLoaded?: boolean;
}
const chapters = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: from + i,
    title: `Chapter ${from + i}`,
    url: `/c/${from + i}`,
  }));
const volumes = (count: number, size: number): Vol[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    title: `Volume ${i + 1}`,
    chapters: chapters(i * size + 1, size),
    chaptersLoaded: true,
  }));

let snapshot: { title: string; volumes: Vol[] } | null = null;
let entry: { id: string } | null = null;
let lazy: ((id: number) => Promise<Vol["chapters"]>) | null = null;
const queued = vi.fn((_novel: unknown, _ids: Set<number>, _entry: string) => 0);
const added = vi.fn();

vi.mock("../sources/registry", () => ({
  getSource: () => ({
    hasLazyVolumes: !!lazy,
    getVolumeChapters: (_u: string, v: Vol) => lazy?.(v.id),
  }),
}));
vi.mock("../sources/sessionCache", () => ({
  loadNovel: async () => ({ title: "N", volumes: volumes(1, 30) }),
}));
vi.mock("../store/library", () => ({
  findSourceEntry: async () => entry,
  addNovelToLibrary: async (_s: string, _u: string, novel: typeof snapshot) => {
    added();
    snapshot = novel;
    return { id: "new" };
  },
}));
vi.mock("../store/sourceLibrary", () => ({
  readSnapshot: async () => snapshot && structuredClone(snapshot),
  snapshotToSourceNovel: (s: unknown) => s,
  setVolumeChapters: async (_e: string, id: number, c: Vol["chapters"]) => {
    const v = snapshot?.volumes.find((x) => x.id === id);
    if (v) v.chapters = c;
  },
}));
vi.mock("../store/downloadQueue", () => ({
  activeChapterSet: () => new Map(),
  enqueueLibraryAdd: () => {},
  enqueueChapters: (n: unknown, ids: Set<number>, e: string) =>
    queued(n, ids, e),
}));

let host: HTMLDivElement;
let root: Root;
const started = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  setReduceMotionOverride("on");
  snapshot = { title: "N", volumes: volumes(3, 10) };
  entry = { id: "e1" };
  lazy = null;
  queued.mockClear();
  added.mockClear();
  started.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setReduceMotionOverride("auto");
});

async function render(layout: "mobile" | "desktop" = "mobile") {
  await act(async () => {
    root.render(
      <I18nProvider locale="en">
        <DownloadRangeDialog
          theme={THEMES.sepia}
          layout={layout}
          open
          sourceId="src"
          novelUrl="/n"
          onCancel={() => {}}
          onStarted={started}
          onCompleted={() => {}}
        />
      </I18nProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const button = (text: string) => {
  const b = [...document.querySelectorAll("button")].find((x) =>
    x.textContent?.includes(text),
  );
  if (!b) throw new Error(`no button "${text}"`);
  return b;
};
const press = (text: string) => act(async () => button(text).click());
const type = (at: number, value: string) =>
  act(async () => {
    const el = document.querySelectorAll<HTMLInputElement>(
      'input[inputmode="numeric"]',
    )[at];
    el.focus();
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.blur();
  });
const sent = () => [...(queued.mock.calls[0]?.[1] ?? [])];

describe("Download chapters", () => {
  it("the whole novel is one press, from the pinned footer", async () => {
    await render();
    const footer = document.querySelector("[data-sheet-footer] button");
    expect(footer?.textContent).toBe("Download whole novel · 30");
    await press("Download whole novel");
    expect(sent()).toHaveLength(30);
    expect(queued.mock.calls[0][2]).toBe("e1");
    expect(started).toHaveBeenCalled();
  });

  it("a typed range, Arabic digits included, queues just that", async () => {
    await render("desktop");
    await press("A range");
    await type(0, "٥");
    await type(1, "8");
    await press("Download 4 chapters");
    expect(sent()).toEqual([5, 6, 7, 8]);
  });

  it("volumes add up as they are tapped, and come off one by one", async () => {
    await render();
    await press("By volume");
    expect(button("Choose at least one volume").disabled).toBe(true);
    await press("Volume 1");
    await press("Volume 2");
    await press("Volume 3");
    expect(document.body.textContent).toContain("Selected: 3 of 3");
    await press("Volume 2");
    await press("Download 20 chapters");
    expect(sent().slice(8, 12)).toEqual([9, 10, 21, 22]);
  });

  it("a long volume list is searched, and Select all takes what is left", async () => {
    snapshot = { title: "N", volumes: volumes(120, 40) };
    await render();
    expect(button("Download whole novel").textContent).toContain("4800");
    await press("By volume");
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search volumes"]',
    );
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(search, "Volume 11");
      search?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Select all");
    // Volumes 11 and 110 to 119.
    await press("Download 440 chapters");
    expect(sent()).toHaveLength(440);
  });

  it("volumes the source lists one by one are fetched, and a failure is said", async () => {
    snapshot = {
      title: "N",
      volumes: volumes(5, 10).map((v) => ({
        ...v,
        chapters: [],
        chaptersLoaded: false,
      })),
    };
    lazy = async (id) => {
      if (id === 4) throw new Error("no");
      return chapters((id - 1) * 10 + 1, 10);
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await render();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "couldn't be loaded: 1",
    );
    expect(button("Download whole novel").textContent).toContain("40");
    lazy = async (id) => chapters((id - 1) * 10 + 1, 10);
    await press("Try again");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(button("Download whole novel").textContent).toContain("50");
  });

  it("opens with the list in it, not on a loading view first", async () => {
    let seen = "";
    const watch = new MutationObserver(() => {
      seen += document.body.textContent;
    });
    watch.observe(document.body, { childList: true, subtree: true });
    await render("desktop");
    watch.disconnect();
    expect(seen).toContain("Download whole novel");
    expect(seen).not.toContain("Loading");
  });

  it("a list that takes long opens on the same choices, out of reach", async () => {
    let arrive = () => {};
    const gate = new Promise<void>((r) => {
      arrive = r;
    });
    snapshot = {
      title: "N",
      volumes: volumes(3, 10).map((v) => ({
        ...v,
        chapters: [],
        chaptersLoaded: false,
      })),
    };
    lazy = async (id) => {
      await gate;
      return chapters((id - 1) * 10 + 1, 10);
    };
    const rows = () => document.querySelectorAll('[role="radio"]').length;
    await render("desktop");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    const waiting = rows();
    expect(
      document.querySelector('[role="radio"]')?.closest("[inert]"),
    ).not.toBeNull();
    expect(document.body.textContent).toContain("0 / 3");
    await act(async () => {
      arrive();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(rows()).toBe(waiting);
    expect(button("Download whole novel").textContent).toContain("30");
  });

  it("a novel not in the library is added as its download starts", async () => {
    entry = null;
    snapshot = null;
    await render();
    expect(document.body.textContent).toContain("adds this novel");
    await press("Download whole novel");
    expect(added).toHaveBeenCalledTimes(1);
    expect(queued.mock.calls[0][2]).toBe("new");
    expect(sent()).toHaveLength(30);
  });

  it("with everything downloaded there is nothing to press", async () => {
    for (const v of snapshot?.volumes ?? [])
      for (const c of v.chapters) c.downloadedAt = 1;
    await render();
    expect(button("Nothing left to download").disabled).toBe(true);
  });
});
