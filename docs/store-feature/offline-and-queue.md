# Offline novels and the download queue

## What is saved

A novel in the library is an entry with `kind: "source"`:

```
riwaq/books/<entry-id>/
├── source.json               details, volumes, chapter list, and marks per chapter
├── cover.<ext>
├── state.json                highlights
└── chapters/<chapter-id>/    only for downloaded chapters
    ├── content.json          the text, with pictures named by file
    └── img-001.<ext>
```

| | Not downloaded | Downloaded |
|---|---|---|
| Library card, novel page, chapter list, read marks | works offline | works offline |
| Chapter text and pictures | needs the network | works offline |
| Searching inside the novel | needs the network | needs the network |

- The reader looks for a downloaded chapter first and then asks the site.
- `content.json` stores a picture's file name, never a full path, because the
  data folder differs between systems.
- Refreshing a novel keeps its download and read marks by matching chapter URLs.
  Chapter ids can change between visits.

## The queue

`src/store/downloadQueue.ts` runs three kinds of job: chapter downloads, "Save as
offline book", and fetching the cover of a newly added novel.

Downloading a chapter:

1. The extension returns the chapter's lines.
2. Rust saves each picture straight to disk.
3. The text is written, and then the chapter is marked in `source.json`.

How it behaves:

- Two downloads run at once by default. Settings allows one to five.
- A failed download is tried up to three times if the error looks temporary.
- The same chapter is never queued twice.
- Cancelling a running job lets its current request finish and drops the result.
- The queue is saved to `downloadQueue.json`. After a restart, unfinished jobs
  become **interrupted** and wait for Retry, so that a launch never starts a lot
  of downloads by itself.
- Changing many jobs at once goes through `batch()`, to redraw only once.

## In the background

On Android, `store/backgroundTasks.ts` keeps a foreground service running while
there is work, and the page itself is kept awake
([why](../PERFORMANCE.md)). Swiping the app away stops downloads. Android also
allows about six hours a day of this in the background.

## Read marks

A chapter is marked read when the reader leaves it or reaches its last paragraph.
This is stored in `source.json`, so it starts only once the novel is in the
library.
