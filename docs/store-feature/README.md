# The Store

The Store browses novel websites. People can search one site or all of them, read
a chapter online, or add a novel to the library and download it.

Riwaq contains no code for any particular site. Each site is an **extension**,
kept in [Riwaq-Extensions](https://github.com/TheMostafaOsamaDev/Riwaq-Extensions)
and installed by the user. Fix a broken site there; it needs no app release.

- [`extensions.md`](./extensions.md): the Source interface, installing and loading
  extensions, how they reach the network
- [`offline-and-queue.md`](./offline-and-queue.md): what is saved for a novel, the
  download queue, read marks

## Where things live

| Path | What |
|---|---|
| `src/components/Store.tsx` | The Store's pages |
| `src/components/ExtensionsView.tsx`, `extensions/` | The extensions manager and repositories |
| `src/components/SourceHomeView.tsx` | One site: its home page and search |
| `src/components/search/`, `src/sources/globalSearch.ts` | Searching every site at once |
| `src/components/novel/` | A novel's page: details, volumes, chapters |
| `src/components/SourceStreamReader.tsx` | Reading chapters, online or downloaded |
| `src/components/downloads/`, `downloadChapters/` | The downloads page and the chapter picker |
| `src/extensions/` | Repositories, install, storage, loading |
| `src/sources/` | The interface, the registry, and the host given to extensions |
| `src/store/sourceLibrary.ts` | A saved novel on disk |
| `src/store/downloadQueue.ts` | The queue |
| `src-tauri/src/sources.rs`, `downloads.rs` | Requests and saving pictures |

Home pages and novels are kept in memory for five minutes
(`sources/sessionCache.ts`), so going back doesn't load the site again.

"Save as offline book" (`store/storeConversion.ts`) turns a saved novel into one
EPUB, or one per volume.
