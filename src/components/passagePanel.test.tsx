// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { noteHolder } from "../reader/highlightGroups";
import type { Highlight } from "../store/library";
import { THEMES } from "../styles/tokens";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../store/navigation", () => ({ pushLayer: () => () => {} }));

import { HighlightActionPopover } from "./HighlightActionPopover";
import { swatchWidth } from "./HighlightColorRail";
import { noteUnsaved } from "./PassagePanel";
import { SelectionPopover } from "./SelectionPopover";

const box = {
  top: 100,
  bottom: 120,
  firstLine: { left: 0, right: 50 },
  lastLine: { left: 0, right: 50 },
  dir: "ltr" as const,
};
const anchor = { getAnchor: () => box, insets: { top: 0, bottom: 0 } };
const make = (id: string, more: Partial<Highlight> = {}) =>
  ({
    id,
    chapter: 0,
    paragraphIndex: 0,
    charStart: 0,
    charEnd: 5,
    text: "Words",
    color: "pink",
    ts: 0,
    ...more,
  }) as Highlight;

let host: HTMLDivElement;
let root: Root;
const calls = {
  onDelete: vi.fn(),
  onUpdateNote: vi.fn(),
  onUpdateColor: vi.fn(),
  onQuote: vi.fn(),
  onDismiss: vi.fn(),
};
const show = (highlight: Highlight | null, phone = false) =>
  act(async () =>
    root.render(
      <I18nProvider locale="en">
        {highlight && (
          <HighlightActionPopover
            theme={THEMES.sepia}
            themeKey="sepia"
            phone={phone}
            highlight={highlight}
            note={highlight.note ?? ""}
            anchor={anchor}
            {...calls}
          />
        )}
      </I18nProvider>,
    ),
  );
const button = (text: string) => {
  const b = [...host.querySelectorAll("button")].find(
    (x) => x.textContent === text,
  );
  if (!b) throw new Error(`no "${text}"`);
  return b;
};
const tap = (text: string) => act(async () => button(text).click());
const field = () => host.querySelector("textarea");
const type = (text: string) =>
  act(async () => {
    const el = field();
    if (!el) throw new Error("no field");
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const pressEscape = () =>
  act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
    );
  });

beforeEach(() => {
  for (const f of Object.values(calls)) f.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe.each([false, true])("a highlight's panel (phone: %s)", (phone) => {
  it("deletes a bare one at once, and asks when there is a note", async () => {
    await show(make("bare"), phone);
    await tap("Delete");
    expect(calls.onDelete).toHaveBeenCalledTimes(1);

    await show(make("noted", { note: "Mine." }), phone);
    await tap("Delete");
    await tap("Cancel");
    await tap("Delete");
    expect(calls.onDelete).toHaveBeenCalledTimes(1);
    await tap("Delete?");
    expect(calls.onDelete).toHaveBeenCalledTimes(2);
  });

  it("can empty a note, and shows what was saved", async () => {
    await show(make("empty", { note: "Mine." }), phone);
    await tap("Edit note");
    expect(host.querySelector("h2")?.textContent).toBe("Edit note");
    await type("");
    await tap("Save");
    expect(calls.onUpdateNote).toHaveBeenCalledWith("");
    expect(host.querySelector(".pp-note")).toBeNull();
    await tap("Add note");
    await type("  New. ");
    await tap("Save");
    expect(calls.onUpdateNote).toHaveBeenLastCalledWith("New.");
    expect(host.querySelector(".pp-note")?.textContent).toBe("New.");
  });

  it("gives half-written words back when it is opened again", async () => {
    await show(make("draft"), phone);
    await tap("Add note");
    await type("Half a");
    expect(noteUnsaved()).toBe(true);
    await show(null, phone);
    await show(make("other"), phone);
    expect(field()).toBeNull();
    expect(noteUnsaved()).toBe(false);
    await show(make("draft"), phone);
    expect(field()?.value).toBe("Half a");
    await tap("Cancel");
    await show(make("other"), phone);
    await show(make("draft"), phone);
    expect(field()).toBeNull();
  });
});

it("leaves the editor on Escape, then the panel", async () => {
  await show(make("esc"));
  await tap("Add note");
  await pressEscape();
  expect(field()).toBeNull();
  expect(calls.onDismiss).not.toHaveBeenCalled();
  await pressEscape();
  expect(calls.onDismiss).toHaveBeenCalledTimes(1);
});

it.each([false, true])("notes a selection in a colour (%s)", async (phone) => {
  const onAddNote = vi.fn();
  const onPick = vi.fn();
  await act(async () =>
    root.render(
      <I18nProvider locale="en">
        <SelectionPopover
          theme={THEMES.sepia}
          phone={phone}
          anchor={anchor}
          onPick={onPick}
          onAddNote={onAddNote}
          onCopy={() => {}}
          onQuote={() => {}}
          onDismiss={() => {}}
        />
      </I18nProvider>,
    ),
  );
  const colours = () =>
    host.querySelectorAll<HTMLElement>('[role="group"] button');
  // A phone's bar has them behind a button.
  if (phone) {
    expect(colours()).toHaveLength(0);
    await tap("Colour");
  }
  act(() => colours()[3].click());
  expect(onPick).toHaveBeenCalledWith("pink");
  await tap("Add note");
  expect(button("Save").disabled).toBe(true);
  await act(async () => colours()[1].click());
  await type("Why.");
  await tap("Save");
  expect(onAddNote).toHaveBeenCalledWith("orange", "Why.");
});

it("finds the note of a highlight across paragraphs from any of them", () => {
  const a = make("a", { groupId: "g", paragraphIndex: 1, note: "Mine." });
  const b = make("b", { groupId: "g", paragraphIndex: 2 });
  const c = make("c");
  expect(noteHolder(b, [c, b, a])).toBe(a);
  expect(noteHolder({ ...b }, [b, { ...a, note: undefined }]).id).toBe("a");
  expect(noteHolder(c, [a, b, c])).toBe(c);
});

it("puts Cancel where Delete was, so a double tap deletes nothing", async () => {
  await show(make("twice", { note: "Mine." }), true);
  await tap("Delete");
  const question = button("Delete?").parentElement;
  expect(question?.lastElementChild?.textContent).toBe("Cancel");
  // The buttons under it keep their room, and are out of reach.
  const under = button("Delete").parentElement;
  expect(under?.style.visibility).toBe("hidden");
});

it("has arrows for the colours with a mouse, not with a finger", async () => {
  await show(make("rail"), false);
  expect(host.querySelectorAll(".pp-arrow")).toHaveLength(2);
  await show(make("rail-2"), true);
  expect(host.querySelectorAll(".pp-arrow")).toHaveLength(0);
});

it("keeps every colour finger-sized, the last in sight cut in half", () => {
  expect(swatchWidth(384)).toBe(48);
  for (const width of [214, 280, 332, 383]) {
    const w = swatchWidth(width);
    expect(w).toBeGreaterThanOrEqual(48);
    expect((width / w) % 1).toBeCloseTo(0.5);
  }
});
