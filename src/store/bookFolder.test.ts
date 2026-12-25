// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FOLDER_UNREADABLE,
  hasFolderBridge,
  pickFolderNatively,
} from "./bookFolder";

const w = window as { RiwaqFolder?: { pick(): void } };
const answer = (detail: unknown) =>
  window.dispatchEvent(new CustomEvent("riwaq-folder", { detail }));

afterEach(() => {
  w.RiwaqFolder = undefined;
});

describe("choosing a folder on Android", () => {
  it("is offered only where the app provides it", () => {
    expect(hasFolderBridge()).toBe(false);
    w.RiwaqFolder = { pick: vi.fn() };
    expect(hasFolderBridge()).toBe(true);
  });

  it("orders books by number, the folder's own before those inside it", async () => {
    w.RiwaqFolder = { pick: vi.fn() };
    const picked = pickFolderNatively();
    answer({
      name: "Novels",
      files: [
        { uri: "u10", name: "Vol 10.epub", sub: false },
        { uri: "in", name: "A.pdf", sub: true },
        { uri: "u2", name: "Vol 2.epub", sub: false },
      ],
    });
    const folder = await picked;
    expect(folder?.name).toBe("Novels");
    expect(folder?.files.map((f) => f.path)).toEqual(["u2", "u10", "in"]);
  });

  it("tells cancelling from a folder that can't be read", async () => {
    w.RiwaqFolder = { pick: vi.fn() };
    const cancelled = pickFolderNatively();
    answer(null);
    await expect(cancelled).resolves.toBeNull();
    const broken = pickFolderNatively();
    answer({ error: true });
    await expect(broken).rejects.toThrow(FOLDER_UNREADABLE);
  });

  it("drops a question Android never answered when asked again", async () => {
    w.RiwaqFolder = { pick: vi.fn() };
    const lost = pickFolderNatively();
    const next = pickFolderNatively();
    await expect(lost).resolves.toBeNull();
    answer({ name: "B", files: [] });
    await expect(next).resolves.toEqual({ name: "B", files: [] });
  });
});
