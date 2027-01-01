<div align="center">

<img src="docs/assets/cover.webp" width="100%" alt="Riwaq on a computer and a phone: your novels and books, read aloud to you. Free and open source, for Android, Windows, macOS and Linux."/>

# رواق · Riwaq

**A calm, offline-first e-book reader that can also read to you.** EPUB, PDF and
Word files, on Windows, macOS, Linux and Android. No accounts, no sync, no
analytics.

<p align="center">
<a href="https://github.com/TheMostafaOsamaDev/Riwaq-Reader/releases/latest"><img height="58" alt="Get it on GitHub" src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png"/></a>
<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.riwaq.reader%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FTheMostafaOsamaDev%2FRiwaq-Reader%22%2C%22author%22%3A%22TheMostafaOsamaDev%22%2C%22name%22%3A%22Riwaq%22%7D"><img height="58" alt="Get it on Obtainium" src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png"/></a>
<a href="https://rookieenough.github.io/Orion-Data/redirect.html?id=riwaq"><img height="58" alt="Get it on Orion Store" src="https://raw.githubusercontent.com/RookieEnough/Orion-Store/refs/heads/main/assets/orion-badge.png"/></a>
</p>

<sub>GitHub, Obtainium and Orion Store work today. F-Droid and Flathub are not
submitted yet; badges go up as each store goes live.</sub>

</div>

Riwaq (رواق) reads the books you already own: EPUBs, scanned PDFs, `.docx` drafts,
translated web novels, whatever language they happen to be written in. Arabic gets the same
care as English rather than a mirrored stylesheet and a shrug. Six of the sixteen bundled
faces are Naskh or Kufi, diacritics render properly, and switching the interface to العربية
moves the sidebar, flips the icons and translates every label.

## In one table

| | |
|---|---|
| Read | EPUB 2/3, PDF, `.docx`. A continuous scroll, one page, or two. Word files open either as flowing text or page-for-page, and your highlights follow you between the two. |
| Listen | Read aloud in Arabic and English, for all three formats. Download a voice once and it works offline. The page follows the line being spoken. |
| Mark | Eight highlight colours you can change later, notes, and bookmarks for chapters and PDF pages. |
| Share a line | Turn a passage into a picture: five looks, 18 backgrounds or your own photo, for a post, a square or a story. |
| Your reading | A profile with reading time, streaks, charts, a daily and a yearly goal, favorites, and every highlight you have made. |
| Store | Browse Arabic and English web novel sites inside the app and search all of them at once. Read online, download a range of chapters, or bake the lot into one EPUB. |
| Extensions | Sites install at runtime from a repository. Add your own. Nothing is compiled in. |
| Library | Shelves, filters, whole-folder import, and four styles for the Continue Reading card. |
| Themes | Light, Sepia, Dark, a true black for OLED, and High Contrast. Follow the system, or give each book its own. |
| Type | 16 bundled faces across Naskh, modern sans, Kufi and display. Size, line height, letter spacing, paragraph spacing, width, alignment, hyphenation. |
| Focus mode | Everything but the page goes, including Android's system bars. Double tap, or tap the lock, to come back. |
| Bars | On the phone, six styles for the bar under your book and three for the home screen's tabs. Settings ▸ Appearance. |
| Updates | Riwaq tells you what changed and installs it: in the app on Windows, macOS, the Linux AppImage and Android. |
| Languages | English and العربية, mirrored all the way down. |
| Privacy | No account, no sync, no telemetry. Plain JSON on your disk. |

## What it does differently

### It reads to you, in Arabic too

Pick a voice in Settings ▸ Read aloud, download it once, and Riwaq reads your EPUBs, PDFs
and Word files with nothing leaving the device. The sentence being spoken is marked and the
page follows it. On Android it carries on with the screen off, with controls on the lock
screen. Microsoft's online voices are there if you want them, and Riwaq asks first, because
they send the text to Microsoft.

![Listening to a novel, with the sentence being read marked](docs/screenshots/desktop/09-read-aloud.png)

### A line you like becomes a picture

Select a passage and choose **Create quote**. Set it as a marker, a page, a poster or a scene,
on one of 18 backgrounds, the book's own cover or a photo of yours, then copy it or save it.

![Making a picture from a line of a novel](docs/screenshots/desktop/08-quote.png)

### Your reading, kept on your device

Reading time, streaks, charts, goals, favorites and every highlight from every book, in one
place. It is never sent anywhere, and you can turn the recording off.

![The profile, with goals and reading time](docs/screenshots/desktop/10-profile.png)

### Word files are read, not converted

A `.docx` opens two ways. **Flowing text** reflows it like an EPUB — your font,
your size, your margins, chapters running one into the next. **Page for page**
keeps the document's own layout, images and tables where the author put them.
Switch between them whenever you like: your place is kept, and a highlight made
in one mode is still there, in the same words, in the other.

