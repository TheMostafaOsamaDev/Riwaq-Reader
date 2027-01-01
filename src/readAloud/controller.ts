// Read aloud's controller: one session at a time, for the open book.
//
// It walks the chapter's speakable paragraphs (paragraphs.ts), keeps the
// current paragraph plus two ahead prepared, plays each one with the voice
// assigned to its language, and moves on to the next chapter at the end.
//
// Two ways to say a paragraph:
// - a model voice: Rust synthesises it to a WAV in the cache folder
//   (`tts_synthesize`) and an <audio> element plays it from there;
// - the system voice: the device's own TTS, one sentence at a time
//   (systemVoice.ts), which is also the fallback when a model fails.
//
// The state is a module store read with `readAloud.use()`. The reader draws
// the thread and the capsule from it, and App follows `followNonce` to keep
// the spoken paragraph on screen.

import { invoke } from "@tauri-apps/api/core";
import type { EpubBook } from "../epub/types";
import { createStore } from "../store/updateStore";
import {
  assignVoice,
  EDGE_MODEL_ID,
  edgeModel,
  isEdgeRef,
  isSystemVoice,
  refreshVoices,
  type VoiceRef,
  voiceFor,
  voices,
} from "../store/voices";
import { clipUrl, releaseClip } from "./clipUrl";
import { hasEdgeConsent, requestEdgeConsent } from "./edgeConsent";
import {
  bookReadAloudLang,
  detectParagraphLang,
  type ReadAloudLang,
} from "./language";
import { normalizeForSpeech } from "./normalize";
import { chapterJobs, type ParagraphJob } from "./paragraphs";
import { readAloudPrefs, sleepFromDefault } from "./prefs";
import {
  groupSentences,
  sentenceAtProgress,
  splitSentences,
} from "./sentences";
import { speakSystem, stopSystem } from "./systemVoice";

export type PrepState = "waiting" | "preparing" | "ready" | "failed";

/** Stop after a while, or at the end of the chapter. */
export type SleepTimer =
  | { kind: "minutes"; minutes: number; endsAt: number }
  | { kind: "chapter" };

export interface ReadAloudState {
  /** A session exists: the capsule shows. */
  active: boolean;
  playing: boolean;
  bookId: string | null;
  chapter: number;
  /** Original index of the paragraph being spoken; -1 before the first. */
  index: number;
  /** The sentence being spoken, as a span of the paragraph's text. */
  sentence: { start: number; end: number } | null;
  /** 0..1 through the spoken paragraph. */
  progress: number;
  /** Position among the chapter's speakable paragraphs, and their count. */
  pos: number;
  total: number;
  /** Queue state of the paragraphs ahead, by original index. */
  ahead: Record<number, PrepState>;
  rate: number;
  lang: ReadAloudLang | null;
  /** Who is reading the current paragraph. */
  voiceName: string | null;
  system: boolean;
  /** Last problem worth telling the reader about, e.g. a model that failed
   *  and fell back to the system voice. */
  error: string | null;
  /** Bumped whenever the voice moves to a paragraph the reader should
   *  bring into view. */
  followNonce: number;
  chapterTitle: string;
  /** What `chapter` counts: a book's chapters, or the pages of a PDF or
   *  DOCX, which are read a page at a time. */
  unit: "chapter" | "page";
  /** The book being read, for the media notification. */
  bookTitle: string;
  /** Characters from the start of the spoken paragraph to the chapter's
   *  end, and the spoken paragraph's own: for "time left" estimates. */
  charsLeft: number;
  curChars: number;
  sleep: SleepTimer | null;
}

/** Playing, but the voice for this paragraph is still being made: nothing is
 *  heard yet. The system voice needs no preparing. */
export function isPreparing(s: ReadAloudState): boolean {
  return (
    s.playing && !s.system && s.ahead[s.index] !== "ready" && s.progress === 0
  );
}

export const RATES = [0.8, 1, 1.2, 1.5, 2] as const;

/** Roughly how fast the voices speak at 1×, in characters a second. */
const CHARS_PER_SECOND: Record<ReadAloudLang, number> = { ar: 13, en: 15 };

/** Estimated time left in the chapter at the current rate, in seconds. */
export function chapterSecondsLeft(s: ReadAloudState): number {
  const chars = Math.max(0, s.charsLeft - s.curChars * s.progress);
  return chars / (CHARS_PER_SECOND[s.lang ?? "en"] * s.rate);
}

