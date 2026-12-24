// @vitest-environment happy-dom
//
// The page's shadow sits under the same filter as the page, so "invert" would
// turn a black one into a white glow round every page.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { THEMES } from "../../styles/tokens";
import type { FixedPageTint } from "../../types/reader";
import { FixedPageViewer } from "./FixedPageViewer";
import { fakeSource, fakeViewport } from "./viewerTestHarness";

it.each<[FixedPageTint, string]>([
  ["none", "rgba(0,0,0,0.22)"],
  ["dim", "rgba(0,0,0,0.22)"],
  ["invert", "rgba(255,255,255,0.22)"],
])("the shadow under tint %s is drawn as %s", (tint, color) => {
  const restore = fakeViewport(900);
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <FixedPageViewer
        source={fakeSource()}
        flow="scroll"
        fit="page"
        zoom={1}
        tint={tint}
        dir="ltr"
        turnAxis="y"
        theme={THEMES.dark}
        themeKey="dark"
        highlights={[]}
        onSelect={() => {}}
        onHighlightClick={() => {}}
      />,
    ),
  );
  const page = host.querySelector<HTMLElement>("[data-fixed-host]");
  expect(page?.style.boxShadow.replace(/\s/g, "")).toContain(color);
  act(() => root.unmount());
  host.remove();
  restore();
});
