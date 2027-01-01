// Every highlight and note in the library, for the Profile page. They live
// with each book; this reads them all, and writes a change back to its book.

import { groupHighlights } from "../reader/highlightGroups";
import {
  type BookIndexEntry,
  deleteHighlights,
  type Highlight,
  openAtHighlight,
  readHighlights,
} from "../store/library";
import { goReader, openOverlay } from "../store/navigation";
import {
  readStreamState,
  streamStateKey,
  writeStreamState,
} from "../store/streamState";
import { createStore } from "../store/updateStore";

/** One highlight as the reader made it, whatever it is stored as. */
export interface Passage {
  key: string;
  book: BookIndexEntry;
  text: string;
  note?: string;
  /** The stored highlight that stands for it, and all of them. */
  first: Highlight;
  ids: string[];
}

export const passages = createStore<{
  loaded: boolean;
  /** Newest first. */
  list: readonly Passage[];
}>(() => ({ loaded: false, list: [] }));

/** Files read at once. */
const AT_ONCE = 8;

const streamKey = (book: BookIndexEntry) =>
  book.kind === "source" && book.sourceId && book.novelUrl
    ? streamStateKey(book.sourceId, book.novelUrl)
    : null;

async function highlightsOf(book: BookIndexEntry): Promise<Highlight[]> {
  const key = streamKey(book);
  if (key) return readStreamState(key)?.highlights ?? [];
  return book.kind === "source" ? [] : readHighlights(book.id);
}

/** A book's highlights as passages. */
export function passagesOf(
  book: BookIndexEntry,
  highlights: Highlight[],
): Passage[] {
  return groupHighlights(highlights).map((g) => ({
    key: `${book.id}:${g.representative.id}`,
    book,
    text: g.members.map((m) => m.text.trim()).join("\n"),
    note: g.members.find((m) => m.note?.trim())?.note?.trim(),
    first: g.representative,
    ids: g.members.map((m) => m.id),
  }));
}

let run = 0;

/** Read them all again. What was read last time stays on screen meanwhile. */
export async function loadPassages(
  books: readonly BookIndexEntry[],
): Promise<void> {
  const mine = ++run;
  const found: Passage[] = [];
  const queue = [...books];
  const reader = async () => {
    for (let b = queue.shift(); b && mine === run; b = queue.shift()) {
      try {
        found.push(...passagesOf(b, await highlightsOf(b)));
      } catch (e) {
        // One book that can't be read doesn't hide the others'.
        console.warn(`[passages] could not read ${b.id}:`, e);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, reader));
  if (mine !== run) return;
  found.sort((a, b) => b.first.ts - a.first.ts);
  passages.set({ loaded: true, list: found });
}

export async function deletePassage(p: Passage): Promise<void> {
  const key = streamKey(p.book);
  if (key) {
    const saved = readStreamState(key);
    if (saved) {
      writeStreamState(key, {
        ...saved,
        highlights: saved.highlights.filter((h) => !p.ids.includes(h.id)),
      });
    }
  } else {
    await deleteHighlights(p.book.id, p.ids);
  }
  passages.set({
    list: passages.getState().list.filter((x) => x.key !== p.key),
  });
}

/** Open its book there. */
export async function openPassage(p: Passage): Promise<void> {
  const { book, first } = p;
  const key = streamKey(book);
  if (!key) {
    await openAtHighlight(book, first);
    goReader(book.id);
    return;
  }
  const saved = readStreamState(key);
  if (saved) {
    writeStreamState(key, {
      ...saved,
      currentChapter: first.chapter,
      paragraphIndex: first.paragraphIndex,
      paragraphOffset: 0,
    });
  }
  openOverlay({
    kind: "stream",
    sourceId: book.sourceId as string,
    novelUrl: book.novelUrl as string,
  });
}

/** As one readable Markdown file, book by book. `place` names where in the
 *  book each one is. */
export function passagesDocument(
  list: readonly Passage[],
  place: (p: Passage) => string,
): string {
  const byBook = new Map<string, Passage[]>();
  for (const p of list) {
    byBook.set(p.book.id, [...(byBook.get(p.book.id) ?? []), p]);
  }
  const quoted = (text: string) => text.replace(/^/gm, "> ");
  return [...byBook.values()]
    .map((group) => {
      const { title, author } = group[0].book;
      const inOrder = [...group].sort(
        (a, b) =>
          a.first.chapter - b.first.chapter ||
          a.first.paragraphIndex - b.first.paragraphIndex ||
          a.first.ts - b.first.ts,
      );
      return [
        `# ${title}${author ? ` — ${author}` : ""}`,
        ...inOrder.map((p) =>
          [quoted(p.text), p.note, `— ${place(p)}`]
            .filter(Boolean)
            .join("\n\n"),
        ),
      ].join("\n\n");
    })
    .join("\n\n\n")
    .concat("\n");
}