const RATE_KEY = "riwaq.readAloud.rate";
const LOOKAHEAD = 2;
const HEADING_PAUSE_MS = 400;
const MAX_SKIPPED = 12;
/** Pages without a word passed over before giving up: a scanned book has no
 *  text to read, and looking through all of it would take minutes. */
const MAX_EMPTY_PAGES = 40;

function savedRate(): number {
  try {
    const n = Number(localStorage.getItem(RATE_KEY));
    return (RATES as readonly number[]).includes(n) ? n : 1;
  } catch {
    return 1;
  }
}

function idle(): ReadAloudState {
  return {
    active: false,
    playing: false,
    bookId: null,
    chapter: 0,
    index: -1,
    sentence: null,
    progress: 0,
    pos: 0,
    total: 0,
    ahead: {},
    rate: savedRate(),
    lang: null,
    voiceName: null,
    system: true,
    error: null,
    followNonce: 0,
    chapterTitle: "",
    unit: "chapter",
    bookTitle: "",
    charsLeft: 0,
    curChars: 0,
    sleep: null,
  };
}

export const readAloud = createStore<ReadAloudState>(idle);

// ---------------------------------------------------------------- session

/** One synthesised piece of a paragraph: its sentences `[from, to)`, and
 *  the clip's file, which may still be in the making. */
interface Part {
  from: number;
  to: number;
  path: Promise<string>;
}

/** A paragraph is spoken in parts, so the first sentence can start playing
 *  while the rest is still being made. `prepare` settles once the FIRST part
 *  is ready. */
type Prepared = { kind: "system" } | { kind: "clips"; parts: Part[] };

interface Clip {
  path: string;
  durationMs: number;
  cached: boolean;
}

/** What is being read, whatever its format: a run of chapters or pages,
 *  each giving its paragraphs when asked. */
interface Script {
  id: string;
  title: string;
  unit: "chapter" | "page";
  count: number;
  titleOf(i: number): string;
  /** Pages are read out of their file on demand; chapters are at hand. */
  jobs(i: number): ParagraphJob[] | Promise<ParagraphJob[]>;
  /** Whether a chapter begins at `i`, for "stop at the end of the chapter". */
  startsChapter(i: number): boolean;
  /** Pages only: the page source behind this, and how to let it go when its
   *  reader has already closed (see keepForReadAloud). */
  owner?: object;
  release?: () => void;
}

/** A PDF or DOCX as read aloud needs it, page by page. */
export interface ReadAloudPages {
  id: string;
  title: string;
  /** Unknown for a PDF: told from the first page read. */
  lang?: ReadAloudLang;
  pageCount: number;
  titleOf(page: number): string;
  paragraphs(
    page: number,
  ): Promise<readonly { index: number; text: string; heading: boolean }[]>;
  startsChapter(page: number): boolean;
  /** The page a paragraph is on now, where pagination can change. */
  pageOf?(index: number): number | undefined;
  /** The source the paragraphs come from. */
  owner: object;
  /** The reader closed the book while listening was being set up. */
  closed?(): boolean;
}

function epubScript(b: EpubBook): Script {
  return {
    id: b.id,
    title: b.title,
    unit: "chapter",
    count: b.chapters.length,
    titleOf: (i) => b.chapters[i].title ?? "",
    jobs: (i) => chapterJobs(b.chapters[i], i, bookLang),
    startsChapter: () => true,
  };
}

function pagesScript(p: ReadAloudPages): Script {
  return {
    id: p.id,
    title: p.title,
    unit: "page",
    count: p.pageCount,
    titleOf: p.titleOf,
    jobs: async (i) =>
      (await p.paragraphs(i)).map((x) => ({
        chapter: i,
        index: x.index,
        text: x.text,
        lang: detectParagraphLang(x.text, bookLang),
        heading: x.heading,
      })),
    startsChapter: p.startsChapter,
    owner: p.owner,
  };
}

let script: Script | null = null;

function setScript(next: Script | null) {
  const old = script;
  script = next;
  if (old && old !== next) old.release?.();
}
let bookLang: ReadAloudLang = "en";
let jobs: ParagraphJob[] = [];
/** Generation: bumped by every seek/stop so stale loops and preparations
 *  notice they are no longer wanted. */
