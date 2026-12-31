// Persistent shelves — a riwaq/shelves.json sibling of library.json.
// Pure list logic lives in shelfLogic.ts; this module is the thin Tauri-fs
// wrapper (load/seed/save + CRUD). Deleting a shelf also strips its id from
// every book via library.removeShelfFromAllBooks.

import { BaseDirectory, exists } from "@tauri-apps/plugin-fs";
import { readKept, writeKept } from "../lib/keptFile";
import { makeTr, type Locale } from "../i18n";
import {
  appendShelf,
  buildDefaultShelves,
  removeFromList,
  renameInList,
  type Shelf,
} from "./shelfLogic";
import { ensureRoot, removeShelfFromAllBooks } from "./library";
import { ROOT } from "./paths";
import { migrateLegacyRoot } from "./legacyRoot";

export type { Shelf };

const BASE = BaseDirectory.AppData;
const FILE = `${ROOT}/shelves.json`;

// Same locale probe pattern as library.ts's currentUiLocale().
function currentUiLocale(): Locale {
  if (
    typeof document !== "undefined" &&
    document.documentElement.lang === "ar"
  ) {
    return "ar";
  }
  return "en";
}

function makeShelfId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `shelf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function read(): Promise<Shelf[]> {
  const shelves = await readKept(FILE, (raw) => {
    const list = (raw as { shelves?: Shelf[] } | null)?.shelves;
    return Array.isArray(list) ? list : null;
  });
  return shelves ?? [];
}

async function write(shelves: Shelf[]): Promise<void> {
  await ensureRoot();
  await writeKept(FILE, { shelves });
}

/** Load shelves. On the very first run (file absent) seed a "To read"
 *  shelf and persist it. (Not "Favorites": books have a favorite mark now.) Once the file exists it is the source of truth — an
 *  empty file (user deleted all shelves) is NOT re-seeded. */
export async function listShelves(): Promise<Shelf[]> {
  // Before the exists() probe, not just before the write: a pre-migration
  // probe reports "no shelves file", which seeds the defaults and then
  // overwrites the real one the migration brings in.
  await migrateLegacyRoot();
  const there =
    (await exists(FILE, { baseDir: BASE })) ||
    (await exists(`${FILE}.bak`, { baseDir: BASE }));
  if (!there) {
    const tr = makeTr(currentUiLocale());
    const seeded = buildDefaultShelves(
      [tr("shelves.defaultToRead")],
      makeShelfId,
      Date.now(),
    );
    await write(seeded);
    return seeded;
  }
  return read();
}

export async function createShelf(name: string): Promise<Shelf> {
  const shelves = await read();
  const shelf: Shelf = {
    id: makeShelfId(),
    name: name.trim(),
    createdAt: Date.now(),
    order: shelves.length,
  };
  await write(appendShelf(shelves, shelf));
  return shelf;
}

export async function renameShelf(id: string, name: string): Promise<void> {
  const shelves = await read();
  await write(renameInList(shelves, id, name));
}

export async function deleteShelf(id: string): Promise<void> {
  const shelves = await read();
  await write(removeFromList(shelves, id));
  await removeShelfFromAllBooks(id);
}
