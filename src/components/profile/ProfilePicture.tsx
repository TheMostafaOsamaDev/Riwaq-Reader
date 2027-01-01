import type { CSSProperties } from "react";
import type { ImageAt } from "../../profile/profileStore";

/** An image filling its box, showing the part the reader chose. Every place
 *  the picture or the cover is drawn uses this, so all show the same part. The
 *  box must clip. Scaling about the same point keeps both edges covered. */
export function imageAtStyle({ x, y, zoom }: ImageAt): CSSProperties {
  return {
    width: "100%",
    height: "100%",
    display: "block",
    objectFit: "cover",
    objectPosition: `${x}% ${y}%`,
    ...(zoom > 1
      ? { transform: `scale(${zoom})`, transformOrigin: `${x}% ${y}%` }
      : {}),
  };
}

/** The reader's picture in a circle, where a navigation icon would go. */
export function ProfilePicture({
  src,
  at,
  size,
}: {
  src: string;
  at: ImageAt;
  size: number | undefined;
}) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        display: "block",
        flexShrink: 0,
      }}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        // Small and always wanted: drawn with the bar, not a frame after it.
        decoding="sync"
        style={imageAtStyle(at)}
      />
    </span>
  );
}
