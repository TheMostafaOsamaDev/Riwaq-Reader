import { describe, expect, it } from "vitest";
import type { DownloadJob } from "../../store/downloadQueue";
import { buildDownloads, foldText } from "./groups";

let seq = 0;
function job(over: Record<string, unknown>): DownloadJob {
  seq++;
  return {
    id: `j${seq}`,
    kind: "chapter",
    libraryEntryId: "a",
    novelTitle: "Alpha",
    chapterId: seq,
    chapterTitle: `Chapter ${seq}`,
    status: "queued",
    progress: 0,
    enqueuedAt: seq,
    updatedAt: seq,
    ...over,
  } as unknown as DownloadJob;
}

describe("buildDownloads", () => {
  it("gathers chapters by novel and gives each offline book its own card", () => {
    const { groups } = buildDownloads(
      [
        job({}),
        job({}),
        job({ libraryEntryId: "b", novelTitle: "Beta" }),
        job({ kind: "conversion", mode: "single", producedEntryIds: [] }),
      ],
      "",
      "all",
    );
    expect(groups.map((g) => [g.kind, g.title, g.rows.length])).toEqual([
      ["chapter", "Alpha", 2],
      ["chapter", "Beta", 1],
      ["conversion", "Alpha", 1],
    ]);
  });

  it("never lists a cover fetch, not even a failed one", () => {
    const r = buildDownloads(
      [job({ kind: "library-add", status: "error" })],
      "",
      "all",
    );
    expect(r).toEqual({
      groups: [],
      counts: { all: 0, active: 0, failed: 0, finished: 0 },
    });
  });

  it("puts working novels first, then those that need a hand", () => {
    const { groups } = buildDownloads(
      [
        job({ libraryEntryId: "done", status: "done" }),
        job({ libraryEntryId: "stopped", status: "interrupted" }),
        job({ libraryEntryId: "working", status: "running" }),
      ],
      "",
      "all",
    );
    expect(groups.map((g) => g.entryId)).toEqual([
      "working",
      "stopped",
      "done",
    ]);
  });

  it("filters rows but still sums up the whole novel", () => {
    const r = buildDownloads(
      [
        job({ status: "done" }),
        job({ status: "error" }),
        job({ status: "interrupted" }),
        job({ status: "running", progress: 0.5 }),
        job({ status: "cancelled" }),
      ],
      "",
      "failed",
    );
    expect(r.counts).toEqual({ all: 5, active: 1, failed: 2, finished: 2 });
    expect(r.groups[0].rows.map((j) => j.status)).toEqual([
      "error",
      "interrupted",
    ]);
    expect(r.groups[0].done).toBe(1);
    // Cancelled chapters aren't owed: 1.5 of 4.
    expect(r.groups[0].progress).toBeCloseTo(0.375);
  });

  it("searches novel and chapter titles", () => {
    const jobs = [
      job({ chapterTitle: "The Storm" }),
      job({ chapterTitle: "Calm" }),
      job({ libraryEntryId: "b", novelTitle: "Storm Riders" }),
    ];
    const { groups } = buildDownloads(jobs, " storm ", "all");
    expect(groups.map((g) => [g.title, g.rows.length])).toEqual([
      ["Alpha", 1],
      ["Storm Riders", 1],
    ]);
  });

  it("finds Arabic however it was typed", () => {
    expect(foldText("القِصّة الأولى ٧")).toBe(foldText("القصه الاولي 7"));
  });
});
