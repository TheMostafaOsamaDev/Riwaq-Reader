import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * A colour written into a component is right in the theme it was tried in and
 * wrong in some other. Colours come from the theme (styles/tokens.ts); this
 * fails when one is typed in anywhere else.
 *
 * What is allowed is below: how many lines of a file hold a colour, and why.
 * Raise a number only for a colour that really is the same in every theme.
 */
const ALLOWED: Record<string, [lines: number, why: string]> = {
  // Where colours are defined.
  "styles/palettes.ts": [550, "the palettes"],
  "styles/tokens.ts": [42, "highlight and book-text colours"],
  // On a picture, which looks the same in every theme.
  "components/BookCover.tsx": [6, "drawn covers and badges on covers"],
  "components/Button.tsx": [13, "the variants for buttons on a picture"],
  "components/ContextMenu.tsx": [1, "a cover's shadow"],
  "components/Hero.tsx": [5, "text and shade on the hero's picture"],
  "components/HeroStyleField.tsx": [7, "a small picture of that hero"],
  "components/Lightbox.tsx": [6, "the picture viewer, always black"],
  "components/NovelCard.tsx": [2, "a badge on a cover"],
  "components/SearchOverlay.tsx": [1, "a cover's shadow"],
  "components/ShelvesPage.tsx": [2, "a badge on a cover"],
  "components/SourceBadge.tsx": [6, "a badge on a cover"],
  "components/SourceIcon.tsx": [1, "white behind a website's own icon"],
  "components/library/HeroContinueCard.tsx": [4, "text on a blurred cover"],
  "components/library/LibraryCard.tsx": [2, "a badge on a cover"],
  "components/novel/NovelHero.tsx": [12, "text on a blurred cover"],
  "components/profile/parts.tsx": [4, "the five profile cover patterns"],
  "components/profile/profile.css": [2, "a button on the profile cover"],
  "profile/profileStore.ts": [1, "white under a see-through picture"],
  // A picture to keep or send, the same whatever the app's theme.
  "quote/draw.ts": [14, "light words on a picture, shadows"],
  "quote/tones.ts": [15, "its colours"],
  // Not the app's own colours.
  "components/BrandMark.tsx": [2, "the logo"],
  "reader/fixed/DocxPageSource.ts": [
    1,
    "a document's paper before a theme is set",
  ],
  "reader/fixed/FixedPageReader.tsx": [1, "a PDF's own black ink"],
  "reader/fixed/FixedPageViewer.tsx": [3, "a PDF's white sheet"],
  // Masks: only how opaque the colour is counts.
  "components/HighlightColorRail.tsx": [2, "a mask"],
  "components/PageSwap.tsx": [1, "a black cover while a page is swapped"],
  // Drawn when there may be no theme.
  "components/AppErrorBoundary.tsx": [7, "the crash screen"],
  "components/ReaderDiagnostics.tsx": [3, "a developer panel"],
  "components/ReaderLogMarker.tsx": [2, "a developer panel"],
  "styles/global.css": [11, "fallbacks before a theme is set"],
};

const SRC = fileURLToPath(new URL("..", import.meta.url));
const NAMES =
  "white|black|red|green|blue|yellow|orange|purple|pink|brown|gr[ae]y|silver|gold|crimson|tomato|navy|teal|maroon|olive|lime|aqua|cyan|magenta|beige|ivory|tan|coral|salmon|firebrick|(?:light|dark|dim|slate)gr[ae]y|darkred|orangered|hotpink|indigo|violet";
const COLOR = new RegExp(
  `#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\\b|\\b(?:rgba?|hsla?|oklch|color-mix)\\(|(?<![a-z_])(?:color|background|border|fill|stroke|(?:box|text)-?shadow)\\w*["']?\\s*[:=]\\s*[^;]*["'\\s](?:${NAMES})\\b(?!-)`,
  "i",
);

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
    const bad = [...found].flatMap(([f, at]) =>
      at.length === ALLOWED[f]?.[0] ? [] : at,
    );
    expect(
      bad,
      "Use a colour from `theme`. If it really is the same in every theme, " +
        "correct the file's line count in ALLOWED (hardcodedColors.test.ts).",
    ).toEqual([]);
  });

  it("the list of exceptions has nothing left over", () => {
    expect(Object.keys(ALLOWED).filter((f) => !found.has(f))).toEqual([]);
  });

  it.each([
    'background: "#ff000080"',
    'color: "#f00a"',
    'color: on ? "white" : theme.ink',
    "  color: crimson;",
  ])("notices %s", (line) => expect(line).toMatch(COLOR));

  it.each(['icon: "red"', "// see #1234", "textColor.navy"])(
    "leaves %s alone",
    (line) => expect(bare(line)).not.toMatch(COLOR),
  );

  it("no color-mix() or oklch(): Android 7 and macOS 11 can't draw them", () => {
    const at = [...found.values()].flat();
    expect(at.filter((l) => /color-mix\(|oklch\(/.test(l))).toEqual([]);
  });
});
