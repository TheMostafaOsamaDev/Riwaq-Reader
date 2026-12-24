// Read aloud's player.
//
// The bar: while read aloud runs it takes the place of the reader's bottom
// bar. A seek line along its top edge over the chapter's paragraphs, who is
// reading, previous / play-pause / next, and (on a wide window) speed and
// the sleep timer. When the reader hides its bars, it folds to a hairline
// and a small play button. Tapping the reader's name opens the sheet.
//
// The sheet: the chapter, a scrubber over its paragraphs, large transport
// controls, speed, a sleep timer and the cast of voices for the language
// being read, each with a sample. On a phone it is the app's bottom sheet;
// on a wide window, a panel rising from the dock.

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { MobileSheet } from "../components/MobileSheet";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useSliderGesture } from "../hooks/useSliderGesture";
import { useI18n } from "../i18n/useI18n";
import { glassBar } from "../reader/chrome/glass";
import {
  installVoice,
  modelViews,
  type VoicesState,
  loadEdgeVoices,
  voices,
} from "../store/voices";
import { EASE, MOTION } from "../styles/motion";
import { FONT_STACKS, type Theme, Z, Z_LOCAL } from "../styles/tokens";
import {
  changeVoice,
  chapterSecondsLeft,
  extendSleepTimer,
  nextParagraph,
  previousParagraph,
  RATES,
  type ReadAloudState,
  seekTo,
  setRate,
  setSleepTimer,
  stopReadAloud,
  toggleReadAloud,
} from "./controller";
import type { ReadAloudLang } from "./language";
import { modelBytes } from "./manifest";
import { revealVoiceLibrary } from "./prefs";
import { Segmented } from "./Segmented";
import { stopPreview } from "./preview";
import { formatBytes } from "./ReadAloudSettings";
import { readerChrome } from "./chrome";
import { currentVoice, VoicePicker } from "./VoicePicker";
import { Avatar } from "./Avatar";

interface Props {
  s: ReadAloudState;
  theme: Theme;
  onManageVoices: () => void;
  /** Read aloud has stopped: the bar slides away before it unmounts. */
  leaving?: boolean;
}

const SLEEP_MINUTES = [15, 30, 60] as const;

export function Player({
  s,
  theme,
  onManageVoices: openSettings,
  leaving = false,
}: Props) {
  const { tr } = useI18n();
  // Every way out to Settings from here is about getting a voice: open it
  // with the voice library unfolded.
  const onManageVoices = () => {
    revealVoiceLibrary();
    openSettings();
  };
  const [open, setOpen] = useState(false);
  // Opened from the timer chip: show the timer, not the voice list.
  const [atSleep, setAtSleep] = useState(false);
  useEffect(() => {
    if (leaving) setOpen(false);
  }, [leaving]);
  const wide = useMediaQuery("(min-width: 720px)");
  const barHeight = useHeight();
  const close = () => {
    stopPreview();
    setOpen(false);
  };
  return (
    <>
      <Dock
        s={s}
        theme={theme}
        // On a wide window the button toggles the side panel.
        onOpen={() => {
          setAtSleep(false);
          if (wide && open) close();
          else setOpen(true);
        }}
        onOpenSleep={() => {
          setAtSleep(true);
          setOpen(true);
        }}
        onManageVoices={onManageVoices}
        hidden={leaving || (open && !wide)}
        // The panel stands on the bar: keep it up while the panel is open,
        // even in focus mode.
        pinned={open && wide}
        panelOpen={open && wide}
        barRef={barHeight.ref}
      />
      {wide ? (
        open && (
          <SidePanel theme={theme} onClose={close} barClear={barHeight.height}>
            <PanelBody
              s={s}
              theme={theme}
              atSleep={atSleep}
              onClose={close}
              onManageVoices={onManageVoices}
            />
          </SidePanel>
        )
      ) : (
        <MobileSheet
          theme={theme}
          open={open}
          onClose={close}
          height="86%"
          label={tr("readAloud.listen")}
        >
          {/* No scroll box of its own: the sheet's is the list a swipe moves.
              One in here would read as an inner list, and the sheet leaves
              those alone — it could only be dragged by its grabber. */}
          <SheetBody
            s={s}
            theme={theme}
            atSleep={atSleep}
            onClose={close}
            onManageVoices={onManageVoices}
          />
        </MobileSheet>
      )}
    </>
  );
}

/** An element's height, kept current: the panel rises from the bar's top. */
function useHeight() {
  const [height, setHeight] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(() =>
      setHeight(Math.round(el.getBoundingClientRect().height)),
    );
    o.observe(el);
    observer.current = o;
  }, []);
  return { ref, height };
}

// ------------------------------------------------------------------ status

