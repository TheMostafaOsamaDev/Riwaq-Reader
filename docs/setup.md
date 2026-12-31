# Setup

How to build and run Riwaq. For Android, read this page and then
[`ANDROID.md`](./ANDROID.md).

## What you need

| Tool | Version | Notes |
|---|---|---|
| Node | 20 or newer | CI uses 20 |
| pnpm | 9 | What CI uses |
| Rust | pinned in `rust-toolchain.toml` | rustup installs it by itself |

Plus the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your
system:

- **Linux**: `webkit2gtk-4.1`, `libsoup-3.0`, `librsvg2`, `libappindicator`,
  `patchelf`, with their `-dev` packages where your distribution splits them
- **macOS**: Xcode Command Line Tools
- **Windows**: the WebView2 runtime, and Visual Studio Build Tools with "Desktop
  development with C++"

## Run it

```bash
pnpm install
pnpm tauri dev      # the desktop app, with hot reload
pnpm dev            # only the UI, in a browser at http://localhost:1420
pnpm android:dev    # Android
```

The browser is handy for layout work, but nothing that uses files, the network or
native code works there.

**A dev build uses your real library.** It has the same identifier as the installed
app, so both read and write the same data. To keep them apart on Linux, start it
with another data folder:

```bash
XDG_DATA_HOME=/tmp/riwaq-dev pnpm tauri dev
```

## Build it

```bash
pnpm tauri build    # bundles land in src-tauri/target/release/bundle/
```

You get `.deb`, `.rpm` and `.AppImage` on Linux, an `.exe` installer on Windows,
and `.app` and `.dmg` on macOS. The build also tries to sign updater files. Without the
key described in [`RELEASING.md`](./RELEASING.md) it ends with an error about a
missing private key, after the bundles are made.

A normal build downloads a prebuilt ONNX Runtime for read aloud. Releases compile
it with `scripts/build-onnxruntime.sh`, which you only need for release-like
builds.

A `.dmg` you send to someone else is blocked by macOS until they allow it, because
Riwaq isn't signed with an Apple Developer ID.

## Icons

Every icon is drawn from `src-tauri/icons/source/phoenix.svg`. After changing it:

```bash
python3 scripts/app-icons.py
```

It needs `rsvg-convert` (`librsvg2-bin` on Debian, `librsvg` elsewhere) and
Pillow. It also writes the README icons, the store icons and the paths the app
draws its logo from.

Don't run `pnpm tauri icon`: it draws the same full square for every platform.
The script's header says what each one needs.

## Problems

- **`ERR_PNPM_IGNORED_BUILDS`**: check that `pnpm-workspace.yaml` is present and
  unchanged. It approves esbuild's install step.
- **`webkit2gtk` errors on Linux**: install the `4.1` packages. `4.0` is for
  Tauri 1.
- **"SDK not found" on Android**: export `ANDROID_HOME` in the same shell you run
  pnpm from.
- **An empty window in dev**: something else may be using port 1420.

## Testing "Open with"

### macOS

macOS only offers installed apps, so build and install first:

```bash
pnpm tauri build --bundles app
ditto src-tauri/target/release/bundle/macos/Riwaq.app /Applications/Riwaq.app
```

Quit Riwaq, so that this tests a cold start, and open a book:

```bash
open -a Riwaq ~/Downloads/test.epub
```

Do it twice. The second time should open the same book at the same place and not
add a copy.

### Android

```bash
adb shell am start -a android.intent.action.VIEW \
  -d "file:///sdcard/Download/test.epub" -t application/epub+zip \
  -n com.riwaq.reader/.MainActivity
```

Run it once with the app closed (cold, `onCreate`) and once with it
foregrounded (warm, `onNewIntent`) — they are different code paths.

Two VIEW intent-filters exist, not one: many file managers report a
`.epub` as `application/octet-stream`, so the MIME-typed filter misses the
common case and a `pathPattern` filter covers it. Test with a real file
manager, not only `adb`.

### Windows and Linux

Not tested by hand yet. Files arrive as command-line arguments, and
`tauri-plugin-single-instance` passes them to a window that is already open.

### Drag and drop

Desktop only. A dropped folder is read one level deep.