let gen = 0;
let loopAbort: AbortController | null = null;
let paused = false;
let resumeWaiters: (() => void)[] = [];
/** Aborts the sentence the system voice is saying, so pause is immediate. */
let sentenceAbort: AbortController | null = null;
let audio: HTMLAudioElement | null = null;
/** A clip is mid-paragraph (playing or paused), so resume means play(). */
let clipActive = false;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;

// ------------------------------------------------------- engine memory
//
// A loaded model holds hundreds of MB (MOSS) to ~1.5 GB (F5) in Rust. It
// stays while the voice is reading, and is let go after a few idle
// minutes — stopped, paused (a sleep timer at night), or warmed for a book
// that was never listened to. The next paragraph loads it again.

const RELEASE_AFTER_MS = 5 * 60_000;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;

/** Something is about to use the engine: don't let it go. */
export function holdEngine(): void {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = null;
}

/** Nothing needs the engine now: free it unless reading starts again
 *  within RELEASE_AFTER_MS. */
export function releaseEngineSoon(): void {
  holdEngine();
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    if (readAloud.state.playing) return;
    void invoke("tts_release").catch(() => undefined);
  }, RELEASE_AFTER_MS);
}

const USED_KEY = "riwaq.readAloud.used";

/** Read aloud has been used on this device: only then is the voice loaded
 *  ahead of time when a book opens, so a reader who never listens never
 *  pays for a model in memory. */
function hasListened(): boolean {
  try {
    return localStorage.getItem(USED_KEY) === "1";
  } catch {
    return false;
  }
}

const prepared = new Map<string, Promise<Prepared>>();
/** Rust synthesis runs one paragraph at a time; chaining here keeps them in
 *  reading order (a std Mutex is not FIFO). */
let prepChain: Promise<unknown> = Promise.resolve();
const inFlight = new Set<string>();

const keyOf = (j: ParagraphJob) => `${j.chapter}:${j.index}`;

function modelFor(ref: { model: string }) {
  if (ref.model === EDGE_MODEL_ID) return edgeModel(voices.state);
  return voices.state.snapshot?.manifest.models.find((m) => m.id === ref.model);
}

function voiceLabel(lang: ReadAloudLang): {
  name: string | null;
  system: boolean;
} {
  const ref = voiceFor(voices.state, lang);
  if (!ref || isSystemVoice(ref)) return { name: null, system: !!ref };
  const model = modelFor(ref);
  const voice = model?.voices.find((v) => v.id === ref.voice);
  return {
    // The voice first, then its engine: "Zariyah · Edge".
    name: model
      ? voice && model.voices.length > 1
        ? `${voice.name} · ${model.family}`
        : model.name
      : null,
    system: false,
  };
}

function setAhead(job: ParagraphJob, s: PrepState) {
  // A paragraph made ready for the next page isn't this page's to show.
  if (job.chapter !== readAloud.state.chapter) return;
  readAloud.set({ ahead: { ...readAloud.state.ahead, [job.index]: s } });
}

function prepare(job: ParagraphJob): Promise<Prepared> {
  const key = keyOf(job);
  const existing = prepared.get(key);
  if (existing) return existing;
  const ref = voiceFor(voices.state, job.lang);
  if (!ref) return Promise.reject(new Error("noVoice"));
  if (isSystemVoice(ref)) {
    const p = Promise.resolve<Prepared>({ kind: "system" });
    prepared.set(key, p);
    setAhead(job, "ready");
    return p;
  }
  // Nothing goes to Microsoft before the reader says yes; run() asks.
  if (isEdgeRef(ref) && !hasEdgeConsent())
    return Promise.reject(new Error("edgeConsent"));
  const model = modelFor(ref);
  const numbersAsWords = model?.frontend.numbersAsWords ?? true;
  const mine = gen;
  // Edge is fast: one clip. Local models go in parts, which is what makes
  // the first words come early — and so do Edge's multilingual voices,
  // which are several times slower than its others.
  const spans = splitSentences(job.text, job.lang);
  const oneClip =
    ref.model === EDGE_MODEL_ID && !ref.voice.includes("Multilingual");
  const groups =
    oneClip || spans.length === 0
      ? [{ from: 0, to: Math.max(spans.length, 1) }]
      : groupSentences(spans);
  setAhead(job, "waiting");
  const parts: Part[] = groups.map((g, n) => {
    const slice =
      spans.length === 0
        ? job.text
        : job.text.slice(spans[g.from].start, spans[g.to - 1].end);
    const text = normalizeForSpeech(slice, job.lang, { numbersAsWords });
    const jobId = `${key}#${n}#${mine}`;
    const path = prepChain.then(async (): Promise<string> => {
      if (mine !== gen) throw new Error("cancelled");
      if (n === 0) setAhead(job, "preparing");
      inFlight.add(jobId);
      try {
        const clip = await invoke<Clip>("tts_synthesize", {
          job: jobId,
          model: ref.model,
          voice: ref.voice,
          lang: job.lang,
          text,
        });
        return clip.path;
      } finally {
        inFlight.delete(jobId);
      }
    });
    prepChain = path.then(
      () => undefined,
      () => undefined,
    );
    path.catch(() => undefined); // a late part's failure is handled at its turn
    return { from: g.from, to: g.to, path };
  });
  const p = parts[0].path.then((): Prepared => ({ kind: "clips", parts }));
  p.then(
    () => setAhead(job, "ready"),
    () => {
      // A cancelled preparation is forgotten, so a later seek retries it.
      prepared.delete(key);
      if (mine === gen) setAhead(job, "failed");
    },
  );
  prepared.set(key, p);
  return p;
}