function useStatus(s: ReadAloudState) {
  const { tr } = useI18n();
  const vstate = voices.use();
  const lang = s.lang ?? "en";
  // The Edge voices are listed on demand; without them the current Edge
  // voice could only be named by its engine.
  useEffect(() => {
    if (vstate.snapshot?.edge && vstate.edgeVoices.length === 0)
      void loadEdgeVoices();
  }, [vstate.snapshot?.edge, vstate.edgeVoices.length]);
  const voice = currentVoice(vstate, lang, tr);
  const noVoice = !s.playing && s.error === "noArabicVoice";
  const noText = !s.playing && s.error === "noText";
  // Online voices need no download: with none installed, the way to a
  // voice is the list in the player, not the library.
  const online = !!vstate.snapshot?.edge;
  const preparing =
    s.playing && !s.system && s.ahead[s.index] !== "ready" && s.progress === 0;
  const fraction =
    s.total > 0 ? Math.min(1, (Math.max(0, s.pos) + s.progress) / s.total) : 0;
  const secs = chapterSecondsLeft(s);
  const timeLeft =
    s.total === 0 || s.index < 0
      ? ""
      : secs < 60
        ? tr(
            s.unit === "page"
              ? "readAloud.timeLeft.page.lessThanOne"
              : "readAloud.timeLeft.lessThanOne",
          )
        : tr(
            s.unit === "page"
              ? "readAloud.timeLeft.page"
              : "readAloud.timeLeft",
            { n: Math.round(secs / 60) },
          );
  const who = s.system
    ? tr("readAloud.systemVoice")
    : (voice?.name ?? s.voiceName ?? "");
  // Which engine is speaking: Edge, MOSS, tiny-voca, SILMA…
  const engine = s.system ? "" : (voice?.model?.family ?? "");
  /** The voice and its engine, for one line: "Zariyah · Edge". */
  const whoFull = [who, engine].filter(Boolean).join(" · ");
  return {
    voice,
    noVoice,
    noText,
    online,
    preparing,
    fraction,
    timeLeft,
    who,
    engine,
    whoFull,
    lang,
  };
}

