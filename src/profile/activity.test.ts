import { describe, expect, it } from "vitest";
import {
  type ActivityLog,
  addDays,
  addTime,
  allDays,
  dayDate,
  dayKey,
  dayStat,
  emptyLog,
  foldLooseNovels,
  looseNovelId,
  mergeLogs,
  parseLog,
  secondsLeft,
  streaks,
  timeByBook,
} from "./activity";

const add = (
  log: ActivityLog,
  day: string,
  id: string,
  minutes: number,
  kind: "read" | "listen" = "read",
) => addTime(log, { day, id, kind, seconds: minutes * 60, title: id });
const mins = (...m: number[]) => m.map((n) => ({ total: n * 60 }));

describe("the reading log", () => {
  it("adds up reading and listening per day and book", () => {
    let log = add(emptyLog(), "2026-12-24", "a", 10);
    log = add(log, "2026-12-24", "a", 5, "listen");
    log = add(log, "2026-12-24", "b", 1);
    const d = dayStat(log, dayDate("2026-12-24"));
    expect([d.total, d.listen]).toEqual([16 * 60, 5 * 60]);
    expect(dayStat(log, dayDate("2026-12-24"), "b").total).toBe(60);
  });

  it("ignores an empty stretch and keeps the first progress it saw", () => {
    const e = { day: "2026-12-24", id: "a", kind: "read" as const };
    const log = emptyLog();
    expect(addTime(log, { ...e, seconds: 0 })).toBe(log);
    const one = addTime(log, { ...e, seconds: 5, title: "A", progress: 0.4 });
    const two = addTime(one, { ...e, seconds: 5, progress: 0.9 });
    expect(two.books.a).toEqual({ title: "A", author: "", from: 0.4 });
  });

  it("names days in local time and steps over a clock change", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    // Not midnight every time: Egypt's clocks change at 00:00, so that day
    // starts at 01:00. What matters is that no day repeats or goes missing.
    const seen = new Set<string>();
    let d = new Date(2026, 0, 1);
    for (let i = 0; i < 365; i++, d = addDays(d, 1)) seen.add(dayKey(d));
    expect(seen.size).toBe(365);
    expect(dayKey(d)).toBe("2027-01-01");
  });

  it("fills the gaps between recorded days", () => {
    let log = add(emptyLog(), "2026-12-20", "a", 10);
    log = add(log, "2026-12-22", "a", 10);
    const days = allDays(log, dayDate("2026-12-24"));
    expect(days.map((d) => d.total / 60)).toEqual([10, 0, 10, 0, 0]);
  });

  it("adds time recorded before the file was read to what was in it", () => {
    const disk = add(emptyLog(), "2026-12-24", "a", 10);
    const memory = add(emptyLog(), "2026-12-24", "a", 2);
    expect(mergeLogs(disk, memory).days["2026-12-24"].a).toEqual([720, 0]);
  });

  it("drops malformed entries and refuses what is not a log", () => {
    expect(parseLog("nope")).toBeNull();
    expect(parseLog({})).toBeNull();
    const log = parseLog({
      days: {
        "2026-12-24": { a: [60, 0], b: "x", c: [-5, null] },
        bad: { a: [1, 1] },
      },
      books: { a: { title: 3 } },
      finished: { a: 5, b: "x" },
    });
    expect(log?.days).toEqual({ "2026-12-24": { a: [60, 0] } });
    expect(log?.finished).toEqual({ a: 5 });
    expect(log?.books.a.title).toBe("");
  });

  it("round-trips through JSON", () => {
    const log = add(emptyLog(), "2026-12-24", "a", 10);
    expect(parseLog(JSON.parse(JSON.stringify(log)))).toEqual(log);
  });
});

describe("streaks", () => {
  it("counts days of five minutes or more", () => {
    expect(streaks(mins(5, 30, 4.9, 6, 7), false)).toEqual({
      current: 2,
      longest: 2,
    });
    expect(streaks([], false)).toEqual({ current: 0, longest: 0 });
  });

  it("is not broken by a today that is not over", () => {
    expect(streaks(mins(10, 10, 0), false).current).toBe(2);
    expect(streaks(mins(10, 10, 0, 0), false).current).toBe(0);
  });

  it("lets one missed day in seven through with rest days", () => {
    expect(streaks(mins(9, 9, 0, 9, 9), true).current).toBe(4);
    expect(streaks(mins(9, 9, 0, 9, 0, 9, 9), true).current).toBe(2);
    expect(streaks(mins(9, 0, 9, 9, 9, 9, 9, 9, 0, 9), true).current).toBe(8);
  });
});

describe("time per book", () => {
  it("lists the most read first, with its days", () => {
    let log = add(emptyLog(), "2026-12-20", "a", 10);
    log = add(log, "2026-12-22", "b", 30);
    log = add(log, "2026-12-23", "a", 5);
    const [b, a] = timeByBook(log);
    expect([b.id, a.id]).toEqual(["b", "a"]);
    expect([a.total, a.days]).toEqual([900, 2]);
    expect([dayKey(a.first), dayKey(a.last)]).toEqual([
      "2026-12-20",
      "2026-12-23",
    ]);
  });

  it("counts a novel read before it was added under its library entry", () => {
    const url = "https://x.test/n";
    let log = add(emptyLog(), "2026-12-20", looseNovelId(url), 10);
    log = add(log, "2026-12-20", "lib", 5);
    const folded = foldLooseNovels(log, [{ id: "lib", novelUrl: url }]);
    expect(timeByBook(folded).map((b) => [b.id, b.total])).toEqual([
      ["lib", 900],
    ]);
    expect(foldLooseNovels(log, [{ id: "z" }])).toBe(log);
  });

  it("estimates time left from tracked progress only", () => {
    // 10% to 60% in an hour: the other 40% is 48 minutes.
    expect(secondsLeft({ total: 3600, from: 0.1 }, 0.6)).toBeCloseTo(2880);
    // Half read before tracking began, and barely moved since.
    expect(secondsLeft({ total: 3600, from: 0.5 }, 0.52)).toBeNull();
    expect(secondsLeft({ total: 3600 }, 0.5)).toBeNull();
    expect(secondsLeft({ total: 60, from: 0 }, 0.5)).toBeNull();
    expect(secondsLeft({ total: 3600, from: 0 }, 1)).toBeNull();
  });
});
