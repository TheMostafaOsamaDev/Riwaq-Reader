import { useEffect, useRef, useState } from "react";
import { open as openLightbox } from "../store/lightbox";

/** What an `<img>` shows while its picture is away. A real (1x1) image rather
 *  than no `src`: without one, engines stop treating the element as an image
 *  and drop its box. */
const BLANK_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/** How far past the visible part a picture is kept, each way, in screens. */
const KEEP = "200%";

/** What the chapter scrolls in, or null when it is laid out in pages: WebKit
 *  gets the place of a picture in CSS columns wrong, and one on the page in
 *  view was reported far away. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
    if (overflowX !== "visible" || overflowY !== "visible") return null;
  }
  return null;
}

/** One picture in a chapter. It loads as the reader nears it, and is let go
 *  again once they are well past: a decoded page-sized illustration is some
 *  9 MB, and a chapter used to keep every one it had shown. */
export function ChapterImage({
  src,
  alt,
  background,
  releasable,
}: {
  src: string | undefined;
  alt: string;
  background: string;
  /** False for a picture off the network, which might not come back. */
  releasable: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  // Known only for a picture that may be let go of. Which one it is of, too:
  // another picture starts over.
  const [seen, setSeen] = useState<{
    src: string;
    w: number;
    h: number;
  } | null>(null);
  const [near, setNear] = useState(true);
  const size = seen && seen.src === src ? seen : null;
  const known = size !== null;

  useEffect(() => {
    const el = ref.current;
    if (!known || !el) return;
    const io = new IntersectionObserver(
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      { root: scrollerOf(el), rootMargin: KEEP },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      setNear(true);
    };
  }, [known, src]);

  return (
    <img
      ref={ref}
      src={known && !near ? BLANK_IMAGE : src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onLoad={(e) => {
        const el = e.currentTarget;
        const { naturalWidth: w, naturalHeight: h } = el;
        if (known || !src || !releasable || !w || !h) return;
        if (typeof IntersectionObserver === "undefined") return;
        if (scrollerOf(el)) setSeen({ src, w, h });
      }}
      onClick={() => {
        if (src) openLightbox(src, alt || undefined);
      }}
      style={{
        maxWidth: "100%",
        height: "auto",
        // Only once loaded: the dimensions come from the file itself. The
        // background shows while it loads, and the corner radius lets
        // unstyled photos look intentional in-flow.
        // Once the size is known, it alone holds the picture's place.
        ...(size
          ? { width: size.w, aspectRatio: `${size.w} / ${size.h}` }
          : null),
        borderRadius: 6,
        background,
        cursor: "zoom-in",
      }}
    />
  );
}
