import { describe, expect, it } from "vitest";
import type { Highlight } from "../store/library";
import { recolorHighlight } from "./recolorHighlight";

const hl = (id: string, groupId?: string): Highlight => ({
  id,
  chapter: 0,
  paragraphIndex: 0,
  charStart: 0,
  charEnd: 4,
  text: "text",
  color: "yellow",
  note: `note ${id}`,
  ts: 1,
  groupId,
});

describe("recolorHighlight", () => {
  it("changes only the highlight it is given, and keeps its note", () => {
    const out = recolorHighlight([hl("a"), hl("b")], "a", "blue");
    expect(out.map((h) => h.color)).toEqual(["blue", "yellow"]);
    expect(out[0].note).toBe("note a");
  });

  it("changes every paragraph of one selection", () => {
    const out = recolorHighlight(
      [hl("a", "g"), hl("b", "g"), hl("c", "other"), hl("d")],
      "b",
      "pink",
    );
    expect(out.map((h) => h.color)).toEqual([
      "pink",
      "pink",
      "yellow",
      "yellow",
    ]);
  });

  it("leaves the list alone for a highlight that is gone", () => {
    const list = [hl("a"), hl("b")];
    expect(recolorHighlight(list, "zzz", "red")).toEqual(list);
  });
});
