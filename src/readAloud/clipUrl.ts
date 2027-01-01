// Turning a voice clip on disk into something an <audio> element can play.

import { convertFileSrc } from "@tauri-apps/api/core";

/** A playable URL for the clip at `path`. Give it back to `releaseClip` once
 *  it has been played.
 *
 *  On Linux the webview shows pictures from `asset://`, but its media player
 *  refuses that scheme ("not supported") and every clip fails without a
 *  sound. It does play the same bytes from memory. The other platforms serve
 *  files over http, which their players stream as usual. */
export async function clipUrl(path: string): Promise<string> {
  const url = convertFileSrc(path);
  if (!url.startsWith("asset:")) return url;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`clip: ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

export function releaseClip(url: string): void {
  if (url.startsWith("blob:")) URL.revokeObjectURL(url);
}
