// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { THEMES } from "../styles/tokens";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const m = vi.hoisted(() => ({
  drawn: [] as {
    options: Record<string, unknown>;
    back: unknown;
    pale: boolean;
  }[],
  files: {} as Record<string, unknown>,
}));
// No canvas here: what reaches the renderer is what is looked at.
vi.mock("./draw", async (original) => ({
  ...(await original<typeof import("./draw")>()),
  drawQuote: (canvas: HTMLElement, parts: (typeof m.drawn)[number]) =>
    // The preview, not the thumbnails.
    canvas.getAttribute("role") === "img" && m.drawn.push(parts),
}));
vi.mock("./assets", () => ({
  loadFaces: async () => {},
  loadBookPictures: async () => ({
    cover: "cover",
    tone: ["#111111", "#eeeeee", "#cc9933"],
  }),
  picFromBytes: async (b: Uint8Array) => ({ name: b[0], w: 720, h: 450 }),
  treated: (pic: unknown, blur: number, mono: boolean) => ({ pic, blur, mono }),
}));
vi.mock("../profile/profileStore", () => ({
  shrinkImage: async () => ({ blob: new Blob(["x"]), ext: "jpg" }),
}));
vi.mock("../profile/jsonFile", () => ({
  jsonFile: () => ({
    read: async () => null,
    write: async (v: unknown) => {
      m.files["quotes.json"] = v;
    },
  }),
}));
vi.mock("../store/nativeStaging", () => ({
  writeBytes: async (p: string, b: Uint8Array) => {
    m.files[p] = b;
  },
}));
vi.mock("../store/library", () => ({
  readImageFile: async () => ({ bytes: new Uint8Array([7]), ext: "jpg" }),
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 },
  mkdir: async () => {},
  readFile: async () => new Uint8Array([7]),
  remove: async (p: string) => {
    delete m.files[p];
  },
}));
vi.mock("../store/navigation", () => ({ pushLayer: () => () => {} }));

import { getNotices, resetNotices } from "../store/notices";
import { QuoteEditor } from "./QuoteEditor";
import { quotePrefs, resetQuotePrefsForTests } from "./quotePrefs";
import { quote } from "./quoteStore";

const source = { text: "Words.", bookId: "b", title: "T", author: "A" };
let host: HTMLDivElement;
let root: Root;
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function open(layout: "desktop" | "mobile" = "desktop") {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <I18nProvider locale="en">
        <QuoteEditor theme={THEMES.sepia} layout={layout} source={source} />
      </I18nProvider>,
    ),
  );
  await settle();
}
const close = () => {
  act(() => root.unmount());
  host.remove();
};
const find = (label: string) =>
  [...document.querySelectorAll<HTMLElement>(".q button")].find((b) =>
    (b.getAttribute("aria-label") ?? b.textContent ?? "").startsWith(label),
  );
async function click(label: string) {
  const b = find(label);
  if (!b) throw new Error(`no button: ${label}`);
  await act(async () => b.click());
  await settle();
}
const pressed = (label: string) =>
  (find(label)?.getAttribute("aria-pressed") ??
    find(label)?.getAttribute("aria-checked")) === "true";
const last = () => m.drawn[m.drawn.length - 1];

beforeEach(() => {
  m.files = {};
  m.drawn = [];
  resetQuotePrefsForTests();
  resetNotices();
  // The preview draws only once it has room.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
  // The app's own backgrounds.
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array([9])));
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  close();
  vi.unstubAllGlobals();
});

it("keeps an uploaded background, and starts the next quote with it", async () => {
  await open();
  await click("Image");
  await click("Add yours");
  expect(last()).toMatchObject({
    options: { ground: "image" },
    back: { pic: { name: 7 }, blur: 0, mono: false },
  });
  expect(quotePrefs.state.data.images).toHaveLength(1);
  // Only kept, until it is asked for every time.
  expect(quotePrefs.state.data.always).toBeNull();
  await click("Always start");
  close();

  await open();
  expect(pressed("Image")).toBe(true);
  expect(last()).toMatchObject({
    options: { look: "marker", ground: "image" },
    back: { pic: { name: 7 }, blur: 0, mono: false },
  });
  // A template of its own colours is still one tap away.
  await click("Colour");
  expect(last().options.ground).toBe("tone");
  await click("Poster");
  expect(last().options).toMatchObject({ look: "poster", ground: "tone" });
});

it("remembers where each background was dragged and zoomed to", async () => {
  await open();
  await click("Image");
  await click("Add yours");
  const canvas = document.querySelector(".q-view canvas") as HTMLElement;
  canvas.setPointerCapture = () => {};
  const at = (type: string, x: number, pointerId = 1) =>
    act(() => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          clientX: x,
          clientY: 0,
          pointerId,
        }),
      );
    });
  const place = () => {
    const { images, placed } = quotePrefs.state.data;
    return placed[images[images.length - 1]];
  };
  at("pointerdown", 200);
  at("pointermove", 150);
  at("pointerup", 150);
  at("pointermove", 0);
  const { panX, panY } = place();
  expect(panX).toBeGreaterThan(0);
  expect(panX).toBeLessThan(1);
  expect(panY).toBe(0);
  expect(last().options.panX).toBe(panX);
  // Two fingers, twice as far apart; lifting one doesn't make it jump.
  at("pointerdown", 100);
  at("pointerdown", 200, 2);
  at("pointermove", 300, 2);
  expect(place().zoom).toBe(2);
  at("pointerup", 300, 2);
  const before = place();
  at("pointermove", 100);
  at("pointerup", 100);
  expect(place()).toEqual(before);
  act(() => {
    canvas.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, deltaY: 100 }),
    );
  });
  const { zoom } = place();
  expect(zoom).toBeLessThan(2);
  // Another starts in its middle, and the first is still where it was.
  await new Promise((r) => setTimeout(r, 2));
  await click("Choose an image");
  await click("Add yours");
  expect(last().options).toMatchObject({ zoom: 1, panX: 0 });
  await click("Choose an image");
  await click("Your image 2");
  expect(last().options.zoom).toBe(zoom);
  await click("Choose an image");
  await click("Delete your image 2");
  await click("Delete image 2");
  expect(last().options).toMatchObject({ zoom: 1, panX: 0 });
  expect(quotePrefs.state.data.placed).toEqual({});
});

