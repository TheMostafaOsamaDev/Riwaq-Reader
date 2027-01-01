// The editor's five parts: the looks, the book, the background, the font and
// the layout.

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { SegRow, Slider } from "../components/SettingsSection";
import { SwitchRow } from "../components/Switch";
import { formatNum } from "../i18n";
import type { MsgKey } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { readImageFile } from "../store/library";
import { showNotice } from "../store/notices";
import type { Theme } from "../styles/tokens";
import { type Assets, paint, useTiles } from "./pictures";
import {
  addBackground,
  optionsFor,
  type Picked,
  placeBackground,
  type QuotePrefs,
  removeBackground,
  setQuotePrefs,
} from "./quotePrefs";
import { FACE } from "./text";
import { TONES } from "./tones";
import {
  ALIGNS,
  BASE_W,
  BOOK_PLACES,
  BOOK_SIZE,
  CREDIT_STYLES,
  DIM,
  FACES,
  type Face,
  GROUNDS,
  LOOKS,
  type Look,
  MARK_STYLES,
  PART,
  type QuoteOptions,
  type QuoteSource,
  SHAPES,
  SIZE,
  SMALL_SIZE,
  TONE_KEYS,
  ZOOM,
} from "./types";

export interface PartProps {
  theme: Theme;
  phone: boolean;
  source: QuoteSource;
  assets: Assets | null;
  prefs: QuotePrefs;
  picked: Picked;
  /** Both of those together: what is drawn. */
  options: QuoteOptions;
  /** The saved background shown, or the one that would be. */
  background: string | null;
  pick: (p: Picked) => void;
  choose: (background: string) => void;
}

export const pixelRatio = () => Math.min(3, window.devicePixelRatio || 1);

