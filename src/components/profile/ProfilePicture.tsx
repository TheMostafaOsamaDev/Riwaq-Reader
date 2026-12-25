/** The reader's picture in a circle, where a navigation icon would go. */
export function ProfilePicture({ src, size }: { src: string; size: number }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      // Small and always wanted: drawn with the bar, not a frame after it.
      decoding="sync"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        objectFit: "cover",
        display: "block",
        flexShrink: 0,
      }}
    />
  );
}
