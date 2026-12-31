# Riwaq developer docs

Start with [`CONTRIBUTING.md`](../CONTRIBUTING.md) for the everyday commands and
conventions, then come here for depth.

## Building and running

- [`setup.md`](./setup.md): toolchains, running on desktop, testing "Open with"
- [`ANDROID.md`](./ANDROID.md): the Android build, signing, permissions, in-app updates

## How the app works

- [`architecture.md`](./architecture.md): layout, data flow, what is on disk, and the decisions behind it
- [`design-system.md`](./design-system.md): themes, fonts, motion, layers, right-to-left
- [`features/bottom-sheets.md`](./features/bottom-sheets.md): who owns a touch, snaps, the Back button
- [`features/read-aloud.md`](./features/read-aloud.md): voices, engines, the catalogue
- [`store-feature/`](./store-feature/README.md): the Store, extensions, offline novels, the download queue

## Shipping and upkeep

- [`RELEASING.md`](./RELEASING.md): the two signing keys, cutting a release, betas
- [`fdroid/`](./fdroid/README.md): the F-Droid recipe and reproducible builds
- [`PERFORMANCE.md`](./PERFORMANCE.md): measuring speed on Android, and past results
- [`maintenance.md`](./maintenance.md): housekeeping

`screenshots/` and `assets/` are used by the main README, the Linux app
metadata and store listings. Check for links before renaming anything there.

## Keeping these docs useful

- Describe how things work **now** and why. The history is in git.
- Details of one module belong in the comment at the top of that file. These
  pages are for what spans several files.
- Mockups, specs and plans are working material. When the work ships, move what
  a developer still needs into one of these pages and delete the rest.

The specs and plans written up to December 2026 were removed that way. To read
one, for example:

```bash
git show 0c4942f:docs/superpowers/specs/2026-08-27-riwaq-extensions-design.md
git ls-tree -r --name-only 0c4942f docs/superpowers   # the full list
```