/** Re-render every `ms` while `on`, for countdowns. */
function useTick(on: boolean, ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => set((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
}

// --------------------------------------------------------------------- bar

/** The player bar: while read aloud runs it takes the place of the reader's
 *  bottom bar. A seek line along its top edge over the chapter's
 *  paragraphs; who is reading; previous, play/pause and next; and, on a wide
 *  window, speed and the sleep timer. When the reader's bars are away it
 *  folds to a hairline along the bottom edge and a small play button. */
function Dock({
  s,
  theme,
  onOpen,
  onOpenSleep,
  onManageVoices,
  hidden,
  pinned = false,
  panelOpen = false,
  barRef,
}: {
  s: ReadAloudState;
  theme: Theme;
  onOpen: () => void;
  onOpenSleep: () => void;
  onManageVoices: () => void;
  hidden: boolean;
  /** Stay up even when the reader's bars are hidden (focus mode). */
  pinned?: boolean;
  /** The desktop side panel is open: the expand button shows it. */
  panelOpen?: boolean;
  barRef: (el: HTMLDivElement | null) => void;
}) {
  const { tr, locale } = useI18n();
  const glass = glassBar(theme, "bottom");
  const st = useStatus(s);
  const wide = useMediaQuery("(min-width: 720px)");
  const barsHidden = readerChrome.useSelect((c) => c.barsHidden) && !pinned;
  const starter = useStarter(st.lang);
  const title = st.noVoice
    ? tr("readAloud.noArabicVoice")
    : s.chapterTitle || tr("readAloud.listen");
  const status = st.noVoice
    ? st.online
      ? tr("readAloud.noVoice.online")
      : starter
        ? `${starter.view.model.name} · ${formatBytes(modelBytes(starter.view.model), locale)}`
        : tr("readAloud.getVoice")
    : st.noText
      ? tr("readAloud.noText")
      : st.preparing
        ? tr("readAloud.preparing")
        : "";
  const ink = theme.chromeInk;
  // Mounted away, then brought in on the next frame, so starting read aloud
  // slides the bar up as the reader's own bar slides down.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const away = hidden || barsHidden || !entered;
  const folded = barsHidden && !hidden && entered;

  const position =
    s.total > 0
      ? tr("readAloud.position", { n: Math.max(0, s.pos) + 1, total: s.total })
      : "";
  // Under the name: why it is waiting, or where it is in the chapter.
  const meta = st.noVoice
    ? status
    : status || [position, st.timeLeft].filter(Boolean).join(" · ");
  const who = (
    <button
      type="button"
      onClick={st.noVoice && !st.online ? onManageVoices : onOpen}
      aria-label={
        st.noVoice
          ? tr(st.online ? "readAloud.chooseVoice" : "readAloud.getVoice")
          : tr("readAloud.expand")
      }
      aria-haspopup="dialog"
      style={{
        flex: 1,
        minWidth: 0,
        justifySelf: "start",
        maxWidth: "100%",
        minHeight: 44,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: 0,
        border: "none",
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        textAlign: "start",
        fontFamily: "inherit",
      }}
    >
      <Avatar
        seed={st.voice ? st.voice.name + (st.voice.model?.id ?? "") : "system"}
        size={wide ? 38 : 36}
        speaking={s.playing && !st.preparing}
        busy={st.preparing}
        color={ink}
      />
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          lineHeight: 1.3,
        }}
      >
        <span style={ellipsis(13.5, 650)}>
          {st.noVoice ? (
            title
          ) : (
            <>
              {st.who}
              {st.engine && (
                <span style={{ fontWeight: 400, color: theme.muted }}>
                  {` · ${st.engine}`}
                </span>
              )}
            </>
          )}
        </span>
        <span
          style={{
            ...ellipsis(11.5, 400),
            color: theme.muted,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {meta}
        </span>
      </span>
    </button>
  );
  const transport =
    st.noVoice && st.online ? (
      <ChooseVoiceButton theme={theme} onClick={onOpen} />
    ) : st.noVoice && starter ? (
      <GetVoiceButton theme={theme} lang={st.lang} starter={starter} />
    ) : (
      <Transport s={s} theme={theme} size="bar" />
    );
  const speedChip = (
    <Chip
      theme={theme}
      label={tr("readAloud.speed")}
      onClick={() => setRate(nextRate(s.rate))}
    >
      <Icon name="gauge" size={14} />
      {`${s.rate}×`}
    </Chip>
  );
  // The timer opens the player, where its countdown card has +5 and Cancel.
  const sleepChip = (
    <SleepChip s={s} theme={theme} onClick={onOpenSleep} short={!wide} />
  );
  const stop = (
    <RoundButton
      theme={theme}
      size={40}
      label={tr("readAloud.stop")}
      onClick={stopReadAloud}
    >
      <Icon name="close" size={16} />
    </RoundButton>
  );

  return (
    <>
      <Folded s={s} theme={theme} fraction={st.fraction} show={folded} />
      <div
        ref={barRef}
        data-read-aloud-bar
        aria-hidden={away}
        className={glass.className}
        style={{
          ...glass.style,
          position: "fixed",
          insetInline: 0,
          bottom: 0,
          zIndex: Z.readAloudCapsule,
          borderTop: `0.5px solid ${theme.ruleStrong}`,
          paddingBottom: "var(--safe-bottom, 0px)",
          color: ink,
          fontFamily: FONT_STACKS.sans,
          // The reader's bars move the same way (reader/chrome/glass.ts).
          transform: away ? "translateY(105%)" : "translateY(0)",
          pointerEvents: away ? "none" : "auto",
          transition: reduced
            ? "none"
            : `transform ${MOTION.med}ms ${EASE.enter}`,
        }}
      >
        <SeekLine s={s} theme={theme} />
        {wide ? (
          // One row: who | the buttons | speed, timer, voices, stop.
          <div
            style={{
              maxWidth: 1100,
              margin: "0 auto",
              padding: "2px 20px 12px",
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
              alignItems: "center",
              gap: 12,
            }}
          >
            {who}
            {transport}
            <div
              style={{
                justifySelf: "end",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {speedChip}
              {sleepChip}
              <Chip
                theme={theme}
                label={tr("readAloud.voices")}
                pressed={panelOpen}
                onClick={onOpen}
              >
                <Icon name="waveform" size={14} />
                {tr("readAloud.voices")}
              </Chip>
              {stop}
            </div>
          </div>
        ) : (
          // Two rows: who, open, stop; then speed | the buttons | timer.
          <div style={{ padding: "0 12px 10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {who}
              <RoundButton
                theme={theme}
                size={40}
                label={tr("readAloud.expand")}
                onClick={onOpen}
              >
                <Icon
                  name="chevronD"
                  size={18}
                  style={{ transform: "rotate(180deg)" }}
                />
              </RoundButton>
              {stop}
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
                alignItems: "center",
                gap: 8,
                marginTop: 4,
              }}
            >
              <div style={{ justifySelf: "start" }}>{speedChip}</div>
              {transport}
              <div style={{ justifySelf: "end" }}>{sleepChip}</div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ellipsis(fontSize: number, fontWeight: number): React.CSSProperties {
  return {
    fontSize,
    fontWeight,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
}

/** The next speed in RATES, wrapping round. */
export function nextRate(rate: number): number {
  const i = (RATES as readonly number[]).indexOf(rate);
  return RATES[(i + 1) % RATES.length];
}

/** Off → 15 → 30 → 60 min → chapter end → off. */
export function nextSleep(
  sleep: ReadAloudState["sleep"],
): { kind: "minutes"; minutes: number } | { kind: "chapter" } | null {
  if (!sleep) return { kind: "minutes", minutes: SLEEP_MINUTES[0] };
  if (sleep.kind === "chapter") return null;
  const i = (SLEEP_MINUTES as readonly number[]).indexOf(sleep.minutes);
  return i >= 0 && i < SLEEP_MINUTES.length - 1
    ? { kind: "minutes", minutes: SLEEP_MINUTES[i + 1] }
    : { kind: "chapter" };
}

/** "24:13" for a running minutes timer. */
function clock(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(secs / 60);
  return `${m}:${String(secs % 60).padStart(2, "0")}`;
}

/** The bar's timer: off, or solid with what is left. */
function SleepChip({
  s,
  theme,
  onClick,
  short,
}: {
  s: ReadAloudState;
  theme: Theme;
  onClick: () => void;
  /** Phone: "Off" rather than "Sleep timer". */
  short: boolean;
}) {
  const { tr } = useI18n();
  useTick(s.sleep?.kind === "minutes", 1000);
  const label = !s.sleep
    ? tr(short ? "readAloud.sleep.off" : "readAloud.sleep")
    : s.sleep.kind === "chapter"
      ? tr("readAloud.sleep.chapter")
      : clock(s.sleep.endsAt - Date.now());
  return (
    <Chip
      theme={theme}
      label={tr("readAloud.sleep")}
      pressed={!!s.sleep}
      onClick={onClick}
    >
      <Icon name="moon" size={13} />
      {label}
    </Chip>
  );
}

function Chip({
  theme,
  label,
  pressed,
  onClick,
  children,
}: {
  theme: Theme;
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-pressed={pressed}
      style={{
        height: 32,
        padding: "0 12px",
        borderRadius: 16,
        // On is solid ink, like the chosen voice and speed.
        border: `1px solid ${pressed ? theme.chromeInk : theme.ruleStrong}`,
        background: pressed ? theme.chromeInk : "transparent",
        color: pressed ? theme.chrome : theme.chromeInk,
        fontWeight: pressed ? 650 : 500,
        transition: "background 0.15s, color 0.15s, border-color 0.15s",
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
        cursor: "pointer",
        fontFamily: "inherit",
      }}
    >
      {children}
    </button>
  );
}

/** A paragraph slider that previews while it moves and seeks once, when let
 *  go. Fingers and mouse arrive through the track around the input; the
 *  keyboard through the input itself, whose native `change` fires once the
 *  key's step has landed. */
function useParagraphScrub(s: ReadAloudState, thumb: number) {
  const [drag, setDrag] = useState<number | null>(null);
  const max = Math.max(0, s.total - 1);
  const seek = (n: number) => {
    seekTo(n);
    setDrag(null);
  };
  const { track } = useSliderGesture({
    min: 0,
    max,
    value: drag ?? Math.max(0, s.pos),
    disabled: s.total <= 1,
    thumb,
    tapToSet: true,
    onSlide: setDrag,
    onCommit: seek,
    onCancel: () => setDrag(null),
  });
  const node = useRef<HTMLInputElement | null>(null);
  const commit = useRef((e: Event) => {
    seekTo(Number((e.target as HTMLInputElement).value));
    setDrag(null);
  });
  const ref = useCallback((el: HTMLInputElement | null) => {
    node.current?.removeEventListener("change", commit.current);
    node.current = el;
    el?.addEventListener("change", commit.current);
  }, []);
  return {
    drag,
    track,
    bind: {
      ref,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setDrag(Number(e.target.value)),
    },
  };
}

/** The bar's top edge: where the voice is in the chapter, and a slider
 *  over its paragraphs. Follows the voice except while being dragged. */
function SeekLine({ s, theme }: { s: ReadAloudState; theme: Theme }) {
  const { tr } = useI18n();
  // Its handle is drawn over the full width, so nothing is taken off the run.
  const { drag, bind, track } = useParagraphScrub(s, 0);
  const max = Math.max(0, s.total - 1);
  const value = drag ?? Math.max(0, s.pos);
  const st = useStatus(s);
  const fill = drag !== null ? (max > 0 ? drag / max : 0) : st.fraction;
  return (
    <div style={{ position: "relative", height: 22, margin: "0 14px" }}>
      <div
        aria-hidden
        style={{
          position: "absolute",
          insetInline: 0,
          top: 9,
          height: 3,
          borderRadius: 2,
          background: `color-mix(in srgb, ${theme.chromeInk} 16%, transparent)`,
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          insetInlineStart: 0,
          top: 9,
          height: 3,
          borderRadius: 2,
          width: `${fill * 100}%`,
          background: theme.chromeInk,
          transition: drag !== null ? undefined : "width 0.3s linear",
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          insetInlineStart: `calc(${fill * 100}% - 7px)`,
          top: 3.5,
          width: 14,
          height: 14,
          borderRadius: 7,
          background: theme.chromeInk,
          boxShadow: `0 0 0 3px ${theme.chrome}`,
          transition:
            drag !== null ? undefined : "inset-inline-start 0.3s linear",
        }}
      />
      <div {...track} style={{ position: "absolute", inset: 0 }}>
        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          disabled={s.total <= 1}
          aria-label={tr("readAloud.position", {
            n: value + 1,
            total: s.total,
          })}
          {...bind}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            margin: 0,
            opacity: 0,
            cursor: s.total > 1 ? "pointer" : "default",
          }}
        />
      </div>
    </div>
  );
}

/** The bar while the reader's bars are away: a hairline through the
 *  chapter along the bottom edge, and play/pause in the corner. */
function Folded({
  s,
  theme,
  fraction,
  show,
}: {
  s: ReadAloudState;
  theme: Theme;
  fraction: number;
  show: boolean;
}) {
  const { tr } = useI18n();
  const r = 23;
  const c = 2 * Math.PI * r;
  return (
    <div
      aria-hidden={!show}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: Z.readAloudCapsule,
        pointerEvents: "none",
        opacity: show ? 1 : 0,
        transition: "opacity 0.2s ease",
      }}
    >
      <div
        style={{
          position: "absolute",
          insetInline: 0,
          bottom: 0,
          height: 3,
          background: `color-mix(in srgb, ${theme.ink} 12%, transparent)`,
        }}
      >
        <div
          style={{
            height: 3,
            width: `${fraction * 100}%`,
            background: theme.ink,
            opacity: 0.8,
            transition: "width 0.3s linear",
          }}
        />
      </div>
      <button
        type="button"
        tabIndex={show ? 0 : -1}
        onClick={toggleReadAloud}
        aria-label={s.playing ? tr("readAloud.pause") : tr("readAloud.play")}
        title={s.playing ? tr("readAloud.pause") : tr("readAloud.play")}
        style={{
          position: "absolute",
          insetInlineEnd: 18,
          bottom: "calc(var(--safe-bottom, 0px) + 20px)",
          width: 52,
          height: 52,
          borderRadius: 26,
          border: "none",
          padding: 0,
          display: "grid",
          placeItems: "center",
          background: theme.chrome,
          color: theme.chrome,
          boxShadow: "0 6px 18px rgba(0,0,0,0.2)",
          cursor: "pointer",
          pointerEvents: show ? "auto" : "none",
        }}
      >
        <svg
          width={52}
          height={52}
          viewBox="0 0 52 52"
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            transform: "rotate(-90deg)",
          }}
        >
          <circle
            cx={26}
            cy={26}
            r={r}
            fill="none"
            stroke={theme.chromeInk}
            strokeOpacity={0.16}
            strokeWidth={3}
          />
          <circle
            cx={26}
            cy={26}
            r={r}
            fill="none"
            stroke={theme.chromeInk}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - fraction)}
            style={{ transition: "stroke-dashoffset 0.3s linear" }}
          />
        </svg>
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            display: "grid",
            placeItems: "center",
            background: theme.chromeInk,
          }}
        >
          <Icon
            name={s.playing ? "pause" : "play"}
            size={16}
            fill="currentColor"
          />
        </span>
      </button>
    </div>
  );
}

