// "Download chapters", opened from the novel page: the whole novel, what is
// left to read, the next few chapters, whole volumes, or a range. It opens with the whole
// novel chosen, so taking all of it is one press. The chosen chapters go to
// the download queue, and the Downloads page shows them from there.
//
// A bottom sheet as tall as its content on a phone, a centered dialog on
// desktop, around the same content. Pieces: downloadChapters/listing.ts gets
// the chapters, plan.ts works out the choices, ChapterRange.tsx is the range.

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { formatNum } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { activeChapterSet, enqueueChapters } from "../store/downloadQueue";
import { MOTION, transition, useReducedMotion } from "../styles/motion";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type Theme,
  Z,
  onCard,
  onPanel,
} from "../styles/tokens";
import { AnimatedDialog } from "./AnimatedDialog";
import { Button } from "./Button";
import { ChapterRange } from "./downloadChapters/ChapterRange";
import { ensureInLibrary } from "./downloadChapters/listing";
import { type ListingState, useListing } from "./downloadChapters/useListing";
import {
  buildPlan,
  type Choice,
  chosen,
  firstRange,
  nextChapters,
  type Plan,
} from "./downloadChapters/plan";
import { VolumeList } from "./downloadChapters/VolumeList";
import { Icon } from "./Icon";
import { MobileSheet } from "./MobileSheet";
import { settingsRow } from "./SettingsSection";
import { SheetFooter, useSheet } from "./sheet/SheetContext";
import { bringIntoView } from "./downloadChapters/bringIntoView";
import { dialogCard } from "../styles/surfaces";

const NEXT_COUNTS = [10, 25, 50, 100];
const NO_VOLUMES: ReadonlySet<number> = new Set();

interface Props {
  theme: Theme;
  layout: "desktop" | "mobile";
  /** Drives the container's open/close (+ enter/exit animation). */
  open: boolean;
  sourceId?: string;
  novelUrl?: string;
  /** The novel's library entry, when the caller knows it. Looked up
   *  otherwise; a novel that has none is added as its download starts. */
  libraryEntryId?: string;
  onCancel: () => void;
  /** The chapters are in the queue: the caller should close the dialog. */
  onStarted: () => void;
  /** Called with it, so the caller can refresh the shelf. */
  onCompleted: () => void;
}

/** Kept always-mounted (`open` toggles) so the container animates in/out. */
export function DownloadRangeDialog({ open, ...props }: Props) {
  const { theme, layout, sourceId, novelUrl, onCancel } = props;
  const { ready, ...list } = useListing(
    open,
    sourceId,
    novelUrl,
    props.libraryEntryId,
  );
  const shown = open && ready;
  const { tr } = useI18n();
  const content =
    shown && sourceId && novelUrl ? (
      <Content {...props} {...list} sourceId={sourceId} novelUrl={novelUrl} />
    ) : null;

  if (layout === "mobile") {
    return (
      <MobileSheet
        overShell
        theme={theme}
        open={shown}
        onClose={onCancel}
        label={tr("downloads.range.title")}
        fitContent
      >
        {content}
      </MobileSheet>
    );
  }
  return (
    <AnimatedDialog open={shown} onScrimClick={onCancel} zIndex={Z.menuDialog}>
      {content}
    </AnimatedDialog>
  );
}

type ContentProps = Omit<Props, "open"> &
  ListingState & {
    sourceId: string;
    novelUrl: string;
  };

