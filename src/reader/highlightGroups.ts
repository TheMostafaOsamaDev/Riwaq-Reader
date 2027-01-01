// A selection across paragraphs is stored as one highlight per paragraph;
// every list of highlights shows it as the one the reader made.

import type { Highlight } from "../store/library";

export interface HighlightGroup {
  /** Stable key for React reconciliation. `groupId` for multi-paragraph
   *  selections; the highlight's own id for ungrouped (single-paragraph or
   *  legacy) entries. */
  key: string;
  /** First member by paragraphIndex — what every per-group operation
   *  targets. Creation logic in MobileReader.createFromSelection puts
   *  the note on the first segment only, so its color/chapter/note
   *  already represent the group as a whole. */
  representative: Highlight;
  /** All members, sorted by paragraphIndex ascending. Includes the
   *  representative. */
  members: Highlight[];
}

/** The part of `h`'s group that holds its note, or `h` itself. A note is kept
 *  on one part only, whichever of them the reader taps. */
export function noteHolder(h: Highlight, all: readonly Highlight[]): Highlight {
  if (h.note?.trim() || !h.groupId) return h;
  const parts = all
    .filter((x) => x.groupId === h.groupId)
    .sort((a, b) => a.paragraphIndex - b.paragraphIndex);
  return parts.find((x) => x.note?.trim()) ?? parts[0] ?? h;
}

export function groupHighlights(highlights: Highlight[]): HighlightGroup[] {
  const buckets = new Map<string, Highlight[]>();
  for (const h of highlights) {
    // Solo key uses the highlight id to guarantee uniqueness — a future
    // migration that adds groupId to legacy entries can't collide with it.
    const key = h.groupId ?? `__solo_${h.id}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(h);
    else buckets.set(key, [h]);
  }
  const groups: HighlightGroup[] = [];
  for (const [key, members] of buckets) {
    members.sort((a, b) => a.paragraphIndex - b.paragraphIndex);
    groups.push({ key, representative: members[0], members });
  }
  // Most recent first — matches the order people expect when scanning
  // for "what did I just save?"
  groups.sort((a, b) => b.representative.ts - a.representative.ts);
  return groups;
}
