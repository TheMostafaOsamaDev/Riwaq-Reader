# Design system

The values live in code: `src/styles/tokens.ts`, `motion.ts` and
`readerThemes.ts`. This page is about how to use them.

Riwaq should feel warm and quiet: paper tones, rounded corners, one accent
colour, and nothing competing with the text. Arabic and English are equal.

## Themes

There are four app themes: sepia, light, dark and OLED. Components receive a
`theme` prop and take every colour from it.

| Token | Use |
|---|---|
| `bg`, `paper` | The page |
| `ink`, `muted` | Main and secondary text |
| `chrome`, `chromeInk`, `chromeGlass` | Bars and panels |
| `rule`, `ruleStrong` | Borders |
| `hover`, `chromeHover` | Hover fills |
| `danger` | Destructive actions. Put `bg`-coloured text on a solid fill |
| `ACCENT`, `ACCENT_FILL` | Copper. Use `ACCENT_FILL` under white text |

- Text must reach a contrast of 4.5:1. Tests check this.
- On OLED, shadows can't be seen, so borders and fills do the work. Always look
  at it separately from dark.
- Don't use CSS `color-mix()`. Older Android WebViews don't support it.

The **reader theme** is separate (`readerThemes.ts`) and is saved per book. The
**text colour** is a fixed list per theme, not a free picker, so text stays
readable. It never recolours the bars or panels.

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
- Respect reduced motion (`useReducedMotion`).

## Touch

Targets are at least `TOUCH_TARGET_MIN` (44 px). On a phone, use
[`MobileSheet`](./features/bottom-sheets.md) for panels and menus.
