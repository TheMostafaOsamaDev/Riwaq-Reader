// Android's launch window (or the picture of the page the app was left on)
// shows through the webview until the page is opaque. index.html turns it
// opaque at React's first commit, which was a frame too early: the library
// came up with blank blocks where its covers go, and a book being reopened
// was an empty page first. The app holds the first frame until what is on it
// is all there. Off Android nothing is behind the page, and none of this runs.

const root = () => document.documentElement;

/** The longest the first frame is held, whatever is still missing. */
const HOLD_MAX_MS = 4000;
/** The longest it waits on fonts, and then on pictures. */
const IMAGES_MAX_MS = 500;
/** Paragraphs of a flowing book, or a drawn page of a fixed one. */
const BOOK_DRAWN = "#root [data-p-index], #root canvas, #root [data-block-id]";

let bail: ReturnType<typeof setTimeout> | undefined;

/** Call before the first render. */
export function holdFirstFrame(): void {
  if (!root().hasAttribute("data-boot-wait")) return;
  root().setAttribute("data-boot-hold", "1");
  bail = setTimeout(show, HOLD_MAX_MS);
}

function show(): void {
  clearTimeout(bail);
  root().removeAttribute("data-boot-hold");
  root().removeAttribute("data-boot-wait");
}

const frame = () => new Promise((done) => requestAnimationFrame(done));
const atMost = (ms: number, work: Promise<unknown>) =>
  Promise.race([work, new Promise((done) => setTimeout(done, ms))]);

/** The page is rendered: show it once it is whole. `book`: it is a book,
 *  whose text or first page may still be on its way. */
export async function showFirstFrame(book = false): Promise<void> {
  const held = () => root().hasAttribute("data-boot-hold");
  if (!held()) return;
  while (book && held() && !document.querySelector(BOOK_DRAWN)) await frame();
  // In this order: the fonts decide where the text, and so the page, ends up.
  await atMost(IMAGES_MAX_MS, document.fonts?.ready ?? Promise.resolve());
  const onScreen = Array.from(document.querySelectorAll("img")).filter((i) => {
    const r = i.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  });
  await atMost(
    IMAGES_MAX_MS,
    Promise.allSettled(onScreen.map((img) => img.decode())),
  );
  // Two frames for what those just set off, which must not be seen fading in.
  await atMost(100, frame().then(frame));
  for (const a of document.getAnimations?.() ?? []) {
    try {
      a.finish();
    } catch {
      // An endless one (a spinner) has no end to go to.
    }
  }
  show();
}
