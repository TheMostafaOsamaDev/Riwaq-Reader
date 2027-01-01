// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider";
import { IMAGE_CENTER } from "../../profile/profileStore";
import { ImagePosition, pullImage } from "./ImagePosition";
import { imageAtStyle } from "./ProfilePicture";

const box = { width: 100, height: 100 };

it("moves the image with the pointer, pixel for pixel", () => {
  // Drawn 200 wide in 100: 100px hidden, so 10px is 10%.
  const wide = { width: 400, height: 200 };
  expect(pullImage(IMAGE_CENTER, 10, 30, wide, box)).toEqual({
    x: 40,
    y: 50,
    zoom: 1,
  });
  expect(pullImage(IMAGE_CENTER, -900, 0, wide, box).x).toBe(100);
});

it("lets a square image move once it is zoomed in", () => {
  const square = { width: 300, height: 300 };
  expect(pullImage(IMAGE_CENTER, 10, 10, square, box)).toEqual(IMAGE_CENTER);
  const at = pullImage({ ...IMAGE_CENTER, zoom: 2 }, 10, -10, square, box);
  expect(at).toEqual({ x: 40, y: 60, zoom: 2 });
});

it("stays put while the image has no size yet", () => {
  expect(pullImage(IMAGE_CENTER, 9, 9, { width: 0, height: 0 }, box)).toBe(
    IMAGE_CENTER,
  );
});

it("zooms about the point that shows", () => {
  const s = imageAtStyle({ x: 10, y: 90, zoom: 2 });
  expect(s.objectPosition).toBe("10% 90%");
  expect(s.transformOrigin).toBe(s.objectPosition);
  expect(s.transform).toBe("scale(2)");
});

it("moves with the arrow keys, and has a zoom slider", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const onChange = vi.fn();
  act(() =>
    root.render(
      <I18nProvider locale="en">
        <ImagePosition
          kind="picture"
          src="x.jpg"
          at={IMAGE_CENTER}
          onChange={onChange}
        />
      </I18nProvider>,
    ),
  );
  const stage = host.querySelector("button");
  const img = host.querySelector("img");
  if (!stage || !img) throw new Error("not drawn");
  for (const [el, k, v] of [
    [stage, "clientWidth", 100],
    [stage, "clientHeight", 100],
    [img, "naturalWidth", 400],
    [img, "naturalHeight", 200],
  ] as const) {
    Object.defineProperty(el, k, { value: v });
  }
  act(() => {
    stage.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  expect(onChange).toHaveBeenCalledWith({ x: 42, y: 50, zoom: 1 });
  expect(host.querySelector('input[type="range"]')).not.toBeNull();
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
