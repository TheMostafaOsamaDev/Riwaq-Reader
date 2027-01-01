# Architecture

Riwaq is one React app inside a Tauri 2 shell, on desktop and on Android. This
page covers what spans several files. Most modules open with a comment that
explains them in detail, so read that next.

## The two halves

```
┌──────────────── webview ────────────────┐      ┌─────────── Rust ───────────┐
│ React 19 + TypeScript                   │      │ src-tauri/src              │
│   screens, readers, panels              │invoke│   file staging, zip access │
│   parsing: EPUB, DOCX, PDF (pdf.js)     │─────▶│   HTTP for the Store       │
│   stores: library, queue, voices, …     │◀─────│   chapter downloads        │
│   extensions (loaded at runtime)        │events│   read-aloud voices        │
└──────────────────┬──────────────────────┘      │   updates, notifications   │
                   │ asset:// (covers, audio)    └─────────────┬──────────────┘
                   ▼                                           │ JNI (Android)
             app-data folder ◀─────────────────────────────────┤
                                                               ▼
                                                  Kotlin: services, updater,
                                                  media controls, folder picker
```

The webview owns the logic and the UI. Rust does what a webview can't, or does
badly: large files, network requests without CORS, and native voices.

### Keep large data out of the bridge

On Android, Tauri can't send a request body, so a `Uint8Array` passed to
`invoke` becomes one JSON number per byte, on the page's only thread. Above
about 128 MB it throws; well below that it freezes the app.

- Picked files are copied by Rust and never read in JS (`store/nativeStaging.ts`,
  `archive.rs`).
- Chapter pictures go from the network to disk in Rust (`downloads.rs`).
- Write text with `lib/writeText.ts`, not the fs plugin's `writeTextFile`,
  anywhere that is large or runs often.
- Audio is written to a file and played through `asset://`.

## Source layout

| Folder | What is in it |
|---|---|
| `src/App.tsx` | The open book, and which screen and shell to show |
| `src/components/` | Screens and shared UI. `library/`, `novel/`, `sheet/`, `update/`, `downloads/`, … |
| `src/reader/` | Reader behaviour: `scroll/` (flowing text), `fixed/` (PDF and DOCX pages), `chrome/` (bars, focus mode), `selection/` |
| `src/panels/` | Contents, highlights, settings, progress |
| `src/epub/`, `src/docx/`, `src/pdf/` | Parsing each format |
| `src/store/` | Everything saved to disk, the download queue, navigation, updates |
| `src/extensions/` | Installing and loading Store extensions |
| `src/sources/` | The Source interface and its bridge to the network |
| `src/readAloud/` | The read-aloud controller, player and text clean-up |
| `src/profile/` | Reading activity, goals, history export |
| `src/lib/diagnostics/` | The log people can export |
| `src/styles/` | Design tokens, motion, global CSS |
| `src/i18n/` | `en.ts`, and `ar.ts` typed against it |
| `src-tauri/src/` | Rust commands, registered in `lib.rs` |
| `src-tauri/gen/android/` | The Android project. Committed and edited by hand |

## State and navigation

There is no state library and no router.

- **Stores** are plain modules read with `useSyncExternalStore`. New ones should
  use `createStore` from `store/updateStore.ts`. They live outside React because
  work such as an import has to survive its screen closing.
- **Navigation** is `store/navigation.ts`, on top of the browser History API.
  That is what makes Android's Back button work. The current snapshot alone
  decides what is on screen, so don't keep a second copy in a component. Sheets
  add a *layer* to the history so that Back closes them first.
- **Preferences** are in `localStorage` (`hooks/useTweaks.ts`).

`App.tsx` uses the phone UI below 720 px, or on a touch device with a short
screen. That is a layout choice only. To ask which system the app runs on, use
the os plugin's `platform()`.

## What is on disk

Under the app-data folder:

```
riwaq/
├── library.json              index of every book; draws the library
├── shelves.json
├── downloadQueue.json
├── books/<id>/
│   ├── state.json            position, highlights, reader theme, zoom
│   ├── cover.<ext>           plus a small thumbnail
│   ├── book.json             EPUB: parsed text. PDF/DOCX: description
│   ├── book.epub             the original, kept for its pictures and cover
│   ├── images.json           EPUB: where each picture is inside book.epub
│   ├── book.pdf              PDF
│   ├── content.html          DOCX, plus images/
│   └── source.json           Store novel, plus chapters/
├── staging/                  imports in progress; swept at launch
├── extensions/               see store-feature/extensions.md
├── voices/                   see features/read-aloud.md
└── profile/                  reading activity and profile
```

