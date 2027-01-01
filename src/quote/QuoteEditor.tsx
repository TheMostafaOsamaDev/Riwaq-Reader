// The quote image editor: the picture, and what can be changed about it. A
// full screen on a phone, the picture beside a panel on desktop.

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { SegRow, Slider } from "../components/SettingsSection";
import { SwitchRow } from "../components/Switch";
import { formatNum } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { readImageFile } from "../store/library";
import { showNotice } from "../store/notices";
import { useBackLayer } from "../store/useBackLayer";
import { FONT_STACKS, type Theme, Z } from "../styles/tokens";
import {
  type BookPictures,
  loadBookPictures,
  loadFaces,
  picFromBytes,
  treated,
} from "./assets";
import { cropOf, drawQuote } from "./draw";
import "./quote.css";
import {
  addBackground,
  DEFAULT_PREFS,
  loadQuotePrefs,
  optionsFor,
  type Picked,
  type QuotePrefs,
  quotePrefs,
  readBackground,
  removeBackground,
  setQuotePrefs,
} from "./quotePrefs";
import { closeQuote } from "./quoteStore";
import {
  canShare,
  copyImage,
  imageName,
  saveImage,
  shareImage,
} from "./shareImage";
import { FACE } from "./text";
import { TONES } from "./tones";
import {
  BASE_H,
  BASE_W,
  BOOK_PLACES,
  BOOK_SIZE,
  CREDIT_STYLES,
  DIM,
  EXPORT_SCALE,
  FACES,
  type Face,
  GROUNDS,
  LOOKS,
  MARK_STYLES,
  type Look,
  PART,
  type Pic,
  type QuoteOptions,
  type QuoteSource,
  SHAPES,
  SIZE,
  SMALL_SIZE,
  TONE_KEYS,
  ZOOM,
} from "./types";

const PARTS = ["look", "book", "background", "font", "layout"] as const;
type Part = (typeof PARTS)[number];

/** What each face is called, and the size its name is shown at. */
const FACE_NAME: Record<Face, [latin: string, arabic: string, size: number]> = {
  markazi: ["Markazi", "مركزي", 22],
  messiri: ["El Messiri", "المسيري", 17],
  lalezar: ["Lalezar", "لاله‌زار", 19],
  scheherazade: ["Scheherazade", "شهرزاد", 18],
  changa: ["Changa", "تشانغا", 17],
  readex: ["Readex Pro", "ريدكس", 15],
};

function themeVars(theme: Theme): CSSProperties {
  const vars: Record<`--q-${string}`, string> = {
    "--q-bg": theme.paper,
    "--q-stage": theme.bg,
    "--q-ink": theme.ink,
    "--q-muted": theme.muted,
    "--q-rule": theme.rule,
    "--q-control": theme.control,
    "--q-hover": theme.hover,
    "--q-accent": theme.accent,
    "--q-soft": theme.accentSoft,
    "--q-shadow": theme.shadow,
  };
  return { ...vars, fontFamily: FONT_STACKS.sans } as CSSProperties;
}

/** A picture where it was before it was moved. */
const UNMOVED = { zoom: 1, panX: 0, panY: 0 };

const pixelRatio = () => Math.min(3, window.devicePixelRatio || 1);

/** Everything drawQuote needs, but the options. */
interface Assets extends BookPictures {
  image: Pic | null;
}

/** The reader's own picture is there to be drawn. */
const ownPicture = (o: QuoteOptions, assets: Assets | null): Pic | null =>
  o.ground === "image" ? (assets?.image ?? null) : null;

/** What is behind the words, blurred as asked. */
function behind(o: QuoteOptions, assets: Assets): Pic | null {
  if (o.ground === "tone") return null;
  const own = ownPicture(o, assets);
  if (own) return treated(own, o.blur, o.mono);
  // The cover, also while their own picture is being read.
  const blur = o.ground === "image" ? DEFAULT_PREFS.coverBlur : o.blur;
  return treated(assets.cover, blur, o.mono);
}

function paint(
  canvas: HTMLCanvasElement,
  source: QuoteSource,
  options: QuoteOptions,
  assets: Assets,
  scale: number,
): void {
  const tone = options.tone === "book" ? assets.tone : TONES[options.tone];
  drawQuote(
    canvas,
    {
      source,
      options,
      tone,
      cover: assets.cover,
      back: behind(options, assets),
    },
    scale,
  );
}

