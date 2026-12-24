# Read aloud: voice manifest, `TtsEngine`, and the voices page

Status: design approved 2026-12-17, nothing implemented. A runtime spike
(Phase 0) comes first.
Owner: Mostafa Osama
Mockup: approved and then removed. The visual design is described in full in
"The Read aloud settings page" and "Read aloud in the reader" below.

Scope: an on-device, free, natural-sounding read aloud for Arabic and English.
Voices are downloaded on demand from a model catalogue (the **manifest**) and
managed on a new **Read aloud** settings page. Synthesis sits behind one
engine interface, so the candidate models can be compared in the real app and
more than one can be used at a time: one voice per language.

Touches (when built):
- `src-tauri/src/tts/` (new): manifest, model store, downloader, runtimes, engine registry, synth cache.
- `src-tauri/src/lib.rs`: register the `tts_*` commands.
- `src/readAloud/` (new): controller, queue, language router, Arabic normaliser, players.
- `src/store/voices.ts` (new): installed voices and assignments in the webview.
- `src/components/SettingsPage.tsx` and `SettingsSection.tsx`: new `readAloud` category.
- `src/components/BookBody.tsx`: spoken-paragraph and sentence highlighting, the margin thread.
- `src/reader/chrome/`: the read aloud capsule.
- `src/i18n/en.ts` and `ar.ts`.

## Goals

1. **Arabic and English first.** Both are primary. Neither is a fallback.
2. **No cost.** No paid API, no per-character fee, no server-side inference,
   no bandwidth bill. Model files come from the authors' own hosting (Hugging
   Face). Riwaq hosts only a few kilobytes of manifest JSON.
3. **Not robotic.** Quality is judged by ear on real books, so the design
   lets several candidate models live side by side and be switched in the
   reader.

## Non-goals (v1)

- Voice cloning, or any user-supplied voice.
- Generating audio for a whole book ahead of time, or exporting audio files.
- Reading PDFs or fixed-layout DOCX pages. Reflowable books only, where text
  is already `{ text }` paragraphs.
- Dialect choice inside a model. A dialect is a separate manifest entry if a
  model ships one.

## Facts from the codebase this design rests on

- Books are `EpubChapter.paragraphs: ChapterItem[]`, where text items are
  `{ text, level? }` and highlights anchor to the item's index. Read aloud uses
  the same index, so "the spoken paragraph" is `(chapterIndex,
  paragraphIndex)`, the same coordinate highlights use. `BookBody.tsx` drops a
  repeated title paragraph but keeps original indices, and the reader must do
  the same.
- `EpubBook.language` (BCP-47 from the OPF) is the default language when a
  paragraph's own script is ambiguous.