function prepareAround(pos: number) {
  for (let i = pos; i < Math.min(jobs.length, pos + 1 + LOOKAHEAD); i++) {
    void prepare(jobs[i]).catch(() => undefined);
  }
  // A page ends mid-thought: have the next one's first words ready too, so
  // the voice doesn't stop at every page.
  const over = pos + LOOKAHEAD - (jobs.length - 1);
  const next = readAloud.state.chapter + 1;
  if (script?.unit !== "page" || over <= 0 || next >= script.count) return;
  const mine = gen;
  void Promise.resolve(script.jobs(next)).then(
    (list) => {
      if (mine !== gen) return;
      for (const job of list.slice(0, over))
        void prepare(job).catch(() => undefined);
    },
    () => undefined,
  );
}

function cancelPreparations() {
  for (const id of inFlight)
    void invoke("tts_cancel", { job: id }).catch(() => undefined);
  // Clips already made stay valid; only unfinished promises are dropped.
  prepared.clear();
  // New work doesn't queue behind the cancelled jobs: a model stops at its
  // next step, but an online voice (or one already loaded) can start now.
  prepChain = Promise.resolve();
}

// Both waits below take their abort listener off again when they end
// normally: the loop's signal lives for the whole session, chapters on end,
// and every pause and heading would otherwise leave one behind.
function whilePaused(signal: AbortSignal): Promise<void> {
  if (!paused || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      signal.removeEventListener("abort", done);
      resolve();
    };
    resumeWaiters.push(done);
    signal.addEventListener("abort", done, { once: true });
  });
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

async function speakWithSystem(job: ParagraphJob, signal: AbortSignal) {
  const spans = splitSentences(job.text, job.lang);
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    const text = normalizeForSpeech(job.text.slice(s.start, s.end), job.lang, {
      numbersAsWords: true,
    });
    if (!text.trim()) continue;
    for (;;) {
      await whilePaused(signal);
      if (signal.aborted) return;
      readAloud.set({ sentence: s, progress: i / spans.length });
      const sc = new AbortController();
      sentenceAbort = sc;
      const relay = () => sc.abort();
      signal.addEventListener("abort", relay, { once: true });
      try {
        await speakSystem(text, job.lang, readAloud.state.rate, sc.signal);
      } finally {
        signal.removeEventListener("abort", relay);
        sentenceAbort = null;
      }
      if (signal.aborted) return;
      // Stopped by pause: say the same sentence again after resume.
      if (sc.signal.aborted && paused) continue;
      break;
    }
  }
}

/** Play one clip to its end, or until `signal`. False when it can't be
 *  played at all. */