/** The saved background named `name`, ready to draw. */
function useBackground(name: string | null): Pic | null {
  const [pic, setPic] = useState<Pic | null>(null);
  useEffect(() => {
    if (!name) return setPic(null);
    let live = true;
    readBackground(name, "full")
      .then((bytes) => picFromBytes(bytes))
      .then((p) => live && setPic(p))
      .catch((e) => console.warn("[quotes] could not read a background:", e));
    return () => {
      live = false;
    };
  }, [name]);
  return pic;
}

/** The saved backgrounds as small pictures for their buttons. */
function useTiles(images: readonly string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const made = useRef<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    for (const name of images) {
      if (made.current[name]) continue;
      readBackground(name, "tile")
        .then((bytes) => {
          if (!live || made.current[name]) return;
          made.current[name] = URL.createObjectURL(
            new Blob([bytes.slice().buffer]),
          );
          setUrls({ ...made.current });
        })
        .catch((e) => console.warn("[quotes] could not read a tile:", e));
    }
    return () => {
      live = false;
    };
  }, [images]);
  useEffect(
    () => () => {
      for (const url of Object.values(made.current)) URL.revokeObjectURL(url);
    },
    [],
  );
  return urls;
}

/** The choices a look's thumbnail follows. */
const thumbPrefs = ({ label, book, credit, always, images }: QuotePrefs) => ({
  label,
  book,
  credit,
  always,
  images,
});

