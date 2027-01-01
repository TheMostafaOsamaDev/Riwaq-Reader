// Choosing the part of an image that shows: drag it inside its box, or move it
// with the arrow keys; a slider zooms in.

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useRef,
} from "react";
import { snapToStep, useSliderGesture } from "../../hooks/useSliderGesture";
import { useI18n } from "../../i18n/useI18n";
import { IMAGE_ZOOM, type ImageAt } from "../../profile/profileStore";
import { imageAtStyle } from "./ProfilePicture";

/** An arrow key moves the image this far, in px. */
const KEY_STEP = 8;
/** Thumb of `input[type="range"]` in global.css. */
const THUMB = 22;

interface Size {
  width: number;
  height: number;
}

/** `at` after the image is pulled `dx, dy` px across its box. */
export function pullImage(
  at: ImageAt,
  dx: number,
  dy: number,
  image: Size,
  box: Size,
): ImageAt {
  const scale =
    Math.max(box.width / image.width, box.height / image.height) * at.zoom;
  if (!Number.isFinite(scale)) return at;
  const moved = (from: number, by: number, hidden: number) =>
    // Nothing hidden that way, nowhere to go.
    hidden < 0.5
      ? from
      : Math.min(100, Math.max(0, from - (by / hidden) * 100));
  return {
    zoom: at.zoom,
    x: moved(at.x, dx, image.width * scale - box.width),
    y: moved(at.y, dy, image.height * scale - box.height),
  };
}

export function ImagePosition({
  kind,
  src,
  at,
  onChange,
}: {
  kind: "picture" | "cover";
  src: string;
  at: ImageAt;
  onChange: (at: ImageAt) => void;
}) {
  const { tr } = useI18n();
  const hint = useId();
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; at: ImageAt } | null>(
    null,
  );
  const setZoom = (zoom: number) => onChange({ x: at.x, y: at.y, zoom });
  const { track } = useSliderGesture({
    ...IMAGE_ZOOM,
    value: at.zoom,
    thumb: THUMB,
    onSlide: setZoom,
    onCancel: setZoom,
  });

  const pull = (box: HTMLElement, from: ImageAt, dx: number, dy: number) => {
    if (!img.current) return;
    const { naturalWidth, naturalHeight } = img.current;
    onChange(
      pullImage(
        from,
        dx,
        dy,
        { width: naturalWidth, height: naturalHeight },
        { width: box.clientWidth, height: box.clientHeight },
      ),
    );
  };
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at };
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    // From where the drag began, so the image comes back with the finger.
    pull(e.currentTarget, d.at, e.clientX - d.x, e.clientY - d.y);
  };
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  // The arrows say which way the image goes, in either language.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0;
    const dy = { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0;
    if (!dx && !dy) return;
    e.preventDefault();
    pull(e.currentTarget, at, dx * KEY_STEP, dy * KEY_STEP);
  };

  return (
    <div className="pf-position">
      <button
        type="button"
        className={`pf-stage pf-stage-${kind}`}
        aria-label={tr(
          kind === "picture" ? "profile.movePicture" : "profile.moveCover",
        )}
        aria-describedby={hint}
        // A bottom sheet leaves touches here alone.
        data-no-drag=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={onKeyDown}
      >
        <img
          ref={img}
          src={src}
          alt=""
          draggable={false}
          style={imageAtStyle(at)}
        />
      </button>
      <p id={hint}>{tr("profile.moveHint")}</p>
      <label className="pf-zoom pf-muted">
        {tr("settings.zoom")}
        <span {...track}>
          <input
            type="range"
            {...IMAGE_ZOOM}
            value={at.zoom}
            style={
              {
                "--rng-pct": `${((at.zoom - IMAGE_ZOOM.min) / (IMAGE_ZOOM.max - IMAGE_ZOOM.min)) * 100}%`,
              } as CSSProperties
            }
            onChange={(e) =>
              setZoom(
                snapToStep(
                  Number(e.target.value),
                  IMAGE_ZOOM.min,
                  IMAGE_ZOOM.max,
                  IMAGE_ZOOM.step,
                ),
              )
            }
          />
        </span>
      </label>
    </div>
  );
}
