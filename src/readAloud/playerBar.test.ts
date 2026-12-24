import { describe, expect, it } from "vitest";
import { nextRate, nextSleep } from "./Player";

describe("player bar chips", () => {
  it("steps the speed through RATES and wraps round", () => {
    expect(nextRate(1)).toBe(1.2);
    expect(nextRate(2)).toBe(0.8);
    // A saved rate that is no longer offered starts again from the top.
    expect(nextRate(1.1)).toBe(0.8);
  });

  it("cycles the sleep timer off → 15 → 30 → 60 → chapter end → off", () => {
    const at = (minutes: number) =>
      ({ kind: "minutes", minutes, endsAt: 0 }) as const;
    expect(nextSleep(null)).toEqual({ kind: "minutes", minutes: 15 });
    expect(nextSleep(at(15))).toEqual({ kind: "minutes", minutes: 30 });
    expect(nextSleep(at(30))).toEqual({ kind: "minutes", minutes: 60 });
    expect(nextSleep(at(60))).toEqual({ kind: "chapter" });
    expect(nextSleep({ kind: "chapter" })).toBeNull();
  });
});
