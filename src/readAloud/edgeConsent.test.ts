import { beforeEach, describe, expect, it } from "vitest";
import {
  answerEdgeConsent,
  edgeConsent,
  hasEdgeConsent,
  requestEdgeConsent,
  revokeEdgeConsent,
} from "./edgeConsent";

// Node has no localStorage: a small one, cleared before each test.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});

beforeEach(() => {
  mem.clear();
  edgeConsent.set({ asking: false, given: false });
});

describe("Edge consent", () => {
  it("asks, and remembers a yes", async () => {
    const answer = requestEdgeConsent();
    expect(edgeConsent.state.asking).toBe(true);
    answerEdgeConsent(true);
    expect(await answer).toBe(true);
    expect(edgeConsent.state).toEqual({ asking: false, given: true });
    expect(hasEdgeConsent()).toBe(true);
    // Asked once: the next request doesn't open the dialog.
    expect(await requestEdgeConsent()).toBe(true);
    expect(edgeConsent.state.asking).toBe(false);
  });

  it("doesn't remember a no", async () => {
    const answer = requestEdgeConsent();
    answerEdgeConsent(false);
    expect(await answer).toBe(false);
    expect(hasEdgeConsent()).toBe(false);
    void requestEdgeConsent();
    expect(edgeConsent.state.asking).toBe(true);
    answerEdgeConsent(false);
  });

  it("answers every request made while the dialog is up", async () => {
    const a = requestEdgeConsent();
    const b = requestEdgeConsent();
    answerEdgeConsent(true);
    expect(await Promise.all([a, b])).toEqual([true, true]);
  });

  it("can be withdrawn", async () => {
    const answer = requestEdgeConsent();
    answerEdgeConsent(true);
    await answer;
    revokeEdgeConsent();
    expect(hasEdgeConsent()).toBe(false);
    expect(edgeConsent.state.given).toBe(false);
    void requestEdgeConsent();
    expect(edgeConsent.state.asking).toBe(true);
    answerEdgeConsent(false);
  });
});
