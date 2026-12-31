# Bottom sheets

`src/components/MobileSheet.tsx` is the only bottom sheet, used by every panel
and menu on phones and tablets. A call site chooses the size and the content. It
never handles a gesture itself, so all sheets behave the same way.

| File | Job |
|---|---|
| `MobileSheet.tsx` | Open, measure, close, unmount |
| `sheet/SheetController.ts` | Where the sheet is and how it moves |
| `sheet/gesture.ts` | Who owns a touch |
| `sheet/physics.ts` | Snap choice, spring, resistance, and all the constants |
| `sheet/input.ts` | Touch, mouse and wheel events |
| `sheet/measure.ts`, `sheet/animate.ts` | Sizing, and running animations |

**Position never goes through React state.** The controller writes `transform`
and `opacity` to the DOM. When the drag offset was React state, every finger
movement re-rendered the whole Settings panel.

## Sizes

A sheet rests at **full** (the whole screen), at its **default** height, or
closed.

- `height`: the default height, as any CSS length.
- `expandable={false}`: no full size.
- `fitContent`: as tall as its content, up to 90% of the screen, and never
  expands. Used for menus.

The box is laid out once and then only moved, so content doesn't reflow when the
sheet changes size.

## Who owns a touch

This is decided once, on the first movement past a small distance. The **body**
is the first `[data-sheet-scrollable]`, or else the sheet's own content.
**Chrome** is everything else: handle, header, footer.

| Where | Sheet | Movement | Result |
|---|---|---|---|
| Chrome | any | up or down | Drags the sheet |
| Body | expandable, not full | up | The sheet rises to full, then the same swipe scrolls the list |
| Body | any | down, list at its top | Pulls the sheet down |
| Body | any | down, list not at its top | Normal scroll. If it reaches the top, the sheet takes over |
| Body | full | up | Normal scroll |
| Body | not expandable | up | Scrolls if there is more to see, otherwise resists |
| List inside the body | any | any | Scrolls itself and never moves the sheet |

- **Sideways** movements belong to the content, sliders included. A slider takes
  only a clearly sideways drag (`hooks/useSliderGesture.ts`).
- **A focused text field** is never dragged, so selecting text works.
- **Buttons and rows** are ordinary content: a swipe can start on one, and the
  click is cancelled if it turned into a drag.
- **An inner list** needs `overscroll-behavior: contain`.
- **Mouse** drags only from the chrome. The **wheel** expands the sheet first,
  then scrolls.

## Letting go

The sheet moves to the snap nearest to where it was heading, and a quick flick
always goes at least one step. Pulling 25% of the default height below default
closes it. The spring starts at the finger's speed, and touching a moving sheet
catches it where it is.

## Back, and the footer

- An open sheet adds a layer to the history (`useBackLayer`), so Back, Alt+← and
  Esc close it before anything else.
- Put a main button in `<SheetFooter>`. It stays on screen at the default height
  and renders in place outside a sheet, so desktop dialogs can share the content.

## When changing it

- A closed sheet must not add a touch listener that blocks scrolling.
- Never use `scrollIntoView` inside a sheet, because it also scrolls the page
  behind. Use the sheet context's `reveal(el)`.
- Use `--safe-bottom`, not `env(safe-area-inset-bottom)`, which reads 0 in older
  Android WebViews.
- Try it on a real phone. An emulator doesn't show how it feels.