- Rust already does CORS-free HTTP (`reqwest` + rustls), resumable `Range`
  downloads (the Android APK updater), and minisign verification (the
  updater's `pubkey`). The downloader reuses those patterns.
- The release profile is size-tuned for the Android `.so`, and F-Droid builds
  from source reproducibly. **Any inference runtime linked into the app must
  build from source in the F-Droid recipe.** A prebuilt `libonnxruntime.so`
  downloaded at build time will not be accepted. This is the main risk, and
  Phase 0 exists to settle it.

## Shape

```
┌──────────────────────────── webview (React) ───────────────────────────────┐
│ Settings ▸ Read aloud             Reader                                   │
│  voices page ──┐                   capsule ─┐   BookBody (margin thread)    │
│                ▼                            ▼          ▲                    │
│        store/voices.ts         readAloud/controller ───┘                    │
│        (installed, assign)       ├─ router (paragraph → language → voice)   │
│                                  ├─ normaliser (Arabic / English text)      │
│                                  ├─ queue (current + 2 ahead, cancel)       │
│                                  └─ players: ClipPlayer | SystemPlayer      │
└───────────────┬──────────────────────────────┬─────────────────────────────┘
                │ invoke tts_* / events         │ <audio src=asset://…wav>
┌───────────────▼──────────────── Rust (src-tauri/src/tts) ───────────────────┐
│ manifest.rs   fetch + verify + cache the catalogue                           │
│ store.rs      $APPDATA/riwaq/voices/  installed.json, files, delete          │
│ download.rs   .part + Range resume + sha256 + atomic rename + progress events│
│ engine.rs     trait TtsEngine, trait Runtime, registry by runtime kind       │
│ runtimes/     vits (Piper), kokoro, f5 (SILMA/Habibi), chatterbox, …         │
│ cache.rs      $APPCACHE/riwaq/tts/<key>.wav, LRU by bytes                     │
└──────────────────────────────────────────────────────────────────────────────┘
```

Three principles:

- **The manifest describes models. The app ships runtimes.** A model is only
  usable if the installed app has a runtime for its `runtime.kind`. A manifest
  entry naming an unknown kind is shown as "Needs a newer Riwaq", never
  hidden. Users see that it exists, and nothing breaks.
- **Inference runs in Rust, not the webview.** The same code serves desktop
  and Android, it runs off the UI thread, and there's no 100 MB WASM heap
  inside the webview. ONNX Runtime Web was considered and rejected for v1:
  WebGPU is unavailable in Android WebView and WKWebView, and WASM on CPU is
  several times slower than native.
- **Audio crosses to the webview as a file, not as IPC bytes.** Rust writes a
  WAV to the synth cache and returns its path. The webview plays it through
  `convertFileSrc`, which the asset protocol already supports once
  `$APPCACHE/riwaq/**` is added to `assetProtocol.scope`. The cache then needs
  no extra handling: a re-read paragraph is a cache hit.

## The manifest

### Where it lives

- Canonical URL: `https://raw.githubusercontent.com/TheMostafaOsamaDev/Riwaq-Reader/main/voices/manifest.json`,
  with its minisign signature at `manifest.json.minisig` next to it. If the
  site later serves the manifest, only the URL changes.
- A **bundled copy** ships in the app (`src-tauri/resources/voices-manifest.json`),
  so the page works offline on first launch. The fetched copy is cached in
  `$APPDATA/riwaq/voices/manifest.json`. The page uses whichever of the
  bundled or cached copies has the higher `revision`.
- It is refreshed when the Read aloud page opens, at most once every 6 hours,
  and never in the background.

### Trust chain

1. The manifest is signed with minisign, the same tool as the updater, under a
   separate key pair so a leaked voices key can't sign an app update. The app
   embeds the public key.
2. Every file entry pins a `sha256` and `bytes`, and every URL pins an
   immutable revision. Hugging Face URLs use a commit hash, never `main`, for
   example `…/resolve/<commit>/model.onnx`.
3. A file that fails its hash is deleted and the model is marked failed. The
   user is told "the file check didn't match" and can retry.

So a compromised mirror or a rewritten upstream branch can, at worst, cause a
failed download. It can never cause a different model to load.

### Schema (v1)

```jsonc
{
  "schema": 1,                       // bump only on breaking change; app ignores higher majors
  "revision": 7,                     // monotonically increasing; newest wins
  "updated": "2026-12-17",
  "models": [
    {
      "id": "piper-ar-kareem-medium", // stable forever; used in installed.json and assignments
      "name": "Kareem",
      "family": "Piper",
      "version": "1.0.0",             // a new version is a new download; old one deleted after swap
      "status": "candidate",          // "recommended" | "candidate" | "retired"
      "runtime": {
        "kind": "vits",               // which Runtime loads it
        "minApp": "0.9.0"             // app versions below this show "Needs a newer Riwaq"
      },
      "languages": [
        { "tag": "ar", "variety": "msa", "region": "JO" }
      ],
      "voices": [                      // models with speaker ids list them; single-speaker = one entry
        { "id": "default", "name": "Kareem", "gender": "male" }
      ],
      "frontend": {
        "arabicDiacritics": "required", // "required" | "helps" | "ignored"
        "requires": ["ar-diacritizer-v1"] // other manifest ids installed alongside (dependency)
      },
      "files": [
        {
          "path": "model.onnx",
          "url": "https://huggingface.co/rhasspy/piper-voices/resolve/<commit>/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx",
          "sha256": "…",
          "bytes": 63201294
        },
        { "path": "model.onnx.json", "url": "…", "sha256": "…", "bytes": 4890 }
      ],
      "license": {
        "spdx": "MIT",                  // of the WEIGHTS, checked by hand per entry; code license is irrelevant here
        "url": "https://huggingface.co/rhasspy/piper-voices",
        "attribution": "Piper voices by Rhasspy",
        "commercial": true              // false = entry rejected by CI (see "Manifest rules")
      },
      "requirements": {
        "platforms": ["macos", "windows", "linux", "android"],
        "minRamMb": 1024,
        "accel": "none"                 // "none" | "recommended" | "required" (GPU)
      },
      "perf": {                         // measured by us in Phase 3, shown on the card; absent = "not measured"
        "rtfDesktop": 0.05,             // real-time factor: seconds of compute per second of audio
        "rtfAndroid": 0.4
      },
      "sample": { "url": "…/sample-ar.ogg", "sha256": "…", "bytes": 81234 },
      "sampleRate": 22050
    }
  ]
}
```

### Manifest rules (enforced by a CI check on the manifest file)

- `id`s are unique, kebab-case, and never reused after retirement.
- Every URL is `https` and contains a commit hash. No `main` and no `latest`.
- `license.commercial` must be `true`. CC-BY-NC, CPML and similar are
  rejected. This keeps Riwaq's own license, and F-Droid, clean. Fasih
  (CPML) and the unified Habibi model (CC-BY-NC-SA) are excluded by this rule.
  Habibi's single-dialect Apache-2.0 models are allowed.
- No gated repos: CI does an anonymous `HEAD` on every URL and expects a
  `200` or `302`.
- `requires` must reference ids in the same manifest, with no cycles.

### Local state

```
$APPDATA/riwaq/voices/
├── manifest.json            # last good fetched copy
├── installed.json           # { schema:1, models: { "<id>": { version, installedAt, bytes } },
│                            #   assign: { "ar": VoiceRef, "en": VoiceRef } }
└── models/<id>/<version>/   # files exactly as `files[].path`
$APPCACHE/riwaq/tts/         # synth cache, safe to wipe at any time
```

`VoiceRef = { model: string, voice: string } | { system: true, voiceURI?: string }`.

Installs are atomic: files download as `<path>.part` into
`models/<id>/<version>.tmp/`. After every hash passes, the directory is
renamed to `<version>` and `installed.json` is rewritten. A crash mid-download
leaves only a `.tmp` folder, which is swept on the next launch, so
`installed.json` never lies.

Deleting a model that's assigned to a language reassigns that language to
the system voice and says so in a toast. Deleting a dependency that another
installed model `requires` is blocked, and the page names the model that
depends on it.

## `TtsEngine`: the Rust side

```rust
/// One loaded model, ready to speak. Created by a Runtime; held by the
/// registry while assigned to a language and evicted when RAM is tight.
pub trait TtsEngine: Send + Sync {
    fn model_id(&self) -> &str;
    fn sample_rate(&self) -> u32;

    /// Text in, PCM out. `text` has already been normalised by the webview
    /// (see "Text frontend"); the engine does its own phonemisation.
    /// Must poll `cancel` between internal chunks: the reader cancels
    /// on page turn, seek, or voice change, and a 6-second paragraph on
    /// a slow phone must not keep a core busy after it stopped mattering.
    fn synthesize(&self, req: &SynthRequest, cancel: &CancelToken)
        -> Result<Pcm, TtsError>;
}

pub struct SynthRequest<'a> {
    pub text: &'a str,
    pub lang: LangTag,          // "ar" | "en": selects phonemiser and speaker on multilingual models
    pub voice: &'a str,         // manifest voices[].id
}

pub struct Pcm {
    pub samples: Vec<f32>,      // mono
    pub sample_rate: u32,
    /// Optional per-sentence start offsets, in samples, when the runtime
    /// can report them (VITS durations can; diffusion models can't).
    /// The webview falls back to estimating from character counts.
    pub marks: Vec<SentenceMark>,
}

/// One per `runtime.kind`. Compiled in, never downloaded.
pub trait Runtime: Send + Sync {
    fn kind(&self) -> &'static str;                    // "vits", "kokoro", "f5", …
    fn supported(&self) -> Result<(), Unsupported>;   // e.g. f5 on Android → Err
    fn load(&self, dir: &Path, entry: &ModelEntry)
        -> Result<Box<dyn TtsEngine>, TtsError>;
}

pub enum TtsError {
    NotInstalled, Unsupported(String), Load(String),
    Synth(String), Cancelled, OutOfMemory,
}
```

Rules:

- **Speed is not a synthesis parameter.** Playback rate is applied in the
  webview (`HTMLAudioElement.playbackRate` with `preservesPitch`). One cached
  clip then serves every speed, and changing speed mid-paragraph is instant.
  If pitch-preserved speed-up sounds bad above 1.5× in testing, models that
  support native `length_scale` (VITS, Kokoro) can take an optional
  `speed` field later, as an extra cache-key component.
- **Engine registry:** loaded engines are an LRU keyed by model id, capped at
  2 on Android and 3 on desktop. Assigning a model to a language warms it,
  and unassigned engines are unloaded after 2 minutes idle.
- **One synthesis worker per engine** (`tokio::task::spawn_blocking` behind a
  semaphore of 1). Jobs are processed in priority order: current paragraph,
  then next, then the one after. A newer job for the current paragraph
  preempts and cancels the others.
- **Cache key:** `sha256(model_id ‖ model_version ‖ voice ‖ lang ‖ normalised_text)`.
  A WAV of 16-bit PCM is written to `$APPCACHE/riwaq/tts/<key>.wav`. The cache
  is LRU-trimmed to 300 MB on desktop and 120 MB on Android. A paragraph is
  usually 5–30 s, or about 0.2–1.3 MB at 22 kHz.

### Commands and events

| Command | Args | Returns |
|---|---|---|
| `tts_manifest` | `{ refresh: bool }` | merged manifest + `{ id → "installed" \| "available" \| "unsupported" \| "unfit" }` |
| `tts_install` | `{ id }` | `()`; progress on event `tts://install` `{ id, bytes, total, phase: "download"\|"verify"\|"done"\|"failed", error? }` |
| `tts_cancel_install` | `{ id }` | `()`; keeps `.part` files for resume |
| `tts_delete` | `{ id }` | `{ freedBytes, reassigned: LangTag[] }` |
| `tts_assign` | `{ lang, voice: VoiceRef }` | `()`; warms the engine |
| `tts_synthesize` | `{ job, model, voice, lang, text }` | `{ path, durationMs, marks, cached: bool }` |
| `tts_cancel` | `{ job }` | `()` |
| `tts_storage` | `()` | `{ modelsBytes, cacheBytes, freeBytes }` |

"unfit" means the model runs here, but `requirements.minRamMb` exceeds this
device's RAM. The page shows these models greyed out with the reason, and
lets the user install one anyway after a confirm.

## The webview side

```ts
/** Anything that can say one paragraph. Two implementations. */
interface Speaker {
  readonly ref: VoiceRef;
  /** Make the paragraph playable. Model voices synthesise to a file
   *  (cache hit is instant); the system voice resolves immediately. */
  prepare(p: ParagraphJob, signal: AbortSignal): Promise<Prepared>;
}

interface Player {
  play(prepared: Prepared, rate: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  on(e: "sentence", cb: (i: number) => void): () => void;
  on(e: "end", cb: () => void): () => void;
}
// ClipPlayer   → <audio> on asset:// WAV, sentence events from marks or char-count estimate
// SystemPlayer → speechSynthesis, sentence events from onboundary (one utterance per sentence,
//                because boundary events are unreliable for Arabic on some engines)
```

The **system voice is a `Speaker` like any other.** It is always "installed",
can't be deleted, is the default for both languages, and is the fallback when
an assigned model fails to load. There's no read aloud state without a voice.

### Controller and queue

- Each item is a `ParagraphJob { chapter, index, text, lang }`, built from the
  same filtered list `BookBody` renders, with original indices kept. Image
  items and empty text are skipped. Headings are read with a short pause after
  them.
- The window is the current paragraph plus 2 ahead, prepared in order. Page
  turns don't cancel jobs, because the reader follows the voice and not the
  page. Seeking (long-press a paragraph → "Read from here") cancels the
  window and starts a new one.
- The reader auto-scrolls to keep the spoken paragraph in view. If the user
  scrolls away, auto-follow pauses and a "Back to the voice" pill appears.
- At the end of a chapter it moves to the next chapter's first paragraph and
  keeps going, unless the sleep timer is set to "End of chapter".
- Progress (`state.json` position) is written as the voice advances, so
  closing the book mid-listen resumes where the voice was.

### Language routing

`detectLang(text, bookLang)`: count Arabic-script letters (U+0600–06FF,
0750–077F, 08A0–08FF, FB50–FDFF, FE70–FEFF) against Latin letters. If 60% or
more are one script, use that language. Otherwise use `bookLang`. The
paragraph is routed to `assign[lang]`. v1 routes whole paragraphs. Splitting
a mixed paragraph into runs is v2, and only if the candidates show it's
needed. Most books quote across languages a paragraph at a time.

### Text frontend (normalisation before synthesis)

Arabic:
- Remove tatweel (ـ) and zero-width marks. Normalise presentation forms
  (NFKC on the FB50–FEFF ranges only).
- Map Arabic-Indic digits to the reading of the number. Numbers are spoken as
  words for `vits` models, which mispronounce digits, and left as digits for
  models that read them (a per-runtime flag).
- **Diacritics:** if the model says `arabicDiacritics: "required"`, the text
  passes through the diacritizer named in `requires` (a small model run
  through the same Rust runtime) before synthesis. Text that's already
  diacritized is never re-diacritized.
- Keep `؟ ، ؛` as pause punctuation. Drop Quranic annotation marks.

English: expand a minimal set of abbreviations (Mr., Dr., St.), normalise
curly quotes, and leave the rest to the model's phonemiser.

The frontend runs in the webview because it's pure string work, unit-testable
in Vitest, and shared by the system voice. Diacritization is the exception:
it's a Rust model like any other.

## The Read aloud settings page

A new `readAloud` category in the Direction A rail, placed after Reading. It
has three blocks, all shown in the mockup:

1. **Who reads: the language plates.** Each language gets a large bookplate
   with its glyph (**ع** / **Aa**), the assigned voice's name, its voiceprint,
   and a **Change** button. Change opens a picker of installed voices that
   speak that language. The plates make the multi-model idea concrete: one
   voice per language, picked by the reader. A short line under them explains
   that "Riwaq picks the voice for each paragraph by its language."
2. **Storage strip.** One bar shows each installed model as a segment in its
   own hue, plus the synth cache and the device's free space. "Clear voice
   cache" sits at the end of the bar.
3. **Voice library.** One card per manifest entry, filterable by All /
   Arabic / English / Installed. Each card has:
   - A **voiceprint**: a mirrored waveform signature generated from the model
     id, so every voice has its own recognisable mark. The same mark appears
     on the plates and in the reader capsule, so a voice is recognisable
     everywhere without reading its name. It animates while a sample plays.
   - Name, family, languages, size, license chip, and the `candidate` badge
     ("Testing") for models still being evaluated.
   - A device-fit line: "Runs well here", "Desktop only", or "Needs 6 GB RAM".
     It comes from `requirements` and, once measured, `perf`.
   - One action that reflects the state: **Download (size)** → a progress ring
     with bytes, pause and cancel → **Preview / Delete**. Failed shows the
     reason and **Retry**. Unsupported shows "Needs a newer Riwaq" with the
     button disabled.
   - "In use · Arabic" when the model is assigned to a language.

A footer line states where files come from: "Files download from each
model's authors and are checked before use." It links to each model's
license.

On mobile, the page is the normal drill-down: the plates stack, the cards
become full-width rows, and desktop-only models are greyed out with "Not
available on phones".

## Read aloud in the reader

- **Entry points:** a headphones button in the reader bar, and "Read from here"
  in the paragraph long-press and context menu.
- **The margin thread (signature element).** Instead of only tinting the
  spoken paragraph, a thin thread runs down the inline-start margin (left in
  LTR, right in RTL) beside the text:
  - Paragraphs already read show a solid, quiet line.
  - The spoken paragraph shows an accent line that **fills downward as the
    audio plays**, a progress bar laid along the text itself. Its current
    sentence gets a soft highlight sweep.
  - Paragraphs ahead show their queue state as a pip: ● ready, a turning ◌
    while it's being prepared, and ○ waiting.
  - A small **ع** / **EN** tag marks a paragraph read by the other language's
    voice, so a voice switch is visible before it's heard.

  The thread turns the hidden pre-generation queue into something the
  reader can see. A slow model on a phone then looks like "preparing"
  instead of a broken player.
- **The capsule.** A small floating glass control at the bottom, using
  `chromeGlass` like the reader bars. It contains the current voice's
  voiceprint (live), "¶ 3 of 14", previous / play-pause / next paragraph, a
  speed chip that cycles 0.8–2.0×, a sleep timer (15 / 30 min / end of
  chapter), and close. Tapping the voice opens the per-book voice panel,
  which is a popover on desktop and a sheet on mobile. The panel has
  per-language voice switches, a speed slider, and "Manage voices".
- **When no model is installed**, play still works with the system voice.
  The capsule then shows a one-line nudge: "Using the system voice · Get a
  natural voice →", which opens the voices page.

## Background playback (Android): flagged, not designed here

The webview is suspended when the screen turns off. Listening with the screen
off needs a native foreground service with a `MediaSession`, which also gives
lock-screen and headset controls, fed by the same Rust engine. That's a
separate spec. v1 keeps the screen on while reading aloud, using the existing
`useWakeLock`. That's already flaky on some Android webviews, as the
settings redesign notes, so that work is a prerequisite for a good phone
experience.

## Initial candidate set (manifest revision 1)

Weights licences need re-checking by hand when each entry is written.
The values below are what the research found and are **not yet verified**.

| id | Languages | Runtime | Platforms | Why it's in the set |
|---|---|---|---|---|
| system | ar, en | (OS) | all | Baseline and fallback, zero download |
| piper-ar-kareem-medium | ar | vits | all | Small, fast, phone-capable. The Arabic baseline. Needs a diacritizer. |
| piper-en-lessac-high | en | vits | all | Small, fast, phone-capable. The English baseline. |
| kokoro-82m-en | en | kokoro | all | The best small English voice. Apache-2.0. |
| silma-tts-v1 | ar, en | f5 | desktop (Android TBD) | The only open bilingual Arabic/English model found. Apache-2.0 weights. The one-engine hope. |
| habibi-msa | ar | f5 | desktop | Arabic quality reference. MSA checkpoint is Apache-2.0. |
| chatterbox-multilingual | ar, en | chatterbox | desktop, GPU recommended | Expressive. MIT. About 500M params, heavy. |

`f5` and `chatterbox` only appear once Phase 0 shows an ONNX path that builds
from source. Until then, they're `status: "candidate"` with a `minApp` higher
than the shipping version, so the page shows them as "Needs a newer Riwaq".
That honestly shows what's coming.

## Phases

0. **Runtime spike (decides everything below).** Load one Piper voice and the
   SILMA ONNX export, if one can be produced, in Rust. Do this on macOS and
   on the A73. Measure the real-time factor. Settle the runtime: `ort`
   (onnxruntime) built from source, `sherpa-onnx` C API built from source,
   or pure-Rust `tract`. Check each against the F-Droid recipe and the
   `.so` size budget. Exit criteria: one runtime that builds reproducibly
   and plays a sentence on both platforms.
1. **Manifest + model store + downloader + settings page**, with only
   `system` and the two Piper voices.
2. **Reader integration:** controller, queue, router, frontend, capsule,
   margin thread, cache.
3. **Candidates:** add the Kokoro, SILMA, Habibi and Chatterbox entries.
   Fill in the `perf` numbers on real devices. Listen on real Arabic and
   English books. Promote the winners to `recommended`.
4. **Android background playback** (separate spec).

## Phase 0 findings (2026-12-17, MacBook M5 Pro; no Android device yet)

Decision taken before the spike: **no espeak-ng.** Riwaq is MIT, and Piper
(and sherpa-onnx, which bundles it) needs espeak-ng (GPL-3) to turn text
into phonemes. Linking it would make the shipped binary GPL. Piper is out
unless a non-GPL phonemiser turns up. F5-family models (SILMA, Habibi) read
characters directly and need no phonemiser.

SILMA TTS v1 (silma-ai/silma-tts @ 226dd7a):
- Upstream ships a 2.6 GB training checkpoint. The inference weights are
  163M params: 650 MB at fp32, 325 MB at fp16. SILMA's own loader uses
  `model_state_dict` (not EMA).
- Voices are reference clips (a WAV under 8 s plus its transcript), so a
  manifest "voice" is one small file.
- It uses CATT (Apache-2.0, already ONNX) for tashkeel and Vocos (MIT) as
  its vocoder.
- **ONNX export works** with DakeQQ/F5-TTS-ONNX (Apache-2.0) after one patch
  (a hard-coded hidden size of 1024; SILMA is 768). The output is
  Preprocess 56 MB + Transformer 612 MB (fp32) + Decode 58 MB, which
  includes Vocos.
- Speed: RTF = compute ÷ audio length, where lower is faster and under 1 is
  faster than real time.

  | Path | Steps | RTF |
  |---|---|---|
  | PyTorch, Apple GPU (MPS) | 16 | 0.40 |
  | PyTorch, CPU | 16 | 1.75 |
  | PyTorch, CPU | 8 | 0.89 |
  | ONNX Runtime, CPU, 8 threads | 16 | 1.27 |
  | ONNX Runtime, CPU, 8 threads | 8 | 0.70 |
  | ONNX Runtime, CoreML EP | 16 | still compiling after 10 min, abandoned |

  The ONNX RTF covers the reference clip too, because F5 regenerates the
  reference and the new text together. Longer paragraphs and shorter
  reference clips both lower it.

What this means:
- **Desktop:** viable on CPU at 8 steps with ONNX Runtime (RTF about 0.7 on
  a top-end laptop). That's not enough headroom for older laptops without
  fp16/int8 quantisation or a GPU execution provider.
- **Android:** SILMA is not viable on a phone CPU. Expect RTF 2.5 to 3.5
  even at 8 steps. Phones need a different, smaller model (none found yet
  without espeak-ng) or the system voice.
- **Runtime:** ONNX Runtime is the measured path. In Rust that's the `ort`
  crate, which must link an onnxruntime built from source for F-Droid. That
  build is the next spike. Pure-Rust `tract` is untested on these graphs.
- **Hosting:** the ONNX files are our export, not an upstream file, so they
  need a home. A Hugging Face repo under the project's account is free and
  fits the manifest's pinned-commit rule.

## Open questions

1. Does SILMA have, or can it be given, an ONNX export that runs at RTF < 1
   on a mid-range phone? If not, Arabic on phones is Piper plus a
   diacritizer until something smaller appears.
2. Which Arabic diacritizer: a small ONNX model (for example a
   Shakkala-style BiLSTM) under a permissive license? This needs its own
   search.
3. Is `preservesPitch` speed-up acceptable at 1.5–2×, or do VITS and Kokoro
   need native `length_scale`?
4. Per-book voice override (`BookState.readAloud?.assign`): wanted in v1, or
   global assignments only?

## Addendum 2026-12-20: optional online voices (Microsoft Edge)

Studied Sard (Limitless-Soul1/Sard), whose only engine is Edge's read-aloud
service. Its Arabic is better than our local models, but it needs the network
and sends the text to Microsoft. We offer it **as one more voice source, off
until chosen**, next to the local models, not instead of them.

- `src-tauri/src/tts/edge.rs` (desktop only, `msedge-tts` 0.4, MIT/Apache).
  The service only returns MP3 (`audio-24khz-48kbitrate-mono-mp3`); raw PCM
  returns nothing. Clips are cached as `<key>.mp3` + `<key>.json` (word
  timings, from `WordBoundary` events). One retry, then an error: never a
  silent swap to another voice.
- Voices are assigned as the pseudo model `{ model: "edge", voice:
  "ar-SA-HamedNeural" }`, so assignment, picker, player and preview need no new
  path. The list is the live one merged with a built-in Arabic floor (the live
  list is region-filtered).
- First pick of an Edge voice asks for consent (the text goes to Microsoft);
  the answer is kept in localStorage.
- rustls: the app links aws-lc-rs and ring, so `edge.rs` installs the
  aws-lc-rs provider once; without it rustls panics (and release builds abort).
- Not yet: Android (rustls-platform-verifier needs JNI init there), using the
  word timings for in-sentence highlighting, cross-chapter prefetch.
- Risks: unofficial endpoint (can break), unclear terms, and F-Droid is
  unaffected because the dependency is desktop-only.

The bundled manifest (`resources/voices-manifest.json`, revision 2) lists
tiny-voca Arabic (phone + desktop) and MOSS-TTS-Nano (desktop; Arabic voices
are cloned from tiny-voca's published sample clips). SILMA is not listed: it is
published only as a 2.6 GB PyTorch checkpoint, so an F5 ONNX export has to be
made and hosted before it can be.