function playClip(
  job: ParagraphJob,
  part: Part,
  url: string,
  signal: AbortSignal,
): Promise<boolean> {
  const all = splitSentences(job.text, job.lang);
  const spans = all.length ? all.slice(part.from, part.to) : all;
  const total = all.length ? all[all.length - 1].end : 1;
  const before = all.length ? all[part.from].start : 0;
  const size = spans.length ? spans[spans.length - 1].end - before : total;
  audio ??= new Audio();
  const a = audio;
  a.src = url;
  a.playbackRate = readAloud.state.rate;
  (a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
  return new Promise((resolve) => {
    const onTime = () => {
      if (!Number.isFinite(a.duration) || a.duration <= 0) return;
      const p = a.currentTime / a.duration;
      const i = sentenceAtProgress(spans, p);
      readAloud.set({
        progress: Math.min(1, (before + p * size) / total),
        sentence: i >= 0 ? spans[i] : null,
      });
    };
    const finish = (ok: boolean) => {
      clipActive = false;
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnded);
      a.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
      resolve(ok);
    };
    const onEnded = () => finish(true);
    const onError = () => finish(false);
    const onAbort = () => {
      a.pause();
      finish(true);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnded);
    a.addEventListener("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    clipActive = true;
    // Paused before it got going: resuming plays it, so it hasn't failed.
    if (!paused)
      a.play().catch((e: unknown) => {
        if ((e as Error)?.name !== "AbortError") onError();
      });
  });
}

/** Make chapter (or page) `order` the current one. False when the reader
 *  has moved on while its text was being fetched. */
async function loadChapter(order: number): Promise<boolean> {
  const from = script;
  if (!from) return false;
  const mine = gen;
  let list: ParagraphJob[];
  try {
    list = await from.jobs(order);
  } catch (e) {
    // Its reader reopened the book meanwhile and closed the old file.
    if (mine === gen && script && script !== from) return loadChapter(order);
    console.error("read aloud: couldn't read page", order, e);
    list = [];
  }
  if (mine !== gen || !script) return false;
  jobs = list;
  readAloud.set({
    chapter: order,
    total: jobs.length,
    ahead: {},
    chapterTitle: from.titleOf(order),
  });
  return true;
}

async function run(startPos: number) {
  const mine = ++gen;
  loopAbort?.abort();
  const ctl = new AbortController();
  loopAbort = ctl;
  const signal = ctl.signal;
  let pos = startPos;
  // Paragraphs passed over in a row for want of a voice. An Arabic book with
  // no Arabic voice would otherwise race to its last page in silence.
  let skipped = 0;
  // Where that run of skipping began: if no voice turns up, reading waits
  // there, so choosing one starts where the reader pressed play rather
  // than a dozen paragraphs on.
  let skipFrom = pos;
  let found = false; // anything to read yet
  let emptyPages = 0;
  while (mine === gen) {
    if (pos >= jobs.length) {
      const next = readAloud.state.chapter + 1;
      const paged = script?.unit === "page";
      if (jobs.length === 0) emptyPages++;
      const atEnd = !script || next >= script.count;
      // Pictures of pages: say so rather than look on in silence.
      if (paged && (atEnd ? !found : emptyPages >= MAX_EMPTY_PAGES)) {
        pauseReadAloud();
        loopAbort = null;
        readAloud.set({ error: "noText", index: -1, pos: 0, progress: 0 });
        return;
      }
      if (atEnd) {
        stopReadAloud();
        return;
      }
      if (!(await loadChapter(next))) return;
      pos = 0;
      skipFrom = 0; // a run of skipping that crossed into this chapter
      // "Stop at the end of the chapter": wait at the next one's start.
      if (
        readAloud.state.sleep?.kind === "chapter" &&
        script?.startsChapter(next)
      ) {
        pauseReadAloud();
        loopAbort = null;
        readAloud.set({ pos: 0, index: -1, sleep: null, progress: 0 });
        return;
      }
      continue;
    }
    const job = jobs[pos];
    found = true;
    emptyPages = 0;
    const ref = voiceFor(voices.state, job.lang);
    if (!ref) {
      // The language that has no voice, so the bar offers one for it (a
      // book tagged English can be written in Arabic).
      readAloud.set({ error: "noArabicVoice", lang: job.lang });
      if (skipped === 0) skipFrom = pos;
      if (++skipped >= MAX_SKIPPED) {
        pauseReadAloud();
        loopAbort = null; // this loop is done; resume starts a new one
        readAloud.set({ pos: skipFrom });
        return;
      }
      pos++;
      continue;
    }
    skipped = 0;
    // An Edge voice chosen before (or on another device's settings) still
    // asks before the first word is sent.
    if (isEdgeRef(ref) && !hasEdgeConsent()) {
      const ok = await requestEdgeConsent();
      if (mine !== gen) return;
      if (!ok) {
        stopReadAloud();
        return;
      }
    }
    const who = voiceLabel(job.lang);
    readAloud.set({
      index: job.index,
      pos,
      lang: job.lang,
      voiceName: who.name,
      system: who.system,
      sentence: null,
      progress: 0,
      error: null,
      followNonce: readAloud.state.followNonce + 1,
      charsLeft: jobs.slice(pos).reduce((n, j) => n + j.text.length, 0),
      curChars: job.text.length,
    });
    prepareAround(pos);
    let prep: Prepared;
    try {
      prep = await prepare(job);
      // Made ready while the page before was current.
      if (mine === gen && readAloud.state.ahead[job.index] !== "ready")
        setAhead(job, "ready");
    } catch (e) {
      if (mine !== gen) return;
      // The model couldn't say it: the system voice does, and says so.
      readAloud.set({ error: String(e), system: true });
      prep = { kind: "system" };
    }
    if (mine !== gen) return;
    await whilePaused(signal);
    if (mine !== gen) return;
    if (prep.kind === "clips") {
      for (const part of prep.parts) {
        let path: string;
        try {
          path = await part.path;
        } catch (e) {
          if (mine !== gen) return;
          // A later part failed: the rest of the paragraph is skipped.
          readAloud.set({ error: String(e) });
          break;
        }
        if (mine !== gen) return;
        await whilePaused(signal);
        if (mine !== gen) return;
        const url = await clipUrl(path).catch(() => null);
        if (mine !== gen) {
          if (url) releaseClip(url);
          return;
        }
        const ok = !!url && (await playClip(job, part, url, signal));
        if (url) releaseClip(url);
        if (mine !== gen) return;
        if (!ok) {
          // Wait here and say so. Going on would run through the book, one
          // silent paragraph after another.
          console.error("read aloud: couldn't play", path);
          pauseReadAloud();
          loopAbort = null; // play starts a new loop from this paragraph
          prepared.delete(keyOf(job));
          readAloud.set({ error: "playback", progress: 0 });
          return;
        }
      }
    } else await speakWithSystem(job, signal);
    if (mine !== gen) return;
    readAloud.set({ progress: 1 });
    // Its clips are on disk now; the promise needn't be kept all session.
    prepared.delete(keyOf(job));
    if (job.heading) await sleep(HEADING_PAUSE_MS, signal);
    pos++;
  }
}

// ---------------------------------------------------------------- actions

/** A streamed book fills in its chapters as they are fetched: hand the
 *  session the newer copy, so the next chapter has its text when reached. */
export function updateReadAloudBook(b: EpubBook): void {
  if (
    script?.unit === "chapter" &&
    readAloud.state.active &&
    b.id === script.id
  )
    setScript(epubScript(b));
}

/** Load the voice that will read `b` while the reader is still looking at
 *  the page, so pressing listen doesn't wait for the model. Best effort. */
export async function warmReadAloud(b: { language?: string }): Promise<void> {
  if (!hasListened()) return;
  try {
    if (!voices.state.snapshot) await refreshVoices();
    const ref = voiceFor(voices.state, bookReadAloudLang(b.language));
    if (!ref || isSystemVoice(ref) || ref.model === EDGE_MODEL_ID) return;
    await invoke("tts_warm", { model: ref.model });
    // Opened but not listened to: let it go after a while.
    if (!readAloud.state.playing) releaseEngineSoon();
  } catch {
    /* the real request reports any problem */
  }
}

/** Start reading `b` at `chapter`, from the first speakable paragraph at or
 *  after `fromIndex` (an original paragraph index). */
export async function startReadAloud(
  b: EpubBook,
  chapter: number,
  fromIndex = 0,
): Promise<void> {
  if (!voices.state.snapshot) await refreshVoices();
  bookLang = bookReadAloudLang(b.language);
  await begin(epubScript(b), chapter, fromIndex);
}

/** Start reading a PDF or DOCX at `page`, from its first paragraph at or
 *  after `fromIndex`. */
export async function startReadAloudPages(
  p: ReadAloudPages,
  page: number,
  fromIndex = 0,
): Promise<void> {
  if (!voices.state.snapshot) await refreshVoices();
  let lang = p.lang;
  if (!lang) {
    const words = await p.paragraphs(page).catch(() => []);
    lang = detectParagraphLang(words.map((w) => w.text).join(" "), "en");
  }
  if (p.closed?.()) return;
  bookLang = lang;
  await begin(pagesScript(p), page, fromIndex);
}

async function begin(
  next: Script,
  chapter: number,
  fromIndex: number,
): Promise<void> {
  stopPlayback();
  holdEngine();
  try {
    localStorage.setItem(USED_KEY, "1");
  } catch {
    // Not remembered: the next book just isn't warmed.
  }
  setScript(next);
  paused = false;
  readAloud.set({
    ...idle(),
    active: true,
    playing: true,
    bookId: next.id,
    bookTitle: next.title,
    unit: next.unit,
    rate: readAloud.state.rate,
    lang: bookLang,
  });
  void warmReadAloud({ language: bookLang });
  // The sleep timer chosen in Settings → Read aloud → Playback.
  setSleepTimer(sleepFromDefault(readAloudPrefs.state.sleepDefault));
  if (!(await loadChapter(chapter))) return;
  const pos = Math.max(
    0,
    jobs.findIndex((j) => j.index >= fromIndex),
  );
  // Nothing here can be read (an Arabic book, no Arabic voice): open the
  // capsule with the reason instead of starting.
  if (bookLang === "ar" && !voiceFor(voices.state, "ar")) {
    paused = true;
    readAloud.set({ playing: false, error: "noArabicVoice" });
    return;
  }
  void run(pos);
}

/** Jump to the paragraph at `index` in the session's current chapter. */
export function readFrom(index: number): void {
  if (!script) return;
  const pos = jobs.findIndex((j) => j.index >= index);
  if (pos < 0) return;
  seek(pos);
}

function seek(pos: number) {
  cancelPreparations();
  stopSystem();
  audio?.pause();
  paused = false;
  holdEngine();
  readAloud.set({ playing: true, ahead: {} });
  void run(pos);
}

export async function nextParagraph(): Promise<void> {
  if (!script) return;
  if (readAloud.state.pos + 1 < jobs.length) seek(readAloud.state.pos + 1);
  else if (readAloud.state.chapter + 1 < script.count) {
    if (await loadChapter(readAloud.state.chapter + 1)) seek(0);
  }
}

export async function previousParagraph(): Promise<void> {
  if (!script) return;
  // Like a music player: early in a paragraph goes back one, later
  // restarts the one playing.
  const back = readAloud.state.progress < 0.15 ? 1 : 0;
  const pos = readAloud.state.pos - back;
  if (pos >= 0) seek(pos);
  else if (readAloud.state.chapter > 0) {
    // Past any page with nothing on it, which would only lead back here.
    do {
      if (!(await loadChapter(readAloud.state.chapter - 1))) return;
    } while (jobs.length === 0 && readAloud.state.chapter > 0);
    seek(Math.max(0, jobs.length - 1));
  } else seek(0);
}

export function pauseReadAloud(): void {
  if (!readAloud.state.active || paused) return;
  paused = true;
  audio?.pause();
  sentenceAbort?.abort();
  stopSystem();
  readAloud.set({ playing: false });
  releaseEngineSoon();
}

export function resumeReadAloud(): void {
  if (!readAloud.state.active || !paused) return;
  holdEngine();
  // No loop to wake (it stopped for want of a voice): start one if a voice
  // has been installed since, or stay put.
  if (!loopAbort) {
    if (
      script &&
      voiceFor(voices.state, jobs[readAloud.state.pos]?.lang ?? bookLang)
    ) {
      paused = false;
      readAloud.set({ playing: true, error: null });
      void run(readAloud.state.pos);
    }
    return;
  }
  paused = false;
  readAloud.set({ playing: true });
  if (audio && clipActive) void audio.play().catch(() => undefined);
  const waiters = resumeWaiters;
  resumeWaiters = [];
  for (const w of waiters) w();
}

export function toggleReadAloud(): void {
  if (paused) resumeReadAloud();
  else pauseReadAloud();
}

export function cycleRate(): void {
  const i = (RATES as readonly number[]).indexOf(readAloud.state.rate);
  setRate(RATES[(i + 1) % RATES.length]);
}

export function setRate(rate: number): void {
  try {
    localStorage.setItem(RATE_KEY, String(rate));
  } catch {
    // Private mode or full storage: the rate just isn't remembered.
  }
  if (audio) audio.playbackRate = rate;
  readAloud.set({ rate });
}

/** Read the current language with another voice, from the start of the
 *  paragraph being spoken, so the change is heard at once. */
export async function changeVoice(
  lang: ReadAloudLang,
  ref: VoiceRef,
): Promise<void> {
  try {
    await assignVoice(lang, ref);
  } catch (e) {
    // Say why instead of a tap that seems to do nothing.
    console.error("read aloud: couldn't change voice", e);
    readAloud.set({ error: String(e) });
    return;
  }
  const s = readAloud.state;
  if (!s.active || !script) return;
  if (s.lang === lang || (s.lang === null && bookLang === lang)) {
    readAloud.set({ error: null });
    seek(s.pos);
  }
}

export function setSleepTimer(
  t: { kind: "minutes"; minutes: number } | { kind: "chapter" } | null,
): void {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
  if (t?.kind === "minutes") {
    const ms = t.minutes * 60_000;
    sleepTimer = setTimeout(() => {
      sleepTimer = null;
      pauseReadAloud();
      readAloud.set({ sleep: null });
    }, ms);
    readAloud.set({ sleep: { ...t, endsAt: Date.now() + ms } });
  } else readAloud.set({ sleep: t });
}

/** Push a running minutes timer `minutes` later. */
export function extendSleepTimer(minutes: number): void {
  const t = readAloud.state.sleep;
  if (t?.kind !== "minutes") return;
  const left = Math.max(0, t.endsAt - Date.now()) + minutes * 60_000;
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => {
    sleepTimer = null;
    pauseReadAloud();
    readAloud.set({ sleep: null });
  }, left);
  readAloud.set({
    sleep: { ...t, minutes: t.minutes + minutes, endsAt: Date.now() + left },
  });
}

