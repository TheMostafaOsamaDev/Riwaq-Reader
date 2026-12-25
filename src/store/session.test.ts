// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NavSnapshot } from "./navigation";

const shelf: NavSnapshot = {
  base: { screen: "library", view: { kind: "shelf" } },
  overlay: null,
};
const book: NavSnapshot = {
  base: { screen: "reader", bookId: "b1" },
  overlay: null,
};

/** A fresh start of the app, with or without Android bringing it back. */
async function start(restored: boolean) {
  vi.resetModules();
  window.history.replaceState(null, "");
  const keepPicture = vi.fn();
  window.RiwaqLaunch = { restored: () => restored, keepPicture };
  const nav = await import("./navigation");
  const session = await import("./session");
  return { nav, session, keepPicture };
}

function leave() {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  vi.restoreAllMocks();
}

afterEach(() => {
  window.RiwaqLaunch = undefined;
  localStorage.clear();
});

describe("coming back after Android ended the app", () => {
  it("reopens the book, with the library behind it", async () => {
    const first = await start(false);
    first.nav.navigate(book);
    leave();
    expect(first.keepPicture).toHaveBeenLastCalledWith(true);

    const again = await start(true);
    expect(again.nav.getState().snapshot).toEqual(book);
    expect(again.session.wasRestored()).toBe(true);
    again.nav.back();
    await vi.waitFor(() =>
      expect(again.nav.getState().snapshot).toEqual(shelf),
    );
  });

  it("opens on the library when the reader starts it themselves", async () => {
    const first = await start(false);
    first.nav.navigate(book);
    leave();
    const again = await start(false);
    expect(again.nav.getState().snapshot).toEqual(shelf);
  });

  it("ignores a session it can't read", async () => {
    localStorage.setItem("riwaq:session:v1", '[{"nope":1}]');
    const { nav } = await start(true);
    expect(nav.getState().snapshot).toEqual(shelf);
  });

  it("drops overlays, and takes a library novel's chapter from the library", async () => {
    const { session } = await start(false);
    const novel: NavSnapshot["base"] = {
      screen: "library",
      view: {
        kind: "novel",
        sourceId: "s",
        novelUrl: "u",
        libraryEntryId: "e",
      },
    };
    expect(
      session.reopenable([
        shelf,
        { ...shelf, overlay: { kind: "search" } },
        undefined,
        {
          base: novel,
          overlay: {
            kind: "stream",
            sourceId: "s",
            novelUrl: "u",
            chapterId: 3,
          },
        },
      ]),
    ).toEqual([
      shelf,
      {
        base: novel,
        overlay: {
          kind: "stream",
          sourceId: "s",
          novelUrl: "u",
          chapterId: undefined,
        },
      },
    ]);
  });
});
