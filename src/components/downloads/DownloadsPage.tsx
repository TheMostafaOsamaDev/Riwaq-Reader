// The Downloads page: a tab of the phone's shell, a page beside the sidebar on
// desktop. One outlined card per novel, opening onto its chapters, with a
// search, a status filter and buttons that act on whatever those leave.
//
// The queue changes many times a second while it works, so the page redraws a
// few times a second at most, a closed card draws none of its chapters, and an
// open one redraws only the chapter rows that changed.

import {
  memo,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  cancel,
  cancelMany,
  clearJobs,
  getState,
  isActive,
  isCancelling,
  retry,
  retryMany,
  subscribe,
  type UserJob,
} from "../../store/downloadQueue";
import type { BookIndexEntry } from "../../store/library";
import { formatNum, type MsgKey } from "../../i18n";
import { errorLabel, phaseLabel } from "../../i18n/statusLabels";
import { useI18n } from "../../i18n/useI18n";
import {
  FONT_STACKS,
  homeBarInset,
  PHONE_TAB_TITLE,
  type Theme,
} from "../../styles/tokens";
import { Button } from "../Button";
import { Icon, type IconProps } from "../Icon";
import { SearchField } from "../SearchField";
import { settingsRow } from "../SettingsSection";
import {
  activeIds,
  bucketOf,
  buildDownloads,
  cancelledIds,
  failedIds,
  finishedIds,
  type DownloadFilter,
  type DownloadGroup,
} from "./groups";

/** The longest the page lags behind the queue. */
const REFRESH_MS = 150;
/** Chapter rows an open card starts with, and adds at a time. */
const ROWS_STEP = 60;

const FILTERS: { key: DownloadFilter; label: MsgKey }[] = [
  { key: "all", label: "downloads.filterAll" },
  { key: "active", label: "downloads.filterActive" },
  { key: "failed", label: "downloads.filterFailed" },
  { key: "finished", label: "downloads.filterFinished" },
];

/** A number that changes when the queue has: at once after a quiet spell, so
 *  a button's effect shows, and every REFRESH_MS while it is busy. The queue
 *  changes its jobs in place, so there is no new object to compare. */
function useQueueVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let last = -Infinity;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      timer = null;
      last = performance.now();
      setVersion((v) => v + 1);
    };
    const off = subscribe(() => {
      if (timer !== null) return;
      const wait = last + REFRESH_MS - performance.now();
      if (wait <= 0) show();
      else timer = setTimeout(show, wait);
    });
    // Whatever changed between the first draw and this subscription.
    setVersion((v) => v + 1);
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, []);
  return version;
}

interface Props {
  theme: Theme;
  layout: "desktop" | "mobile";
  books: BookIndexEntry[];
  covers: Record<string, string>;
  /** Open a library entry: a novel's page, or the reader. */
  onOpen: (id: string) => void;
  /** Phone: the header's back arrow. The switch bar opens Downloads as a
   *  side-trip, so it needs one; on the other bars it is a tab. */
  showBack?: boolean;
  onBack?: () => void;
}

