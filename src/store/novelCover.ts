import { enqueueLibraryAdd } from "./downloadQueue";
import type { BookIndexEntry } from "./library";
import type { SourceNovel } from "../sources/types";

/** Fetch a saved novel's cover if it has none. Not only when it is saved: the
 *  website may have named no cover then, or an extension may have stopped
 *  finding it when the site was redesigned, and the book would stay without
 *  one for good. */
export function fetchMissingCover(
  entry: BookIndexEntry | null,
  novel: SourceNovel,
): void {
  if (!entry?.sourceId || !entry.novelUrl) return;
  if (entry.coverFile || !novel.coverUrl) return;
  enqueueLibraryAdd({
    libraryEntryId: entry.id,
    novelTitle: novel.title,
    sourceId: entry.sourceId,
    novelUrl: entry.novelUrl,
    coverUrl: novel.coverUrl,
  });
}
