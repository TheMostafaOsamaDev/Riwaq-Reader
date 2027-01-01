# Design system

The values live in code: `src/styles/tokens.ts`, `motion.ts` and
`readerThemes.ts`. This page is about how to use them.

Riwaq should feel warm and quiet: paper tones, rounded corners, one accent
colour, and nothing competing with the text. Arabic and English are equal.

## Themes

There are five app themes: sepia, light, dark, OLED and high contrast.
Components receive a `theme` prop and take every colour from it.

The colours are in `src/styles/palettes.ts`, one complete list per theme.
`tokens.ts` turns each into a `Theme` and adds the see-through ones (`rule`,
`hover`, `dangerSoft` and so on).

| Token | Use |
|---|---|
| `bg`, `paper`, `surround` | The page, the sheet a book is on, and around it |
| `chrome`, `chromeHover`, `chromeInk`, `chromeGlass` | Bars, side panels, filled controls |
| `raised` | Cards, menus and dialogs |
| `field`, `control`, `placeholder` | Inside a text field, its edge, its hint. `control` is also the edge of a checkbox or a switch |
| `ink`, `muted`, `disabled` | Main text, quiet text, and a mark that is off. A control that can't be used is dimmed as a whole instead |
| `rule`, `ruleStrong` | Hairlines. Too faint to be the only sign of a control |
| `hover`, `pressed` | A wash over a row that has no fill, and a stronger one for an empty cell |
| `focus` | The keyboard focus ring |
| `accent`, `accentText`, `onAccent` | Copper as a fill or a mark, as text, and the text on it |
| `success`, `warning`, `danger`, `info` | States. `dangerSoft` and `warningSoft` are the wash behind a message |
| `scrim`, `shadow` | Behind a dialog, under what floats |

Three surfaces sit on each other: the page, then `chrome`, then `raised`.
Inside a panel or a phone sheet use `onPanel(theme)`; inside a dialog, a menu or
a card, `onCard(theme)`. Then `theme.bg` is what is really underneath.

What CSS needs (placeholder, caret, selected text, focus) comes from
`themeScope(theme)`. It is set on `<html>`. Spread it on the root of anything
with a theme of its own, as the readers do.

- Don't type a colour into a component. `hardcodedColors.test.ts` fails when a
  file gets a new line with one, and lists the few places where a colour really is the same in every theme.
- Text must reach a contrast of 4.5:1, edges and icons 3:1.
  `palettes.test.ts` measures the pairs the app uses, in every theme.
- Don't branch on the theme's name for a colour. Add or fix a token.
- For a text field use `fieldBox` and `FIELD_CLASS`, for a search box
  `SearchBox`, for an error message `alertBox`, for a floating box `dialogCard`
  or `menuBox`.
- On OLED, shadows can't be seen, so borders and fills do the work. Always look
  at it separately from dark.
- Don't use CSS `color-mix()` or `oklch()`. Older Android WebViews don't support
  them.

To add a theme: add its palette, its name in `en.ts` and `ar.ts`, and run the
tests. An app theme also needs its first-paint colours in `index.html` and a
splash style on Android; tests check both.

The **reader theme** is separate (`readerThemes.ts`) and is saved per book. The
**text colour** is a fixed list per theme, not a free picker, and is nudged on a
page where it would be hard to read. It never recolours the bars or panels.

Highlight colour names are saved inside people's books. Add new ones, but never
rename or remove one.

## Fonts

Every font ships with the app in `public/fonts`. Nothing is loaded from the
network. A new font needs its licence file in the same commit.

- **Interface and titles:** Readex Pro, through `FONT_STACKS.sans`.
- **Chapter openings:** Markazi Text, through `FONT_CHAPTER_DISPLAY`.
- **Book text:** the reader's choice. Resolve it with `readingStack(key)`, so
  that it doesn't follow the interface font.

Every reading font falls back to Readex Pro, because some carry only one script.

## Right to left

- Use logical properties (`margin-inline-start`), never left or right.
- The interface mirrors with the app language. Book text follows the book's own
  language.
- Test new UI in Arabic.

## Layers

Take every z-index from `Z` (the whole app) or `Z_LOCAL` (inside one component).
A test fails if a number appears anywhere else. Add a named step rather than
nudging a neighbour.

## Motion

- Use the durations in `MOTION` and the curves in `EASE`.
- Animate `transform` and `opacity`. They run off the page's thread, so they stay
  smooth while it is busy. `color` and layout properties don't.
- For something appearing, use a transition rather than a keyframe that runs on
  mount, which WebKit can get stuck on.
- Respect reduced motion. CSS animations, transitions and blur stop by
  themselves: `data-calm` on `<html>` turns them off in `global.css`. Motion
  started by script has to ask (`useReducedMotion`, `isReducedMotion`).

## Touch

Targets are at least `TOUCH_TARGET_MIN` (44 px). On a phone, use
[`MobileSheet`](./features/bottom-sheets.md) for panels and menus.