// ------------------------------------------------------------ first voice

interface Starter {
  view: ReturnType<typeof modelViews>[number];
  voice: string;
}

/** The voice to offer when nothing can read `lang` yet: the smallest model
 *  for it this device can run, and its first voice in that language. */
export function starterFor(
  state: VoicesState,
  lang: ReadAloudLang,
): Starter | null {
  let best: Starter | null = null;
  for (const view of modelViews(state)) {
    if (view.kind === "blocked" || view.kind === "unfit") continue;
    const m = view.model;
    if (!m.languages.some((l) => l.tag === lang)) continue;
    const v = m.voices.find((v) => !v.lang || v.lang === lang);
    if (!v) continue;
    if (!best || modelBytes(m) < modelBytes(best.view.model))
      best = { view, voice: v.id };
  }
  return best;
}

function useStarter(lang: ReadAloudLang): Starter | null {
  const state = voices.use();
  return starterFor(state, lang);
}

/** Open the player's voice list, where the online voices can be chosen at
 *  once (and the library is a link away). */
function ChooseVoiceButton({
  theme,
  onClick,
}: {
  theme: Theme;
  onClick: () => void;
}) {
  const { tr } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      style={{
        flexShrink: 0,
        height: 38,
        padding: "0 16px",
        borderRadius: 19,
        border: "none",
        background: theme.chromeInk,
        color: theme.chrome,
        fontFamily: "inherit",
        fontSize: 13,
        fontWeight: 650,
        cursor: "pointer",
        whiteSpace: "nowrap",
        display: "flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <Icon name="waveform" size={14} />
      {tr("readAloud.chooseVoice")}
    </button>
  );
}

/** Download the starter voice, then read with it. */
function GetVoiceButton({
  theme,
  lang,
  starter,
}: {
  theme: Theme;
  lang: ReadAloudLang;
  starter: Starter;
}) {
  const { tr, locale } = useI18n();
  const { view, voice } = starter;
  const id = view.model.id;
  const busy = view.kind === "installing";
  const pct =
    view.kind === "installing" && view.progress.total > 0
      ? Math.floor((view.progress.bytes / view.progress.total) * 100)
      : 0;
  const go = async () => {
    if (view.kind !== "installed") await installVoice(id);
    if (voices.state.snapshot?.installed.models[id])
      await changeVoice(lang, { model: id, voice });
  };
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void go()}
      style={{
        position: "relative",
        overflow: "hidden",
        flexShrink: 0,
        height: 38,
        padding: "0 16px",
        borderRadius: 19,
        border: "none",
        background: theme.chromeInk,
        color: theme.chrome,
        fontFamily: "inherit",
        fontSize: 13,
        fontWeight: 650,
        cursor: busy ? "default" : "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {busy && (
        <span
          aria-hidden
          style={{
            position: "absolute",
            insetBlock: 0,
            insetInlineStart: 0,
            width: `${pct}%`,
            background: "rgba(255,255,255,0.18)",
            transition: "width 0.3s linear",
          }}
        />
      )}
      <span style={{ position: "relative" }}>
        {busy
          ? tr("readAloud.downloading", { pct })
          : view.kind === "installed"
            ? tr("readAloud.play")
            : tr("readAloud.download", {
                size: formatBytes(modelBytes(view.model), locale),
              })}
      </span>
    </button>
  );
}

