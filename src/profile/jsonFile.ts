// A small JSON file under the app's folder, for data that has no second copy.
//
// Written beside the real file and renamed over it, so a crash part-way leaves
// the old one. One that cannot be parsed is set aside, never overwritten.

import {
  BaseDirectory,
  exists,
  readTextFile,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { migrateLegacyRoot } from "../store/legacyRoot";
import { ensureRoot } from "../store/library";
import { ROOT } from "../store/paths";

const BASE = BaseDirectory.AppData;

export interface JsonFile<T> {
  /** The parsed content, or null when there is none. Rejects when the file is
   *  there but could not be read: the caller must not then write over it. */
  read(): Promise<T | null>;
  /** Writes run one after another. */
  write(value: T): Promise<void>;
}

export function jsonFile<T>(
  name: string,
  parse: (raw: unknown) => T | null,
): JsonFile<T> {
  const path = `${ROOT}/${name}.json`;
  let tail: Promise<unknown> = Promise.resolve();
  return {
    async read() {
      await migrateLegacyRoot();
      if (!(await exists(path, { baseDir: BASE }))) return null;
      const text = await readTextFile(path, { baseDir: BASE });
      let value: T | null = null;
      try {
        value = parse(JSON.parse(text));
      } catch {
        value = null;
      }
      if (value === null) {
        await rename(path, `${ROOT}/${name}.damaged-${Date.now()}.json`, {
          oldPathBaseDir: BASE,
          newPathBaseDir: BASE,
        });
      }
      return value;
    },
    write(value) {
      const run = tail.then(async () => {
        await ensureRoot();
        const tmp = `${path}.tmp`;
        await writeTextFile(tmp, JSON.stringify(value), { baseDir: BASE });
        await rename(tmp, path, { oldPathBaseDir: BASE, newPathBaseDir: BASE });
      });
      tail = run.catch(() => undefined);
      return run;
    },
  };
}