function Content({
  theme: page,
  layout,
  sourceId,
  novelUrl,
  libraryEntryId,
  onCancel,
  onStarted,
  onCompleted,
  listing,
  error: loadError,
  progress,
  retry,
}: ContentProps) {
  const theme = layout === "mobile" ? onPanel(page) : onCard(page);
  const { tr, locale } = useI18n();
  const isMobile = layout === "mobile";
  const [startError, setStartError] = useState<string | null>(null);
  const error =
    loadError === ""
      ? tr("downloads.range.loadError")
      : (loadError ?? startError);
  const [choice, setChoice] = useState<Choice>("all");
  const [count, setCount] = useState(25);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [volumes, setVolumes] = useState<ReadonlySet<number>>(NO_VOLUMES);
  const [starting, setStarting] = useState(false);

  const tryAgain = () => {
    setStartError(null);
    setRange(null);
    setVolumes(NO_VOLUMES);
    retry();
  };

  const plan = useMemo<Plan | null>(() => {
    if (!listing) return null;
    const volumes = listing.snapshot?.volumes ?? listing.novel?.volumes ?? [];
    return buildPlan(
      volumes,
      listing.entryId ? activeChapterSet(listing.entryId) : new Map(),
    );
  }, [listing]);
  const ends = useMemo(
    () => range ?? (plan ? firstRange(plan) : { from: 0, to: 0 }),
    [range, plan],
  );
  const picked = useMemo(
    () => (plan ? chosen(plan, { choice, count, volumes, ...ends }) : []),
    [plan, choice, count, volumes, ends],
  );

  const start = async () => {
    if (!listing || picked.length === 0 || starting) return;
    setStarting(true);
    try {
      const { entryId, snapshot } = await ensureInLibrary(
        listing,
        sourceId,
        novelUrl,
      );
      enqueueChapters(snapshot, new Set(picked.map((c) => c.id)), entryId);
      onStarted();
      onCompleted();
    } catch (e) {
      setStartError(e instanceof Error ? e.message : String(e));
      setStarting(false);
    }
  };

  const n = formatNum(picked.length, locale);
  const label = !plan
    ? tr("downloads.range.loading")
    : picked.length === 0
      ? tr(
          choice === "volumes" &&
            volumes.size === 0 &&
            plan.volumes.some((v) => v.need > 0)
            ? "downloads.range.chooseVolumes"
            : "downloads.range.nothingToDownload",
        )
      : choice === "all"
        ? tr("downloads.range.buttonAll", { n })
        : tr(
            picked.length === 1
              ? "downloads.range.buttonOne"
              : "downloads.range.buttonOther",
            { n },
          );
  const submit = (
    <Button
      theme={theme}
      variant="primary"
      size="lg"
      fullWidth
      loading={starting}
      disabled={!plan || picked.length === 0 || starting}
      onClick={start}
    >
      {label}
    </Button>
  );

  const side = isMobile ? 18 : 22;
  const head = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: isMobile ? `0 ${side}px 12px` : `20px ${side}px 14px`,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontFamily: FONT_SERIF_DISPLAY,
            fontSize: 21,
            letterSpacing: "-0.01em",
          }}
        >
          {tr("downloads.range.title")}
        </div>
        <div style={{ fontSize: 12.5, color: theme.muted, marginTop: 2 }}>
          {plan
            ? [
                tr("downloads.range.chapters", {
                  n: formatNum(plan.chapters.length, locale),
                }),
                plan.gotCount > 0 &&
                  tr("downloads.range.downloaded", {
                    n: formatNum(plan.gotCount, locale),
                  }),
              ]
                .filter(Boolean)
                .join(" · ")
            : progress
              ? `${tr("downloads.range.preloadLabel")} ${formatNum(progress.done, locale)} / ${formatNum(progress.total, locale)}`
              : tr("downloads.range.loading")}
        </div>
      </div>
      <button
        type="button"
        onClick={onCancel}
        aria-label={tr("common.close")}
        style={{
          flexShrink: 0,
          width: 36,
          height: 36,
          borderRadius: 18,
          border: `1px solid ${theme.rule}`,
          background: "transparent",
          color: theme.ink,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="close" size={15} />
      </button>
    </div>
  );

  const body = (
    <div style={{ padding: `0 ${side}px 6px` }}>
      {error ? (
        <Notice theme={theme} text={error} onRetry={tryAgain} />
      ) : !plan ? (
        <Waiting
          theme={theme}
          read={progress?.read ?? false}
          inLibrary={progress?.inLibrary ?? !!libraryEntryId}
        />
      ) : (
        <>
          {!!listing?.missing && (
            <Notice
              theme={theme}
              text={tr("downloads.range.missingVolumes", {
                n: formatNum(listing.missing, locale),
              })}
              onRetry={tryAgain}
            />
          )}
          <Choices
            theme={theme}
            plan={plan}
            choice={choice}
            onChoice={setChoice}
            count={count}
            onCount={setCount}
            volumes={volumes}
            onVolumes={setVolumes}
            from={ends.from}
            to={ends.to}
            onRange={(from, to) => setRange({ from, to })}
          />
          {!listing?.entryId && <AddsToLibrary theme={theme} />}
        </>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div style={{ fontFamily: FONT_STACKS.sans, color: theme.ink }}>
        {head}
        {body}
        <SheetFooter>
          <div
            style={{
              // The floor is deliberate: where the gesture inset is unknown or
              // 0, max() still supplies some clearance.
              padding: `10px ${side}px max(20px, var(--safe-bottom))`,
              fontFamily: FONT_STACKS.sans,
            }}
          >
            {submit}
          </div>
        </SheetFooter>
      </div>
    );
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr("downloads.range.title")}
      style={dialogCard(theme, 480)}
    >
      {head}
      <div style={{ overflowY: "auto", minHeight: 0 }}>{body}</div>
      <div
        style={{
          padding: `14px ${side}px 18px`,
          borderTop: `1px solid ${theme.rule}`,
        }}
      >
        {submit}
      </div>
    </div>
  );
}