// ------------------------------------------------------------------- panel

/** The wide-window sheet: a card rising from where the dock sits. */
/** The desktop voices panel: down the trailing edge, from the top of the
 *  window to the player bar, like Contents. Nothing is dimmed and a click
 *  on the page leaves it open, so the reader keeps reading beside it. */
function SidePanel({
  theme,
  onClose,
  barClear,
  children,
}: {
  theme: Theme;
  onClose: () => void;
  /** How tall the player bar is: the panel stands on its top edge. */
  barClear: number;
  children: React.ReactNode;
}) {
  const { tr } = useI18n();
  useEscapeKey(true, onClose);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label={tr("readAloud.voices")}
      tabIndex={-1}
      data-read-aloud-panel
      style={{
        position: "fixed",
        top: 0,
        bottom: barClear > 0 ? barClear : 0,
        insetInlineEnd: 0,
        width: "min(400px, 44vw)",
        zIndex: Z.floating,
        display: "flex",
        flexDirection: "column",
        background: theme.chrome,
        color: theme.chromeInk,
        borderInlineStart: `0.5px solid ${theme.ruleStrong}`,
        boxShadow: "0 0 40px rgba(0,0,0,0.16)",
        overflow: "hidden",
        outline: "none",
        animation: reduced
          ? undefined
          : `riwaq-ra-side ${MOTION.med}ms ${EASE.enter}`,
      }}
    >
      <style>
        {
          "@keyframes riwaq-ra-side { from { transform: translateX(var(--riwaq-ra-from, 100%)); } } [dir=rtl] [data-read-aloud-panel] { --riwaq-ra-from: -100%; }"
        }
      </style>
      {children}
    </div>
  );
}