![A Word file in flowing text, with the mode picker open](docs/screenshots/desktop/28-docx-modes.png)

### Sources are extensions

No website is compiled into Riwaq. Each source installs from a repository and updates on
its own schedule, so when a site changes its markup it can be fixed without shipping a new
version of the app. Riwaq's own repository is set up out of the box, and you can add
others. If a repository cannot be reached, the list falls back to the copy already on your
device instead of emptying itself.

One search asks every site you have installed and shows each novel once, with the sites that
carry it.

![One search across every installed site](docs/screenshots/desktop/12-search-all.png)

An extension runs inside the app with the app's reach, so adding a repository asks you to
confirm that you trust whoever publishes it.

### Focus mode knows it is a mode

On desktop nothing is left but the page and a thin progress rail along the top, and the
toolbar comes back when the pointer nears an edge. A phone has no pointer,
so it tells you instead: entering names the mode and the gesture that leaves it, and a
small lock stays in the corner afterwards. The lock is also a button. If you never saw the
message, or a double tap does not register for you, there is still something on screen you
can press.

<table>
<tr>
<td width="33%"><img src="docs/screenshots/mobile/02-reader.png" alt="The reader on the phone"/></td>
<td width="33%"><img src="docs/screenshots/mobile/13-focus-entry.png" alt="Entering names the mode and the exit"/></td>
<td width="33%"><img src="docs/screenshots/mobile/14-focus.png" alt="At rest: the page, and a lock"/></td>
</tr>
</table>

### The size slider means one thing

Set the same pixel size in Lateef and in Readex Pro and you get noticeably different text,
because the faces carry different amounts of ink. Riwaq measures each one and corrects for
it, so 17px reads as 17px whichever of the sixteen you pick. Chapter titles follow the face
you chose too, at a fixed ratio to the body.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop/04b-fonts.png" alt="Font picker previewing both scripts"/></td>
<td width="50%"><img src="docs/screenshots/desktop/04-typography.png" alt="Typography controls"/></td>
</tr>
</table>

## Screenshots

<details>
<summary><b>Desktop</b></summary>
<br/>
<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/02-reader.png" alt="Reader"/><br/><b>Reader</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/07-passage.png" alt="A passage, and what you can do with it"/><br/><b>A passage, and what you can do with it</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/06-highlights.png" alt="Highlights and notes"/><br/><b>Highlights and notes</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/05-bookmarks.png" alt="Contents and bookmarks"/><br/><b>Contents and bookmarks</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/11-profile-highlights.png" alt="Every highlight, from every book"/><br/><b>Every highlight, from every book</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/13-novel.png" alt="A novel in the Store"/><br/><b>A novel in the Store</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/15-downloads.png" alt="Downloads"/><br/><b>Downloads</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/01-library.png" alt="The library"/><br/><b>The library</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/16-dark-reader.png" alt="Dark"/><br/><b>Dark</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/03-focus-mode.png" alt="Focus mode"/><br/><b>Focus mode</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/17-arabic-library.png" alt="Arabic, mirrored"/><br/><b>Arabic, mirrored</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/18-arabic-dark.png" alt="Arabic, dark"/><br/><b>Arabic, dark</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop/14-pdf.png" alt="PDF"/><br/><b>PDF</b></td>
    <td width="50%"><img src="docs/screenshots/desktop/28-docx-modes.png" alt="Word"/><br/><b>Word</b></td>
  </tr>
</table>
</details>

<details>
<summary><b>Android</b></summary>
<br/>
<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/01-library.png" alt="Library"/><br/><b>Library</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/02-reader.png" alt="Reader"/><br/><b>Reader</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/03-passage.png" alt="A passage"/><br/><b>A passage</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/04-quote.png" alt="Quote picture"/><br/><b>Quote picture</b></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/05-read-aloud.png" alt="Read aloud"/><br/><b>Read aloud</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/06-profile.png" alt="Profile"/><br/><b>Profile</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/07-search-all.png" alt="Search every site"/><br/><b>Search every site</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/08-novel.png" alt="Novel"/><br/><b>Novel</b></td>
  </tr>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/09-bookmarks.png" alt="Bookmarks"/><br/><b>Bookmarks</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/10-library-ar.png" alt="Arabic"/><br/><b>Arabic</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/11-reader-dark.png" alt="Dark"/><br/><b>Dark</b></td>
    <td align="center" width="25%"><img src="docs/screenshots/mobile/12-reading-sheet.png" alt="Reading settings"/><br/><b>Reading settings</b></td>
  </tr>
</table>
</details>

---

## Download

