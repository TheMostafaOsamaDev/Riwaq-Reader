// The JSON files that hold what a reader cannot get back: the library, each
// book's place and highlights, the shelves.
//
// Every save of one is a read, a change and a write of the whole file. So a
// read that fails must never look like a file with nothing in it: the save
// that follows would make that true. One failed read used to be enough to
// empty the library.
//
//   - A file that is there but cannot be read rejects, and nothing is saved.
//   - One that reads but makes no sense is replaced by its backup, which
//     write_kept (src-tauri/src/downloads.rs) keeps of the last good save.
//   - With no good backup it is set aside, not overwritten.

import {
  BaseDirectory,
  exists,
  readTextFile,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { invoke } from "@tauri-apps/api/core";
import { inApp } from "./writeText";

const BASE = BaseDirectory.AppData;

const read = (path: string) => readTextFile(path, { baseDir: BASE });

function parsed<T>(text: string, parse: (raw: unknown) => T | null): T | null {
  try {
    return parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Reads and writes of one file take turns. Two reads at launch would both
 *  find a damaged file and both set it aside: the second failed, or took away
 *  the good file saved in between. */
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(path: string, fn: () => Promise<T>): Promise<T> {
  const run = (turns.get(path) ?? Promise.resolve()).then(fn);
  const tail = run.catch(() => undefined);
  turns.set(path, tail);
  void tail.then(() => {
    if (turns.get(path) === tail) turns.delete(path);
  });
  return run;
}

/** The content, or null when there is none yet. `parse` returns null for
 *  JSON that is not this file. Rejects when the file could not be read. */
export function readKept<T>(
  path: string,
  parse: (raw: unknown) => T | null,
): Promise<T | null> {
  return inTurn(path, () => readNow(path, parse));
}

async function readNow<T>(
  path: string,
  parse: (raw: unknown) => T | null,
): Promise<T | null> {
  const there = await exists(path, { baseDir: BASE });
  if (there) {
    // Once more before giving up: a passing failure should cost nothing.
    const value = parsed(await read(path).catch(() => read(path)), parse);
    if (value !== null) return value;
  }
  const backup = `${path}.bak`;
  if (await exists(backup, { baseDir: BASE })) {
    const value = parsed(await read(backup), parse);
    if (value !== null) {
      // eslint-disable-next-line no-console
      console.warn(`[keptFile] ${path} was damaged; using its backup`);
      return value;
    }
  }
  if (there) {
    await rename(path, `${path}.damaged-${Date.now()}`, {
      oldPathBaseDir: BASE,
      newPathBaseDir: BASE,
    });
  }
  return null;
}

/** Replace the file whole, keeping the last good one as its backup. */
export function writeKept(path: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value, null, 2);
  return inTurn(path, async () => {
    if (inApp()) await invoke("write_kept", { path, text });
    else await writeTextFile(path, text, { baseDir: BASE });
  });
}
