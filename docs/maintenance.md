# Maintenance

Housekeeping that is worth doing now and then, and easy to forget.

## Stale remote branches

List the branches that are fully merged. Deleting those loses nothing:

```bash
git fetch --prune origin
git branch -r --merged origin/main --format='%(refname:short) %(committerdate:short)'
```

Then delete the ones you recognise with `git push origin --delete <name> …`.

Pull requests are squash-merged, so a finished branch may **not** be listed.
Check that its pull request was merged before deleting it.

## Dependencies

Run `pnpm outdated`. Being a patch or a minor version behind is fine. One to plan
for:

- **`pdfjs-dist`** is pinned `^4.7.76` and resolves to 4.10.38, the last 4.x.
  Later majors change the worker and the API, and this app relies directly on
  the text layer and highlight geometry, so an upgrade could shift highlights.
  Plan it as its own piece of work, with the PDF reader open beside it.

## Font licensing

Every bundled family carries its OFL text next to it. If you add one, add the
license in the same commit — a tagged release is a distribution, and an
unlicensed font in a release is much harder to walk back than one in a branch.
