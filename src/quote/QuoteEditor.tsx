// The quote image editor: the picture, and what can be changed about it. A
// full screen on a phone, the picture beside a panel on desktop.

import {
  type CSSProperties,
  type FC,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n/useI18n";
import { showNotice } from "../store/notices";
import { useBackLayer } from "../store/useBackLayer";
import { FONT_STACKS, type Theme, Z } from "../styles/tokens";
import {
  BackgroundPart,
  BookPart,
  FontPart,
  LayoutPart,
  LookPart,
  type PartProps,
  pixelRatio,
} from "./EditorParts";
import { useMove } from "./move";
import { paint, useAssets } from "./pictures";
import "./quote.css";
import {
  DEFAULT_PREFS,
  optionsFor,
  type Picked,
  placeBackground,
  quotePrefs,
  setQuotePrefs,
  startedOver,
} from "./quotePrefs";
import { closeQuote } from "./quoteStore";
import {
  canShare,
  copyImage,
  imageName,
  saveImage,
  shareImage,
} from "./shareImage";
import { BASE_H, BASE_W, EXPORT_SCALE, type QuoteSource } from "./types";

const PARTS = ["look", "book", "background", "font", "layout"] as const;
type Part = (typeof PARTS)[number];
const PART_OF: Record<Part, FC<PartProps>> = {
  look: LookPart,
  book: BookPart,
  background: BackgroundPart,
  font: FontPart,
  layout: LayoutPart,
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

export function QuoteEditor({
  theme,
  layout,
  source,
}: {
  theme: Theme;
  layout: "desktop" | "mobile";
  source: QuoteSource;
}) {
  const { tr, dir } = useI18n();
  const phone = layout === "mobile";
  const { data: prefs } = quotePrefs.use();
  const [picked, setPicked] = useState<Picked>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [part, setPart] = useState<Part>("look");
  const [busy, setBusy] = useState(false);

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

  // The one picked now, else the one always started with, else the newest.
  const { images } = prefs;
  const background =
    [chosen, prefs.always].find((x) => x && images.includes(x)) ??
    images[0] ??
    null;
  const assets = useAssets(source, background);
  const options = useMemo(
    () => optionsFor(prefs, picked, background),
    [prefs, picked, background],
  );
  const pick = (p: Picked) => setPicked((old) => ({ ...old, ...p }));
  const choose = (name: string) => {
    setChosen(name);
    pick({ ground: "image" });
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
  const roomy = room.w > 0;
  useLayoutEffect(() => {
    if (!assets || !preview.current || !roomy) return;
    paint(preview.current, source, options, assets, fit * pixelRatio());
  }, [assets, source, options, fit, roomy]);

  const own = options.ground === "image" ? (assets?.image ?? null) : null;
  const moving = useMove({
    pic: own,
    height,
    fit,
    at: options,
    onMove: (to) => background && placeBackground(background, to),
  });

  const fresh = startedOver(prefs, background);
  const changed =
    Object.keys(picked).length > 0 ||
    Boolean(background && prefs.placed[background]) ||
    (Object.keys(DEFAULT_PREFS) as (keyof typeof prefs)[]).some(
      (k) => k !== "placed" && prefs[k] !== fresh[k],
    );
  const startOver = () => {
    setPicked({});
    setQuotePrefs(fresh);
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

  const showPart = (p: Part) => {
    const Part = PART_OF[p];
    return (
      <div className="q-stack">
        <Part
          theme={theme}
          phone={phone}
          source={source}
          assets={assets}
          prefs={prefs}
          picked={picked}
          options={options}
          background={background}
          pick={pick}
          choose={choose}
        />
      </div>
    );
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
          <button
            type="button"
            className="q-round"
            aria-label={tr("quote.reset")}
            title={tr("quote.reset")}
            disabled={!changed}
            onClick={startOver}
          >
            <Icon name="undo" size={19} />
          </button>
        </header>
        <div ref={view} className="q-view">
          <canvas
            ref={preview}
            role="img"
            aria-label={`${tr("quote.preview")}: ${source.text}`}
            {...moving}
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
              // Each starts at its top.
              key={part}
              className="q-parts"
              role="tabpanel"
              aria-label={tr(`quote.${part}`)}
            >
              {showPart(part)}
            </div>
          </>
        ) : (
          <div className="q-parts">
            {PARTS.map((p) => (
              <section key={p} className="q-part">
                <h2>{tr(`quote.${p}`)}</h2>
                {showPart(p)}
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