// ── the choices ─────────────────────────────────────────────────────────────

function Choices({
  theme,
  plan,
  choice,
  onChoice,
  count,
  onCount,
  volumes,
  onVolumes,
  from,
  to,
  onRange,
}: {
  theme: Theme;
  plan: Plan;
  choice: Choice;
  onChoice: (c: Choice) => void;
  count: number;
  onCount: (n: number) => void;
  volumes: ReadonlySet<number>;
  onVolumes: (v: ReadonlySet<number>) => void;
  from: number;
  to: number;
  onRange: (from: number, to: number) => void;
}) {
  const { tr, locale } = useI18n();
  const num = (v: number) => formatNum(v, locale);
  const span = (a: number, b: number) =>
    tr("downloads.range.span", { from: num(a), to: num(b) });
  const toGet = (c: Choice) =>
    tr("downloads.range.toDownload", {
      n: num(chosen(plan, { choice: c, count, volumes, from, to }).length),
    });
  const next = useMemo(() => nextChapters(plan, count), [plan, count]);
  // Fixed for a plan, so a drag does not recount the whole novel.
  const { all, unread } = useMemo(
    () => ({ all: toGet("all"), unread: toGet("unread") }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, locale],
  );

  const rows: { key: Choice; title: string; sub: string; more?: ReactNode }[] =
    [{ key: "all", title: tr("downloads.range.all"), sub: all }];
  if (plan.lastRead >= 0)
    rows.push({
      key: "unread",
      title: tr("downloads.range.unread"),
      sub: unread,
    });
  if (next.length > 0)
    rows.push({
      key: "next",
      title: tr("downloads.range.next"),
      sub: span(next[0].id, next[next.length - 1].id),
      more: (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {NEXT_COUNTS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === count}
              onClick={() => onCount(c)}
              style={{
                flex: 1,
                height: 38,
                borderRadius: 19,
                border: `1px solid ${c === count ? theme.ink : theme.rule}`,
                background: c === count ? theme.ink : "transparent",
                color: c === count ? theme.bg : theme.ink,
                fontFamily: "inherit",
                fontSize: 13.5,
                cursor: "pointer",
              }}
            >
              {num(c)}
            </button>
          ))}
        </div>
      ),
    });
  if (plan.volumes.length > 1)
    rows.push({
      key: "volumes",
      title: tr("downloads.range.byVolume"),
      sub: tr("downloads.range.volumesHint"),
      more: (
        <VolumeList
          theme={theme}
          plan={plan}
          picked={volumes}
          onChange={onVolumes}
        />
      ),
    });
  if (plan.chapters.length > 1)
    rows.push({
      key: "range",
      title: tr("downloads.range.range"),
      sub:
        choice === "range"
          ? span(plan.chapters[from].id, plan.chapters[to].id)
          : tr("downloads.range.rangeHint"),
      more: (
        <ChapterRange
          theme={theme}
          plan={plan}
          from={from}
          to={to}
          onChange={onRange}
        />
      ),
    });

  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent, at: number) => {
    const by =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : 0;
    if (!by) return;
    e.preventDefault();
    const to = (at + by + rows.length) % rows.length;
    onChoice(rows[to].key);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };

  return (
    <div ref={group} role="radiogroup" aria-label={tr("downloads.range.title")}>
      {rows.map((r, i) => (
        <ChoiceRow
          key={r.key}
          theme={theme}
          title={r.title}
          sub={r.sub}
          on={choice === r.key}
          // These two need the room, most of all on a phone.
          compact={
            (choice === "range" || choice === "volumes") && r.key !== choice
          }
          onPick={() => onChoice(r.key)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {r.more}
        </ChoiceRow>
      ))}
    </div>
  );
}

