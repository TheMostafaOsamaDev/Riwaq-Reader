import { invoke } from "@tauri-apps/api/core";
import { BaseDirectory, writeTextFile } from "@tauri-apps/plugin-fs";
import { platform } from "@tauri-apps/plugin-os";

function onAndroid(): boolean {
  try {
    return platform() === "android";
  } catch {
    return false; // Not in the app (tests).
  }
}

/** Write a text file under app-data. For anything large or written often:
 *  on Android the fs plugin's own write turns the text into one JSON number
 *  per byte, on the page's thread (src-tauri/src/downloads.rs). */
export async function writeText(path: string, text: string): Promise<void> {
  if (onAndroid()) await invoke("write_text", { path, text });
  else await writeTextFile(path, text, { baseDir: BaseDirectory.AppData });
}