/** What the side panel holds: the voice reading now, speed and sleep timer
 *  at the top; a searchable list of voices below, scrolling on its own.
 *  No play row: the bar underneath has one. */
function PanelBody({
  s,
  theme,
  atSleep = false,
  onClose,
  onManageVoices,
}: {
  s: ReadAloudState;
  theme: Theme;
  /** Opened from the timer chip: bring the timer into view. */
  atSleep?: boolean;
  onClose: () => void;
  onManageVoices: () => void;
}) {
  const { tr } = useI18n();
  const st = useStatus(s);
  const [query, setQuery] = useState("");
  const ink = theme.chromeInk;
  const detail = (st.voice?.detail ?? "")
    .split(" · ")
    .filter((p) => p && p !== st.engine);
  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        fontFamily: FONT_STACKS.sans,
        color: ink,
      }}
    >
      <div
        style={{
          padding: "16px 20px 14px",
          borderBottom: `0.5px solid ${theme.rule}`,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Avatar
            seed={
              st.voice ? st.voice.name + (st.voice.model?.id ?? "") : "system"
            }
            size={46}
            speaking={s.playing && !st.preparing}
            busy={st.preparing}
            color={ink}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 650,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: theme.muted,
              }}
            >
              {st.noVoice
                ? tr(
                    st.lang === "ar"
                      ? "readAloud.lang.ar"
                      : "readAloud.lang.en",
                  )
                : st.preparing
                  ? tr("readAloud.preparing")
                  : s.playing
                    ? tr("readAloud.readingNow")
                    : tr("readAloud.chosen")}
            </div>
            <div style={{ ...ellipsis(17, 650), marginTop: 2 }}>
              {st.noVoice ? tr("readAloud.noArabicVoice") : st.who}
              {!st.noVoice && (
                <span
                  style={{ fontSize: 13, fontWeight: 400, color: theme.muted }}
                >
                  {[st.engine, ...detail]
                    .filter(Boolean)
                    .map((p) => ` · ${p}`)
                    .join("")}
                </span>
              )}
            </div>
          </div>
          <RoundButton
            theme={theme}
            size={36}
            label={tr("readAloud.collapse")}
            onClick={onClose}
          >
            <Icon name="close" size={15} />
          </RoundButton>
        </div>
      </div>

      {/* One scroll for everything else, so a short window still reaches
          every voice; the search stays pinned at the top of the list. */}
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div
          style={{
            padding: "16px 20px 6px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* Nothing to play yet without a voice: the list first. */}
          {!st.noVoice && <SpeedSetting s={s} theme={theme} />}
          {!st.noVoice && <SleepSetting s={s} theme={theme} reveal={atSleep} />}
        </div>
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: Z_LOCAL.raised,
            padding: "12px 20px 8px",
            display: "flex",
            gap: 10,
            background: theme.chrome,
          }}
        >
          <label
            style={{
              flex: 1,
              height: 34,
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "0 10px",
              borderRadius: 10,
              border: `0.5px solid ${theme.ruleStrong}`,
              background: theme.paper,
              color: theme.muted,
            }}
          >
            <Icon name="search" size={14} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("readAloud.searchVoices", {
                lang: tr(
                  st.lang === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en",
                ),
              })}
              aria-label={tr("readAloud.voices")}
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                outline: "none",
                background: "transparent",
                color: theme.ink,
                fontSize: 13,
                fontFamily: "inherit",
              }}
            />
          </label>
        </div>
        <div style={{ padding: "6px 20px 16px" }}>
          <VoicePicker
            lang={st.lang}
            theme={theme}
            query={query}
            onPick={(ref) => void changeVoice(st.lang, ref)}
          />
        </div>
      </div>
      <div
        style={{
          padding: "10px 20px 12px",
          borderTop: `0.5px solid ${theme.rule}`,
          flexShrink: 0,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 12,
          color: theme.muted,
        }}
      >
        <span>
          {tr("readAloud.voices")} ·{" "}
          {tr(st.lang === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en")}
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onManageVoices();
          }}
          style={{
            border: "none",
            background: "transparent",
            color: theme.chromeInk,
            fontSize: 12,
            textDecoration: "underline",
            textUnderlineOffset: 3,
            cursor: "pointer",
            padding: 0,
            fontFamily: "inherit",
          }}
        >
          {tr("readAloud.moreVoices")}
        </button>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- sheet body

