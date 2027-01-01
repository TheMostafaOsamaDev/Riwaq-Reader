import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * A colour written into a component is right in the theme it was tried in and
 * wrong in some other. Colours come from the theme (styles/tokens.ts); this
 * fails when one is typed in anywhere else.
 *
 * What is allowed is below, with why. Add a file only for a colour that really
 * is the same in every theme, and say so.
 */
const ALLOWED: Record<string, string> = {
  // Where colours are defined.
  "styles/palettes.ts": "the palettes",
  "styles/tokens.ts": "highlight and book-text colours",
  // On a picture, which looks the same in every theme.
  "components/BookCover.tsx": "drawn covers and badges on covers",
  "components/Button.tsx": "the variants for buttons on a picture",
  "components/ContextMenu.tsx": "a cover's shadow",
  "components/Hero.tsx": "text and shade on the hero's picture",
  "components/HeroStyleField.tsx": "a small picture of that hero",
  "components/Lightbox.tsx": "the picture viewer, always black",
  "components/NovelCard.tsx": "a badge on a cover",
  "components/SearchOverlay.tsx": "a cover's shadow",
  "components/ShelvesPage.tsx": "a badge on a cover",
  "components/SourceBadge.tsx": "a badge on a cover",
  "components/SourceIcon.tsx": "white behind a website's own icon",
  "components/library/HeroContinueCard.tsx": "text on a blurred cover",
  "components/library/LibraryCard.tsx": "a badge on a cover",
  "components/novel/NovelHero.tsx": "text on a blurred cover",
  "components/profile/parts.tsx": "the five profile cover patterns",
  "components/profile/profile.css": "a button on the profile cover",
  "profile/profileStore.ts": "white under a see-through picture",
  // Not the app's own colours.
  "components/BrandMark.tsx": "the logo",
  "reader/fixed/DocxPageSource.ts": "a document's paper before a theme is set",
  "reader/fixed/FixedPageReader.tsx": "a PDF's own black ink",
  "reader/fixed/FixedPageViewer.tsx": "a PDF's white sheet",
  // Masks: only how opaque the colour is counts.
  "components/HighlightColorRail.tsx": "a mask",
  "components/PageSwap.tsx": "a black cover while a page is swapped",
  // Drawn when there may be no theme.
  "components/AppErrorBoundary.tsx": "the crash screen",
  "components/ReaderDiagnostics.tsx": "a developer panel",
  "components/ReaderLogMarker.tsx": "a developer panel",
  "styles/global.css": "fallbacks before a theme is set",
};

const SRC = fileURLToPath(new URL("..", import.meta.url));
const COLOR =
  /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|\b(?:rgba?|hsla?|oklch|color-mix)\(/i;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name)
      ? [path]
      : [];
  });
}

/** The code without its comments, line numbers kept. */
const bare = (code: string) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/(^|\s)\/\/.*$/gm, "$1");

const found = new Map<string, string[]>();
for (const path of files(SRC)) {
  const name = relative(SRC, path).split("\\").join("/");
  bare(readFileSync(path, "utf8"))
    .split("\n")
    .forEach((line, i) => {
      if (!COLOR.test(line)) return;
      const at = `${name}:${i + 1}  ${line.trim()}`;
      found.set(name, [...(found.get(name) ?? []), at]);
    });
}

describe("hardcoded colours", () => {
  it("are only where they are the same in every theme", () => {
    const bad = [...found].flatMap(([f, at]) => (f in ALLOWED ? [] : at));
    expect(
      bad,
      "Use a colour from `theme`. If it really is the same in every theme, " +
        "add the file to ALLOWED in hardcodedColors.test.ts with the reason.",
    ).toEqual([]);
  });

  it("the list of exceptions has nothing left over", () => {
    expect(Object.keys(ALLOWED).filter((f) => !found.has(f))).toEqual([]);
  });

  it("no color-mix() or oklch(): Android 7 and macOS 11 can't draw them", () => {
    const at = [...found.values()].flat();
    expect(at.filter((l) => /color-mix\(|oklch\(/.test(l))).toEqual([]);
  });
});
