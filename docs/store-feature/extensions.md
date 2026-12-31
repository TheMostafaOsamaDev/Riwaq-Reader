# Extensions

An extension teaches Riwaq to read one website. It is a JavaScript module plus a
manifest. To write one, work in
[Riwaq-Extensions](https://github.com/TheMostafaOsamaDev/Riwaq-Extensions). This
page is about the app's side.

```
Store screens ──▶ Source (the extension) ──▶ SourceHost ──▶ Rust ──▶ the website
```

## The interface

`src/sources/types.ts` is **copied** from the extensions repository. When the
contract changes there, copy it again and re-add the one local field its header
describes (`installedFrom`).

| Method | |
|---|---|
| `canHandle(url)` | Is this link one of ours? |
| `getHomeSections()` | Rows for the site's home page |
| `search(query, page)` | Results, and whether there are more |
| `getNovel(url)` | Details and the chapter list, without chapter text |
| `getChapterContent(chapter)` | One chapter's paragraphs and pictures |
| `getVolumeChapters` *optional* | One volume at a time, with `hasLazyVolumes` |
| `searchChapters` *optional* | Search inside a novel. Match results by `url`, not `id` |
| `resolveImage` *optional* | Supplies pictures that have no URL, such as from a PDF |

The UI checks whether an optional method exists and hides the feature if not.

For a site with lazy volumes, `getNovel` returns empty volumes. Anything that
needs the full list, such as the reader, has to complete it first with
`sources/lazyVolumes.ts`.

## Installing and loading

1. A **repository** is a URL to an index file listing extensions. The official one
   is in `extensions/repos.ts`. People can add others after a warning.
2. Installing downloads the bundle and checks its SHA-256 against the index before
   writing anything. The icon has no hash, so it is only ever shown as an image.
3. The files are written to `staging/` and then renamed, so a half-finished
   install is never loaded.
4. `loader.ts` checks `apiVersion` before running any of the code. An extension
   that fails to load shows an error on its own card, and the rest keep working.

```
riwaq/extensions/
├── repos.json
├── index-cache/       the last good copy of each index, for offline use
├── installed/<id>/    index.js, manifest.json, icon.png, origin.json
├── staging/<id>/
└── trash/<id>/
```

Only the repository an extension came from can update it.

### The registry

`sources/registry.ts` answers `listSources()`, `getSource(id)` and
`findSourceForUrl(url)` without waiting, but only once extensions have loaded.
Await `ensureExtensions()` first, or subscribe to changes. A missing extension
is a normal case: a saved novel must still open offline.

If an id is renamed, add it to `ID_ALIASES`, because saved novels store the old
one.

## Reaching the network

An extension should use only the `SourceHost` it is given. This is a convention
and not a sandbox: the code runs in the app's page. That is why adding a
repository shows a warning.

| Host | |
|---|---|
| `fetch`, `fetchBytes` | Requests from Rust, with no CORS limits. All share one cookie jar |
| `renderAndExtract` | Loads the page in a hidden window and runs a script. **Desktop only** |
| `pdf.extractChapter` | Text and pictures from a PDF chapter |
| `locale`, `log` | The app's language, and logging |

When a site answers with a Cloudflare check, `host.ts` tries again through a real
browser session. That is desktop only too, so on a phone the request fails with a
message. An extension meant for phones must work with plain `fetch`.
