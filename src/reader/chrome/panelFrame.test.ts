import { describe, expect, it } from "vitest";
import { DOCK_WIDTH } from "./dockContents";
import { barGlide, sidePanelFrame } from "./panelFrame";

describe("sidePanelFrame", () => {
  it("has the bars give up the panel's width on the panel's side", () => {
    for (const panel of ["settings", "progress"])
      expect(sidePanelFrame(panel, true)).toEqual({
        side: "right",
        docked: false,
        width: DOCK_WIDTH,
      });
    expect(sidePanelFrame("highlights", true)).toEqual({
      side: "left",
      docked: false,
      width: DOCK_WIDTH,
    });
    expect(sidePanelFrame("toc", true)).toEqual({
      side: "left",
      docked: true,
      width: DOCK_WIDTH,
    });
  });

  it("leaves the bars whole on a narrow window, and with nothing open", () => {
    expect(sidePanelFrame("toc", false)).toEqual({
      side: "left",
      docked: false,
      width: 0,
    });
    expect(sidePanelFrame("settings", false)?.width).toBe(0);
    expect(sidePanelFrame(null, true)).toBeNull();
  });
});

describe("barGlide", () => {
  it("moves the bars only along with a panel that slides", () => {
    expect(barGlide("none", "overlay")).toContain("right");
    expect(barGlide("overlay", "none")).toContain("right");
    expect(barGlide("none", "voices")).toContain("right");
  });

  it("is instant when the panel is", () => {
    expect(barGlide("none", "docked")).toBeNull();
    expect(barGlide("docked", "none")).toBeNull();
    expect(barGlide("docked", "overlay")).toBeNull();
    expect(barGlide("overlay", "docked")).toBeNull();
    expect(barGlide("voices", "none")).toBeNull();
  });
});