function SheetBody({
  s,
  theme,
  atSleep = false,
  onClose,
  onManageVoices,
}: {
  s: ReadAloudState;
  theme: Theme;
  /** Opened from the timer chip: bring the timer into view. */
  atSleep?: boolean;
  onClose: () => void;
  onManageVoices: () => void;
}) {
  const { tr } = useI18n();
  const st = useStatus(s);
  // The scrubber follows the voice, except while a finger is on it.
  const { drag, bind, track } = useParagraphScrub(s, 22);
  const shown = drag ?? Math.max(0, s.pos);
  const ink = theme.chromeInk;
  return (
    <div
      style={{
        padding: "18px 20px 22px",
        display: "flex",
        flexDirection: "column",
        gap: 20,
        fontFamily: FONT_STACKS.sans,
        color: ink,
      }}
    >
      {/* Now reading */}
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Avatar
          seed={
            st.voice ? st.voice.name + (st.voice.model?.id ?? "") : "system"
          }
          size={60}
          speaking={s.playing && !st.preparing}
          busy={st.preparing}
          color={ink}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 650,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: theme.muted,
            }}
          >
            {[
              st.noVoice ? tr("readAloud.noArabicVoice") : st.whoFull,
              // A suggested voice's detail already names its engine.
              ...(st.voice?.detail ?? "")
                .split(" · ")
                .filter((p) => p && p !== st.engine),
            ].join(" · ")}
          </div>
          <div
            style={{
              fontFamily: FONT_STACKS.serif,
              fontSize: 19,
              fontWeight: 600,
              lineHeight: 1.3,
              marginTop: 3,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {st.noText
              ? tr("readAloud.noText")
              : s.chapterTitle || tr("readAloud.listen")}
          </div>
        </div>
        <RoundButton
          theme={theme}
          size={36}
          label={tr("readAloud.collapse")}
          onClick={onClose}
        >
          <Icon name="chevronD" size={18} />
        </RoundButton>
      </div>

      {/* With no voice for this language yet, the player has nothing to
          play: the list of voices to choose from comes straight after. */}
      {!st.noVoice && (
        <>
          {/* Scrubber over the chapter's paragraphs */}
          <div>
            <div {...track}>
              <input
                type="range"
                min={0}
                max={Math.max(0, s.total - 1)}
                step={1}
                value={shown}
                disabled={s.total <= 1}
                aria-label={tr("readAloud.position", {
                  n: shown + 1,
                  total: s.total,
                })}
                {...bind}
                style={{ width: "100%", accentColor: ink, margin: 0 }}
              />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11.5,
                color: theme.muted,
                fontVariantNumeric: "tabular-nums",
                marginTop: 4,
              }}
            >
              <span>
                {tr("readAloud.position", { n: shown + 1, total: s.total })}
              </span>
              <span>{st.timeLeft}</span>
            </div>
          </div>

          {/* Transport */}
          <div style={{ display: "flex", justifyContent: "center" }}>
            <Transport s={s} theme={theme} size="sheet" />
          </div>

          {/* Speed and sleep */}
          <SpeedSetting s={s} theme={theme} />
          <SleepSetting s={s} theme={theme} reveal={atSleep} />
        </>
      )}

      {/* Voices */}
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 650 }}>
            {tr("readAloud.voices")} ·{" "}
            {tr(st.lang === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en")}
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onManageVoices();
            }}
            style={{
              border: "none",
              background: "transparent",
              color: theme.muted,
              fontSize: 12,
              textDecoration: "underline",
              textUnderlineOffset: 3,
              cursor: "pointer",
              padding: 0,
              fontFamily: "inherit",
            }}
          >
            {tr("readAloud.moreVoices")}
          </button>
        </div>
        <VoicePicker
          lang={st.lang}
          theme={theme}
          onPick={(ref) => void changeVoice(st.lang, ref)}
        />
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          stopReadAloud();
        }}
        style={{
          alignSelf: "center",
          border: `0.5px solid ${theme.ruleStrong}`,
          background: "transparent",
          color: theme.danger,
          borderRadius: 999,
          padding: "9px 18px",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        {tr("readAloud.stop")}
      </button>
    </div>
  );
}

function SpeedSetting({ s, theme }: { s: ReadAloudState; theme: Theme }) {
  const { tr } = useI18n();
  return (
    <Setting theme={theme} label={tr("readAloud.speed")}>
      <Segmented
        theme={theme}
        options={RATES.map((r) => ({ value: String(r), label: `${r}×` }))}
        value={String(s.rate)}
        onChange={(v) => setRate(Number(v))}
      />
    </Setting>
  );
}

/** Off: quick choices. Running: a card with what is left, +5 min and
 *  Cancel, the two things wanted at bedtime. */
