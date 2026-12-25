// The complete chapter listing of a novel for the Download chapters dialog:
// from its library entry when it has one, from the source otherwise. Sources
// that list one volume at a time have the missing volumes fetched here,
// because "the whole novel" needs all of them.

import { loadNovel } from "../../sources/sessionCache";
import type { Source, SourceNovel, SourceVolume } from "../../sources/types";
import { addNovelToLibrary, findSourceEntry } from "../../store/library";
import { enqueueLibraryAdd } from "../../store/downloadQueue";
import {
  readSnapshot,
  setVolumeChapters,
  snapshotToSourceNovel,
  type SourceSnapshot,
} from "../../store/sourceLibrary";

/** Volumes asked for at once. One at a time took minutes for a novel of a
 *  hundred volumes; many at once would be rude to the site. */
const VOLUMES_AT_ONCE = 3;

export interface Listing {
  /** Set once the novel is in the library. */
  entryId: string | null;
  snapshot: SourceSnapshot | null;
  /** The source's own answer, for a novel that is not in the library. */
  novel: SourceNovel | null;
  /** Volumes whose chapters could not be fetched. */
  missing: number;
}

/** Volumes fetched so far, with what is already known of the novel. */
export interface Progress {
  done: number;
  total: number;
  inLibrary: boolean;
  /** Some of it has been read. */
  read: boolean;
}

export interface LoadOptions {
  source: Source;
  sourceId: string;
  novelUrl: string;
  entryId?: string;
  onProgress: (p: Progress) => void;
  cancelled: () => boolean;
}

export async function loadListing(o: LoadOptions): Promise<Listing> {
  const entryId =
    o.entryId ?? (await findSourceEntry(o.sourceId, o.novelUrl))?.id ?? null;
  const snapshot = entryId ? await readSnapshot(entryId) : null;
  if (entryId && snapshot) {
    const novel = snapshotToSourceNovel(snapshot);
    const wanted = new Set(
      snapshot.volumes
        .filter((v) => !v.chaptersLoaded && v.chapters.length === 0)
        .map((v) => v.id),
    );
    const missing = await fillVolumes(
      o,
      novel.volumes.filter((v) => wanted.has(v.id)),
      async (v, chapters) => {
        await setVolumeChapters(entryId, v.id, chapters);
      },
      {
        inLibrary: true,
        read: snapshot.volumes.some((v) => v.chapters.some((c) => c.readAt)),
      },
    );
    return {
      entryId,
      snapshot: wanted.size > 0 ? await readSnapshot(entryId) : snapshot,
      novel: null,
      missing,
    };
  }
  const cached = await loadNovel(o.source, o.sourceId, o.novelUrl);
  // The cache's copy is shared with the page behind the dialog.
  const novel = { ...cached, volumes: cached.volumes.map((v) => ({ ...v })) };
  const missing = await fillVolumes(
    o,
    novel.volumes.filter((v) => v.chapters.length === 0),
    async (v, chapters) => {
      v.chapters = chapters;
    },
    { inLibrary: entryId !== null, read: false },
  );
  return { entryId, snapshot: null, novel, missing };
}

/** Fetch the chapters of `volumes`, a few at a time. Returns how many failed. */
async function fillVolumes(
  o: LoadOptions,
  volumes: SourceVolume[],
  keep: (v: SourceVolume, chapters: SourceVolume["chapters"]) => Promise<void>,
  known: Pick<Progress, "inLibrary" | "read">,
): Promise<number> {
  const { source, novelUrl } = o;
  if (!source.hasLazyVolumes || !source.getVolumeChapters) return 0;
  if (volumes.length === 0) return 0;
  let next = 0;
  let done = 0;
  let failed = 0;
  const report = () => {
    if (!o.cancelled()) o.onProgress({ done, total: volumes.length, ...known });
  };
  report();
  const worker = async () => {
    while (next < volumes.length && !o.cancelled()) {
      const v = volumes[next++];
      try {
        const chapters = await source.getVolumeChapters?.(novelUrl, v);
        if (chapters) await keep(v, chapters);
      } catch (e) {
        failed++;
        console.warn(`Chapter list of "${v.title}" failed:`, e);
      }
      done++;
      report();
    }
  };
  await Promise.all(Array.from({ length: VOLUMES_AT_ONCE }, worker));
  return failed;
}

/** Put the novel in the library when it is not there yet: chapters are kept
 *  under its entry. */
export async function ensureInLibrary(
  listing: Listing,
  sourceId: string,
  novelUrl: string,
): Promise<{ entryId: string; snapshot: SourceSnapshot }> {
  if (listing.entryId && listing.snapshot)
    return { entryId: listing.entryId, snapshot: listing.snapshot };
  const { novel } = listing;
  if (!novel) throw new Error("No chapter listing");
  const entry = await addNovelToLibrary(sourceId, novelUrl, novel);
  if (novel.coverUrl && !entry.coverFile)
    enqueueLibraryAdd({
      libraryEntryId: entry.id,
      novelTitle: novel.title,
      sourceId,
      novelUrl,
      coverUrl: novel.coverUrl,
    });
  const snapshot = await readSnapshot(entry.id);
  if (!snapshot) throw new Error("No chapter listing");
  return { entryId: entry.id, snapshot };
}
