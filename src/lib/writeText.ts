import { invoke } from "@tauri-apps/api/core";
import { BaseDirectory, writeTextFile } from "@tauri-apps/plugin-fs";
import { platform } from "@tauri-apps/plugin-os";

/** Null in tests, which stand in for the fs plugin. */
function os(): string | null {
  try {
    return platform();
  } catch {
    return null;
  }
}

export const inApp = (): boolean => !!os();
export const onAndroid = (): boolean => os() === "android";

/** Write a text file under app-data, whole or not at all. The fs plugin's own
 *  write empties the file first, so an app that ends part-way leaves half of
 *  one. On Android it also turns the text into one JSON number per byte, on
 *  the page's thread (src-tauri/src/downloads.rs). */
export async function writeText(path: string, text: string): Promise<void> {
  if (inApp()) await invoke("write_text", { path, text });
  else await writeTextFile(path, text, { baseDir: BaseDirectory.AppData });
}