function ChoiceRow({
  theme,
  title,
  sub,
  on,
  compact,
  onPick,
  onKeyDown,
  children,
}: {
  theme: Theme;
  title: string;
  sub: string;
  on: boolean;
  /** One line: the title without the line under it. */
  compact: boolean;
  onPick: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  children?: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const sheet = useSheet();
  const reduced = useReducedMotion();
  // Built when first opened and kept, so it can also close smoothly.
  const [built, setBuilt] = useState(on);
  if (on && !built) setBuilt(true);

  // The opened part can end below the sheet's cap on a short screen.
  useEffect(() => {
    if (!on || !children) return;
    const t = setTimeout(
      () => {
        if (root.current) bringIntoView(root.current, sheet);
      },
      reduced ? 0 : MOTION.med,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  return (
    <div
      ref={root}
      style={{
        ...settingsRow(theme),
        borderColor: on ? theme.ink : theme.rule,
        // A second pixel of outline without moving what is inside.
        boxShadow: on ? `inset 0 0 0 1px ${theme.ink}` : undefined,
      }}
    >
      <button
        type="button"
        role="radio"
        aria-checked={on}
        aria-describedby={id}
        tabIndex={on ? 0 : -1}
        onClick={onPick}
        onKeyDown={onKeyDown}
        style={{
          boxSizing: "border-box",
          width: "100%",
          minHeight: compact ? 44 : 60,
          display: "flex",
          alignItems: "center",
          gap: 13,
          padding: compact ? "4px 14px" : "9px 14px",
          transition: reduced
            ? undefined
            : `${transition("min-height", "med", "enter")}, ${transition("padding", "med", "enter")}`,
          border: 0,
          borderRadius: 13,
          background: "transparent",
          color: theme.ink,
          fontFamily: "inherit",
          textAlign: "start",
          cursor: "pointer",
        }}
      >
        <span
          aria-hidden
          style={{
            boxSizing: "border-box",
            width: 20,
            height: 20,
            flexShrink: 0,
            borderRadius: 10,
            border: on
              ? `6px solid ${theme.ink}`
              : `1.5px solid ${theme.muted}`,
          }}
        />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5 }}>{title}</span>
          <Unfold open={!compact}>
            <span
              id={id}
              style={{
                display: "block",
                paddingTop: 2,
                fontSize: 12.5,
                color: theme.muted,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {sub}
            </span>
          </Unfold>
        </span>
      </button>
      {children && (
        <Unfold open={on}>
          <div style={{ padding: "2px 14px 14px" }}>{built && children}</div>
        </Unfold>
      )}
    </div>
  );
}

/** Opens and closes its content by height. */
function Unfold({ open, children }: { open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <span
      inert={!open}
      style={{
        display: "grid",
        gridTemplateRows: open ? "1fr" : "0fr",
        transition: reduced
          ? undefined
          : transition("grid-template-rows", "med", "enter"),
      }}
    >
      <span style={{ display: "block", minHeight: 0, overflow: "hidden" }}>
        {children}
      </span>
    </span>
  );
}

// ── loading and problems ────────────────────────────────────────────────────

/** The choices before the chapters are here: the same rows at the same height,
 *  so the dialog does not change size when their numbers arrive. */
function Waiting({
  theme,
  read,
  inLibrary,
}: {
  theme: Theme;
  read: boolean;
  inLibrary: boolean;
}) {
  const { tr } = useI18n();
  const soon = "\u00a0";
  const rows = [
    [tr("downloads.range.all"), soon],
    ...(read ? [[tr("downloads.range.unread"), soon]] : []),
    [tr("downloads.range.next"), soon],
    [tr("downloads.range.byVolume"), tr("downloads.range.volumesHint")],
    [tr("downloads.range.range"), tr("downloads.range.rangeHint")],
  ];
  return (
    <div inert style={{ opacity: 0.5 }}>
      {rows.map(([title, sub], i) => (
        <ChoiceRow
          key={title}
          theme={theme}
          title={title}
          sub={sub}
          on={i === 0}
          compact={false}
          onPick={() => {}}
          onKeyDown={() => {}}
        />
      ))}
      {!inLibrary && <AddsToLibrary theme={theme} />}
    </div>
  );
}

function AddsToLibrary({ theme }: { theme: Theme }) {
  const { tr } = useI18n();
  return (
    <div style={{ fontSize: 12.5, color: theme.muted, padding: "2px 2px 6px" }}>
      {tr("downloads.range.addsToLibrary")}
    </div>
  );
}

function Notice({
  theme,
  text,
  onRetry,
}: {
  theme: Theme;
  text: string;
  onRetry: () => void;
}) {
  const { tr } = useI18n();
  return (
    <div
      role="alert"
      style={{
        ...settingsRow(theme),
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 8px 10px 14px",
        paddingInline: "14px 8px",
        fontSize: 13,
        lineHeight: 1.45,
        color: theme.danger,
      }}
    >
      <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {text}
      </span>
      <Button theme={theme} variant="ghost" size="sm" onClick={onRetry}>
        {tr("downloads.range.tryAgain")}
      </Button>
    </div>
  );
}
