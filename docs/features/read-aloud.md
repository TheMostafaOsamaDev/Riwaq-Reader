# Read aloud

Riwaq reads books aloud in Arabic and English. It is free, and by default nothing
leaves the device: people download a voice once and it runs locally.

## The voices

| Kind | Where it runs | Notes |
|---|---|---|
| Downloaded models | On the device, in Rust | Listed in the voice catalogue |
| System voice | The device's own speech | English only. The Arabic ones sounded too poor to read a book with |
| Edge voices | Microsoft's servers | Optional. The app asks first, because the text is sent to Microsoft |

Each language has one assigned voice. A paragraph is routed by its script, and a
mixed paragraph uses the book's language (`readAloud/language.ts`). Arabic with
no voice assigned is not read.

## How a paragraph is spoken

1. `readAloud/controller.ts` holds the one session. It prepares the current
   paragraph and the next two.
2. `normalize.ts` cleans the text: tatweel, presentation forms, numbers.
3. `tts_synthesize` runs the model in Rust and returns the path of an audio file
   in the cache.
4. An `<audio>` element plays the file. Speed is applied here, so one clip serves
   every speed.
5. The page follows the voice, and the reading position is saved as it goes.

A paragraph is identified by its chapter and its index in `chapter.paragraphs`,
the same as highlights. PDF and DOCX pages have no such index, so
`reader/fixed/FixedReadAloud.tsx` finds the text through the page source.

On Android the system voice, lock-screen controls and headset buttons are native
(`SpeechBridge.kt`, `MediaBridge.kt`, `ReadAloudService.kt`), because the WebView
offers none of them.

## The engines

They live in `src-tauri/src/tts/`. `RUNTIMES` in `mod.rs` lists the kinds this
build can run:

| Kind | Models | Files |
|---|---|---|
| `tinyvoca` | tiny-voca, Arabic. Small enough for any phone | `tinyvoca.rs`, `catt.rs` (vowels), `ar_phonemes.rs` |
| `moss` | MOSS-TTS-Nano, Arabic and English. Needs 4 GB of memory | `moss.rs`, `spm.rs` |
| `f5` | SILMA. Built in, but no model is listed yet | `f5.rs`, `f5_text.rs` |

- All of them use ONNX Runtime **on the CPU only**. CoreML was about a hundred
  times slower on SILMA.
- The memory arena is off (`onnx.rs`). With it on, memory grew until Android
  closed the app.
- One engine stays loaded at a time.
- **No espeak-ng.** It is GPL and Riwaq is MIT, which also rules out Piper voices.
- Release builds compile ONNX Runtime from source with
  `scripts/build-onnxruntime.sh`. F-Droid requires it, and the prebuilt libraries
  don't cover every system Riwaq supports.

## The voice catalogue

`src-tauri/resources/voices-manifest.json` lists the models. It ships inside the
app, so changing it needs a release. The types and the rules (`validateManifest`)
are in `src/readAloud/manifest.ts`:

- The model's **weights** must have an allowed licence that permits commercial
  use. Read the licence yourself; the code's licence is a different thing.
- Every file URL is `https`, contains a commit hash, and comes with its size and
  SHA-256. Never link to `main`.
- Ids are lowercase with hyphens and are never reused, because people's
  assignments refer to them.
- `requirements` sets the platforms and memory. A model whose `runtime.kind` this
  build lacks is shown as "Needs a newer Riwaq".

### Adding a voice

1. Add the entry, with `status: "candidate"`.
2. Raise `revision`.
3. If it needs a new engine, add the module and its kind to `RUNTIMES`.
4. Listen to it on real books, on a phone as well.

To test before anything is hosted, point a debug build at your own catalogue with
`RIWAQ_VOICES_MANIFEST=/path/to/manifest.json`. Its files may be served from
`http://127.0.0.1:<port>`. On a phone, put the file at
`riwaq/voices/dev-manifest.json` in the app's data.

## On disk

```
riwaq/voices/
├── installed.json             installed models, and the voice for each language
└── models/<id>/<version>/     <version>.tmp while downloading
```

A download is checked file by file and then renamed into place, so
`installed.json` never names a model that isn't complete. Unfinished ones are
cleared at launch. The audio cache is limited to 300 MB and is safe to delete.

## Edge voices

This is Microsoft's own read-aloud service, used without an official API, so it
can stop working at any time. A failure is shown as a failure and is never
covered by switching to another voice. The Edge agreement can be withdrawn in
Settings.
