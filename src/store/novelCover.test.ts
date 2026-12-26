import { beforeEach, expect, it, vi } from "vitest";

const enqueueLibraryAdd = vi.fn();
vi.mock("./downloadQueue", () => ({
  enqueueLibraryAdd: (d: unknown) => enqueueLibraryAdd(d),
}));

import type { SourceNovel } from "../sources/types";
import type { BookIndexEntry } from "./library";
import { fetchMissingCover } from "./novelCover";

const entry = {
  id: "e1",
  title: "N",
  sourceId: "s",
  novelUrl: "https://x/n",
} as BookIndexEntry;
const novel = { title: "N", coverUrl: "https://x/c.jpg" } as SourceNovel;

beforeEach(() => enqueueLibraryAdd.mockClear());

it("fetches the cover of a saved novel that has none", () => {
  fetchMissingCover(entry, novel);
  expect(enqueueLibraryAdd).toHaveBeenCalledWith({
    libraryEntryId: "e1",
    novelTitle: "N",
    sourceId: "s",
    novelUrl: "https://x/n",
    coverUrl: "https://x/c.jpg",
  });
});

it("leaves a cover that is there, chosen by the reader or not", () => {
  fetchMissingCover({ ...entry, coverFile: "cover.png" }, novel);
  expect(enqueueLibraryAdd).not.toHaveBeenCalled();
});

it("does nothing without a cover to fetch or a novel to give it to", () => {
  fetchMissingCover(entry, { ...novel, coverUrl: undefined });
  fetchMissingCover(null, novel);
  expect(enqueueLibraryAdd).not.toHaveBeenCalled();
});
