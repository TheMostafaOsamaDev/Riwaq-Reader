// What the "Download chapters" dialog can offer for a novel: its chapters in
// one flat list, which of them still need downloading, and the choices built
// on that. Everything here is worked out once per listing, so dragging the
// range over a novel of several thousand chapters only does lookups.

/** The parts of a stored or freshly fetched volume the dialog reads. */
export interface PlanVolume {
  title: string;
  chapters: {
    id: number;
    title: string;
    downloadedAt?: number;
    readAt?: number;
  }[];
}

export interface PlanChapter {
  id: number;
  title: string;
  /** On the device already. */
  got: boolean;
  /** Neither on the device nor in the download queue. */
  need: boolean;
  read: boolean;
}

export interface VolumeSpan {
  title: string;
  /** First and last position in `Plan.chapters`, inclusive. */
  from: number;
  to: number;
  /** Chapters of it on the device, and those that need downloading. */
  got: number;
  need: number;
}

export interface Plan {
  chapters: PlanChapter[];
  volumes: VolumeSpan[];
  gotCount: number;
  /** Position of the furthest chapter read; -1 when none is. */
  lastRead: number;
  /** needBefore[i] = chapters before position i that need downloading. */
  needBefore: number[];
}

export type Choice = "all" | "unread" | "next" | "volumes" | "range";

export function buildPlan(
  volumes: PlanVolume[],
  queued: { has(id: number): boolean },
): Plan {
  const chapters: PlanChapter[] = [];
  const spans: VolumeSpan[] = [];
  const needBefore = [0];
  let gotCount = 0;
  let lastRead = -1;
  for (const v of volumes) {
    if (v.chapters.length === 0) continue;
    const from = chapters.length;
    const gotBefore = gotCount;
    for (const c of v.chapters) {
      const got = !!c.downloadedAt;
      const need = !got && !queued.has(c.id);
      if (got) gotCount++;
      if (c.readAt) lastRead = chapters.length;
      needBefore.push(needBefore[chapters.length] + (need ? 1 : 0));
      chapters.push({ id: c.id, title: c.title, got, need, read: !!c.readAt });
    }
    spans.push({
      title: v.title,
      from,
      to: chapters.length - 1,
      got: gotCount - gotBefore,
      need: needBefore[chapters.length] - needBefore[from],
    });
  }
  return { chapters, volumes: spans, gotCount, lastRead, needBefore };
}

/** How many chapters from position `a` to `b` need downloading. */
export function countNeeded(plan: Plan, a: number, b: number): number {
  return plan.needBefore[b + 1] - plan.needBefore[a];
}

export interface ChoiceInput {
  choice: Choice;
  /** For "next": how many. */
  count: number;
  /** For "volumes": positions in `Plan.volumes`. */
  volumes: ReadonlySet<number>;
  /** For "range": positions, inclusive. */
  from: number;
  to: number;
}

/** The chapters a choice would download, in reading order. */
export function chosen(plan: Plan, c: ChoiceInput): PlanChapter[] {
  const { chapters } = plan;
  switch (c.choice) {
    case "all":
      return chapters.filter((x) => x.need);
    case "unread":
      return chapters.filter((x) => x.need && !x.read);
    case "next":
      return nextChapters(plan, c.count);
    case "volumes":
      return plan.volumes.flatMap((v, i) =>
        c.volumes.has(i)
          ? chapters.slice(v.from, v.to + 1).filter((x) => x.need)
          : [],
      );
    case "range":
      return chapters.slice(c.from, c.to + 1).filter((x) => x.need);
  }
}

/** The first `count` chapters past the reader's place that need downloading. */
export function nextChapters(plan: Plan, count: number): PlanChapter[] {
  const out: PlanChapter[] = [];
  for (
    let i = plan.lastRead + 1;
    i < plan.chapters.length && out.length < count;
    i++
  ) {
    if (plan.chapters[i].need) out.push(plan.chapters[i]);
  }
  return out;
}

/** Where a range starts out: what is left past the reader's place, or the
 *  whole novel when nothing is. */
export function firstRange(plan: Plan): { from: number; to: number } {
  const to = Math.max(0, plan.chapters.length - 1);
  const from = plan.chapters.findIndex((c, i) => i > plan.lastRead && c.need);
  return { from: Math.max(0, from), to };
}

/** The position of chapter number `n`, or of the closest one before it: a
 *  volume that failed to load leaves a gap in the numbers. */
export function positionOf(plan: Plan, n: number): number {
  let best = 0;
  for (let i = 0; i < plan.chapters.length; i++) {
    const { id } = plan.chapters[i];
    if (id === n) return i;
    if (id < n) best = i;
  }
  return best;
}

/** The volume holding position `i`. */
export function volumeAt(plan: Plan, i: number): number {
  return plan.volumes.findIndex((v) => i >= v.from && i <= v.to);
}

/** A dragged end pulled onto the edge of a volume when it is within `reach`
 *  chapters of one. In a long novel a pixel is several chapters, and the
 *  edge of a volume is what a rough drag is usually after. */
export function snapToVolume(
  plan: Plan,
  i: number,
  end: "from" | "to",
  reach: number,
): number {
  if (reach < 1 || plan.volumes.length < 2) return i;
  let best = i;
  let distance = reach + 1;
  for (const v of plan.volumes) {
    const edge = end === "from" ? v.from : v.to;
    // Never more than a quarter of the volume, or a short one could not be
    // entered at all.
    const limit = Math.min(reach, (v.to - v.from + 1) / 4);
    const d = Math.abs(edge - i);
    if (d <= limit && d < distance) {
      best = edge;
      distance = d;
    }
  }
  return best;
}

/** What is on the device, as stretches of the 0..1 line. Merged into at most
 *  `cells` steps, so scattered downloads in a huge novel stay a few marks. */
export function gotStretches(
  plan: Plan,
  cells = 160,
): { start: number; end: number }[] {
  const n = plan.chapters.length;
  if (n === 0 || plan.gotCount === 0) return [];
  const steps = Math.min(cells, n);
  const out: { start: number; end: number }[] = [];
  let open: { start: number; end: number } | null = null;
  for (let s = 0; s < steps; s++) {
    const a = Math.floor((s * n) / steps);
    const b = Math.floor(((s + 1) * n) / steps);
    let got = 0;
    for (let i = a; i < b; i++) if (plan.chapters[i].got) got++;
    if (got * 2 < b - a || got === 0) {
      open = null;
      continue;
    }
    if (open) open.end = (s + 1) / steps;
    else out.push((open = { start: s / steps, end: (s + 1) / steps }));
  }
  return out;
}