function SleepSetting({
  s,
  theme,
  reveal = false,
}: {
  s: ReadAloudState;
  theme: Theme;
  /** Scroll it into view on opening. A frame late, so it lands after the
   *  voice list's own scroll to the chosen voice. */
  reveal?: boolean;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!reveal) return;
    const id = requestAnimationFrame(() =>
      ref.current?.scrollIntoView({ block: "center" }),
    );
    return () => cancelAnimationFrame(id);
  }, [reveal]);
  useTick(s.sleep?.kind === "minutes", 1000);
  const t = s.sleep;
  const onInk = `color-mix(in srgb, ${theme.chrome} 40%, transparent)`;
  return (
    <div ref={ref}>
      <Setting theme={theme} label={tr("readAloud.sleep")}>
        {t ? (
          <div
            role="status"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 10px 10px 12px",
              borderRadius: 14,
              background: theme.chromeInk,
              color: theme.chrome,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                background: `color-mix(in srgb, ${theme.chrome} 16%, transparent)`,
              }}
            >
              <Icon name="moon" size={15} />
            </span>
            <span style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
              {t.kind === "minutes" ? (
                <>
                  <span
                    style={{ display: "block", fontSize: 11, opacity: 0.8 }}
                  >
                    {tr("readAloud.sleep.stopsIn")}
                  </span>
                  <span
                    style={{
                      display: "block",
                      fontSize: 18,
                      fontWeight: 650,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {clock(t.endsAt - Date.now())}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 13, fontWeight: 650 }}>
                  {tr("readAloud.sleep.atChapterEnd")}
                </span>
              )}
            </span>
            {t.kind === "minutes" && (
              <CardButton border={onInk} onClick={() => extendSleepTimer(5)}>
                {tr("readAloud.sleep.addFive")}
              </CardButton>
            )}
            <CardButton border={onInk} onClick={() => setSleepTimer(null)}>
              {tr("readAloud.sleep.cancel")}
            </CardButton>
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {SLEEP_MINUTES.map((n) => (
              <Chip
                key={n}
                theme={theme}
                label={tr("readAloud.sleep.minutes", { n })}
                onClick={() => setSleepTimer({ kind: "minutes", minutes: n })}
              >
                {tr("readAloud.sleep.minutes", { n })}
              </Chip>
            ))}
            <Chip
              theme={theme}
              label={tr("readAloud.sleep.chapter")}
              onClick={() => setSleepTimer({ kind: "chapter" })}
            >
              {tr("readAloud.sleep.chapter")}
            </Chip>
          </div>
        )}
      </Setting>
    </div>
  );
}

function CardButton({
  border,
  onClick,
  children,
}: {
  border: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        height: 32,
        padding: "0 12px",
        borderRadius: 16,
        border: `1px solid ${border}`,
        background: "transparent",
        color: "inherit",
        fontSize: 12.5,
        fontWeight: 600,
        whiteSpace: "nowrap",
        cursor: "pointer",
        fontFamily: "inherit",
        flexShrink: 0,
      }}
    >
      {children}
    </button>
  );
}

/** Previous paragraph, play/pause, next paragraph, held together in one
 *  capsule so they read as a single control. */
function Transport({
  s,
  theme,
  size,
}: {
  s: ReadAloudState;
  theme: Theme;
  size: "bar" | "sheet";
}) {
  const { tr } = useI18n();
  const big = size === "sheet";
  const skip = big ? 52 : 40;
  const play = big ? 64 : 44;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: big ? 10 : 2,
        padding: big ? 6 : 3,
        borderRadius: 999,
        background: `color-mix(in srgb, ${theme.chromeInk} 8%, transparent)`,
        justifySelf: "center",
      }}
    >
      <RoundButton
        theme={theme}
        size={skip}
        label={tr("readAloud.prev")}
        onClick={previousParagraph}
      >
        <Icon name="skipBack" size={big ? 21 : 18} />
      </RoundButton>
      <RoundButton
        theme={theme}
        size={play}
        filled
        label={s.playing ? tr("readAloud.pause") : tr("readAloud.play")}
        onClick={toggleReadAloud}
      >
        <Icon
          name={s.playing ? "pause" : "play"}
          size={big ? 24 : 18}
          fill="currentColor"
        />
      </RoundButton>
      <RoundButton
        theme={theme}
        size={skip}
        label={tr("readAloud.next")}
        onClick={nextParagraph}
      >
        <Icon name="skipFwd" size={big ? 21 : 18} />
      </RoundButton>
    </div>
  );
}

// ------------------------------------------------------------------ pieces

function RoundButton({
  theme,
  size,
  filled = false,
  label,
  onClick,
  children,
}: {
  theme: Theme;
  size: number;
  filled?: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        border: "none",
        background: filled ? theme.chromeInk : "transparent",
        color: filled ? theme.chrome : theme.chromeInk,
        cursor: "pointer",
        boxShadow: filled ? "0 2px 8px rgba(0,0,0,0.16)" : undefined,
      }}
    >
      {children}
    </button>
  );
}

function Setting({
  theme,
  label,
  note,
  children,
}: {
  theme: Theme;
  label: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 650 }}>{label}</span>
        {note && (
          <span style={{ fontSize: 11.5, color: theme.muted }}>{note}</span>
        )}
      </div>
      {children}
    </div>
  );
}