export function DownloadsPage({
  theme,
  layout,
  books,
  covers,
  onOpen,
  showBack = false,
  onBack,
}: Props) {
  const { tr, locale } = useI18n();
  const phone = layout === "mobile";
  const version = useQueueVersion();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DownloadFilter>("all");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  // `version` stands for the jobs, which change in place.
  const everything = useMemo(() => {
    const { groups, counts } = buildDownloads(getState().jobs, "", "all");
    const interrupted = groups.reduce((sum, g) => sum + g.interrupted, 0);
    return { ...counts, interrupted, failed: counts.failed - interrupted };
  }, [version]);
  const { groups, counts } = useMemo(
    () => buildDownloads(getState().jobs, query, filter),
    [version, query, filter],
  );
  const inLibrary = useMemo(() => new Set(books.map((b) => b.id)), [books]);
  const shown = groups.flatMap((g) => g.rows);
  const failed = failedIds(shown);
  const active = activeIds(shown).filter((id) => !isCancelling(id));
  const finished = finishedIds(shown);

  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const n = (count: number) => formatNum(count, locale);
  const status = [
    everything.active > 0 &&
      tr("downloads.countActive", { n: n(everything.active) }),
    everything.failed > 0 &&
      tr("downloads.countFailed", { n: n(everything.failed) }),
    everything.interrupted > 0 &&
      tr("downloads.countInterrupted", { n: n(everything.interrupted) }),
  ].filter(Boolean);

  const edge = phone ? 18 : 28;
  const column: CSSProperties = {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: 680,
    margin: "0 auto",
    paddingInline: edge,
  };

  return (
    <section
      aria-labelledby="downloads-heading"
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        background: theme.bg,
        color: theme.ink,
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {/* The controls stay put; only the list scrolls. */}
      <div style={{ ...column, flexShrink: 0 }}>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: phone ? "16px 0 14px" : "28px 0 18px",
          }}
        >
          {showBack && (
            <RoundButton
              theme={theme}
              icon="arrowL"
              label={tr("common.back")}
              onClick={() => onBack?.()}
              size={40}
              className="rtl-flip-x"
            />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1
              id="downloads-heading"
              style={{
                ...PHONE_TAB_TITLE,
                ...(phone && showBack && { fontSize: 26 }),
                ...(locale === "ar" && { letterSpacing: "normal" }),
                lineHeight: 1.3,
                margin: 0,
              }}
            >
              {tr("sidebar.downloads")}
            </h1>
            {everything.all > 0 && (
              <div style={{ fontSize: 13, color: theme.muted, marginTop: 1 }}>
                {status.length > 0
                  ? status.join(" · ")
                  : tr("downloads.allCaughtUp")}
              </div>
            )}
          </div>
        </header>
        {everything.all > 0 && (
          <>
            <SearchField
              theme={theme}
              value={query}
              onChange={setQuery}
              label={tr("downloads.search")}
            />
            <div
              role="group"
              aria-label={tr("downloads.filterLabel")}
              className="riwaq-pill-row"
              style={{
                display: "flex",
                gap: 6,
                overflowX: "auto",
                scrollbarWidth: "none",
                marginInline: -edge,
                padding: `12px ${edge}px 4px`,
              }}
            >
              {FILTERS.map((f) => (
                <FilterChip
                  key={f.key}
                  theme={theme}
                  label={tr(f.label)}
                  count={n(counts[f.key])}
                  active={filter === f.key}
                  onClick={() => setFilter(f.key)}
                />
              ))}
            </div>
            {/* Always there, so the list doesn't jump as work starts and
                ends. */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 2,
                height: 40,
                alignItems: "center",
              }}
            >
              {failed.length > 0 && (
                <TextButton
                  theme={theme}
                  icon="retry"
                  onClick={() => retryMany(failed)}
                >
                  {tr("downloads.retryAll")}
                </TextButton>
              )}
              {active.length > 0 && (
                <TextButton
                  theme={theme}
                  icon="close"
                  onClick={() => cancelMany(active)}
                >
                  {tr("downloads.cancelAll")}
                </TextButton>
              )}
              {filter === "failed"
                ? failed.length > 0 && (
                    <TextButton
                      theme={theme}
                      icon="trash"
                      title={tr("downloads.clearHint")}
                      onClick={() => clearJobs(failed)}
                    >
                      {tr("downloads.clearFailed")}
                    </TextButton>
                  )
                : finished.length > 0 && (
                    <TextButton
                      theme={theme}
                      icon="trash"
                      title={tr("downloads.clearHint")}
                      onClick={() => clearJobs(finished)}
                    >
                      {tr("downloads.clearFinished")}
                    </TextButton>
                  )}
            </div>
          </>
        )}
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          paddingBottom: homeBarInset(24),
          // A layer of its own: Android's WebView can otherwise paint a row a
          // second time after a page move (see SettingsPage).
          willChange: "opacity",
        }}
      >
        <div style={column}>
          {groups.map((g) => (
            <GroupCard
              key={g.key}
              theme={theme}
              group={g}
              cover={covers[g.entryId]}
              // A search that found chapters shows them.
              open={open.has(g.key) !== (query.trim() !== "")}
              onToggle={() => toggle(g.key)}
              openId={openTarget(g, inLibrary)}
              onOpen={onOpen}
            />
          ))}
          {groups.length === 0 && (
            <div
              style={{
                padding: "56px 24px",
                textAlign: "center",
                color: theme.muted,
                fontSize: 13.5,
                lineHeight: 1.6,
              }}
            >
              <Icon
                name={everything.all > 0 ? "search" : "download"}
                size={26}
                style={{ opacity: 0.5, marginBottom: 12 }}
              />
              <div style={{ maxWidth: 360, margin: "0 auto" }}>
                {everything.all === 0
                  ? tr("downloads.emptyState")
                  : query.trim()
                    ? tr("downloads.noMatches", { q: query.trim() })
                    : tr("downloads.noneInFilter")}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** What the card's Open button opens: the novel, or the one book made from
 *  it. Nothing when it has left the library. */
function openTarget(
  g: DownloadGroup,
  inLibrary: ReadonlySet<string>,
): string | null {
  const job = g.all[0];
  const made =
    job.kind === "conversion" && job.producedEntryIds.length === 1
      ? job.producedEntryIds[0]
      : null;
  if (made && inLibrary.has(made)) return made;
  return inLibrary.has(g.entryId) ? g.entryId : null;
}

// ── one novel ───────────────────────────────────────────────────────────────

function GroupCard({
  theme,
  group: g,
  cover,
  open,
  onToggle,
  openId,
  onOpen,
}: {
  theme: Theme;
  group: DownloadGroup;
  cover?: string;
  open: boolean;
  onToggle: () => void;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { tr, locale, dir } = useI18n();
  const [limit, setLimit] = useState(ROWS_STEP);
  const n = (count: number) => formatNum(count, locale);
  const active = activeIds(g.rows).filter((id) => !isCancelling(id));
  const failed = failedIds(g.rows);
  const finished = finishedIds(g.rows);
  const cancelled = cancelledIds(g.rows);
  // Cancelled chapters were stopped on purpose, so Retry takes them only when
  // nothing went wrong by itself.
  const again = failed.length > 0 ? failed : cancelled;
  const bodyId = `downloads-${g.key}`;

  return (
    <div style={{ ...settingsRow(theme), overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <button
          className="riwaq-settings-row"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          style={{
            ["--row-hover" as string]: theme.hover,
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "11px 12px",
            border: 0,
            background: "transparent",
            color: theme.ink,
            font: "inherit",
            textAlign: "start",
            cursor: "pointer",
          }}
        >
          <CoverThumb theme={theme} src={cover} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              dir="auto"
              style={{ ...titleLine(dir), fontSize: 14.5, fontWeight: 500 }}
            >
              {g.title}
            </div>
            <Summary theme={theme} group={g} />
            {g.active > 0 && (
              <Bar theme={theme} value={g.progress} label={g.title} />
            )}
          </div>
          <Icon
            name="chevronD"
            size={16}
            style={{
              opacity: 0.4,
              flexShrink: 0,
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 150ms ease",
            }}
          />
        </button>
        {/* The one thing you'd most likely want; the rest are inside. */}
        <div style={{ paddingInlineEnd: 12 }}>
          {active.length > 0 ? (
            <RoundButton
              theme={theme}
              icon="close"
              label={tr("downloads.cancelNamed", { title: g.title })}
              onClick={() => cancelMany(active)}
            />
          ) : again.length > 0 ? (
            <RoundButton
              theme={theme}
              icon="retry"
              label={tr("downloads.retryNamed", { title: g.title })}
              onClick={() => retryMany(again)}
            />
          ) : finished.length > 0 ? (
            <RoundButton
              theme={theme}
              icon="trash"
              label={tr("downloads.clearNamed", { title: g.title })}
              onClick={() => clearJobs(finished)}
            />
          ) : null}
        </div>
      </div>
      {open && (
        <div id={bodyId} style={{ borderTop: `1px solid ${theme.rule}` }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
              padding: "6px 6px 0",
            }}
          >
            {openId && (
              <TextButton
                theme={theme}
                icon="book"
                onClick={() => onOpen(openId)}
              >
                {tr(
                  openId === g.entryId
                    ? "downloads.openNovel"
                    : "downloads.openBook",
                )}
              </TextButton>
            )}
            {again.length > 0 && (
              <TextButton
                theme={theme}
                icon="retry"
                onClick={() => retryMany(again)}
              >
                {tr("common.retry")}
              </TextButton>
            )}
            {active.length > 0 && (
              <TextButton
                theme={theme}
                icon="close"
                onClick={() => cancelMany(active)}
              >
                {tr("common.cancel")}
              </TextButton>
            )}
            {failed.length + finished.length > 0 && (
              <TextButton
                theme={theme}
                icon="trash"
                title={tr("downloads.clearHint")}
                onClick={() => clearJobs([...failed, ...finished])}
              >
                {tr("downloads.clear")}
              </TextButton>
            )}
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: "2px 0 6px" }}>
            {g.rows.slice(0, limit).map((j) => (
              <JobRow
                key={j.id}
                theme={theme}
                id={j.id}
                title={
                  j.kind === "chapter"
                    ? j.chapterTitle
                    : tr(
                        j.mode === "single"
                          ? "downloads.saveOffline.singleTitle"
                          : "downloads.saveOffline.perVolumeTitle",
                      )
                }
                status={statusText(j, tr, n)}
                bad={j.status === "error"}
                action={
                  isActive(j)
                    ? isCancelling(j.id)
                      ? "none"
                      : "cancel"
                    : j.status === "done"
                      ? "clear"
                      : "retry"
                }
                clearable={bucketOf(j) !== "active" && j.status !== "done"}
              />
            ))}
          </ul>
          {g.rows.length > limit && (
            <div style={{ padding: "0 6px 8px" }}>
              <TextButton
                theme={theme}
                icon="chevronD"
                onClick={() => setLimit((l) => l + ROWS_STEP)}
              >
                {tr("downloads.showMore", { n: n(g.rows.length - limit) })}
              </TextButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The card's second line: how far the novel has got, then what went wrong. */
function Summary({ theme, group: g }: { theme: Theme; group: DownloadGroup }) {
  const { tr, locale } = useI18n();
  const n = (count: number) => formatNum(count, locale);
  const parts: ReactNode[] = [];
  const only = g.all.length === 1 ? g.all[0] : null;
  // A lone failure is worded like the others: its reason needs the row's room.
  if (only && only.status !== "error") {
    if (only.kind === "chapter") parts.push(only.chapterTitle);
    parts.push(statusText(only, tr, n));
  } else {
    if (g.active > 0) {
      parts.push(
        tr("downloads.chaptersProgress", {
          n: n(g.done),
          total: n(g.all.length - g.cancelled),
        }),
      );
    } else if (g.done > 0) {
      parts.push(
        tr(
          g.done === 1
            ? "downloads.chaptersDoneOne"
            : "downloads.chaptersDoneOther",
          { n: n(g.done) },
        ),
      );
    }
    if (g.error > 0) {
      parts.push(
        <span key="e" style={{ color: theme.danger }}>
          {tr("downloads.countFailed", { n: n(g.error) })}
        </span>,
      );
    }
    if (g.interrupted > 0) {
      parts.push(tr("downloads.countInterrupted", { n: n(g.interrupted) }));
    }
    if (g.cancelled > 0) {
      parts.push(tr("downloads.countCancelled", { n: n(g.cancelled) }));
    }
  }
  if (only?.kind === "chapter" && only.status === "error") {
    parts.push(only.chapterTitle);
  }
  return (
    <div
      style={{
        ...oneLine,
        fontSize: 12.5,
        color: theme.muted,
        marginTop: 2,
      }}
    >
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </div>
  );
}

/** One chapter (or the offline book). Only plain values come in, so memo can
 *  tell that a row has not changed although its job is the same object. */
const JobRow = memo(function JobRow({
  theme,
  id,
  title,
  status,
  bad,
  action,
  clearable,
}: {
  theme: Theme;
  id: string;
  title: string;
  status: string;
  bad: boolean;
  action: "cancel" | "retry" | "clear" | "none";
  /** Beside Retry: a failed or cancelled row can also just go. */
  clearable: boolean;
}) {
  const { tr, dir } = useI18n();
  return (
    <li
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        minHeight: 48,
        paddingBlock: bad ? 4 : 0,
        paddingInline: "16px 12px",
      }}
    >
      <div style={{ flex: 1, minWidth: 0, paddingInlineEnd: 8 }}>
        <div
          dir="auto"
          style={{ ...titleLine(dir), fontSize: 13.5 }}
          title={title}
        >
          {title}
        </div>
        <div
          style={{
            // The reason for a failure is worth reading whole.
            ...(bad ? { overflowWrap: "anywhere" } : oneLine),
            fontSize: 12,
            marginTop: 1,
            color: bad ? theme.danger : theme.muted,
          }}
          title={status}
        >
          {status}
        </div>
      </div>
      {action === "retry" && (
        <RoundButton
          theme={theme}
          plain
          icon="retry"
          label={tr("downloads.retryNamed", { title })}
          onClick={() => retry(id)}
        />
      )}
      {action === "cancel" && (
        <RoundButton
          theme={theme}
          plain
          icon="close"
          label={tr("downloads.cancelNamed", { title })}
          onClick={() => cancel(id)}
        />
      )}
      {(clearable || action === "clear") && (
        <RoundButton
          theme={theme}
          plain
          icon="trash"
          label={tr("downloads.clearNamed", { title })}
          onClick={() => clearJobs([id])}
        />
      )}
    </li>
  );
});

function statusText(
  job: UserJob,
  tr: ReturnType<typeof useI18n>["tr"],
  n: (count: number) => string,
): string {
  if (isCancelling(job.id)) return tr("downloads.statusCancelling");
  const made = job.kind === "conversion" ? job.producedEntryIds.length : 0;
  switch (job.status) {
    case "queued":
      return tr("downloads.statusWaiting");
    case "running": {
      const pct = n(Math.round(job.progress * 100));
      return job.kind === "conversion"
        ? tr("status.phaseWithPercent", {
            phase: phaseLabel(job.phase, tr),
            pct,
          })
        : tr("status.percentOnly", { pct });
    }
    case "done":
      return job.kind === "conversion"
        ? tr(
            made === 1
              ? "downloads.statusSavedOne"
              : "downloads.statusSavedOther",
            { n: n(made) },
          )
        : tr("downloads.statusDownloaded");
    case "error":
      return tr("downloads.statusFailed", {
        error: job.error
          ? errorLabel(job.error, tr)
          : tr("downloads.unknownError"),
      });
    case "cancelled":
      return tr("downloads.statusCancelled");
    case "interrupted":
      return made > 0
        ? tr(
            made === 1
              ? "downloads.statusInterruptedPartialOne"
              : "downloads.statusInterruptedPartialOther",
            { n: n(made) },
          )
        : tr("downloads.statusInterrupted");
  }
}

// ── small parts ─────────────────────────────────────────────────────────────

const oneLine: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

/** A title in its own direction, so a long one loses its end and not its
 *  beginning, but still set against the page's starting edge. */
const titleLine = (dir: "ltr" | "rtl"): CSSProperties => ({
  ...oneLine,
  textAlign: dir === "rtl" ? "right" : "left",
});

function CoverThumb({ theme, src }: { theme: Theme; src?: string }) {
  const [broken, setBroken] = useState<string>();
  const box: CSSProperties = {
    width: 34,
    height: 50,
    borderRadius: 5,
    flexShrink: 0,
    background: theme.chrome,
  };
  if (src && src !== broken) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setBroken(src)}
        style={{ ...box, objectFit: "cover" }}
      />
    );
  }
  return (
    <span
      style={{
        ...box,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: theme.muted,
      }}
    >
      <Icon name="book" size={16} />
    </span>
  );
}

function Bar({
  theme,
  value,
  label,
}: {
  theme: Theme;
  value: number;
  label: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{
        height: 3,
        borderRadius: 2,
        background: theme.rule,
        overflow: "hidden",
        marginTop: 8,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 2,
          background: theme.ink,
          transition: "width 180ms ease",
        }}
      />
    </div>
  );
}

function FilterChip({
  theme,
  label,
  count,
  active,
  onClick,
}: {
  theme: Theme;
  label: string;
  count: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        flexShrink: 0,
        height: 34,
        padding: "0 11px",
        borderRadius: 17,
        border: `1px solid ${active ? theme.ink : theme.rule}`,
        background: active ? theme.ink : "transparent",
        color: active ? theme.bg : theme.ink,
        font: "inherit",
        fontSize: 13,
        fontWeight: 500,
        cursor: "pointer",
        transition: "background-color 150ms ease, color 150ms ease",
      }}
    >
      {label}
      <span style={{ opacity: 0.6, fontVariantNumeric: "tabular-nums" }}>
        {count}
      </span>
    </button>
  );
}

function TextButton({
  theme,
  icon,
  title,
  onClick,
  children,
}: {
  theme: Theme;
  icon: IconProps["name"];
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      theme={theme}
      variant="ghost"
      size="sm"
      title={title}
      onClick={onClick}
      leadingIcon={<Icon name={icon} size={13} />}
      style={{ border: "none", minHeight: 36 }}
    >
      {children}
    </Button>
  );
}

function RoundButton({
  theme,
  icon,
  label,
  onClick,
  size = 36,
  plain = false,
  className,
}: {
  theme: Theme;
  icon: IconProps["name"];
  label: string;
  onClick: () => void;
  size?: number;
  /** No outline: for the rows inside a card, which has its own. */
  plain?: boolean;
  className?: string;
}) {
  return (
    <button
      className="riwaq-settings-row"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{
        ["--row-hover" as string]: theme.hover,
        width: size,
        height: size,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size / 2,
        border: plain ? 0 : `1px solid ${theme.rule}`,
        background: "transparent",
        color: plain ? theme.muted : theme.ink,
        cursor: "pointer",
      }}
    >
      <Icon name={icon} size={size > 36 ? 18 : 15} className={className} />
    </button>
  );
}
