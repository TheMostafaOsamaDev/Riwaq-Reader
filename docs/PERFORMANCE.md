# Performance on Android

How the app feels is measured by `scripts/perf/android.mjs`, which drives the
real app on an emulator, so a change can be compared with what came before.

## Running it

You need a rooted emulator (`adb root`) and an APK with devtools in it:

```bash
pnpm tauri android build --apk --target aarch64 --features tauri/devtools
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
node scripts/perf/android.mjs my-change            # everything
node scripts/perf/android.mjs my-change tabs       # one part
```

Parts: `start`, `scroll`, `tabs`, `downloads`, `background`. The library on the
emulator is put aside for the run and brought back at the end. The run uses its
own: 120 books, and a 2000-chapter novel served from this computer with a
200 KB picture in each chapter.

| Setting | Default | |
| --- | --- | --- |
| `SLOWDOWN` | 4 | Slows the page's CPU, to bring the emulator nearer a phone |
| `AWAY` | 30 | Seconds at the home screen. Over 300 to see Android stop the page |
| `QUEUED` | 600 | Chapters to download. About 200 a minute are used |

**Compare only runs with a similar "emulator speed".** macOS can move the
emulator to the slow cores (`ps -o pri` shows 4), and everything then takes up
to ten times as long. Measure both builds one after the other, with nothing
else running.

## December 2026

Before is 0.9.0-beta3. Both builds were run back to back with `SLOWDOWN=1` on an
emulator held to the slow cores (speed 2170–2230 ms). Not measured on a phone.

| | Before | After |
| --- | --- | --- |
| **Switching Library / Store** | | |
| Label colour starts changing | 125 ms | 37 ms |
| Label colour done | 312 ms | 217 ms |
| Longest gap between frames | 62 ms | 24 ms |
| **The same, while downloading** | | |
| Label colour starts changing | 300 ms | 25 ms |
| Label colour done | 450 ms | 205 ms |
| Longest gap between frames | 128 ms | 34 ms |
| **Downloading** | | |
| Page busy | 74% | 10% |
| Page work per chapter | 258 ms | 31 ms |
| Freezes over 50 ms, per minute | 204 | 0 |
| Chapters per minute | 172 | 200 |
| **Downloading, app not on screen** | | |
| Chapters per minute, home screen | 60 | 200 |
| Chapters per minute, screen off | 60 | 200 |
| After about five minutes away | 0 | 200 |
| **Unchanged** | | |
| Tap to first picture | 1460 ms | 1465 ms |
| Late frames scrolling the library | 0% | 0% |

What made the difference:

- **Bytes stay out of the page.** On Android, Tauri turns a byte array sent to
  Rust into one JSON number per byte, on the page's only thread. Pictures now go
  from the network to disk in Rust (`src-tauri/src/downloads.rs`), and text
  crosses as one string (`src/lib/writeText.ts`). Do not send large
  `Uint8Array`s, or use the fs plugin's `writeTextFile`, on a path that runs often.
- **The bar answers first.** A tap is shown before its page is built
  (`useTappedTab`), and the label's colour is a fade between two layers.
  `opacity` and `transform` run off the page's thread; `color` does not.
- **The library is kept, not rebuilt** (`PageSwap`'s `keep`).
- **The page is kept awake while it has work** (`MainActivity.syncPageAwake`).
  Chromium stops a hidden page after about five minutes, whatever service runs.
  The page is told it is in view, so code that means "the reader is looking" must
  ask `onScreen()` (`src/lib/onScreen.ts`), not `document.visibilityState`.

Android allows a download service about six hours a day in the background. After
that, downloads wait until the app is opened.