it("places the book on the cover look, and can leave it out", async () => {
  await open();
  // Only the cover look has a place for it to be.
  expect(find("Beside")).toBeUndefined();
  await click("Cover");
  await click("Beside");
  expect(last().options).toMatchObject({ book: true, bookPlace: "side" });
  await click("Author only");
  await click("Bird only");
  expect(last().options).toMatchObject({
    creditStyle: "author",
    markStyle: "bird",
  });
  await click("Book cover");
  await click("Book and author");
  expect(last().options).toMatchObject({ book: false, credit: false });
  expect(find("Beside")).toBeUndefined();
  expect(find("Author only")).toBeUndefined();
});

it("removes a background and its files", async () => {
  await open();
  await click("Image");
  await click("Add yours");
  await click("Always start");
  await click("Choose an image");
  await click("Delete your image 1");
  // Asked first, with a way out.
  await click("Cancel");
  expect(quotePrefs.state.data.images).toHaveLength(1);
  await click("Delete your image 1");
  await click("Delete image 1");
  expect(quotePrefs.state.data).toMatchObject({ images: [], always: null });
  expect(Object.keys(m.files)).toEqual(["quotes.json"]);
  // One of the app's own is there in its place, and can't be deleted.
  expect(last().back).toMatchObject({ pic: { name: 9 } });
  expect(find("Delete")).toBeUndefined();
});

it("opens the images in a popup, which Escape closes by itself", async () => {
  await open();
  quote.set({ source });
  await click("Image");
  const popup = () => document.querySelector(".q-box");
  await click("Riwaq image 3");
  expect(popup()).toBeNull();
  expect(last()).toMatchObject({
    options: { ground: "image" },
    back: { pic: { name: 9 } },
  });
  // Dark words on a light one.
  expect(last().pale).toBe(false);
  await click("Choose an image");
  await click("Riwaq image 18");
  expect(last().pale).toBe(true);
  expect(document.querySelector('[aria-label="Lighten"]')).not.toBeNull();
  await click("Choose an image");
  act(() => {
    popup()?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(popup()).toBeNull();
  expect(quote.state.source).not.toBeNull();
});

it("turns the words the other way, for this quote", async () => {
  await open();
  expect(last().options.direction).toBe("auto");
  // Seen only when the words start from a side.
  await click("Centre");
  await click("Right to left");
  expect(last().options).toMatchObject({ direction: "rtl", align: "start" });
  await click("Centre");
  expect(last().options).toMatchObject({ direction: "rtl", align: "center" });
  close();
  await open();
  expect(last().options.direction).toBe("auto");
});

it("remembers the look and the label, not the font", async () => {
  await open();
  await click("Page");
  await click("Lalezar");
  await click("Riwaq watermark");
  expect(last().options).toMatchObject({
    look: "page",
    face: "lalezar",
    label: false,
  });
  close();
  await open();
  expect(last().options).toMatchObject({
    look: "page",
    face: "scheherazade",
    label: false,
  });
});

it("keeps what was picked when the look changes, until all is undone", async () => {
  await open();
  const undo = () => find("Undo all") as HTMLButtonElement;
  expect(undo().disabled).toBe(true);
  await click("Lalezar");
  await click("Teal");
  await click("Riwaq watermark");
  await click("Page");
  expect(last().options).toMatchObject({
    look: "page",
    face: "lalezar",
    tone: "teal",
  });
  await click("Undo all");
  expect(last().options).toMatchObject({
    look: "page",
    face: "scheherazade",
    tone: "paper",
    label: true,
  });
  expect(undo().disabled).toBe(true);
});

it("hands the picture to the phone's gallery, and says so", async () => {
  const save = vi.fn(() => true);
  const w = window as { RiwaqShare?: unknown };
  w.RiwaqShare = { save, share: () => true };
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/png;base64,UE5H",
  );
  try {
    await open("mobile");
    await click("Save");
    expect(save).toHaveBeenCalledWith("Riwaq - T.png", "UE5H");
    expect(getNotices().map((n) => n.title)).toEqual([
      "Image saved to your gallery",
    ]);
  } finally {
    delete w.RiwaqShare;
  }
});

it("shows one part at a time on a phone", async () => {
  await open("mobile");
  expect(find("Lalezar")).toBeUndefined();
  await click("Font");
  expect(find("Lalezar")).toBeDefined();
  expect(find("Marker")).toBeUndefined();
});

it("closes on Escape and keeps its keys from the page underneath", async () => {
  await open();
  quote.set({ source });
  const heard = vi.fn();
  window.addEventListener("keydown", heard);
  const dialog = document.querySelector(".q") as HTMLElement;
  expect(document.activeElement).toBe(dialog);
  for (const key of ["ArrowRight", "Escape"]) {
    act(() => {
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true }),
      );
    });
  }
  window.removeEventListener("keydown", heard);
  expect(quote.state.source).toBeNull();
  expect(heard).not.toHaveBeenCalled();
});
