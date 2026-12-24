// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(() => Promise.resolve()),
  convertFileSrc: (p: string) => p,
}));

vi.mock("../store/library", () => ({
  coverPathFor: () => Promise.resolve("/books/b/cover-thumb.jpg"),
}));

const { readAloud } = await import("./controller");
const { startMediaControls } = await import("./mediaControls");

const tr = ((k: string) => k) as never;
const update = vi.fn();
const stop = vi.fn();
Object.assign(window, { RiwaqMedia: { update, stop } });

let end: (() => void) | null = null;
afterEach(() => {
  end?.();
  end = null;
  update.mockReset();
  stop.mockReset();
  readAloud.set({ active: false, playing: false });
});

describe("media controls", () => {
  it("shows what is read, once per change, and goes away on stop", () => {
    end = startMediaControls(() => tr);
    readAloud.set({
      active: true,
      playing: true,
      chapterTitle: "Chapter 1",
      bookTitle: "Book",
      voiceName: "Hala · MOSS",
      system: false,
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(JSON.parse(update.mock.calls[0][0])).toMatchObject({
      title: "Chapter 1",
      artist: "Hala · MOSS",
      album: "Book",
      playing: true,
    });
    readAloud.set({ progress: 0.5 }); // not shown: no update
    expect(update).toHaveBeenCalledTimes(1);
    readAloud.set({ playing: false });
    expect(update).toHaveBeenCalledTimes(2);
    readAloud.set({ active: false });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("passes the notification's buttons to the player", () => {
    end = startMediaControls(() => tr);
    readAloud.set({ active: true, playing: true });
    window.dispatchEvent(new CustomEvent("riwaq-media", { detail: "pause" }));
    expect(readAloud.state.playing).toBe(false);
  });
});
