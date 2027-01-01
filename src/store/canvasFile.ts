// A canvas as a picture file. Not with toBlob: Chrome leaves that for when it
// has nothing else to do, which on a phone took from 4 to 13 seconds. This
// takes a twentieth of one.

/** In base64. */
export function encodeCanvas(
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg",
  quality?: number,
): string {
  const url = canvas.toDataURL(type, quality);
  const head = `data:${type};base64,`;
  // "data:," when there is nothing to encode.
  if (!url.startsWith(head)) throw new Error("the canvas gave no picture");
  return url.slice(head.length);
}

export const fromBase64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
