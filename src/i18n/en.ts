// English UI catalog — the SOURCE OF TRUTH for message keys. Every key here
// MUST have an Arabic counterpart in ./ar.ts (the `Messages` type makes a
// missing key a compile error). Keys are flat + dot-namespaced.
export const en = {
  // common (reused across surfaces)
  "common.close": "Close",
  "notice.more": "+{n} more",
  "common.cancel": "Cancel",
  "common.back": "Back",
  "common.retry": "Retry",
  "common.confirm": "Confirm",
  "common.save": "Save",
  "common.saving": "Saving…",
  "common.undo": "Undo",
  // Display-time fallback for a blank `Book.author` — NEVER persist this
  // string itself into data (a UI-locale string baked into a data field
  // would freeze in whatever language was active at save time and stay
  // wrong forever after). Apply only at read-only display sites, e.g.
  // `book.author || tr(...)` in BookCover/Library — never in an editable
  // input's `value`.
  "common.unknownAuthor": "Unknown author",
  // Display-time (and, for the source parsers, synthesis-time — see
  // `currentUiLocale()` in cenele.ts/kolnovel-theme.ts) fallback for a title
  // that couldn't be determined (no <dc:title> in an EPUB, an unusable docx
  // filename, or a scraped novel page missing its title element). Same
  // never-persist-untranslated-English rationale as `common.unknownAuthor`.
  "common.untitled": "Untitled",

  // settings panel
  "settings.title": "Reading",
  "settings.subtitle": "Appearance & typography",
  "settings.language": "Language",
  "settings.language.auto": "Auto",
  "settings.theme": "App appearance",
  "settings.theme.hint":
    "Colours the app — navigation, menus, library and settings. The page you read has its own theme, chosen in the reader.",
  "settings.readerTheme": "Reader theme",
  "settings.readerTheme.hint":
    "The colours of this book's pages. Saved per book — other books and the app keep their own.",
  "settings.readerTheme.hint.fixed":
    "The background of this document. Saved for it alone — the app and other books keep their own.",
  "settings.readerTheme.category": "Theme family",
  "settings.readerTheme.default": "Default",
  "settings.readerTheme.cat.dark": "Dark",
  "settings.readerTheme.cat.oled": "OLED",
  "settings.readerTheme.cat.light": "Light",
  "settings.readerTheme.cat.sepia": "Sepia",
  "settings.theme.system": "System",
  "settings.theme.systemHint": "Follows your OS light / dark setting",
  "settings.theme.systemHintDevice":
    "Follows your device's light / dark setting",
  "settings.heroStyle": "Continue reading card",
  "settings.heroStyle.hint":
    "How the book you're reading appears at the top of the library",
  "settings.heroStyle.ambient": "Ambient",
  "settings.heroStyle.ambient.hint": "The cover tints the card",
  "settings.heroStyle.refined": "Refined",
  "settings.heroStyle.refined.hint": "Quiet, like the rest of the library",
  "settings.heroStyle.bookmark": "Bookmark",
  "settings.heroStyle.bookmark.hint": "Leads with where you stopped",
  "settings.heroStyle.stack": "Reading stack",
  "settings.heroStyle.stack.hint": "Also lists your other open books",
  "settings.readerBar": "Reader bar",
  "settings.readerBar.hint":
    "What sits at the bottom of the page to show and move your place.",
  "settings.readerBar.classic": "Classic",
  "settings.readerBar.classic.hint": "The slider with all its buttons",
  "settings.readerBar.labelled": "Labelled",
  "settings.readerBar.labelled.hint": "Every button says what it does",
  "settings.readerBar.capsule": "Capsule",
  "settings.readerBar.capsule.hint": "A small pill that floats",
  "settings.readerBar.status": "Status line",
  "settings.readerBar.status.hint": "Shows the time left in the chapter",
  "settings.readerBar.slider": "Slider first",
  "settings.readerBar.slider.hint": "A big slider and two buttons",
  "settings.readerBar.corners": "Corners",
  "settings.readerBar.corners.hint": "Two buttons and little else",
  "settings.homeBar": "Home bar",
  "settings.homeBar.hint":
    "How you move between Library, Store, Downloads and Settings. On phones.",
  "settings.homeBar.raised": "Raised Add",
  "settings.homeBar.raised.hint": "Named tabs, Add in the middle",
  "settings.homeBar.switch": "Switch",
  "settings.homeBar.switch.hint": "Library and Store side by side",
  "settings.homeBar.expanding": "Expanding",
  "settings.homeBar.expanding.hint": "Names the screen you are on",
  "settings.theme.light": "Light",
  "settings.theme.sepia": "Sepia",
  "settings.theme.dark": "Dark",
  "settings.theme.oled": "OLED",
  "settings.theme.contrast": "High Contrast",
  "settings.theme.contrastHint":
    "Stronger text and clearer edges, easier to see",
  // The reading themes, by id (styles/readerThemes.ts).
  "readerTheme.midnight": "Midnight",
  "readerTheme.dracula": "Dracula",
  "readerTheme.nord": "Nord Dark",
  "readerTheme.mocha": "Catppuccin Mocha",
  "readerTheme.gruvbox": "Gruvbox Dark",
  "readerTheme.ember": "Ember",
  "readerTheme.pureblack": "Pure Black",
  "readerTheme.purpleglow": "Purple Glow",
  "readerTheme.blueoled": "Blue OLED",
  "readerTheme.greenoled": "Green OLED",
  "readerTheme.classicwhite": "Classic White",
  "readerTheme.snow": "Snow",
  "readerTheme.softgray": "Soft Gray",
  "readerTheme.minimal": "Minimal",
  "readerTheme.contrast": "High Contrast",
  "readerTheme.classicsepia": "Classic Sepia",
  "readerTheme.vintage": "Vintage Paper",
  "readerTheme.antique": "Antique",
  "readerTheme.cream": "Cream",
  "settings.textColor": "Text color",
  "settings.textColor.for": "for {theme}",
  "settings.textColor.default": "Default",
  "settings.textColor.soft": "Soft",
  "settings.textColor.graphite": "Graphite",
  "settings.textColor.navy": "Navy",
  "settings.textColor.brown": "Brown",
  "settings.textColor.deep": "Deep",
  "settings.textColor.coffee": "Coffee",
  "settings.textColor.olive": "Olive",
  "settings.textColor.plum": "Plum",
  "settings.textColor.paper": "Paper",
  "settings.textColor.silver": "Silver",
  "settings.textColor.amber": "Amber",
  "settings.textColor.sage": "Sage",
  "settings.textColor.coral": "Coral",
  "settings.textColor.moon": "Moon",
  "settings.font": "Font",
  "settings.fontGroup.naskh": "Naskh · book faces",
  "settings.fontGroup.modern": "Modern sans",
  "settings.fontGroup.kufi": "Kufi",
  "settings.fontGroup.display": "Display",
  "settings.fontSize": "Font size · {n}px",
  "settings.lineHeight": "Line height · {n}",
  "settings.letterSpacing": "Letter spacing · {n}em",
  "settings.contentWidth": "Content width · {n}%",
  "settings.alignment": "Alignment",
  "settings.align.auto": "Auto",
  "settings.align.left": "Left",
  "settings.align.justify": "Justify",
  "settings.align.right": "Right",
  "settings.readingMode": "Reading mode",
  "settings.mode.paginated2": "Two pages",
  "settings.mode.paginated1": "Single page",
  "settings.mode.scroll": "Scroll",
  "settings.on": "On",
  "settings.off": "Off",

  // fixed-layout (PDF / DOCX) page controls. These live beside the reflow
  // controls above because both readers render them through the same
  // SettingsPanel — see `fixedItems()` in components/SettingsSection.tsx.
  "settings.subtitle.fixed": "Appearance & page layout",
  "settings.flow": "Flow",
  "settings.flow.scroll": "Scroll",
  "settings.flow.paged": "Page",
  "settings.fit": "Fit",
  "settings.fit.width": "Width",
  "settings.fit.page": "Page",
  "settings.pageTint": "Page tint",
  "settings.pageTint.none": "None",
  "settings.pageTint.dim": "Dim",
  "settings.pageTint.invert": "Invert",
  "settings.zoom": "Zoom",
  "settings.zoom.in": "Zoom in",
  "settings.zoom.out": "Zoom out",

  // reader quick-panel → full settings page
  "settings.openFull": "All settings",
  "settings.openFull.hint": "Language, downloads, data & more",

  // settings page — section titles
  "settings.section.appearance": "Appearance",
  "settings.section.reading": "Reading",
  "settings.section.behavior": "Behavior",
  "settings.section.downloads": "Downloads",
  "settings.section.data": "Data",
  "settings.section.about": "About",
  "settings.section.general": "General",
  "settings.section.backup": "Backup",
  "settings.section.readAloud": "Read aloud",
  "readAloud.whoReads": "Who reads",
  "readAloud.whoReads.hint":
    "Riwaq picks the voice for each paragraph by its language.",
  "readAloud.lang.ar": "Arabic",
  "readAloud.lang.en": "English",
  "readAloud.systemVoice": "System voice",
  "readAloud.systemVoice.hint": "Your device's built-in voice",
  "readAloud.change": "Change",
  "readAloud.pickVoice": "Voice for {lang}",
  "readAloud.storage": "Storage",
  "readAloud.storage.models": "Voices · {size}",
  "readAloud.storage.cache": "Spoken cache · {size}",
  "readAloud.clearCache": "Clear cache",
  "readAloud.library": "Voice library",
  "readAloud.filter.all": "All",
  "readAloud.filter.installed": "Installed",
  "readAloud.download": "Download · {size}",
  "readAloud.downloading": "Downloading · {pct}%",
  "readAloud.verifying": "Checking files…",
  "readAloud.cancel": "Cancel",
  "readAloud.delete": "Delete",
  "readAloud.deleteConfirm": "Delete {name}? You can download it again later.",
  "readAloud.retry": "Retry",
  "readAloud.testing": "Testing",
  "readAloud.inUse": "In use · {langs}",
  "readAloud.fit.ok": "Runs on this device",
  "readAloud.fit.desktop": "Desktop only",
  "readAloud.fit.newer": "Needs a newer Riwaq",
  "readAloud.fit.ram": "Needs {gb} GB of memory",
  "readAloud.err.network":
    "The download was interrupted. Check your connection.",
  "readAloud.err.checksum":
    "A file didn't match what was expected, so it wasn't kept.",
  "readAloud.err.disk": "Not enough free space.",
  "readAloud.err.other": "The voice couldn't be installed.",
  "readAloud.noArabicVoice": "No Arabic voice yet",
  "readAloud.noArabicVoice.hint":
    "The device's own Arabic voice isn't good enough for books, so Arabic is read only by a voice from the library.",
  "readAloud.getVoice": "Get a voice",
  "readAloud.listen": "Listen",
  "readAloud.voices": "Voices",
  "readAloud.voice.female": "Female",
  "readAloud.voice.male": "Male",
  "readAloud.preview": "Hear {name}",
  "readAloud.previewStop": "Stop the sample",
  "readAloud.readingNow": "Reading now",
  "readAloud.searchVoices": "Search {lang} voices",
  "readAloud.noVoiceMatches": "No voice matches “{query}”.",
  "readAloud.chosen": "Selected",
  "readAloud.moreVoices": "Get more voices",
  "readAloud.noVoices": "No {lang} voices yet.",
  "readAloud.edge.online": "online",
  "readAloud.suggested": "Suggested",
  "readAloud.edge.consentTitle": "Use Microsoft's online voices?",
  "readAloud.edge.consentSent":
    "Edge voices are spoken on Microsoft's servers. While one reads, the text being read is sent to Microsoft over the internet.",
  "readAloud.edge.consentLocal":
    "Downloaded voices stay on this device and send nothing.",
  "readAloud.edge.consentChange":
    "You can turn this off any time in Settings → Read aloud.",
  "readAloud.edge.consentNo": "Not now",
  "readAloud.edge.consentYes": "Allow",
  "readAloud.edge.allowed": "Microsoft online voices",
  "readAloud.edge.allowed.hint":
    "Allowed. The text read by an Edge voice is sent to Microsoft.",
  "readAloud.edge.revoke": "Turn off",
  "readAloud.noVoice.online": "Choose an online voice, or download one",
  "readAloud.test.edgeOnly": "Test: Edge voices only",
  "readAloud.test.edgeOnly.hint":
    "Hides the downloaded voices (nothing is deleted) and asks the Microsoft question again, as on a first run.",
  "readAloud.test.edgeOnly.on":
    "Downloaded voices are hidden and choices made now are kept apart. Turn off to get everything back.",
  "readAloud.test.start": "Start",
  "readAloud.chooseVoice": "Choose a voice",
  "readAloud.noArabicVoice.hintOnline":
    "Choose an online voice now, or download one to read offline.",
  "readAloud.speed": "Speed",
  "readAloud.sleep": "Sleep timer",
  "readAloud.sleep.off": "Off",
  "readAloud.sleep.minutes": "{n} min",
  "readAloud.sleep.chapter": "Chapter end",
  "readAloud.sleep.left": "Stops in {n} min",
  "readAloud.sleep.stopsIn": "Stops in",
  "readAloud.sleep.addFive": "+5 min",
  "readAloud.sleep.cancel": "Cancel",
  "readAloud.playback": "Playback",
  "readAloud.defaultSpeed": "Speed",
  "readAloud.sleepDefault": "Sleep timer",
  "readAloud.sleepDefault.hint":
    "Set when read aloud starts. Change it any time from the player.",
  "readAloud.follow": "Follow the voice",
  "readAloud.follow.hint": "Keep the line being read on screen",
  "readAloud.highlight": "Highlight the sentence",
  "readAloud.highlight.hint": "Shade the sentence being read",
  "readAloud.done": "Done",
  "readAloud.voicesStorage": "Voices & storage",
  "readAloud.voicesStorage.summary": "{n} installed · {size}",
  "readAloud.voicesStorage.none": "Download voices to read aloud",
  "readAloud.sleep.atChapterEnd": "Stops at chapter end",
  "readAloud.timeLeft": "{n} min left in chapter",
  "reader.pageNumber": "Page {n}",
  "readAloud.timeLeft.page": "{n} min left on page",
  "readAloud.timeLeft.page.lessThanOne": "Under a minute left on page",
  "readAloud.cantPlay": "The sound didn't play. Press play to try again",
  "readAloud.noText": "No text to read — these pages are images",
  "readAloud.timeLeft.lessThanOne": "Under a minute left in chapter",
  "readAloud.expand": "Open the player",
  "readAloud.collapse": "Close the player",
  "readAloud.style.story": "Story",
  "readAloud.style.news": "News",
  "readAloud.style.assistant": "Conversational",
  "readAloud.style.promo": "Lively",
  "readAloud.style.essay": "Narrator",
  "readAloud.style.gentle": "Gentle",
  "readAloud.style.calm": "Calm",
  "readAloud.style.studio": "Studio",
  "readAloud.empty":
    "No voices to download yet. The system voice reads in the meantime.",
  "readAloud.footer":
    "Voice files download from each model's authors and are checked before use. They run on this device, so what they read stays on it.",
  "readAloud.license": "License: {spdx}",
  "readAloud.start": "Read aloud",
  "readAloud.stop": "Stop reading aloud",
  "readAloud.play": "Play",
  "readAloud.pause": "Pause",
  "readAloud.prev": "Previous paragraph",
  "readAloud.next": "Next paragraph",
  "readAloud.rate": "Speed {rate}×",
  "readAloud.position": "¶ {n} of {total}",
  "readAloud.preparing": "Preparing voice…",
  "readAloud.nudge": "System voice · Get a natural voice",
  "readAloud.fellBack": "The voice failed here; the system voice took over.",
  "readAloud.noSystemVoice":
    "This device has no voice for {lang}. Install one in the system settings, or download a voice.",
  "settings.personalize": "Personalize the app",
  "settings.reading.group.typography": "Typography",
  "settings.reading.group.layout": "Layout",
  "settings.reading.group.whileReading": "While reading",

  // settings nav + scoped search
  "settings.search": "Search settings",
  "settings.searchNoResults": "No matching settings",

  // appearance

  // reading (new)
  "settings.paragraphSpacing": "Paragraph spacing · {n}",
  "settings.hyphenation": "Hyphenation",
  "settings.pageTurnAnimation": "Page-turn animation",
  "settings.keepScreenAwake": "Keep screen awake",
  "settings.keepScreenAwake.hint":
    "Best-effort — may not work on every device.",

  // behavior
  "settings.startupView": "On startup",
  "settings.startup.library": "Library",
  "settings.startup.resume": "Resume last book",
  "settings.confirmDelete": "Confirm before deleting",
  "settings.reduceMotion": "Reduce animations",
  "settings.reduceMotion.hint":
    "Turns off animations, smooth scrolling and blurred bars. The app responds sooner and uses less power. Auto follows your system.",
  "settings.reduceMotion.auto": "Auto",

  // downloads
  "settings.maxConcurrentDownloads": "Simultaneous downloads · {n}",
  "settings.wifiOnly": "Wi-Fi-only downloads",
  "settings.wifiOnly.hint":
    "Best-effort — only enforced where the system reports the connection type.",

  // data
  "settings.exportSettings": "Export settings",
  "settings.importSettings": "Import settings",
  "settings.resetSettings": "Reset to defaults",
  "settings.reset.confirmTitle": "Reset all settings?",
  "settings.reset.confirmBody":
    "Every setting returns to its default. Your books and reading progress are not affected.",
  "settings.reset.confirmCta": "Reset",
  "settings.exportError": "Couldn't save settings",
  "settings.exportDone": "Settings exported",
  "settings.importDone": "Settings imported",
  "settings.importError": "Couldn't read that settings file",

  // diagnostics (inside data)
  "settings.diagnostics": "Diagnostics",
  "settings.diagnostics.verbose": "Detailed diagnostics",
  // Deliberately hedged. The extra tier is currently only wired into the
  // wide-window reader, so on a phone this switch adds no events and costs
  // no battery — an unconditional "records reader layout, it costs battery"
  // is false on the one platform the whole feature exists to diagnose.
  "settings.diagnostics.verbose.hint":
    "Records extra detail where available, including reader layout, and can cost battery. Turn it on, reproduce the problem, then turn it off.",
  "settings.diagnostics.export": "Export diagnostics",
  "settings.diagnostics.copy": "Copy diagnostics",
  "settings.diagnostics.copied": "Diagnostics copied",
  "settings.diagnostics.exportDone": "Diagnostics saved",
  "settings.diagnostics.exportError": "Couldn't save diagnostics",
  "settings.diagnostics.copyError": "Couldn't copy diagnostics",
  "settings.diagnostics.lastLaunchOk": "Last launch opened normally",
  "settings.diagnostics.lastLaunchBlank":
    "Last launch failed to open — stopped at {stage}",

  // about
  "settings.about.tagline": "A calm, offline-first reader.",
  "settings.about.version": "Version {n}",
  "settings.about.sourceCode": "Source code",
  "settings.about.license": "License",

  // app-root
  "app.loadingBook": "Loading book…",
  "panel.close": "Close panel",

  // drag-and-drop overlay (DropOverlay.tsx)
  "drop.accept": "Drop to add",
  "drop.acceptCountOne": "{count} book",
  "drop.acceptCountOther": "{count} books",
  "drop.refuse": "Riwaq can't read this",
  "drop.formats": "EPUB · PDF · DOCX",
  // Not "Added to your library": this fires the instant the drop/arrival
  // lands, before anything has actually imported — most visibly wrong for
  // a drop while reading, which is the exact case this confirmation exists
  // for, and it stays wrong if the import later fails. "Queued" is true
  // the moment it's shown.
  "drop.received": "Queued for import",
  "drop.skippedOne": "Skipped {count} file Riwaq can't read.",
  "drop.skippedOther": "Skipped {count} files Riwaq can't read.",

  // library sidebar
  "sidebar.searchLibrary": "Search library",
  "sidebar.library": "Library",
  "sidebar.reading": "Reading",
  "sidebar.finished": "Finished",
  "sidebar.wishlist": "Wishlist",
  "sidebar.store": "Store",
  "sidebar.shelves": "Shelves",
  "sidebar.newShelf": "New shelf",
  "sidebar.downloads": "Downloads",
  "sidebar.settings": "Settings",
  "sidebar.importBook": "Import book",
  "sidebar.importing": "Importing…",
  "sidebar.book": "Book",
  "sidebar.importingCount": "Importing {n} of {total}",
  "sidebar.imported": "{books} added",
  "sidebar.downloadsStarting": "Starting…",
  "sidebar.downloadsCount": "{n} of {total}",
  "sidebar.downloadsDone": "Done",
  "sidebar.folderOfBooks": "Folder of books",

  // library home (shelf grid, hero, tabs, empty/error states, mobile nav)
  "library.loading": "Loading your library…",
  "library.loadingShort": "Loading…",
  "library.allBooks": "All books",
  "library.filterBooks": "Filter books",
  "library.yourShelf": "Your shelf",
  "library.continueReading": "Continue reading",
  "library.continue": "Continue",
  "library.startReading": "Start reading",
  "library.byAuthorChapters": "by {author} · {n} chapters",
  "library.chaptersAgo": "{n} chapters · {rel}",
  "library.justNow": "just now",
  "library.minAgo": "{n}m ago",
  "library.hourAgo": "{n}h ago",
  "library.dayAgo": "{n}d ago",
  "library.weekAgo": "{n}w ago",
  "library.monthAgo": "{n}mo ago",
  "library.resumeReadingCta": "Resume reading →",
  "library.startReadingCta": "Start reading →",
  "library.editDetails": "Edit details",
  "library.removeFromLibrary": "Remove from library",
  "library.pickUp": "Pick up where you left off",
  "library.chapterOf": "Chapter {n} of {total}",
  "library.pageOf": "Page {n} of {total}",
  "library.chapterBig": "Chapter {n}",
  "library.pageBig": "Page {n}",
  "library.ofTotal": "of {total}",
  "library.percentRead": "{n}% read",
  "library.lastRead": "Last read {rel}",
  "library.resumeReading": "Resume reading",
  "library.resumeChapter": "Resume chapter {n}",
  "library.resumePage": "Resume page {n}",
  "library.resume": "Resume",
  "library.alsoReading": "Also reading",
  "library.moreActions": "More actions",
  "library.emptyTitle": "Your shelf is empty",
  "library.emptyBody":
    "Import an EPUB to start reading. Riwaq parses it locally — no uploads, no accounts.",
  "library.emptyCta": "Import your first EPUB",
  "library.emptyReading": "No books marked as reading yet.",
  "library.emptyFinished": "No finished books yet.",
  "library.emptyWishlist": "Nothing on your wishlist yet.",
  "library.emptyGeneric": "Nothing here.",
  "library.setStatusHint": "Right-click a book to set its status.",
  "library.newBadge": "New",
  "library.newBadgeAriaLabel": "New — not started yet",
  "library.importFailedPrefix": "Import failed:",
  "library.removeConfirmTitle": "Remove from library?",
  "library.removeConfirmSuffix":
    "will be removed from your library, including its reading progress. This can't be undone.",
  "library.remove": "Remove",
  "library.backToLibrary": "Back to library",
  "library.openStore": "Open store",
  "library.openDownloads": "Open downloads",
  "library.importEpub": "Import EPUB",
  "library.scrollTabsStart": "Scroll tabs back",
  "library.scrollTabsEnd": "Scroll tabs forward",

  // shelves page + new-shelf dialog
  "shelves.title": "Shelves",
  "shelves.countOne": "{n} shelf · your collections",
  "shelves.countOther": "{n} shelves · your collections",
  "shelves.newShelf": "New shelf",
  "shelves.seeAll": "See all",
  "shelves.empty": "No shelves yet",
  "shelves.emptyHint": "Create a shelf to group books your way.",
  "shelves.dialogHint": "Name a collection. You can add books to it later.",
  "shelves.namePlaceholder": "e.g. Summer reads, Travel…",
  // Seed names for the first-run shelf list (LibraryLayout — not persisted
  // yet, so these must track the current locale rather than freeze English).
  "shelves.defaultToRead": "To read",
  "shelves.duplicateName": "A shelf with that name already exists.",
  "shelves.create": "Create shelf",
  "shelves.rename": "Rename",
  "shelves.renameTitle": "Rename shelf",
  "shelves.renameConfirm": "Save",
  "shelves.delete": "Delete",
  "shelves.deleteTitle": "Delete shelf",
  "shelves.deleteBody": "Books won't be deleted — they stay in your library.",
  "shelves.deleteConfirm": "Delete shelf",
  "shelves.addBook": "Add a book",
  "shelves.addFromLibrary": "From library",
  "shelves.addFromDevice": "From device",
  "shelves.pickerTitle": "Add to {shelf}",
  "shelves.pickerSearch": "Search your library",
  "shelves.pickerAdd": "Add ({n})",
  "shelves.pickerEmpty": "No books in your library yet.",
  "shelves.onShelf": "On shelf",
  "shelves.removeFromShelf": "Remove from shelf",
  "shelves.removedToast": "Removed from {shelf}",
  "shelves.addedToast": "Added {n} to {shelf}",
  "shelves.keepTitle": "Keep “{title}” in your library?",
  "shelves.keepBody": "This book isn't on any other shelf.",
  "shelves.keepInLibrary": "Keep in library",
  "shelves.bookCountOne": "{n} book",
  "shelves.bookCountOther": "{n} books",
  "shelves.shelfOptions": "{shelf} options",

  // reader chrome (desktop + mobile toolbars, chapter progress, mobile sheet)
  "reader.couldNotOpen": "This book could not be opened.",
  "reader.backToLibrary": "Back to library",
  "reader.prevChapter": "Previous chapter",
  "reader.nextChapter": "Next chapter",
  "reader.endOfChapter": "End of chapter",
  "reader.endOfBook": "End of the book",
  "reader.savedOnDevice": "Saved on device",
  "reader.needsConnection": "Needs a connection",
  "reader.chapterProgress": "Chapter progress",
  "reader.toc": "Table of contents",
  // The end-of-chapter block's second marginal link. Names the chapter, not
  // the page: it returns to the opening of the chapter just read.
  "reader.topOfChapter": "Top of chapter",
  "reader.highlights": "Highlights",
  "reader.progress": "Progress",
  "reader.bar.contents": "Contents",
  "reader.bar.highlights": "Highlights",
  "reader.bar.progress": "Progress",
  "reader.bar.text": "Text",
  "reader.bar.showSlider": "Show the slider",
  "reader.bar.minLeft": "{n} min left",
  "library.filterChip": "Matching “{term}”",
  "library.clearFilter": "Clear the search filter",
  "library.nav.add": "Add",
  "reader.settings": "Settings",
  "reader.chapterOfTotal": "Chapter {n} of {total}",
  // The chapter opener's meta line. Deliberately WITHOUT the total, unlike
  // `chapterOfTotal` above: over a chapter's own display title the total is
  // noise, and the scrubber still carries it.
  "reader.chapterNumber": "Chapter {n}",
  // DOCX reading-mode toggle. "Layout" rather than "Mode": it names what
  // changes on screen, not the machinery behind it.
  "settings.docxLayout": "Layout",
  "settings.docxLayout.pages": "Pages",
  "settings.docxLayout.flow": "Flowing text",
  "settings.docxLayout.hint":
    "Pages keep the document exactly as written. Flowing text reflows it to your font size.",
  "reader.chapterDash": "Chapter {n} — {title}",
  "reader.keepScrollingNext": "Keep scrolling for next chapter",
  "reader.keepScrollingPrev": "Keep scrolling for previous chapter",
  "reader.hideProgressBar": "Hide progress bar",
  "reader.showProgressBar": "Show progress bar",
  "reader.readingSettings": "Reading settings",
  "reader.readingProgress": "Reading progress",

  // Chapter-image lightbox (Lightbox.tsx) — full-viewport image viewer
  // opened by tapping an inline chapter image.
  "lightbox.closeImage": "Close image",

  // TOC panel (reuses reader.toc for its own title — see PanelShell usage)
  "toc.searchChapters": "Search chapters",
  "toc.clearSearch": "Clear search",
  "toc.noMatches": "No chapters match “{term}”.",
  "toc.now": "Now",
  "reader.focusMode": "Focus mode",
  "reader.focusExitHint": "Double-tap to exit",
  "reader.exitFocusMode": "Exit focus mode",
  "reader.focusHintBody":
    "Move the pointer to the top or bottom edge to bring the controls back.",
  "toc.collapseAll": "Collapse all volumes",
  "toc.expandAll": "Expand all volumes",
  "toc.goToCurrent": "Go to current chapter",

  // Highlights and notes, on the Profile page
  "passages.title": "Highlights and notes",
  "passages.seeAll": "See all",
  "passages.highlights": "highlights",
  "passages.notes": "notes",
  "passages.books": "books",
  "passages.all": "All {n}",
  "passages.withNotes": "With notes {n}",
  "passages.search": "Search your highlights",
  "passages.none": "Nothing matches.",
  "passages.empty":
    "Highlight a line while you read, or write a note on it, and it is kept here with its book.",
  "passages.showMore": "Show more",
  "passages.more": "More for this highlight",
  "passages.open": "Open in the book",
  "passages.openIn": "Open in {title}",
  "passages.deleteError": "The highlight could not be deleted",
  "passages.export": "Export",
  "passages.exported": "Highlights exported",
  "passages.exportError": "The highlights could not be exported",

  // Bookmarks
  "bookmarks.title": "Bookmarks",
  "bookmarks.tabCount": "Bookmarks · {n}",
  "bookmarks.allChapters": "All chapters",
  "bookmarks.contents": "Contents",
  "bookmarks.add": "Bookmark this chapter",
  "bookmarks.addPage": "Bookmark this page",
  "bookmarks.remove": "Remove this bookmark",
  "bookmarks.addTo": "Bookmark {title}",
  "bookmarks.removeFrom": "Remove the bookmark from {title}",
  "bookmarks.added": "Chapter bookmarked",
  "bookmarks.addedPage": "Page bookmarked",
  "bookmarks.removed": "Bookmark removed",
  "bookmarks.empty":
    "No bookmarks yet. Tap the ribbon at the top of a chapter to keep it here.",
  "bookmarks.emptyPage":
    "No bookmarks yet. Tap the ribbon at the top of a page to keep it here.",

  // Highlights panel
  "highlights.title": "Highlights",
  "highlights.subtitleNone": "None yet",
  "highlights.subtitleCountOne": "{n} in this book",
  "highlights.subtitleCountOther": "{n} in this book",
  "highlights.emptyTitle": "No highlights yet",
  "highlights.emptyBody":
    "Select text while reading to highlight it, then add a note to remember why it mattered.",
  "highlights.chapterLabel": "Chapter {n}",
  "highlights.pageLabel": "Page {n}",
  "highlights.addNote": "Add note",
  "highlights.editNote": "Edit note",
  "highlights.notePlaceholder": "Note…",
  "highlights.actions": "Highlight actions",
  "highlights.deleteConfirm": "Delete?",
  "highlights.deleteShort": "Delete",
  "highlights.delete": "Delete highlight",
  // Shared by SelectionPopover.tsx (new highlight) and
  // HighlightActionPopover.tsx (existing highlight) — the longer note
  // placeholder shown in each popover's note-composer mode. (The panel's
  // own note field uses the shorter `highlights.notePlaceholder`.)
  "highlights.whyMatterPlaceholder": "Why does this matter?",

  // Text-selection popover (SelectionPopover.tsx, new highlight) — reuses
  // highlights.addNote for its own "Add note" button. Highlight-color swatch
  // aria-labels interpolate one of the color.* names below.
  "quote.make": "Create quote",
  "quote.title": "Quote image",
  "quote.preview": "How the image will look",
  "quote.look": "Look",
  "quote.background": "Background",
  "quote.font": "Font",
  "quote.layout": "Layout",
  "quote.look.cover": "Cover",
  "quote.look.page": "Page",
  "quote.look.marker": "Marker",
  "quote.look.poster": "Poster",
  "quote.look.scene": "Scene",
  "quote.book": "Book",
  "quote.showBook": "Book cover",
  "quote.place": "Where the book is",
  "quote.place.top": "Above",
  "quote.place.bottom": "Below",
  "quote.place.side": "Beside",
  "quote.bookSize": "Book size",
  "quote.shadow": "Shadow",
  "quote.corners": "Corners",
  "quote.blur": "Blur",
  "quote.zoom": "Zoom",
  "quote.move": "Drag the picture to move the background, scroll to zoom.",
  "quote.movePhone": "Drag the picture to move the background, pinch to zoom.",
  "quote.reset": "Undo all changes",
  "quote.mono": "Black and white",
  "quote.ground.tone": "Colour",
  "quote.ground.cover": "Cover",
  "quote.ground.image": "Image",
  "quote.tone.book": "From the book",
  "quote.tone.paper": "Paper",
  "quote.tone.clay": "Clay",
  "quote.tone.teal": "Teal",
  "quote.tone.night": "Night",
  "quote.shape": "Shape",
  "quote.shape.post": "Post",
  "quote.shape.square": "Square",
  "quote.shape.story": "Story",
  "quote.align": "Text position",
  "quote.align.start": "Side",
  "quote.align.center": "Centre",
  "quote.direction": "Text direction",
  "quote.direction.auto": "Auto",
  "quote.direction.ltr": "Left to right",
  "quote.direction.rtl": "Right to left",
  "quote.size": "Text size",
  "quote.dim": "Darken",
  "quote.lighten": "Lighten",
  "quote.credit": "Book and author",
  "quote.label": "Riwaq watermark",
  "quote.credit.lines": "Two lines",
  "quote.credit.line": "One line",
  "quote.credit.title": "Book only",
  "quote.credit.author": "Author only",
  "quote.smallSize": "Name size",
  "quote.mark.both": "Bird and name",
  "quote.mark.name": "Name only",
  "quote.mark.bird": "Bird only",
  "quote.markSize": "Watermark size",
  "quote.chooseImage": "Choose an image",
  "quote.myImages": "Your images",
  "quote.riwaqImages": "From Riwaq",
  "quote.addImage": "Add yours",
  "quote.myImage": "Your image {n}",
  "quote.riwaqImage": "Riwaq image {n}",
  "quote.always": "Always start with this image",
  "quote.alwaysHint":
    "Every new quote opens on it. You can still pick another.",
  "quote.askRemove": "Delete your image {n}?",
  "quote.removeImage": "Delete image {n}",
  "quote.delete": "Delete",
  "quote.badImage": "That file is not an image Riwaq can open",
  "quote.addError": "The image could not be added",
  "quote.save": "Save",
  "quote.saveImage": "Save image",
  "quote.copyImage": "Copy image",
  "quote.share": "Share",
  "quote.saved": "Image saved",
  "quote.savedGallery": "Image saved to your gallery",
  "quote.copied": "Image copied",
  "quote.saveError": "The image could not be saved",
  "quote.copyError": "The image could not be copied",
  "quote.shareError": "The image could not be shared",
  "selection.ariaLabel": "Highlight options",
  "selection.colorAriaLabel": "Highlight {color}",
  "selection.colorPickAriaLabel": "Color {color}",
  "selection.color": "Colour",
  "selection.copy": "Copy",
  "selection.copied": "Copied",
  "selection.writeNote": "Write a note …",
  "selection.colorsAriaLabel": "Highlight colours",
  "selection.noteAriaLabel": "Note on the selected passage",
  "color.yellow": "yellow",
  "color.blue": "blue",
  "color.pink": "pink",
  "color.green": "green",
  "color.orange": "orange",
  "color.red": "red",
  "color.purple": "purple",
  "color.teal": "teal",

  // Progress overlay (heading reuses reader.readingProgress)
  "progress.ofBook": "of book",
  "progress.chapterOfTotal": "chapter {n} of {total}",
  "progress.chaptersLeft": "{n} left",

  // search overlay (⌘K / Ctrl-K command palette)
  "search.placeholder": "Search books, authors…",
  "search.results": "Results",
  "search.noMatches": "No matches — filter the shelf for “{term}”",
  "search.recentSearches": "Recent searches",
  "search.clearHistory": "Clear history",
  "search.removeRecent": "Remove {term}",
  "search.jumpTo": "Jump to",
  "search.websites": "Websites",

  // edit-book modal
  "dialog.editBook.ariaLabel": "Edit book details",
  "dialog.editBook.title": "Edit book",
  "dialog.editBook.subtitle": "Title, author, description, and cover",
  "dialog.editBook.replaceCover": "Replace cover…",
  "dialog.editBook.rescanCover": "Rescan from EPUB",
  "dialog.editBook.fieldTitle": "Title",
  "dialog.editBook.fieldAuthor": "Author",
  "dialog.editBook.fieldDescription": "Description",

  // title + cover dialog shown on PDF/DOCX import
  "dialog.importBook.title": "Import book",
  "dialog.importBook.fieldTitle": "Title",
  "dialog.importBook.cover": "Cover",
  "dialog.importBook.coverFromFile": "Choose image…",
  "dialog.importBook.coverGenerated": "Generated",
  "dialog.importBook.add": "Add to library",
  "dialog.importBook.skip": "Skip",
  "dialog.importBook.skipRest": "Skip the rest",

  // docx import-choice modal
  "import.choice.title": "Import a Word document",
  "import.choice.subtitle": "How would you like to handle this document?",
  "import.choice.directTitle": "Add directly to library",
  "import.choice.directDesc":
    "Convert and import as-is. The first image becomes the cover.",
  "import.choice.manageTitle": "Manage before importing",
  "import.choice.manageDesc":
    "Pick the cover, trim pages, and review images before adding.",

  // docx import-progress modal
  "import.progress.titleFailed": "Import failed",
  "import.progress.titleComplete": "Import complete",
  "import.progress.titleImporting": "Importing document",
  "import.progress.continueInBackground": "Continue in background",
  "import.progress.dismiss": "Dismiss",
  "import.progress.addedToLibrary": "Added to your library.",
  "import.progress.staysRunning": "Stays running if you close this.",
  // Label for the import button while a run is in flight — a tap opens the
  // stepper above rather than the file picker.
  "import.progress.openDetails": "Open import progress",
  // The phone's import sheet (components/importSheet/).
  "importSheet.title": "Add books",
  "importSheet.files": "Choose files",
  "importSheet.filesDetail": "EPUB, PDF or Word",
  "importSheet.folder": "Choose a folder",
  "importSheet.folderDetail": "Adds the books inside it",
  "importSheet.pickFailed":
    "That didn't open. Try again, or choose another folder.",
  "importSheet.foundOne": "1 book found",
  "importSheet.foundOther": "{n} books found",
  "importSheet.folderEmpty": "No books in this folder",
  "importSheet.inside": "Include folders inside",
  "importSheet.selectAll": "Select all",
  "importSheet.selectNone": "Select none",
  "importSheet.addOne": "Add 1 book",
  "importSheet.addOther": "Add {n} books",
  "importSheet.adding": "Adding {i} of {n}",
  "importSheet.added": "{n} added",
  "importSheet.failed": "{n} couldn't be added",
  "importSheet.noneAdded": "Nothing new to add",
  "importSheet.status.waiting": "Waiting",
  "importSheet.status.copying": "Copying",
  "importSheet.status.reading": "Reading the book",
  "importSheet.status.added": "Added",
  "importSheet.status.reused": "Already in your library",
  "importSheet.status.stopped": "Stopped",
  "importSheet.unreadable": "This file couldn't be read. It may be damaged.",
  "importSheet.stop": "Stop adding {title}",
  "importSheet.hide": "Hide",
  "importSheet.more": "Add more",
  "importSheet.done": "Done",
  // Background import (store/backgroundImport.ts) — the toast for a book
  // opened from outside the app. {name}/{n} arrive already formatted.
  "bgImport.preparing": "Opening file…",
  "bgImport.importing": "Importing {name}",
  "bgImport.progress": "{i} of {n}",
  "bgImport.waiting": "{n} more waiting",
  // Joins the progress fragments. Localized because a middle dot between two
  // Arabic-Indic digits reads as a zero (٠): "٢ من ٣ · ٢" looked like ٢٠٣.
  "bgImport.sep": " · ",
  "bgImport.queuedOne": "Book received",
  "bgImport.queuedOther": "{n} books received",
  "bgImport.queuedSub": "It will import when the current import finishes.",
  "bgImport.added": "Added to your library",
  "bgImport.alreadyHave": "Already in your library",
  "bgImport.addedOther": "{n} books added to your library",
  "bgImport.alreadyHaveOther": "{n} were already in your library",
  "bgImport.failedOne": "Couldn't import {name}",
  "bgImport.failedOther": "Couldn't import {n} files",
  "bgImport.partial": "{added} added · {failed} couldn't be imported",
  "bgImport.unreadable":
    "Riwaq couldn't read this file. Try opening it again from your file manager.",
  "bgImport.open": "Open",
  "bgImport.edit": "Edit details",
  "bgImport.viewLibrary": "View library",
  "bgImport.hide": "Hide — the import keeps running",

  // download-range dialog (source-backed novels)
  "downloads.range.title": "Download chapters",
  "downloads.range.chapters": "{n} chapters",
  "downloads.range.downloaded": "{n} downloaded",
  "downloads.range.loading": "Loading chapter list…",
  "downloads.range.preloadLabel": "Getting the chapters of every volume…",
  "downloads.range.loadError": "The chapter list couldn't be loaded.",
  "downloads.range.missingVolumes":
    "Volumes that couldn't be loaded: {n}. Their chapters aren't included.",
  "downloads.range.tryAgain": "Try again",
  "downloads.range.addsToLibrary":
    "Downloading also adds this novel to your library.",
  "downloads.range.all": "Whole novel",
  "downloads.range.unread": "Everything I haven't read",
  "downloads.range.next": "The next few chapters",
  "downloads.range.range": "A range",
  "downloads.range.rangeHint": "Choose the first and last chapter",
  "downloads.range.toDownload": "Chapters to download: {n}",
  "downloads.range.span": "Chapters {from} to {to}",
  "downloads.range.from": "From",
  "downloads.range.to": "To",
  "downloads.range.earlier": "one chapter earlier",
  "downloads.range.later": "one chapter later",
  "downloads.range.onDevice": "Already downloaded",
  "downloads.range.byVolume": "By volume",
  "downloads.range.volumesHint": "Choose one or more volumes",
  "downloads.range.volumesPicked": "Selected: {n} of {total}",
  "downloads.range.selectAll": "Select all",
  "downloads.range.unselectAll": "Clear selection",
  "downloads.range.noVolumes": "No matching volumes",
  "downloads.range.inQueue": "In the queue",
  "downloads.range.chooseVolumes": "Choose at least one volume",
  "downloads.range.searchVolumes": "Search volumes",
  "downloads.range.nothingToDownload": "Nothing left to download",
  "downloads.range.buttonAll": "Download whole novel · {n}",
  "downloads.range.buttonOne": "Download {n} chapter",
  "downloads.range.buttonOther": "Download {n} chapters",

  // deleting downloaded chapters
  "downloads.delete.chapterLabel": "Delete download of chapter {n}",
  "downloads.delete.deleted": "Deleted “{title}”",
  "downloads.delete.deletedAndCancelled": "Cancelled and deleted “{title}”",
  "downloads.delete.redownload": "Re-download",
  "downloads.delete.volumeActions": "Volume actions",
  "downloads.delete.deleteRead": "Delete read downloads",
  "downloads.delete.deleteAllInVolume": "Delete all downloads in volume",
  "downloads.delete.nothingToDelete": "No downloads to delete",
  "downloads.delete.confirmTitleOne": "Delete 1 download?",
  "downloads.delete.confirmTitleOther": "Delete {n} downloads?",
  "downloads.delete.confirmBody":
    "These chapters stay in the list and can be read online or downloaded again. Your reading progress is kept.",
  "downloads.delete.confirmButtonOne": "Delete 1",
  "downloads.delete.confirmButtonOther": "Delete {n}",
  "downloads.delete.deletedCountOne": "Deleted 1 download",
  "downloads.delete.deletedCountOther": "Deleted {n} downloads",
  "downloads.delete.selectionCount": "{n} selected",
  "downloads.delete.selectAllDownloaded": "Select all downloaded",
  "downloads.delete.exitSelection": "Exit selection",
  "downloads.delete.selectChapter": "Select chapter {n}: {title}",
  "downloads.delete.downloadedCount": "{n} downloaded",
  "downloads.delete.volumeNotLoaded":
    "Expand this volume to manage its downloads.",
  "downloads.delete.nothingRemoved": "No download on disk for “{title}”",
  "downloads.delete.failed": "Couldn't delete: {error}",
  "downloads.delete.deleting": "Deleting… {done} of {total}",
  "downloads.delete.conversionRunning":
    "A “Save as offline book” job is running for this novel. It will refetch every deleted chapter from the source instead of reading it from disk, which is much slower.",

  // save-as-offline-book dialog
  "downloads.saveOffline.title": "Save as offline book",
  "downloads.saveOffline.loading": "Loading volume listing…",
  "downloads.saveOffline.readError":
    "Couldn't read this novel's snapshot. Try reopening it from the library and try again.",
  "downloads.saveOffline.description":
    "Bakes the novel into a standalone EPUB that lives in your library alongside imported books. Chapters that aren't downloaded yet will be fetched on the fly during conversion. The original entry in your library stays put.",
  "downloads.saveOffline.singleTitle": "Save as one book",
  "downloads.saveOffline.singleDetail":
    "Volumes become sections inside a single EPUB. Best when you read on a tablet or e-reader and prefer one big file.",
  "downloads.saveOffline.perVolumeTitle": "Save each volume as its own book",
  "downloads.saveOffline.perVolumeDetailOne":
    "Creates {n} separate EPUB in your library, one per volume. Better for novels with many volumes; you can read one at a time and finish it cleanly.",
  "downloads.saveOffline.perVolumeDetailOther":
    "Creates {n} separate EPUBs in your library, one per volume. Better for novels with many volumes; you can read one at a time and finish it cleanly.",
  "downloads.saveOffline.onlyOneVolume": "This novel only has one volume.",
  "downloads.saveOffline.volumesCountOne": "{n} volume",
  "downloads.saveOffline.volumesCountOther": "{n} volumes",
  "downloads.saveOffline.chaptersCountOne": "{n} chapter",
  "downloads.saveOffline.chaptersCountOther": "{n} chapters",
  "downloads.saveOffline.alreadyDownloaded": "{n} already downloaded",
  "downloads.saveOffline.volumesNotLoadedOne":
    "{n} volume not loaded — open the detail view first",
  "downloads.saveOffline.volumesNotLoadedOther":
    "{n} volumes not loaded — open the detail view first",

  // the Downloads page
  "downloads.emptyState":
    'No downloads yet. Tap the download icon on any chapter to save it offline, or use "Save as offline book" from a novel\'s detail page to bake it into your library.',
  "downloads.filterLabel": "Show",
  "downloads.filterAll": "All",
  "downloads.filterActive": "In progress",
  "downloads.filterFailed": "Failed",
  "downloads.filterFinished": "Finished",
  "downloads.search": "Search downloads",
  "downloads.cancelAll": "Cancel all",
  "downloads.clear": "Clear",
  "downloads.clearFinished": "Clear finished",
  "downloads.clearFailed": "Clear failed",
  "downloads.clearHint":
    "Only clears this list. Downloaded chapters stay on your device.",
  "downloads.cancelNamed": "Cancel {title}",
  "downloads.retryNamed": "Retry {title}",
  "downloads.clearNamed": "Clear {title} from the list",
  "downloads.openNovel": "Open novel",
  "downloads.openBook": "Open book",
  "downloads.showMore": "Show {n} more",
  "downloads.noMatches": "Nothing here matches “{q}”.",
  "downloads.noneInFilter": "Nothing here right now.",
  "downloads.countActive": "{n} in progress",
  "downloads.countFailed": "{n} failed",
  "downloads.countInterrupted": "{n} interrupted",
  "downloads.countCancelled": "{n} cancelled",
  "downloads.chaptersProgress": "{n} of {total} chapters",
  "downloads.chaptersDoneOne": "{n} chapter downloaded",
  "downloads.chaptersDoneOther": "{n} chapters downloaded",
  "downloads.statusCancelling": "Cancelling…",
  "downloads.statusInterrupted": "Interrupted",
  "downloads.retryAll": "Retry all",
  "downloads.allCaughtUp": "All caught up",
  "downloads.statusWaiting": "Waiting…",
  "downloads.statusSavedOne": "Saved {n} book",
  "downloads.statusSavedOther": "Saved {n} books",
  "downloads.statusDownloaded": "Downloaded",
  "downloads.statusFailed": "Failed: {error}",
  "downloads.unknownError": "unknown error",
  "downloads.statusCancelled": "Cancelled",
  "downloads.statusInterruptedPartialOne":
    "Interrupted — {n} book already saved",
  "downloads.statusInterruptedPartialOther":
    "Interrupted — {n} books already saved",

  // store — sources list + a source's home (browse/search its homepage)
  "store.title": "Sources",
  "store.subtitle":
    "Browse novels from supported websites, then add them to your library or stream them inline.",
  "store.noSources": "No sources installed yet.",
  "store.languageFilter": "Language",
  "store.allLanguages": "All",
  "store.searchPlaceholder": "Search…",
  "store.searching": "Searching…",
  "store.loadSourceError": "Couldn't load this source — {error}",
  "store.noSections": "No sections found.",
  "store.itemsCountOne": "{n} item",
  "store.itemsCountOther": "{n} items",
  "store.resultsFor": "Results for “{query}”",
  "store.clear": "Clear",
  "store.searchFailed": "Search failed — {error}",
  "store.noResults": "No matches.",
  "store.loadMore": "Load more",
  "store.loadingMore": "Loading more…",
  // store — one search over every website
  "store.search.box": "Search novels on all websites…",
  "store.search.title": "Search results",
  "store.search.go": "Search all websites for “{term}”",
  "store.search.goHint": "Opens the results in the Store",
  "store.search.websites": "Websites",
  "store.search.some": "{on} of {all}",
  "store.search.all": "All",
  "store.search.allSites": "All websites",
  "store.search.selectAll": "Select all",
  "store.search.clearAll": "Clear all",
  "store.search.done": "Done",
  "store.search.waiting": "Searching…",
  "store.search.noAnswer": "Didn’t answer",
  "store.search.failed": "No answer from {sites}",
  "store.search.retry": "Retry",
  "store.search.countOne": "{n} result",
  "store.search.countOther": "{n} results",
  "store.search.noneOn": "Turn on a website to see its results.",
  "store.search.empty": "No results for “{query}”",
  "store.search.inLibrary": "In library",
  "store.search.on.two": "On {n} websites",
  "store.search.on.few": "On {n} websites",
  "store.search.on.many": "On {n} websites",
  "store.search.choose": "Choose a website to read it on",
  "store.notInstalled": "Source “{sourceId}” isn't installed.",

  // extensions manager (ExtensionsView.tsx + components/extensions/*) —
  // install / update / remove the source extensions behind the Store, and
  // manage the repositories they are offered from. Version numbers are NOT
  // here: they render raw and LTR, like the `v{version}` line on a source
  // card, because a semver is the same string in every language.
  "extensions.manage": "Extensions",
  "extensions.title": "Extensions",
  "extensions.subtitle":
    "Every source is an extension. Install the ones you want, keep them current, and choose which repositories they are offered from.",
  "extensions.loadError":
    "Couldn't load the extensions catalogue — press Retry. ({error})",
  "extensions.installedHeading": "Installed",
  "extensions.availableHeading": "Available",
  "extensions.searchPlaceholder": "Search extensions…",
  "extensions.noMatches": "No extensions match these filters.",
  "extensions.reposHeading": "Repositories",
  "extensions.noneInstalled":
    "No extensions installed yet — install one from Available below.",
  "extensions.noneAvailable":
    "Everything your repositories offer is already installed.",
  "extensions.install": "Install",
  "extensions.update": "Update",
  "extensions.updateAll": "Update all ({n})",
  "extensions.remove": "Remove",
  "extensions.retry": "Retry",
  "extensions.unknownError": "no details were captured",
  "extensions.apiVersionNotice":
    "Requires a newer version of Riwaq. Update the app and it will load; until then it can't be used.",
  "extensions.apiVersionAvailableNotice":
    "Built for a different version of Riwaq, so installing it now would only leave it unusable. Update the app and it will be offered here.",
  "extensions.brokenNotice":
    "This extension failed to load, so its website can't be browsed — Retry downloads it again from its repository, Remove deletes it. ({error})",
  "extensions.installFailed":
    "Install failed and nothing was written to this device — press Install to try again. ({error})",
  "extensions.updateFailed":
    "Update failed and the installed version is untouched — press Update to try again. ({error})",
  "extensions.retryFailed":
    "Couldn't fetch it again — press Retry to try once more. ({error})",
  "extensions.removeFailed":
    "Couldn't remove this extension — press Remove to try again. ({error})",
  "extensions.removeTitle": "Remove “{name}”?",
  "extensions.removeBody":
    "Its bundle is deleted from this device and the website disappears from Sources. Books already in your library stay where they are, and you can install it again at any time.",
  // repositories section
  "extensions.repoAddLabel": "Repository URL",
  "extensions.repoAddPlaceholder": "https://example.com/index.min.json",
  "extensions.repoAdd": "Add",
  "extensions.repoUrlInvalid":
    "That isn't a web address. A repository URL starts with https:// and points at its index file.",
  "extensions.repoAddFailed":
    "Couldn't add this repository — check the address and try again. ({error})",
  "extensions.repoOfficialBadge": "Riwaq's own repository",
  "extensions.staleList":
    "This list may be out of date — couldn't refresh it. {error}",
  "extensions.retryNoRepo":
    "Couldn't reload this extension, and the repository it came from is no longer configured — add it back to reinstall.",
  "extensions.repoCountOne": "{n} extension offered",
  "extensions.repoCountOther": "{n} extensions offered",
  "extensions.repoEmpty": "Offers no extensions.",
  "extensions.repoUnreachable":
    "Couldn't be reached, and nothing was saved from it earlier — its extensions aren't listed. ({error})",
  "extensions.repoStale":
    "Couldn't be reached — showing the copy saved on this device.",
  "extensions.repoLastChecked": "Last checked {when}",
  "extensions.repoNeverChecked": "Never checked",
  "extensions.noRepos":
    "No repositories configured — add one below to see extensions you can install.",
  "extensions.repoRemoveTitle": "Remove “{name}”?",
  "extensions.repoRemoveBodyOne":
    "{names} stays installed and keeps working — it only stops being offered updates.",
  "extensions.repoRemoveBodyOther":
    "{names} stay installed and keep working — they only stop being offered updates.",
  "extensions.repoRemoveBodyNone":
    "Nothing installed came from this repository, so only its listings disappear.",
  "extensions.repoRemoveFailed":
    "Couldn't remove this repository — press Remove to try again. ({error})",
  // Joins the affected-extension names in the remove-repository dialog.
  "extensions.listSeparator": ", ",
  "extensions.trustTitle": "Extensions run with Riwaq's access",
  "extensions.trustBody":
    "Anything you install from a repository runs inside Riwaq: it can reach the websites the app reaches and read what the app reads. Add a repository only if you trust whoever publishes it.",
  "extensions.trustConfirm": "I understand — add it",

  // Section carousel (SectionCarousel.tsx) arrow buttons on a source's home
  // page. "left"/"right" name the button's fixed physical position on
  // screen, not a scroll direction — the carousel already reverses the
  // underlying scroll math under RTL so the visible arrow always moves
  // content the way it looks like it should.
  "carousel.scrollStart": "Scroll back",
  "carousel.scrollEnd": "Scroll forward",

  // source — app-authored copy shipped with the bundled source extensions.
  // Card titles/descriptions now come from each site's own metadata (see
  // registry.ts), so only the fallback section headings live here — used on
  // the rare occasion a source's homepage doesn't yield one.
  "source.section.trendingFallback": "Trending",
  "source.section.hotUpdatesFallback": "Hot updates",

  // novel detail view (NovelDetailView.tsx) — action row, chapter search,
  // volumes accordion, per-chapter download button. The novel's own
  // scraped title/synopsis/author name/chapter+volume titles are NOT
  // here — those render as raw data. "novel.volumeFallback" backs the
  // "Volume N" placeholder title kolnovel-theme.ts/cenele.ts generate
  // when a source's own volume has no scraped label (surfaced in this
  // view + the downloads dialogs).
  "novel.loadError": "Couldn't load this novel — {error}",
  "novel.noDataReturned": "no data returned",
  "novel.noCover": "No cover",
  "novel.shelves": "Shelves",
  "novel.moreActions": "More actions",
  "novel.descMore": "more",
  "novel.descLess": "less",
  "novel.fromSource": "From {source}",
  "novel.read": "Read",
  "novel.addToLibrary": "Add to library",
  "novel.downloadRange": "Download chapters",
  "novel.removeConfirm":
    "Remove this novel from your library? Your downloaded chapter ranges (if any) are kept.",
  "novel.searchChaptersPlaceholder": "Search chapters…",
  "novel.clearChapterSearch": "Clear chapter search",
  "novel.searchingChapters": "Searching chapters…",
  "novel.searchChaptersError": "Couldn't search chapters — {error}",
  "novel.searchChaptersNoMatches": "No matches for “{query}”.",
  "novel.chaptersHeading": "Chapters",
  "novel.chapterCountShort": "{n} ch.",
  "novel.chaptersLoadError": "Couldn't load chapters — {error}",
  "novel.queuedClickCancel": "Queued — click to cancel",
  "novel.downloadingClickCancel": "Downloading ({pct}%) — click to cancel",
  "novel.downloadChapter": "Download chapter",
  "novel.downloadVolume": "Download volume",
  "novel.downloadVolumeConfirmTitle": "Download this volume?",
  "novel.downloadingVolume": "Queuing volume…",
  "novel.volumeAllDownloaded": "All chapters downloaded",
  "novel.volumeFallback": "Volume {n}",
  // Rare technical fallback (deferred from Task 10): a scraped chapter with
  // no usable title text after sanitization. Same rationale + pattern as
  // volumeFallback above — synthesized directly in the (non-React) source
  // parser via `makeTr(currentUiLocale())`, since it's a fallback DATA value
  // that gets persisted, not something rendered through a single display
  // site later.
  "novel.chapterNoTitleFallback": "{n} - No Title",

  // A saved novel whose source extension is gone (uninstalled), failed to
  // load, or wants a newer app. The page still renders in full from the
  // snapshot on disk — these strings are the banner that says why the
  // online half of it is unavailable, plus the hover/focus reasons on each
  // control that had to be disabled. "{source}" is the extension's own
  // display name when the app still knows it, and its id otherwise — a
  // removed extension takes its manifest with it.
  "novel.offline.missingTitle": "The “{source}” extension isn't installed",
  "novel.offline.missingBody":
    "Everything saved on this device is below — details, the chapter list, and any chapter you downloaded. Install the extension again to download new chapters or refresh the listing.",
  "novel.offline.brokenTitle": "The “{source}” extension failed to load",
  "novel.offline.brokenBody":
    "What is saved on this device still opens. New downloads and refreshes need a working extension — Retry or reinstall it under Extensions. ({error})",
  "novel.offline.apiVersionTitle":
    "The “{source}” extension needs a newer Riwaq",
  "novel.offline.apiVersionBody":
    "What is saved on this device still opens. Update the app to download new chapters again.",
  "novel.offline.openExtensions": "Open Extensions",
  "novel.offline.needsExtension":
    "Needs the “{source}” extension — install it to download again.",
  "novel.offline.chapterNotDownloaded":
    "Not downloaded — reading it needs the “{source}” extension.",
  "novel.offline.volumeNotLoaded":
    "These chapters were never loaded onto this device — fetching them needs the “{source}” extension.",
  "novel.offline.nothingDownloaded":
    "No chapter is downloaded — reading needs the “{source}” extension.",

  // streaming reader (SourceStreamReader.tsx) — status/error chrome unique
  // to the source-backed streaming reader (novel load, chapter fetch). The
  // reader's own toolbar/back/prev/next/TOC/progress/settings chrome reuses
  // reader.* — DesktopReader/MobileReader render it directly and already
  // resolve it from the UI locale. Scraped chapter content, and the novel's
  // own title, are NOT here — they render as raw data.
  "stream.loadingNovel": "Loading novel…",
  "stream.loadingVolumes": "Loading the chapter list… {done} / {total} volumes",
  "stream.noChapters": "This novel has no chapters.",
  "stream.loadErrorTitle": "Couldn't load this novel",
  "stream.loadingChapter": "Loading chapter…",
  "stream.chapterErrorTitle": "Couldn't load this chapter",
  "stream.backToNovel": "Back to novel",
  // Reader-side twin of novel.offline.*: the novel opened from its saved
  // snapshot, but this particular chapter was never downloaded and there is
  // no extension left to fetch it with.
  "stream.chapterNeedsExtension":
    "This chapter isn't saved on this device, and the “{source}” extension isn't installed — install it to read this one.",

  // docx manage-import view (DocxManageView.tsx) — the "manage before
  // importing" section manager for staged .docx conversions. The document's
  // OWN content (source filename, detected language code, section/heading
  // text, body preview, and unrecognized block-tag names) is DATA and is
  // NOT translated here — it renders raw / as interpolation params.
  // "RTL"/"LTR" and the H1–H6/IMG/P block-type codes are technical
  // structure notation (same rationale as "OLED"/"px" above) and stay
  // literal Latin abbreviations in both locales; only the spelled-out
  // block-type words (LIST/QUOTE/TABLE) are localized.

  // Native file-picker filter labels (Tauri's open() dialog — the "Files of
  // type" dropdown on Windows/Linux; the doc-import filter reuses
  // sidebar.wordDoc's identical text). Resolved via currentUiLocale() the
  // same way the source parsers do, since these store functions have no
  // React context.
  "picker.filterImage": "Image",

  // ── Task 13: user-facing error / status message sweep ──────────────────
  // Library.tsx toast bodies (dynamic parts — book/doc titles, counts, and
  // caught-error `.message` text — travel as interpolation params; see the
  // BOUNDARY note in the task brief).
  "status.emptyFolderImport":
    "That folder has no EPUB files at its top level — can't import an empty folder.",
  "status.importedFolderSkippedOne":
    "Imported {n} book, skipped {skipped} that couldn't be parsed.",
  "status.importedFolderSkippedOther":
    "Imported {n} books, skipped {skipped} that couldn't be parsed.",
  "status.importedFolderOne": "Imported {n} book.",
  "status.importedFolderOther": "Imported {n} books.",
  "status.coverNotFoundInEpub":
    "Couldn't find a cover in the original EPUB. Try “Set cover…” to pick an image yourself.",
  "status.alreadyInLibraryOne": "{n} already in your library.",
  "status.alreadyInLibraryOther": "{n} already in your library.",

  // Progress-phase labels. `job.phase` (download queue conversions) and
  // import `Step.label` (source + docx importers) are free-form English
  // strings set deep in non-React modules with no `tr` access — translated
  // at the DISPLAY site via `src/i18n/statusLabels.ts`'s `phaseLabel()`,
  // which maps the raw string to one of these keys (falling back to the
  // raw text for anything unrecognized). The producing modules keep
  // emitting the same fixed English text; treat it as a stable code.
  "status.phase.queued": "Queued",
  "status.phase.loadingSnapshot": "Loading snapshot",
  "status.phase.buildingEpub": "Building EPUB",
  "status.phase.savingToLibrary": "Saving to library",
  "status.phase.addingToLibrary": "Adding to library",
  "status.phase.readingFile": "Reading file",
  "status.phase.detectingLanguage": "Detecting language",
  "status.phase.convertingDocument": "Converting document",
  "status.phase.detectingChapters": "Detecting chapters",
  "status.phase.preparingPages": "Preparing pages",
  "status.phase.fetchingCover": "Fetching cover",
  "status.phase.fetchingChapters": "Fetching chapters",
  "status.phase.downloadingInlineImages": "Downloading inline images",
  "status.phase.loadingSourcePage": "Loading {source} page",
  "status.phase.fetchingChapterProgress": "Fetching chapter {n} / {total}",
  "status.phase.downloadingInlineImagesProgress":
    "Downloading inline images ({n}/{total})",
  "status.phase.loadingVolume": "Loading volume {n} / {total}: {title}",
  "status.phase.readingChapterProgress": "Reading chapter {n} / {total}",
  "status.phase.fetchingImageProgress": "Fetching image {n} / {total}",
  "status.phase.savedTitled": "Saved “{title}”",
  "status.phase.resumingVolume": "Resuming at volume {n} / {total}",
  "status.phase.buildingVolume": "Building volume {n} / {total}",
  "status.phase.savingVolume": "Saving volume {n}",
  "status.percentOnly": "{pct}%",
  "status.phaseWithPercent": "{phase} · {pct}%",

  // Stable, app-authored `Error.message` strings recognized by
  // `errorLabel()` (same file) at the display site (Library.tsx toasts,
  // DownloadQueueView's job.error, ImportProgress's state.error). Anything
  // NOT one of these stays raw — see BOUNDARY note.
  "error.anotherImportRunning": "Another import is already running",
  "error.unsupportedFile":
    "That file isn't an EPUB, PDF or DOCX — nothing to import.",
  "error.anotherImportInProgress": "Another import is still in progress.",
  "error.novelNotInLibrary": "This novel is no longer in your library",
  "error.novelNoChaptersToConvert": "This novel has no chapters to convert.",
  "error.sourceNotInstalledBuild":
    "Source “{sourceId}” isn't installed in this build.",
  "error.sourceNotInstalledDownload":
    "Source “{sourceId}” isn't installed — can't download this chapter.",

  // System (OS-level) download notifications — src/store/downloadNotifier.ts
  // runs outside the component tree, so it resolves the UI locale the same
  // way kolnovel-theme.ts / cenele.ts already do (`document.documentElement.lang`)
  // and calls `makeTr()` directly rather than using `useI18n()`.
  // Android notification-channel metadata (registered once, lazily, on the
  // first permitted notification — see ensureChannel() in
  // downloadNotifier.ts). Resolved the same way as the rest of this file.
  "status.notif.reauthTitle": "Verification needed",
  "status.notif.reauthBody":
    "{host} needs its browser check completed again. Open the app and reopen the novel to continue downloading.",
  "status.notif.channelName": "Downloads",
  "status.notif.channelDescription":
    "Chapter downloads and offline-book conversions",
  "status.notif.convertingTitle": "Converting {novel}",
  "status.notif.percentDone": "{pct}% done",
  "status.notif.preparingOfflineBook": "Preparing offline book",
  "status.notif.jobsDoneOf": "{done} of {total} jobs done",
  "status.notif.downloadingChapterTitle": "Downloading {novel} — Ch. {n}",
  "status.notif.downloadingChaptersTitle": "Downloading chapters",
  "status.notif.backgroundWorkFinished": "Background work finished",
  "status.notif.completedCount": "{n} completed",
  "status.notif.failedCount": "{n} failed",
  "status.notif.cancelledCount": "{n} cancelled",
  "status.notif.allDone": "All done",
  "status.notif.jobsCompleteOne": "1 job complete",
  "status.notif.jobsCompleteOther": "{n} jobs complete",
  "status.notif.downloadingProgress": "Downloading {done} of {total} · {pct}%",
  "status.notif.importingTitle": "Importing book",
  "status.notif.importingBody": "{pct}% done",
  "status.notif.backgroundTasksTitle": "Background tasks · {pct}%",
  "status.notif.mixedBody": "{parts}",
  "status.notif.partDownloads": "Downloading {n}",
  "status.notif.partConverting": "Converting",
  "status.notif.partImporting": "Importing",
  "status.notif.chaptersDownloaded": "{n} chapters downloaded",
  "status.notif.downloadComplete": "Download complete",
  "status.notif.offlineBookReady": "Offline book ready",
  "status.notif.importComplete": "Import complete",
  "status.notif.allTasksDone": "All tasks complete",
  "status.notif.bookImported": "Book added to your library",
  "status.notif.importFailed": "Import failed",
  "status.notif.conversionFailed": "Offline book failed",

  // ContextMenu.tsx — status submenu labels reuse sidebar.reading/finished/
  // wishlist; these cover the menu's own remaining chrome.
  "contextMenu.status": "Status",
  "contextMenu.statusNone": "None",
  "contextMenu.editBookInfo": "Edit book info",
  "contextMenu.removeBook": "Remove book",

  // Updates. The only network request Riwaq makes on its own behalf, so the
  // hint says plainly what it contacts and what it does not send.
  "settings.updates": "Check for updates",
  "settings.updates.hint":
    "Riwaq asks GitHub whether a newer version exists when you open it, at most once an hour. Nothing about you or your books is sent, and nothing downloads until you tap Update.",
  "settings.updates.checkNow": "Check now",
  "settings.updates.whatsNew": "What's new in this version",
  "settings.updates.checking": "Checking…",
  "settings.updates.upToDate": "You're on the latest version ({v}).",
  "settings.updates.failed":
    "Couldn't reach GitHub. Check your connection and try again.",
  "settings.updates.managed":
    "Updates for this install come from your software store.",
  "update.available": "Riwaq {v} is available",
  "update.action.install": "Update",
  "update.action.download": "Download",
  "update.action.later": "Later",
  "update.action.whatsNew": "What's new",
  "update.downloading": "Downloading…",
  "update.opening": "Opening…",
  "update.failed": "Update failed. Try downloading it instead.",
  "whatsNew.title": "What's new in {v}",
  "whatsNew.highlight": "Highlight",
  "whatsNew.kind.new": "New",
  "whatsNew.kind.improved": "Improved",
  "whatsNew.kind.fixed": "Fixed",
  "whatsNew.onGithub": "Release notes on GitHub",
  "whatsNew.noNotes": "Riwaq {v} is available.",
  "whatsNew.next": "Next",
  "whatsNew.skip": "Skip",
  "whatsNew.done": "Start reading",
  "whatsNew.gotIt": "Got it",
  "whatsNew.now": "You're now on {v}",
  "whatsNew.page": "Page {n} of {total}",
  "update.pill.available": "Update available · {v}",
  "update.pill.progress": "Downloading · {p}%",
  "update.pill.waiting": "Waiting for Wi-Fi · {v}",
  "update.pill.ready": "Ready to install · {v}",
  "update.pill.failed": "Download failed · Retry",
  "update.sheet.update": "Update · {mb} MB",
  "update.sheet.size": "{mb} MB",
  "update.sheet.skip": "Skip this version",
  "update.mobile.warn": "You're on mobile data. This update is {mb} MB.",
  "update.mobile.wait": "Wait for Wi-Fi",
  "update.mobile.anyway": "Update anyway",
  "update.toast.later": "OK. It'll wait for you in Settings → About.",
  "update.toast.show": "Show",
  "update.toast.skipped":
    "Riwaq won't remind you about {v}. You'll still hear about the next one.",
  "update.toast.undo": "Undo",
  "update.dl.title": "Downloading {v}…",
  "update.dl.of": "{a} of {b} MB",
  "update.dl.keep":
    "Keep reading. It finishes in the background, and the pill shows progress.",
  "update.dl.hide": "Hide",
  "update.dl.cancel": "Cancel",
  "update.perm.title": "One last step: allow updates",
  "update.perm.body":
    "Android asks once before an app can install its own updates. Turn on “Allow from this source”, then come back. Riwaq continues automatically.",
  "update.perm.open": "Open Android settings",
  "update.ready.title": "Ready to install",
  "update.ready.body":
    "Downloaded and verified. Your books, highlights and progress stay exactly where they are.",
  "update.ready.install": "Install now",
  "update.fail.title": "The download didn't finish",
  "update.fail.offline":
    "Your connection dropped at {p}%. Nothing was changed. Riwaq will pick up where it stopped.",
  "update.fail.offlineStart":
    "Couldn't reach GitHub. Check your connection and try again.",
  "update.fail.checksum":
    "The file didn't match what was published, so it was deleted.",
  "update.fail.signature":
    "This file isn't a Riwaq update for this install, so it was deleted.",
  "update.fail.storage": "Not enough space: needs {mb} MB free.",
  "update.fail.install": "Android couldn't install the update.",
  "update.unverified": "Couldn't verify this update.",
  "update.fail.resume": "Resume download",
  "update.fail.again": "Try again",
  "update.card.available": "Riwaq {v} is available",
  "update.card.ready": "Riwaq {v} is ready",
  "update.card.failed": "The update didn't finish",
  "update.restart": "Restart now",
  "update.restartBody":
    "Restart Riwaq to finish. Your books and progress stay exactly where they are.",
  "update.failDesktop":
    "Nothing was changed. Check your connection and try again, or download it from GitHub.",
  "update.manualBody":
    "This install (.deb/.rpm) can't update itself. Download the new package and install it as usual.",
  "update.keepReading": "Keep reading. Riwaq tells you when it's ready.",
  "update.restartManually":
    "The update is installed. Quit and reopen Riwaq to finish.",
  "settings.updates.beta": "Beta versions",
  "settings.updates.beta.hint":
    "Get test versions before everyone else. They can have problems.",
  "update.beta": "Beta",
  "update.beta.body":
    "This is a beta, a test version that can have problems. Your library stays as it is, and the finished version comes to you when it is out.",
  "update.beta.noReturn":
    "Going back to an older version means uninstalling Riwaq, which deletes your library.",
  "settings.updates.overMobile": "Over mobile data",
  "settings.updates.mobileAsk": "Ask first",
  "settings.updates.mobileAlways": "Always",
  "settings.updates.mobileWifi": "Wait for Wi-Fi",
  "settings.updates.managedBy": "Updates for this install come from {store}.",
  "settings.updates.yourStore": "your app store",
  "settings.updates.openStore": "Open {store}",
  "settings.updates.github": "Download from GitHub",
  "settings.updates.seeNew": "See what's new",
  "sidebar.settingsUpdate": "Settings, update available",

  // ── profile, favorites, reading history ──
  "sidebar.profile": "Profile",
  "sidebar.goalToday": "{n} of {goal} min today",
  "sidebar.goalMet": "Goal met · {days}",
  "sidebar.setUpProfile": "Set up your profile",
  "sidebar.profileUpdate": "Profile, update available",
  "sidebar.favorites": "Favorites",
  "library.emptyFavorites": "Books you love will sit here.",
  "favorites.add": "Add to favorites",
  "favorites.remove": "Remove from favorites",
  "favorites.added": "Added to favorites: {title}",
  "favorites.removed": "Removed from favorites: {title}",
  "favorites.hintClick": "Right-click a book to add it to your favorites.",
  "favorites.hintHold": "Hold a book to add it to your favorites.",
  "favorites.seeAll": "See all {n}",
  "favorites.byAdded": "Recently added",
  "favorites.byTitle": "Title",
  "profile.edit": "Edit profile",
  "profile.unnamed": "Reader",
  "profile.since": "Reading on Riwaq since {date}",
  "profile.goals": "Goals",
  "profile.editGoals": "Edit goals",
  "profile.today": "Today",
  "profile.ofMinutes": "of {n} min",
  "profile.toGo": "{time} to go",
  "profile.dayMet": "Goal met. Anything more is a bonus.",
  "profile.resume": "Resume",
  "profile.chooseBook": "Choose a book",
  "profile.inYear": "In {year}",
  "profile.ofBooks": "of {books}",
  "profile.booksToGo": "{books} to go by {date}",
  "profile.yearMet": "Yearly goal met",
  "profile.yearHint": "Mark a book as Finished to count it here.",
  "profile.overview": "Overview",
  "profile.timeRead": "Time read",
  "profile.streak": "Current streak",
  "profile.longestStreak": "Longest streak",
  "profile.daysRead": "Days read",
  "profile.booksFinished": "Books finished",
  "profile.average": "Average per reading day",
  "profile.activity": "Activity",
  "profile.week": "Week",
  "profile.month": "Month",
  "profile.earlier": "Earlier",
  "profile.later": "Later",
  "profile.perDay": "{time} a day on average",
  "profile.goalLine": "Goal {time}",
  "profile.reading": "Reading",
  "profile.listening": "Listening",
  "profile.readOn": "You read on {days}",
  "profile.noReading": "No reading",
  "profile.less": "Less",
  "profile.more": "More",
  "profile.byBook": "By book",
  "profile.mostTime": "Most time",
  "profile.mostRecent": "Most recent",
  "profile.bookLine": "{days} · last read {date}",
  "profile.showAll": "Show all {n} books",
  "profile.showLess": "Show less",
  "profile.startTitle": "Your reading starts here",
  "profile.startBody":
    "Open a book and read for five minutes. Your time, streak and charts fill in from there.",
  "profile.private":
    "Your reading history stays on this device. You can export or clear it in Settings, under Backup.",
  "profile.paused":
    "Recording is paused, so new reading isn't counted. You can turn it back on in Settings, under Backup.",
  "profile.stats": "Reading stats",
  "profile.time": "Time",
  "profile.days": "Days",
  "profile.started": "Started",
  "profile.lastRead": "Last read",
  "profile.progress": "Progress",
  "profile.timeLeft": "Time left, estimated",
  "profile.last30": "Last 30 days",
  "profile.noTime": "No reading time yet.",
  "profile.deletedBook": "No longer in your library",
  "profile.markFinished": "Mark as finished",
  "profile.name": "Name",
  "profile.picture": "Picture",
  "profile.cover": "Cover",
  "profile.coverN": "Cover {n}",
  "profile.chooseImage": "Choose image",
  "profile.removePicture": "Remove",
  "window.minimize": "Minimize",
  "window.maximize": "Maximize",
  "window.restore": "Restore",
  "profile.movePicture": "Move the picture",
  "profile.moveCover": "Move the cover",
  "profile.moveHint": "Drag the image to choose the part that shows.",
  "profile.badImage":
    "This image couldn't be opened. Try a JPG, PNG or WebP file.",
  "profile.saveError": "Your changes couldn't be saved. Try again.",
  "profile.dailyGoal": "Daily goal",
  "profile.yearlyGoal": "Yearly goal",
  "profile.dailyHint": "On the days you read, you average {time}.",
  "profile.yearlyHint": "You have finished {books} so far this year.",
  "profile.restDays": "Rest days",
  "profile.restDaysHint": "Missing one day in seven doesn't end your streak.",
  "profile.decrease": "Decrease",
  "profile.increase": "Increase",
  "profile.dur.h": "{h} h",
  "profile.dur.hm": "{h} h {m} m",
  "profile.dur.m": "{m} min",
  "profile.day.one": "{n} day",
  "profile.day.two": "{n} days",
  "profile.day.few": "{n} days",
  "profile.day.many": "{n} days",
  "profile.book.one": "{n} book",
  "profile.book.two": "{n} books",
  "profile.book.few": "{n} books",
  "profile.book.many": "{n} books",
  "settings.history.track": "Record reading time",
  "settings.history.trackHint": "Turn off to pause your stats.",
  "settings.history.export": "Export reading history",
  "settings.history.exportDone": "Reading history exported",
  "settings.history.exportError": "The reading history couldn't be exported",
  "settings.history.clear": "Clear reading history",
  "settings.history.clearTitle": "Clear reading history?",
  "settings.history.clearBody":
    "Your reading time and streaks are deleted and can't be brought back. Books, highlights, favorites and goals are kept.",
  "settings.history.clearConfirm": "Clear history",
  "settings.history.cleared": "Reading history cleared",
  "settings.history.clearError": "The reading history couldn't be cleared",
} as const;