function LookButton({
  look,
  selected,
  source,
  assets,
  prefs,
  onPick,
}: {
  look: Look;
  selected: boolean;
  source: QuoteSource;
  assets: Assets | null;
  prefs: QuotePrefs;
  onPick: () => void;
}) {
  const { tr } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { label, book, credit, always } = prefs;
  useEffect(() => {
    if (!assets) return;
    // After the picture itself, and not on every step of a slider.
    const wait = window.setTimeout(
      () => {
        if (!canvas.current) return;
        const options = optionsFor(
          { ...DEFAULT_PREFS, ...thumbPrefs(prefs), look },
          {},
        );
        paint(
          canvas.current,
          source,
          options,
          assets,
          (78 / BASE_W) * pixelRatio(),
        );
      },
      30 + LOOKS.indexOf(look) * 16,
    );
    return () => window.clearTimeout(wait);
    // The other choices don't change a look's thumbnail.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, source, look, label, book, credit, always]);
  // The remembered look may be past the edge of the phone's row.
  useEffect(() => {
    if (selected) {
      button.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [selected]);
  return (
    <button ref={button} type="button" aria-pressed={selected} onClick={onPick}>
      <canvas ref={canvas} />
      {tr(`quote.look.${look}`)}
    </button>
  );
}

export function QuoteEditor({
  theme,
  layout,
  source,
}: {
  theme: Theme;
  layout: "desktop" | "mobile";
  source: QuoteSource;
}) {
  const { tr, dir, locale } = useI18n();
  const phone = layout === "mobile";
  const { data: prefs } = quotePrefs.use();
  const [ready, setReady] = useState(false);
  const [book, setBook] = useState<BookPictures | null>(null);
  const [picked, setPicked] = useState<Picked>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [part, setPart] = useState<Part>("look");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });

  useBackLayer(true, closeQuote);
  useEffect(() => {
    const before = document.activeElement;
    root.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let live = true;
    Promise.all([
      loadQuotePrefs(),
      loadFaces(source),
      loadBookPictures(source).then((b) => live && setBook(b)),
    ])
      .catch((e) => console.error("[quotes] could not get ready:", e))
      .then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [source]);

  // The one picked now, else the one always started with, else the newest.
  const { images } = prefs;
  const background =
    [chosen, prefs.always].find((x) => x && images.includes(x)) ??
    images[0] ??
    null;
  const image = useBackground(background);
  const tiles = useTiles(images);
  const options = optionsFor(prefs, picked);
  const assets = ready && book ? { ...book, image } : null;
  const thumbs = useSame(assets);
  const own = ownPicture(options, assets);
  /** Show another of the saved pictures, as it is. */
  const choose = (name: string) => {
    if (name !== background) setQuotePrefs(UNMOVED);
    setChosen(name);
  };

  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = BASE_H[options.shape];
  const fit = Math.max(
    0.1,
    Math.min(room.w / BASE_W, room.h / height, phone ? 1.4 : 1.7),
  );
  useLayoutEffect(() => {
    if (!assets || !preview.current || room.w === 0) return;
    paint(preview.current, source, options, assets, fit * pixelRatio());
  });

  const pick = (p: Picked) => setPicked((old) => ({ ...old, ...p }));
  const pickLook = (look: Look) => {
    setQuotePrefs({ look });
    // Each look brings its own colour and face. What is behind it stays when
    // the reader put their own picture there, or put their usual one away.
    setPicked(({ ground }) =>
      ground && (ground === "image" || prefs.always) ? { ground } : {},
    );
  };

  const blob = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      if (!assets) return reject(new Error("not ready"));
      const canvas = document.createElement("canvas");
      paint(canvas, source, options, assets, EXPORT_SCALE);
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("no image"))),
        "image/png",
      );
    });
  const file = imageName(source.title);
  const run = async (
    what: () => Promise<"gallery" | "file" | "copied" | null>,
    failed: "quote.saveError" | "quote.copyError" | "quote.shareError",
  ) => {
    setBusy(true);
    try {
      const done = await what();
      if (done) {
        showNotice({
          tone: "success",
          title: tr(
            done === "copied"
              ? "quote.copied"
              : done === "gallery"
                ? "quote.savedGallery"
                : "quote.saved",
          ),
        });
      }
    } catch (e) {
      console.error("[quotes]", e);
      showNotice({ tone: "error", title: tr(failed) });
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    void run(async () => saveImage(await blob(), file), "quote.saveError");
  const share = () =>
    void run(async () => {
      await shareImage(await blob(), file);
      return null;
    }, "quote.shareError");
  const copy = () =>
    void run(async () => {
      await copyImage(blob());
      return "copied";
    }, "quote.copyError");

  const add = async () => {
    setAdding(true);
    try {
      const picture = await readImageFile();
      if (!picture) return;
      const name = await addBackground(picture.bytes);
      if (!name) {
        showNotice({ tone: "error", title: tr("quote.badImage") });
        return;
      }
      choose(name);
      pick({ ground: "image" });
    } catch (e) {
      console.error("[quotes] could not add a background:", e);
      showNotice({ tone: "error", title: tr("quote.addError") });
    } finally {
      setAdding(false);
    }
  };

  // A finger or the mouse on the picture moves what is behind the words.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onDrag = (e: PointerEvent) => {
    const from = drag.current;
    if (!from || !own) return;
    drag.current = { x: e.clientX, y: e.clientY };
    const c = cropOf(own, BASE_W, height, options);
    // `over`: how much of the picture sticks out on both sides together.
    const moved = (pan: number, by: number, over: number) =>
      over < 1 ? pan : Math.min(1, Math.max(-1, pan - (2 * by) / over));
    setQuotePrefs({
      panX: moved(
        options.panX,
        (e.clientX - from.x) / fit,
        (own.w - c.w) * c.scale,
      ),
      panY: moved(
        options.panY,
        (e.clientY - from.y) / fit,
        (own.h - c.h) * c.scale,
      ),
    });
  };

  // Nothing typed here is for the page underneath, whose arrows turn it.
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" && !e.defaultPrevented) closeQuote();
    if (e.key !== "Tab" || !root.current) return;
    const all = [
      ...root.current.querySelectorAll<HTMLElement>("button, input"),
    ].filter((el) => !(el as HTMLButtonElement).disabled);
    const [first, last] = [all[0], all[all.length - 1]];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === root.current)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  const slider = (
    label: string,
    range: { min: number; max: number; step: number },
    value: number,
    onChange: (n: number) => void,
  ) => (
    <div className="q-slider">
      <span>{label}</span>
      <Slider
        theme={theme}
        {...range}
        value={value}
        onChange={onChange}
        ariaLabel={label}
        ticks={0}
      />
    </div>
  );

  const parts: Record<Part, ReactNode> = {
    look: (
      <div className="q-stack">
        <div className="q-looks">
          {LOOKS.map((look) => (
            <LookButton
              key={look}
              look={look}
              selected={look === options.look}
              source={source}
              assets={thumbs}
              prefs={prefs}
              onPick={() => pickLook(look)}
            />
          ))}
        </div>
      </div>
    ),
    book: (
      <div className="q-stack">
        <SwitchRow
          theme={theme}
          label={tr("quote.showBook")}
          on={options.book}
          onChange={(book) => setQuotePrefs({ book })}
        />
        {options.book && (
          <>
            {options.look === "cover" && (
              <div role="group" aria-label={tr("quote.place")}>
                <SegRow
                  theme={theme}
                  value={options.bookPlace}
                  onChange={(bookPlace) => setQuotePrefs({ bookPlace })}
                  options={BOOK_PLACES.map((value) => ({
                    value,
                    label: tr(`quote.place.${value}`),
                  }))}
                />
              </div>
            )}
            {slider(
              tr("quote.bookSize"),
              BOOK_SIZE,
              options.bookSize,
              (bookSize) => setQuotePrefs({ bookSize }),
            )}
            {slider(tr("quote.shadow"), PART, options.shadow, (shadow) =>
              setQuotePrefs({ shadow }),
            )}
            {slider(tr("quote.corners"), PART, options.corners, (corners) =>
              setQuotePrefs({ corners }),
            )}
          </>
        )}
        <SwitchRow
          theme={theme}
          label={tr("quote.credit")}
          on={options.credit}
          onChange={(credit) => setQuotePrefs({ credit })}
        />
        {options.credit && (
          <>
            <div role="group" aria-label={tr("quote.credit")}>
              <SegRow
                theme={theme}
                value={options.creditStyle}
                onChange={(creditStyle) => setQuotePrefs({ creditStyle })}
                options={CREDIT_STYLES.map((value) => ({
                  value,
                  label: tr(`quote.credit.${value}`),
                }))}
              />
            </div>
            {slider(
              tr("quote.smallSize"),
              SMALL_SIZE,
              options.creditSize,
              (creditSize) => setQuotePrefs({ creditSize }),
            )}
          </>
        )}
      </div>
    ),
    background: (
      <div className="q-stack">
        <SegRow
          theme={theme}
          value={options.ground}
          onChange={(ground) => pick({ ground })}
          options={GROUNDS.map((value) => ({
            value,
            label: tr(`quote.ground.${value}`),
          }))}
        />
        {options.ground === "tone" && (
          <div className="q-swatches">
            {TONE_KEYS.map((key) => {
              const tone = key === "book" ? book?.tone : TONES[key];
              return (
                <button
                  key={key}
                  type="button"
                  className="q-ring"
                  aria-label={tr(`quote.tone.${key}`)}
                  title={tr(`quote.tone.${key}`)}
                  aria-pressed={options.tone === key}
                  onClick={() => pick({ tone: key })}
                  style={
                    tone && {
                      backgroundImage: `linear-gradient(135deg, ${tone[0]} 62%, ${tone[2]} 62.5%)`,
                    }
                  }
                />
              );
            })}
          </div>
        )}
        {options.ground === "image" && (
          <>
            <div className="q-images">
              <button
                type="button"
                className="q-add"
                aria-label={tr("quote.addImage")}
                title={tr("quote.addImage")}
                disabled={adding}
                onClick={() => void add()}
              >
                <Icon name="plus" size={20} />
              </button>
              {images.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  className="q-ring"
                  aria-label={tr("quote.myImage", {
                    n: formatNum(i + 1, locale),
                  })}
                  aria-pressed={name === background}
                  onClick={() => choose(name)}
                  style={
                    tiles[name]
                      ? { backgroundImage: `url(${tiles[name]})` }
                      : undefined
                  }
                >
                  {name === prefs.always && (
                    <span className="q-pin">
                      <Icon name="check" size={12} />
                    </span>
                  )}
                </button>
              ))}
            </div>
            {background ? (
              <SwitchRow
                theme={theme}
                label={tr("quote.always")}
                hint={tr("quote.alwaysHint")}
                on={prefs.always === background}
                onChange={(on) => {
                  // Turned off, this quote keeps it all the same.
                  pick({ ground: "image" });
                  setChosen(background);
                  setQuotePrefs({ always: on ? background : null });
                }}
              />
            ) : (
              <p className="q-hint">{tr("quote.noImage")}</p>
            )}
          </>
        )}
        {options.ground !== "tone" && (
          <>
            {slider(tr("quote.blur"), PART, options.blur, (blur) =>
              setQuotePrefs(own ? { blur } : { coverBlur: blur }),
            )}
            {slider(tr("quote.dim"), DIM, options.dim, (dim) =>
              setQuotePrefs({ dim }),
            )}
            {own && (
              <>
                {slider(tr("quote.zoom"), ZOOM, options.zoom, (zoom) =>
                  setQuotePrefs({ zoom }),
                )}
                <p className="q-hint">{tr("quote.move")}</p>
              </>
            )}
            <SwitchRow
              theme={theme}
              label={tr("quote.mono")}
              on={options.mono}
              onChange={(mono) => setQuotePrefs({ mono })}
            />
          </>
        )}
        {options.ground === "image" && background && (
          <Button
            theme={theme}
            variant="ghost"
            leadingIcon={<Icon name="trash" size={15} />}
            onClick={() => {
              pick({ ground: "image" });
              void removeBackground(background).catch((e) =>
                console.error("[quotes] could not remove a background:", e),
              );
            }}
            style={{ alignSelf: "flex-start" }}
          >
            {tr("quote.removeImage")}
          </Button>
        )}
      </div>
    ),
    font: (
      <div className="q-stack">
        <div className="q-faces">
          {FACES.map((face) => {
            const [latin, arabic, size] = FACE_NAME[face];
            return (
              <button
                key={face}
                type="button"
                aria-pressed={options.face === face}
                onClick={() => pick({ face })}
                style={{
                  fontFamily: `"${FACE[face].family}"`,
                  fontWeight: FACE[face].weight,
                  fontSize: size,
                }}
              >
                {locale === "ar" ? arabic : latin}
              </button>
            );
          })}
        </div>
        {slider(tr("quote.size"), SIZE, options.size, (size) => pick({ size }))}
      </div>
    ),
    layout: (
      <div className="q-stack">
        <div role="group" aria-label={tr("quote.shape")}>
          <SegRow
            theme={theme}
            value={options.shape}
            onChange={(shape) => setQuotePrefs({ shape })}
            options={SHAPES.map((value) => ({
              value,
              label: tr(`quote.shape.${value}`),
            }))}
          />
        </div>
        <div role="group" aria-label={tr("quote.align")}>
          <SegRow
            theme={theme}
            value={options.align}
            onChange={(align) => pick({ align })}
            options={(["start", "center"] as const).map((value) => ({
              value,
              label: tr(`quote.align.${value}`),
            }))}
          />
        </div>
        <SwitchRow
          theme={theme}
          label={tr("quote.label")}
          on={options.label}
          onChange={(label) => setQuotePrefs({ label })}
        />
        {options.label && (
          <>
            <div role="group" aria-label={tr("quote.label")}>
              <SegRow
                theme={theme}
                value={options.markStyle}
                onChange={(markStyle) => setQuotePrefs({ markStyle })}
                options={MARK_STYLES.map((value) => ({
                  value,
                  label: tr(`quote.mark.${value}`),
                }))}
              />
            </div>
            {slider(
              tr("quote.markSize"),
              SMALL_SIZE,
              options.markSize,
              (markSize) => setQuotePrefs({ markSize }),
            )}
          </>
        )}
      </div>
    ),
  };

  const waiting = busy || !assets;
  const shareable = canShare();
  return createPortal(
    <div
      ref={root}
      className={`q riwaq-view-enter ${phone ? "q-phone" : "q-desk"}`}
      style={{ ...themeVars(theme), zIndex: Z.overlayDialog }}
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={tr("quote.title")}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className="q-stage">
        <header className="q-head">
          <button
            type="button"
            className="q-round"
            aria-label={tr("common.close")}
            onClick={closeQuote}
          >
            <Icon name="close" size={20} />
          </button>
          <h1>{tr("quote.title")}</h1>
        </header>
        <div ref={view} className="q-view">
          <canvas
            ref={preview}
            role="img"
            aria-label={`${tr("quote.preview")}: ${source.text}`}
            onPointerDown={(e) => {
              if (!own || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={onDrag}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            style={{
              width: BASE_W * fit,
              height: height * fit,
              visibility: assets ? "visible" : "hidden",
              ...(own && { cursor: "move", touchAction: "none" }),
            }}
          />
        </div>
      </div>
      <div className="q-side">
        {phone ? (
          <>
            <div className="q-tabs" role="tablist">
              {PARTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={part === p}
                  onClick={() => setPart(p)}
                >
                  {tr(`quote.${p}`)}
                </button>
              ))}
            </div>
            <div
              className="q-parts"
              role="tabpanel"
              aria-label={tr(`quote.${part}`)}
            >
              {parts[part]}
            </div>
          </>
        ) : (
          <div className="q-parts">
            {PARTS.map((p) => (
              <section key={p} className="q-part">
                <h2>{tr(`quote.${p}`)}</h2>
                {parts[p]}
              </section>
            ))}
          </div>
        )}
        <footer className="q-foot">
          <Button
            theme={theme}
            variant="outline"
            size="lg"
            disabled={waiting}
            onClick={shareable ? save : copy}
            leadingIcon={
              <Icon name={shareable ? "download" : "copy"} size={17} />
            }
          >
            {tr(shareable ? "quote.save" : "quote.copyImage")}
          </Button>
          <Button
            theme={theme}
            size="lg"
            disabled={waiting}
            onClick={shareable ? share : save}
            leadingIcon={
              <Icon name={shareable ? "share" : "download"} size={17} />
            }
          >
            {tr(shareable ? "quote.share" : "quote.saveImage")}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** The same object as last time while its pictures are the same, so the
 *  thumbnails aren't all drawn again on every change. */
function useSame(assets: Assets | null): Assets | null {
  const last = useRef(assets);
  const same =
    last.current?.cover === assets?.cover &&
    last.current?.image === assets?.image;
  if (!same) last.current = assets;
  return last.current;
}