The disk is the truth. `store/libraryCache.ts` keeps a copy of the library in
`localStorage` only so that the first screen can appear at once.

### Rules that protect people's books

- Change `library.json` only inside `withIndexLock` (`store/indexLock.ts`), and
  `state.json` only through its own per-book queue in `library.ts`. Both files
  are read, changed and written back, so two overlapping writers lose data.
- Await `migrateLegacyRoot()` before reading or writing app-data. Older versions
  used other folder names, and a write that runs first can replace real data
  with defaults.
- Take folder names from `store/paths.ts`.
- Don't start a file or folder name with a dot. The fs plugin's scope refuses
  those on every system except Windows.

## Importing a book

1. Rust copies the picked file into `staging/` and hashes it.
2. The format is detected from the bytes (`store/bookFormat.ts`), because an
   Android content URI often has no file extension.
3. A hash already in the library opens that book instead of adding a copy.
4. By format:
   - **EPUB**: Rust reads only the text entries out of the zip, and
     `epub/parser.ts` builds the chapters. Pictures stay in the archive until a
     chapter needs them (`store/epubImages.ts`).
   - **DOCX**: mammoth converts it to HTML in a worker.
   - **PDF**: pdf.js asks for byte ranges, so the file is never held in full
     (`pdf/rangeSource.ts`).
5. The staged file is renamed into `books/<id>/`, then the book is added to the
   index.

Books opened from outside the app (Open with, Share, drag and drop) go through
`store/backgroundImport.ts`, which keeps running whatever screen is open.

## The readers

| | Flowing text | Fixed pages |
|---|---|---|
| Used for | EPUB, Store novels, DOCX in text mode | PDF, DOCX in page mode |
| Components | `DesktopReader`, `MobileReader`, `SourceStreamReader` | `FixedPageReader`, `FixedPageViewer` |
| Position | chapter + paragraph + offset | page + offset, or a DOCX block id |
| Highlights | paragraph index + range | page or block + range |

- `SourceStreamReader` keeps its position in `localStorage`, not `state.json`.
- An EPUB's own styles are dropped so that the reader's font, size, spacing and
  direction always apply.
- `FixedPageSource` hides the difference between a PDF canvas and DOCX HTML.
- A DOCX can switch mode. `docx/modeSwitch.ts` and `docx/highlightBridge.ts`
  carry the position and highlights across.

## When something goes wrong

- `AppErrorBoundary` and `ReaderErrorBoundary` catch render errors.
- Launch marks are written to `localStorage`, not through Tauri. The fault they
  look for is the Tauri bridge hanging, and a log that uses the bridge can't
  record that (`lib/diagnostics/breadcrumbs.ts`).

## Decisions worth knowing

| Decision | Why |
|---|---|
| EPUB parsing stays in TypeScript | A Rust copy would repeat a lot of tested rules, and the two would drift apart. Rust handles the heavy bytes instead. |
| PDF text never reflows | A PDF holds positioned glyphs, not paragraphs. Columns mix together and Arabic would have to be rebuilt. |
| Opening the same file twice reuses the book | Otherwise each copy gets its own position and highlights. |
| Deleting a shelf keeps its books | A shelf is only a grouping. |
| Changing a library filter is not a Back step | It isn't a place you went to. |
| Book text, titles and site content are not translated | Only the app's own words are. |
| Extensions are not sandboxed | They need real code. The app asks before adding a repository. |
| On Linux the app draws its own title bar | The system's wears the desktop's colours and the app's icon. It is a real GTK bar (`title_bar.rs`), so the page's coordinates don't change. GTK takes one only before the window is shown, so `tauri.linux.conf.json` creates it hidden. Where the window manager would add a second bar, the system's is kept. |
| On Linux files open in the desktop's own window | The dialog plugin's default is always GTK's. Its `xdg-portal` feature asks the desktop, and falls back to zenity. |
| `.deb`, `.rpm` and Android don't use Tauri's updater | It doesn't support them. Android has [its own](./ANDROID.md#in-app-updates). |
