// Getting a finished picture out of the app: saved, copied or shared. On
// Android the gallery and the share menu are MainActivity's (ShareBridge.kt).

import { fromBase64 } from "../store/canvasFile";

interface Bridge {
  /** False when this Android has no gallery to write to without asking. */
  save(name: string, base64: string): boolean;
  /** False when it could not be handed over. */
  share(name: string, base64: string): boolean;
}
const bridge = (): Bridge | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window as { RiwaqShare?: Bridge }).RiwaqShare;

export const canShare = (): boolean => bridge() !== undefined;

/** A file name any system takes. */
export function imageName(title: string): string {
  const safe = title
    // biome-ignore lint/suspicious/noControlCharactersInRegex: not allowed in a file name
    .replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 60)
    .trim();
  return `${safe ? `Riwaq - ${safe}` : "Riwaq"}.png`;
}

/** `png` in base64. "gallery" or "file" once it is saved, null when the reader backed out. */
export async function saveImage(
  png: string,
  name: string,
): Promise<"gallery" | "file" | null> {
  if (bridge()?.save(name, png)) return "gallery";
  const { save } = await import("@tauri-apps/plugin-dialog");
  const path = await save({
    defaultPath: name,
    filters: [{ name: "PNG", extensions: ["png"] }],
  });
  if (!path) return null;
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  await writeFile(path, fromBase64(png));
  return "file";
}

export function shareImage(png: string, name: string): void {
  if (!bridge()?.share(name, png)) {
    throw new Error("the share menu did not open");
  }
}

/** Call it straight from the click: WebKit refuses a write that starts after
 *  an await. */
export const copyImage = (png: string): Promise<void> =>
  navigator.clipboard.write([
    new ClipboardItem({
      "image/png": new Blob([fromBase64(png)], { type: "image/png" }),
    }),
  ]);