Builds are attached to each [GitHub Release](https://github.com/TheMostafaOsamaDev/Riwaq-Reader/releases).
Pick the file for your platform:

| Platform | File |
|---|---|
| **Windows** (most PCs) | `Riwaq_<ver>_x64-setup.exe` |
| **Windows on ARM** | `Riwaq_<ver>_arm64-setup.exe` |
| **macOS** (Intel **and** Apple Silicon) | `Riwaq_<ver>_universal.dmg` |
| **Linux**, Debian / Ubuntu | `Riwaq_<ver>_amd64.deb` · `_arm64.deb` |
| **Linux**, Fedora / RHEL | `Riwaq-<ver>-1.x86_64.rpm` · `.aarch64.rpm` |
| **Linux**, portable | `Riwaq_<ver>_amd64.AppImage` · `_aarch64.AppImage` |
| **Android** | `app-universal-release.apk` |

Windows ships the NSIS installer only. The `.msi` was dropped in v0.2.0 so there
is one install path and one upgrade path. If you installed v0.1.0 from the
`.msi`, uninstall it before installing a newer version.

### Android: get updates

Installed from the APK on this page, Riwaq updates itself. When a new version is
out, a small **Update available** pill appears above the library. Tap it to read
what changed, then **Update**: Riwaq downloads the APK in the background, checks
it against the release's `SHA256SUMS` and against its own signing key, and hands
it to Android's installer. Your books, highlights and reading positions stay where
they are. The first time, Android asks you to allow Riwaq to install apps
("Allow from this source"); that is a one-time switch.

Versions 0.5.3 and older can't see the update. If you have one of those,
download the new APK from this page and install it by hand once; updates arrive
in the app from then on.

How you first installed it matters only for F-Droid:

- **[Obtainium](https://github.com/ImranR98/Obtainium)** and **Orion Store**
  install the same APK from this repository, so Riwaq updates itself as above.
  Updating from either of them still works too.
- **F-Droid** builds update through F-Droid only. Riwaq shows no update prompt;
  Settings → About says where updates come from.

Either way, after an update Riwaq shows what is new in that version once.

<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.riwaq.reader%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FTheMostafaOsamaDev%2FRiwaq-Reader%22%2C%22author%22%3A%22TheMostafaOsamaDev%22%2C%22name%22%3A%22Riwaq%22%7D"><img height="54" alt="Get Riwaq on Obtainium" src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png"></a>

Open that link on the phone itself to add Riwaq to Obtainium with nothing to
type. By hand: add `https://github.com/TheMostafaOsamaDev/Riwaq-Reader` as a
**GitHub** source in Obtainium.

### First launch

The builds aren't code-signed yet, so desktop systems warn once. These steps don't recur.

<details>
<summary><b>Windows</b></summary>

SmartScreen shows *"Windows protected your PC"* → **More info** → **Run anyway**.
Or before launching: right-click the installer → **Properties** → tick **Unblock** → OK.
</details>

<details>
<summary><b>macOS</b></summary>

Gatekeeper blocks unsigned, un-notarized apps. Open the `.dmg`, drag **Riwaq** to
Applications, then **right-click the app → Open → Open**. If it still refuses, clear the
quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/Riwaq.app
```
</details>

<details>
<summary><b>Linux</b></summary>

The `.deb` / `.rpm` install and run as-is. For the AppImage, mark it executable first:

```bash
chmod +x Riwaq_*.AppImage && ./Riwaq_*.AppImage
```
</details>

<details>
<summary><b>Android</b></summary>

Sideload the APK. Your browser or file manager will ask you to allow *"install from
unknown sources"*. Later updates install from inside Riwaq; see
[Android: get updates](#android-get-updates). Play Store distribution isn't planned.
</details>

<details>
<summary><b>Verifying your download</b></summary>

Every release ships a `SHA256SUMS` manifest. Put it next to your download and check:

- Linux: `sha256sum --ignore-missing -c SHA256SUMS`
- macOS: `shasum -a 256 <file>`, then compare with the matching line in `SHA256SUMS`
</details>

### Updates

When you open it, and at most once an hour, Riwaq asks GitHub whether a newer version exists. That is a
single unauthenticated GET for one static file, `latest.json`. **Nothing about
you or your books is sent**: no identifiers, no library contents, no reading
data.

Only when a newer version exists, and only on an install that shows the offer,
Riwaq also fetches that release's notes (`whats-new.json` and its picture) so it
can show you what changed. On Android it also fetches the release's `SHA256SUMS`
and the APK's size. They are files from the same release, fetched the same way,
still with no identifiers. Nothing is downloaded until you tap Update. A store
install (F-Droid, Flathub) makes only that check.

To try versions early, turn on **Beta versions** in Settings → About. It is off
by default. Riwaq then also reads this repository's public list of releases, and
marks a beta as one wherever it offers it.

The check is always on. It is how an installed copy hears about fixes. If you
would rather it never ran, block github.com for Riwaq in your firewall; the app
is fully functional offline.

How the update is installed depends on how you installed Riwaq:

| Install | Update |
|---|---|
| Windows, macOS, Linux AppImage | In the app: **Update** in the sidebar, then **Restart now** when you are ready. |
| Android: APK from this page, Obtainium, Orion Store | In the app: download, verify, then Android's installer ([details](#android-get-updates)). |
| F-Droid, Flathub | The store updates Riwaq. No prompt in the app. |
| Linux `.deb` / `.rpm` | Riwaq tells you and opens the download page; a system package can't replace itself. |

Versions 0.5.3 and older, on desktop and Android, can't see an update. Install
the new version by hand once; after that, updates arrive in the app.

---

## Sources

Sources are extensions, published from
[Riwaq-Extensions](https://github.com/TheMostafaOsamaDev/Riwaq-Extensions), the repository
Riwaq is configured with out of the box. The roster changes there rather than here, so
**Store → Extensions** in the app is always the current list. At the time of writing it
offers:

| Extension | Site | What it carries |
|---|---|---|
| **فضاء الروايات** | [cenele.com](https://cenele.com) | Chinese and Korean web novels translated into Arabic. Some pages sit behind bot protection, so the first request to a chapter may need a session refresh. |
| **ملوك الروايات** | [kolnovel.com](https://kolnovel.com) | Arabic translations of web novels from KolNovel. |
| **بحر الروايات** | [seanovel.org](https://seanovel.org) | Korean, Chinese and Japanese web novels translated into Arabic. |
| **ديسبير** | [despair-world.com](https://despair-world.com) | Arabic translations of web novels and light novels. |
| **شمس الروايات** | [sunovels.com](https://sunovels.com) | Arabic translated and original web novels, updated daily. |
| **NovelBuddy** | [novelbuddy.me](https://novelbuddy.me) | Translated web novels and light novels in English, with new chapters every day. |
| **Novel Archive** | [novelarchive.st](https://novelarchive.st) | A large archive of English web novels and translations, gathered from many sources. |
| **chikari.moe** | [chikari.moe](https://chikari.moe) | English web novels. Novels only; the site's manga is not included. |

Riwaq hosts and redistributes nothing. The Store reads publicly available pages so you can
read them offline. Support the translators and official releases where they exist.

---

## Development

```bash
pnpm install
pnpm tauri dev          # desktop, with Vite HMR
pnpm android:dev        # Android, on a device or emulator
pnpm test               # unit tests (Vitest)
pnpm check              # format, lint, typecheck, build, test (what CI runs)
pnpm tauri build        # production bundles for the current OS
```

Vite serves on port **1420** (HMR on 1421) and a single dev server backs both the desktop
window and Android at once. For Android, the device must reach the host over your LAN, or
use `adb reverse tcp:1420 tcp:1420` on an emulator.

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers the conventions worth knowing before the first
PR. More detail lives in [`docs/`](docs/): [`setup.md`](docs/setup.md) for toolchains and
bundling, [`architecture.md`](docs/architecture.md) for module boundaries and data flow,
[`design-system.md`](docs/design-system.md) for themes, fonts and motion,
[`ANDROID.md`](docs/ANDROID.md) for the Android specifics,
[`store-feature/`](docs/store-feature/README.md) for how source extensions work, and
[`maintenance.md`](docs/maintenance.md) for the periodic housekeeping.

### Stack

- **[Tauri 2](https://tauri.app)**: desktop and mobile shell (Rust)
- **[React 19](https://react.dev)** + **TypeScript** + **[Vite](https://vite.dev)**
- **[pdf.js](https://mozilla.github.io/pdf.js/)** for PDFs, **[JSZip](https://stuk.github.io/jszip/)** for EPUB, **[Mammoth](https://github.com/mwilliamson/mammoth.js)** for `.docx`
- State persists as JSON through Tauri's filesystem plugin. No SQLite, no IndexedDB, no server

---

## Fonts

Every face ships inside the app and is served locally, so Riwaq makes no font requests at
runtime.

Bundled under the [SIL Open Font License 1.1](https://scripts.sil.org/OFL), each with its
license text alongside it in [`public/fonts/`](public/fonts):

**Readex Pro** (interface) · **Noto Naskh Arabic** · **Scheherazade New** ·
**Markazi Text** · **Mirza** · **Lateef** · **Cairo** · **Tajawal** · **Almarai** ·
**IBM Plex Sans Arabic** · **Alexandria** · **Vazirmatn** · **El Messiri** ·
**Noto Kufi Arabic** · **Changa** · **Lalezar**

Every bundled face carries its license text. Nothing ships without one.

---

## License

[MIT](LICENSE).