/** Jump to a position among the chapter's speakable paragraphs. */
export function seekTo(pos: number): void {
  if (!script || jobs.length === 0) return;
  seek(Math.max(0, Math.min(jobs.length - 1, pos)));
}

function stopPlayback() {
  gen++;
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
  loopAbort?.abort();
  loopAbort = null;
  cancelPreparations();
  stopSystem();
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
  }
  const waiters = resumeWaiters;
  resumeWaiters = [];
  for (const w of waiters) w();
}

export function stopReadAloud(): void {
  stopPlayback();
  setScript(null);
  jobs = [];
  paused = false;
  readAloud.set({ ...idle(), rate: readAloud.state.rate });
  releaseEngineSoon();
}

/** The reader is closing `owner`, a page source. While a session still reads
 *  from it (the reader went to Settings to change the voice), it is kept, and
 *  `release` runs when the session is done with it. False: close it now. */
export function keepForReadAloud(owner: object, release: () => void): boolean {
  if (!script || script.owner !== owner) return false;
  script.release = release;
  return true;
}

/** The book being read has been opened or laid out again: read on from the
 *  new pages. A DOCX in another font has other pages, so the paragraph being
 *  spoken is found again and started over. */
export async function adoptReadAloudPages(p: ReadAloudPages): Promise<void> {
  if (script?.unit !== "page" || script.id !== p.id || script.owner === p.owner)
    return;
  const next = pagesScript(p);
  setScript(next);
  const { chapter, index } = readAloud.state;
  const page = Math.min(
    (index >= 0 ? p.pageOf?.(index) : undefined) ?? chapter,
    p.pageCount - 1,
  );
  const mine = gen;
  let list: ParagraphJob[];
  try {
    list = await next.jobs(page);
  } catch {
    return;
  }
  if (mine !== gen || script !== next || readAloud.state.chapter !== chapter)
    return;
  if (
    page === chapter &&
    list.length === jobs.length &&
    list.every((j, i) => j.index === jobs[i].index)
  )
    return;
  gen++;
  loopAbort?.abort();
  loopAbort = null;
  cancelPreparations();
  jobs = list;
  const pos = Math.max(
    0,
    jobs.findIndex((j) => j.index >= index),
  );
  readAloud.set({
    chapter: page,
    chapterTitle: next.titleOf(page),
    total: jobs.length,
    pos,
    ahead: {},
  });
  if (!paused) seek(pos);
}

/** The first paragraph (original index) whose box is on screen: where
 *  "Read aloud" starts when the reader hasn't picked a paragraph. */
export function firstVisibleParagraph(top = 40): number {
  const els = document.querySelectorAll<HTMLElement>("[data-p-index]");
  const h = window.innerHeight;
  const w = window.innerWidth;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.bottom > top && r.top < h - 40 && r.right > 0 && r.left < w) {
      return Number(el.dataset.pIndex) || 0;
    }
  }
  return 0;
}

// Development only: when this file is hot-reloaded, the old copy's audio
// element and play loop would keep going beside the new one's, and two
// voices read at once. Stop the old copy before it is replaced.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stopReadAloud();
    audio?.pause();
    audio?.removeAttribute("src");
  });
}
