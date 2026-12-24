import { describe, expect, it } from "vitest";
import { type ClockInput, IDLE_MS, ReadingClock } from "./readingClock";

const book = { id: "b", title: "B", author: "A" };
const state = (over: Partial<ClockInput> = {}): ClockInput => ({
  target: book,
  visible: true,
  listening: null,
  lastInput: 0,
  ...over,
});
/** Ticks every 5 seconds from 0 to `end`, in the state `at(t)`. */
function run(end: number, at: (t: number) => ClockInput) {
  const clock = new ReadingClock();
  const sum = { read: 0, listen: 0 };
  for (let t = 0; t <= end; t += 5_000) {
    const c = clock.tick(t, at(t));
    if (c) sum[c.kind] += c.seconds;
  }
  return sum;
}

describe("the reading clock", () => {
  it("counts an open, visible book", () => {
    expect(run(60_000, () => state())).toEqual({ read: 60, listen: 0 });
  });

  it("counts nothing with no book, or with the app hidden", () => {
    expect(run(60_000, () => state({ target: null })).read).toBe(0);
    expect(run(60_000, () => state({ visible: false })).read).toBe(0);
  });

  it("stops after five minutes without a sign of the reader", () => {
    expect(run(60 * 60_000, () => state()).read).toBe(IDLE_MS / 1000);
    expect(run(60 * 60_000, (t) => state({ lastInput: t })).read).toBe(3600);
  });

  it("counts a change from the moment it happened", () => {
    const clock = new ReadingClock();
    clock.tick(0, state());
    expect(clock.tick(2_000, state({ target: null }))?.seconds).toBe(2);
    expect(clock.tick(9_000, state({ target: null }))).toBeNull();
  });

  it("does not count the time the device slept", () => {
    const clock = new ReadingClock();
    clock.tick(0, state({ lastInput: 0 }));
    expect(clock.tick(4 * 60_000, state())).toBeNull();
  });

  it("counts listening once, hidden or idle, under the open book", () => {
    const listening = { id: "aloud", title: "B" };
    const target = { ...book, aloudId: "aloud" };
    const hidden = () =>
      state({ listening, target, visible: false, lastInput: 0 });
    expect(run(20 * 60_000, hidden)).toEqual({ read: 0, listen: 1200 });
    const clock = new ReadingClock();
    clock.tick(0, hidden());
    expect(clock.tick(60_000, hidden())?.target.id).toBe("b");
  });

  it("counts listening to another book under that book", () => {
    const clock = new ReadingClock();
    const listening = { id: "other", title: "Other" };
    clock.tick(0, state({ listening }));
    expect(clock.tick(5_000, state())?.target).toMatchObject(listening);
  });
});