function Choice<T extends string>(p: {
  theme: Theme;
  label: MsgKey;
  /** Each one is called `${names}.${value}`. */
  names: string;
  all: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { tr } = useI18n();
  return (
    <div role="group" aria-label={tr(p.label)}>
      <SegRow
        theme={p.theme}
        value={p.value}
        onChange={p.onChange}
        options={p.all.map((value) => ({
          value,
          label: tr(`${p.names}.${value}` as MsgKey),
        }))}
      />
    </div>
  );
}

function Range(p: {
  theme: Theme;
  label: MsgKey;
  range: { min: number; max: number; step: number };
  value: number;
  onChange: (n: number) => void;
}) {
  const label = useI18n().tr(p.label);
  return (
    <div className="q-slider">
      <span>{label}</span>
      <Slider
        theme={p.theme}
        {...p.range}
        value={p.value}
        onChange={p.onChange}
        ariaLabel={label}
        ticks={0}
      />
    </div>
  );
}

function Toggle(p: {
  theme: Theme;
  label: MsgKey;
  on: boolean;
  onChange: (on: boolean) => void;
  /** What there is to choose while it is on. */
  children?: ReactNode;
}) {
  const { tr } = useI18n();
  return (
    <>
      <SwitchRow
        theme={p.theme}
        label={tr(p.label)}
        on={p.on}
        onChange={p.onChange}
      />
      {p.on && p.children}
    </>
  );
}

// ── look ──────────────────────────────────────────────────────────────────

const THUMB_W = 78;

function LookButton({
  look,
  source,
  assets,
  prefs,
  picked,
  options,
  background,
}: PartProps & { look: Look }) {
  const { tr } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  useEffect(() => {
    if (!assets) return;
    // One after the other, after the picture itself; and once a slider has
    // come to rest, not on its every step.
    const wait = window.setTimeout(
      () => {
        if (!canvas.current) return;
        drawn.current = true;
        paint(
          canvas.current,
          source,
          optionsFor({ ...prefs, look, shape: "post" }, picked, background),
          assets,
          (THUMB_W / BASE_W) * pixelRatio(),
        );
      },
      (drawn.current ? 200 : 30) + LOOKS.indexOf(look) * 16,
    );
    return () => window.clearTimeout(wait);
  }, [assets, source, look, prefs, picked, background]);
  return (
    <button
      type="button"
      aria-pressed={look === options.look}
      onClick={() => setQuotePrefs({ look })}
    >
      <canvas ref={canvas} />
      {tr(`quote.look.${look}`)}
    </button>
  );
}

export function LookPart(p: PartProps) {
  return (
    <div className="q-looks">
      {LOOKS.map((look) => (
        <LookButton key={look} {...p} look={look} />
      ))}
    </div>
  );
}

// ── book ──────────────────────────────────────────────────────────────────

export function BookPart({ theme, options: o }: PartProps) {
  return (
    <>
      <Toggle
        theme={theme}
        label="quote.showBook"
        on={o.book}
        onChange={(book) => setQuotePrefs({ book })}
      >
        {o.look === "cover" && (
          <Choice
            theme={theme}
            label="quote.place"
            names="quote.place"
            all={BOOK_PLACES}
            value={o.bookPlace}
            onChange={(bookPlace) => setQuotePrefs({ bookPlace })}
          />
        )}
        <Range
          theme={theme}
          label="quote.bookSize"
          range={BOOK_SIZE}
          value={o.bookSize}
          onChange={(bookSize) => setQuotePrefs({ bookSize })}
        />
        <Range
          theme={theme}
          label="quote.shadow"
          range={PART}
          value={o.shadow}
          onChange={(shadow) => setQuotePrefs({ shadow })}
        />
        <Range
          theme={theme}
          label="quote.corners"
          range={PART}
          value={o.corners}
          onChange={(corners) => setQuotePrefs({ corners })}
        />
      </Toggle>
      <Toggle
        theme={theme}
        label="quote.credit"
        on={o.credit}
        onChange={(credit) => setQuotePrefs({ credit })}
      >
        <Choice
          theme={theme}
          label="quote.credit"
          names="quote.credit"
          all={CREDIT_STYLES}
          value={o.creditStyle}
          onChange={(creditStyle) => setQuotePrefs({ creditStyle })}
        />
        <Range
          theme={theme}
          label="quote.smallSize"
          range={SMALL_SIZE}
          value={o.creditSize}
          onChange={(creditSize) => setQuotePrefs({ creditSize })}
        />
      </Toggle>
    </>
  );
}

// ── background ────────────────────────────────────────────────────────────

function Swatches({ assets, options, pick }: PartProps) {
  const { tr } = useI18n();
  return (
    <div className="q-swatches">
      {TONE_KEYS.map((key) => {
        const tone = key === "book" ? assets?.tone : TONES[key];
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
  );
}

/** The reader's own pictures, and a button for another. */
function Images({ prefs, background, choose }: PartProps) {
  const { tr, locale } = useI18n();
  const tiles = useTiles(prefs.images);
  const [adding, setAdding] = useState(false);
  const add = async () => {
    setAdding(true);
    try {
      const picture = await readImageFile();
      if (!picture) return;
      const name = await addBackground(picture.bytes);
      if (name) choose(name);
      else showNotice({ tone: "error", title: tr("quote.badImage") });
    } catch (e) {
      console.error("[quotes] could not add a background:", e);
      showNotice({ tone: "error", title: tr("quote.addError") });
    } finally {
      setAdding(false);
    }
  };
  return (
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
      {prefs.images.map((name, i) => (
        <button
          key={name}
          type="button"
          className="q-ring"
          aria-label={tr("quote.myImage", { n: formatNum(i + 1, locale) })}
          aria-pressed={name === background}
          onClick={() => choose(name)}
          style={
            tiles[name] ? { backgroundImage: `url(${tiles[name]})` } : undefined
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
  );
}

export function BackgroundPart(p: PartProps) {
  const { tr } = useI18n();
  const { theme, options: o, prefs, background, pick, choose } = p;
  const mine = o.ground === "image";
  /** One of their own is what is shown. */
  const own = mine ? background : null;
  return (
    <>
      <Choice
        theme={theme}
        label="quote.background"
        names="quote.ground"
        all={GROUNDS}
        value={o.ground}
        onChange={(ground) => pick({ ground })}
      />
      {o.ground === "tone" && <Swatches {...p} />}
      {mine && <Images {...p} />}
      {mine && !own && <p className="q-hint">{tr("quote.noImage")}</p>}
      {own && (
        <SwitchRow
          theme={theme}
          label={tr("quote.always")}
          hint={tr("quote.alwaysHint")}
          on={prefs.always === own}
          onChange={(on) => {
            // Turned off, this quote keeps it all the same.
            choose(own);
            setQuotePrefs({ always: on ? own : null });
          }}
        />
      )}
      {o.ground !== "tone" && (
        <>
          <Range
            theme={theme}
            label="quote.blur"
            range={PART}
            value={o.blur}
            onChange={(blur) =>
              setQuotePrefs(own ? { blur } : { coverBlur: blur })
            }
          />
          <Range
            theme={theme}
            label="quote.dim"
            range={DIM}
            value={o.dim}
            onChange={(dim) => setQuotePrefs({ dim })}
          />
          {own && (
            <>
              <Range
                theme={theme}
                label="quote.zoom"
                range={ZOOM}
                value={o.zoom}
                onChange={(zoom) => placeBackground(own, { zoom })}
              />
              <p className="q-hint">
                {tr(p.phone ? "quote.movePhone" : "quote.move")}
              </p>
            </>
          )}
          <Toggle
            theme={theme}
            label="quote.mono"
            on={o.mono}
            onChange={(mono) => setQuotePrefs({ mono })}
          />
        </>
      )}
      {own && (
        <Button
          theme={theme}
          variant="ghost"
          leadingIcon={<Icon name="trash" size={15} />}
          onClick={() => {
            pick({ ground: "image" });
            void removeBackground(own).catch((e) =>
              console.error("[quotes] could not remove a background:", e),
            );
          }}
          style={{ alignSelf: "flex-start", paddingInline: 0 }}
        >
          {tr("quote.removeImage")}
        </Button>
      )}
    </>
  );
}

// ── font ──────────────────────────────────────────────────────────────────

/** What each face is called, and the size its name is shown at. */
const FACE_NAME: Record<Face, [latin: string, arabic: string, size: number]> = {
  markazi: ["Markazi", "مركزي", 22],
  messiri: ["El Messiri", "المسيري", 17],
  lalezar: ["Lalezar", "لاله‌زار", 19],
  scheherazade: ["Scheherazade", "شهرزاد", 18],
  changa: ["Changa", "تشانغا", 17],
  readex: ["Readex Pro", "ريدكس", 15],
};

export function FontPart({ theme, options: o, pick }: PartProps) {
  const { locale } = useI18n();
  return (
    <>
      <div className="q-faces">
        {FACES.map((face) => {
          const [latin, arabic, size] = FACE_NAME[face];
          return (
            <button
              key={face}
              type="button"
              aria-pressed={o.face === face}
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
      <Range
        theme={theme}
        label="quote.size"
        range={SIZE}
        value={o.size}
        onChange={(size) => pick({ size })}
      />
    </>
  );
}

// ── layout ────────────────────────────────────────────────────────────────

export function LayoutPart({ theme, options: o, pick }: PartProps) {
  return (
    <>
      <Choice
        theme={theme}
        label="quote.shape"
        names="quote.shape"
        all={SHAPES}
        value={o.shape}
        onChange={(shape) => setQuotePrefs({ shape })}
      />
      <Choice
        theme={theme}
        label="quote.align"
        names="quote.align"
        all={ALIGNS}
        value={o.align}
        onChange={(align) => pick({ align })}
      />
      <Toggle
        theme={theme}
        label="quote.label"
        on={o.label}
        onChange={(label) => setQuotePrefs({ label })}
      >
        <Choice
          theme={theme}
          label="quote.label"
          names="quote.mark"
          all={MARK_STYLES}
          value={o.markStyle}
          onChange={(markStyle) => setQuotePrefs({ markStyle })}
        />
        <Range
          theme={theme}
          label="quote.markSize"
          range={SMALL_SIZE}
          value={o.markSize}
          onChange={(markSize) => setQuotePrefs({ markSize })}
        />
      </Toggle>
    </>
  );
}
