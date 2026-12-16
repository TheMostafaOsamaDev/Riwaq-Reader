// Download queue page — a sheet listing active and recently-completed
// chapter downloads. Subscribes to the module-scoped queue so jobs
// update in real time.
//
// Behavior contract:
//   - Active section: queued + running, in enqueue order
//   - Recent section: done / error / cancelled, newest first
//   - Each row: novel title, chapter title, status, progress bar
//     (running), cancel button (active rows only), clear button
//     (recent rows individually OR via a "Clear completed" toolbar
//     action)
//
// Lives in a portal so callers can mount it from anywhere (library
// header, future Store header, etc.) without worrying about parent
// stacking-context bugs.

import { type CSSProperties, useEffect, useState } from "react";
import {
  activeLibraryAddJobs,
  cancel as cancelJob,
  clearTerminals,
  getState as getQueueState,
  retry as retryJob,
  retryAll,
  subscribe as subscribeToQueue,
  type DownloadJob,
} from "../store/downloadQueue";
import { Button } from "./Button";
import { Icon } from "./Icon";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  homeBarInset,
  PHONE_TAB_TITLE,
  type Theme,
} from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { errorLabel, phaseLabel } from "../i18n/statusLabels";
import type { Tr } from "../i18n";

interface Props {
  theme: Theme;
  /** Desktop: a card over the library. Phone: the Downloads TAB, a page of
   *  the home shell — no back arrow (the bottom bar moves between tabs), no
   *  dialog semantics, no safe-area padding of its own (the shell has it),
   *  and a title like the other tabs'. */
  layout: "desktop" | "mobile";
  onClose: () => void;
  /** Phone only: show the header's back arrow. The switch bar opens Downloads
   *  as a side-trip, so it needs one to return to the home behind it; the
   *  raised and expanding bars carry Downloads as a tab, so they pass false —
   *  the bottom bar itself moves away. Desktop (a dialog) always shows it. */
  showBack?: boolean;
}

export function DownloadQueueView({
  theme,
  layout,
  onClose,
  showBack = false,
}: Props) {
  const { tr } = useI18n();
  // Snapshot the queue once on mount and re-snapshot on every
  // emission. Job objects are mutated in place by the queue, but
  // setState with a fresh array forces React to re-render.
  const [jobs, setJobs] = useState<DownloadJob[]>(() => [
    ...getQueueState().jobs,
  ]);
  useEffect(() => {
    const off = subscribeToQueue((s) => setJobs([...s.jobs]));
    return off;
  }, []);

  // Split active jobs by kind so conversions get their own section —
  // they're slower (whole-novel scope) and produce a more dramatic
  // outcome (one or more new library entries), so calling them out
  // separately matches what the user expects when starting one.
  const activeConversions = jobs.filter(
    (j) =>
      j.kind === "conversion" &&
      (j.status === "queued" || j.status === "running"),
  );
  const activeDownloads = jobs.filter(
    (j) =>
      j.kind === "chapter" && (j.status === "queued" || j.status === "running"),
  );
  // A queued-or-running add used to render nowhere on this page — it's
  // neither a conversion nor a chapter download, and `recent` only holds
  // terminal jobs — so the page claimed "All caught up" while a cover
  // fetch was in flight and Cancel was unreachable. Own section, own
  // filter, shared with the FAB ring via the same exported predicate.
  const activeAdds = activeLibraryAddJobs(jobs);
  const interrupted = jobs
    .filter((j) => j.status === "interrupted")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  // Failed jobs get their own section (above Recent) so they're retryable in
  // place — individually and in bulk — rather than sitting inert among the
  // done/cancelled rows. The queue already supports retrying an errored job;
  // this surfaces it.
  const failed = jobs
    .filter((j) => j.status === "error")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const activeCount =
    activeConversions.length + activeDownloads.length + activeAdds.length;
  const recent = jobs
    .filter((j) => j.status === "done" || j.status === "cancelled")
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const asTab = layout === "mobile";

  return (
    // On desktop the scrim, centering, and fade-pop live in
    // AnimatedFullScreen at the call site.
    <div
      role={asTab ? "region" : "dialog"}
      aria-modal={asTab ? undefined : "true"}
      aria-labelledby="download-queue-heading"
      style={
        asTab
          ? tabStyle(theme)
          : {
              width: 560,
              maxHeight: "84vh",
              height: "auto",
              background: theme.bg,
              color: theme.ink,
              border: `0.5px solid ${theme.rule}`,
              borderRadius: 14,
              boxShadow: "0 16px 40px rgba(0,0,0,0.32)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              fontFamily: FONT_STACKS.sans,
            }
      }
    >
      <Header
        theme={theme}
        asTab={asTab}
        // On desktop the view is a dialog, so it always carries a back arrow;
        // on the phone only when the chosen bar opened it as a side-trip.
        showBack={!asTab || showBack}
        activeCount={activeCount}
        interruptedCount={interrupted.length}
        failedCount={failed.length}
        onClose={onClose}
        // clearTerminals drops every terminal job — done, cancelled AND
        // failed — so offer it whenever any of those is present, not just
        // the Recent rows.
        onClearCompleted={
          recent.length > 0 || failed.length > 0 ? clearTerminals : undefined
        }
      />
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: "8px 0 16px",
          // Clear of the phone's floating bottom bar (0 outside its shell).
          paddingBottom: homeBarInset(16),
        }}
      >
        {activeCount === 0 &&
          interrupted.length === 0 &&
          failed.length === 0 &&
          recent.length === 0 && (
            <div
              style={{
                padding: "40px 24px",
                textAlign: "center",
                color: theme.muted,
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              {tr("downloads.emptyState")}
            </div>
          )}
        {interrupted.length > 0 && (
          <Section
            title={tr("downloads.sectionInterrupted")}
            tone="warn"
            theme={theme}
            action={
              interrupted.length > 1 ? (
                <Button
                  theme={theme}
                  variant="ghost"
                  size="sm"
                  onClick={() => retryAll("interrupted")}
                >
                  {tr("downloads.retryAll")}
                </Button>
              ) : null
            }
          >
            {interrupted.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
        {failed.length > 0 && (
          <Section
            title={tr("downloads.sectionFailed")}
            tone="warn"
            theme={theme}
            action={
              failed.length > 1 ? (
                <Button
                  theme={theme}
                  variant="ghost"
                  size="sm"
                  onClick={() => retryAll("error")}
                >
                  {tr("downloads.retryAll")}
                </Button>
              ) : null
            }
          >
            {failed.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
        {activeConversions.length > 0 && (
          <Section
            title={tr("downloads.sectionSavingOffline")}
            tone="accent"
            theme={theme}
          >
            {activeConversions.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
        {activeAdds.length > 0 && (
          <Section title={tr("downloads.sectionAddingToLibrary")} theme={theme}>
            {activeAdds.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
        {activeDownloads.length > 0 && (
          <Section title={tr("downloads.sectionDownloading")} theme={theme}>
            {activeDownloads.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
        {recent.length > 0 && (
          <Section title={tr("downloads.sectionRecent")} theme={theme}>
            {recent.map((j) => (
              <JobRow key={j.id} theme={theme} job={j} tr={tr} />
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

// ── header ────────────────────────────────────────────────────────────────

/** The Downloads tab's page: it fills the shell's body, nothing more. */
function tabStyle(theme: Theme): CSSProperties {
  return {
    flex: 1,
    minHeight: 0,
    background: theme.bg,
    color: theme.ink,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    fontFamily: FONT_STACKS.sans,
  };
}

interface HeaderProps {
  theme: Theme;
  asTab?: boolean;
  /** Whether to show the leading back arrow (see DownloadQueueView's prop). */
  showBack?: boolean;
  activeCount: number;
  interruptedCount: number;
  failedCount: number;
  onClose: () => void;
  /** Present when there's something to clear. Undefined hides the
   *  button rather than rendering a disabled one. */
  onClearCompleted?: () => void;
}

function Header({
  theme,
  asTab = false,
  showBack = true,
  activeCount,
  interruptedCount,
  failedCount,
  onClose,
  onClearCompleted,
}: HeaderProps) {
  const { tr, locale } = useI18n();
  const isAr = locale === "ar";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: asTab ? "16px 22px 12px" : "16px 18px 14px",
        borderBottom: `0.5px solid ${theme.rule}`,
      }}
    >
      {/* Side-page convention: the leftmost control is a back arrow.
          Tapping it returns the user to whatever was underneath — the
          overlay's scrim target on desktop, or the home they opened
          Downloads from on the switch bar. Omitted when Downloads is a tab
          (raised, expanding): the bottom bar moves away, so there is nothing
          to return "up" to. Matches NovelDetailView's header. */}
      {showBack && (
        <button
          onClick={onClose}
          aria-label={tr("common.back")}
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            border: `0.5px solid ${theme.rule}`,
            background: theme.bg,
            color: theme.ink,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="arrowL" size={16} className="rtl-flip-x" />
        </button>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2
          id="download-queue-heading"
          style={{
            ...(asTab
              ? PHONE_TAB_TITLE
              : {
                  fontFamily: FONT_SERIF_DISPLAY,
                  fontWeight: 400,
                  fontSize: 22,
                  letterSpacing: "-0.01em",
                }),
            margin: 0,
          }}
        >
          {tr("sidebar.downloads")}
        </h2>
        <div
          style={{
            marginTop: 2,
            fontSize: 11,
            color: theme.muted,
            letterSpacing: isAr ? "normal" : "0.04em",
            textTransform: isAr ? "none" : "uppercase",
            fontWeight: 500,
          }}
        >
          {(() => {
            // Build the status line from whatever needs attention, in
            // priority order: things to act on (interrupted, failed) first,
            // then in-progress, then the all-clear.
            const parts: string[] = [];
            if (interruptedCount > 0) {
              parts.push(
                tr(
                  interruptedCount === 1
                    ? "downloads.interruptedOne"
                    : "downloads.interruptedOther",
                  { n: interruptedCount },
                ),
              );
            }
            if (failedCount > 0) {
              parts.push(
                tr(
                  failedCount === 1
                    ? "downloads.failedCountOne"
                    : "downloads.failedCountOther",
                  { n: failedCount },
                ),
              );
            }
            if (activeCount > 0) {
              parts.push(
                tr(
                  activeCount === 1
                    ? "downloads.activeCountOne"
                    : "downloads.activeCountOther",
                  { n: activeCount },
                ),
              );
            }
            return parts.length > 0
              ? parts.join(" · ")
              : tr("downloads.allCaughtUp");
          })()}
        </div>
      </div>
      {onClearCompleted && (
        <Button
          theme={theme}
          variant="ghost"
          size="sm"
          onClick={onClearCompleted}
        >
          {tr("downloads.clearCompleted")}
        </Button>
      )}
    </div>
  );
}

// ── section ───────────────────────────────────────────────────────────────

function Section({
  title,
  children,
  tone,
  theme,
  action,
}: {
  title: string;
  children: React.ReactNode;
  /** "accent" — tinted band for the Conversions group. "warn" —
   *  red-tinted band for the Interrupted group (jobs the user
   *  needs to act on). Default — neutral, used for Active downloads
   *  + Recent. */
  tone?: "accent" | "warn";
  theme: Theme;
  /** Optional right-aligned action button in the section header
   *  (e.g. "Retry all" for the Interrupted section). */
  action?: React.ReactNode;
}) {
  const accent = tone === "accent";
  const warn = tone === "warn";
  return (
    <div
      style={{
        marginTop: 8,
        ...(accent
          ? {
              background: theme.chrome,
              borderTop: `0.5px solid ${theme.rule}`,
              borderBottom: `0.5px solid ${theme.rule}`,
            }
          : null),
        ...(warn
          ? {
              background: "rgba(180,90,50,0.08)",
              borderTop: "0.5px solid rgba(180,90,50,0.35)",
              borderBottom: "0.5px solid rgba(180,90,50,0.35)",
            }
          : null),
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          margin: "10px 18px 6px",
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: warn ? "#b75050" : accent ? theme.ink : theme.muted,
            opacity: accent || warn ? 0.9 : 0.6,
            display: "flex",
            alignItems: "center",
            gap: 6,
            flex: 1,
          }}
        >
          {accent && (
            <Icon
              name="bookmark"
              size={12}
              style={{ color: theme.ink, opacity: 0.85 }}
            />
          )}
          {warn && <Icon name="info" size={12} style={{ color: "#b75050" }} />}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </div>
  );
}

// ── row ───────────────────────────────────────────────────────────────────

function JobRow({
  theme,
  job,
  tr,
}: {
  theme: Theme;
  job: DownloadJob;
  tr: Tr;
}) {
  const isActive = job.status === "queued" || job.status === "running";
  const statusLine = describe(job, tr);
  const subtitle = subtitleFor(job, tr);
  return (
    <div
      style={{
        padding: "10px 18px",
        borderTop: `0.5px solid ${theme.rule}`,
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 500,
            color: theme.ink,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={job.novelTitle}
        >
          {job.novelTitle}
        </div>
        <div
          style={{
            fontSize: 12,
            color: theme.muted,
            marginTop: 2,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={subtitle}
        >
          {subtitle}
        </div>
        <div style={{ marginTop: 6 }}>
          <ProgressBar theme={theme} job={job} />
        </div>
        <div
          style={{
            fontSize: 11,
            color:
              job.status === "error"
                ? "#b75050"
                : job.status === "done"
                  ? theme.muted
                  : theme.muted,
            marginTop: 4,
          }}
        >
          {statusLine}
        </div>
      </div>
      {isActive && (
        <button
          onClick={() => cancelJob(job.id)}
          title={tr("common.cancel")}
          aria-label={tr("downloads.cancelDownload")}
          style={{
            background: "transparent",
            border: `0.5px solid ${theme.rule}`,
            borderRadius: 18,
            width: 34,
            height: 34,
            color: theme.muted,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="close" size={14} />
        </button>
      )}
      {(job.status === "interrupted" || job.status === "error") && (
        <button
          onClick={() => retryJob(job.id)}
          title={tr("common.retry")}
          aria-label={tr("common.retry")}
          style={{
            background: theme.ink,
            border: "none",
            borderRadius: 18,
            height: 34,
            padding: "0 14px",
            color: theme.bg,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            flexShrink: 0,
            fontFamily: "inherit",
            fontSize: 12.5,
            fontWeight: 500,
          }}
        >
          <Icon name="download" size={12} />
          {tr("common.retry")}
        </button>
      )}
    </div>
  );
}

function ProgressBar({ theme, job }: { theme: Theme; job: DownloadJob }) {
  // Show a bar only for running jobs; queued + terminal use the
  // status line to convey state.
  if (job.status !== "running") return null;
  const pct = Math.max(0, Math.min(1, job.progress));
  return (
    <div
      style={{
        height: 4,
        borderRadius: 2,
        background: theme.chrome,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${Math.round(pct * 100)}%`,
          height: "100%",
          background: theme.ink,
          transition: "width 180ms ease",
        }}
      />
    </div>
  );
}

/** Label for a job mid-flight, by kind. A standalone function (rather than
 *  a switch nested inside describe()'s) because a linter's fallthrough
 *  check can't see into a nested switch and prove it always returns — it
 *  can see that a whole function does. Exhaustive over job.kind: adding a
 *  fourth kind without a case here is a compile error (this returns
 *  string, so a missing branch is a "not all code paths return a value"
 *  failure), not a silent fall-through to the wrong copy. */
function runningLabel(job: DownloadJob, tr: Tr): string {
  switch (job.kind) {
    case "conversion":
      // Conversion jobs carry a free-form `phase` label that's more
      // useful than a bare percentage ("Building EPUB" / "Saving to
      // library" / "Fetching chapter 47 / 213"). That label is produced
      // deep in the conversion pipeline (store/storeConversion.ts) as a
      // stable English string with no `tr` access there — `phaseLabel`
      // maps it to a localized string here, at the point it's rendered.
      return tr("status.phaseWithPercent", {
        phase: phaseLabel(job.phase, tr),
        pct: Math.round(job.progress * 100),
      });
    case "library-add":
      // One cover fetch has no sub-steps worth a percentage.
      return tr("downloads.statusFetchingCover");
    case "chapter":
      // For chapter jobs we just show the percent.
      return tr("status.percentOnly", { pct: Math.round(job.progress * 100) });
  }
}

/** Label for a finished job, by kind. Same exhaustiveness rationale as
 *  runningLabel above. */
function doneLabel(job: DownloadJob, tr: Tr): string {
  switch (job.kind) {
    case "conversion": {
      const n = job.producedEntryIds.length;
      return tr(
        n === 1 ? "downloads.statusSavedOne" : "downloads.statusSavedOther",
        { n },
      );
    }
    case "library-add":
      return tr("downloads.statusCoverSaved");
    case "chapter":
      return tr("downloads.statusDownloaded");
  }
}

function describe(job: DownloadJob, tr: Tr): string {
  switch (job.status) {
    case "queued":
      return tr("downloads.statusWaiting");
    case "running":
      return runningLabel(job, tr);
    case "done":
      return doneLabel(job, tr);
    case "error":
      return tr("downloads.statusFailed", {
        error: job.error
          ? errorLabel(job.error, tr)
          : tr("downloads.unknownError"),
      });
    case "cancelled":
      return tr("downloads.statusCancelled");
    case "interrupted":
      // Distinguish conversion mid-flight (some volumes already
      // produced) from a freshly-interrupted chapter download.
      if (job.kind === "conversion" && job.producedEntryIds.length > 0) {
        const n = job.producedEntryIds.length;
        return tr(
          n === 1
            ? "downloads.statusInterruptedPartialOne"
            : "downloads.statusInterruptedPartialOther",
          { n },
        );
      }
      return tr("downloads.statusInterruptedResume");
  }
}

/** Second line of each row: chapter title for chapter jobs, mode
 *  description for conversion jobs, and a plain label for the cover fetch
 *  that follows adding a novel — its novel title is already the row title. */
function subtitleFor(job: DownloadJob, tr: Tr): string {
  switch (job.kind) {
    case "chapter":
      return job.chapterTitle;
    case "library-add":
      return tr("downloads.subtitleLibraryAdd");
    case "conversion":
      return tr(
        job.mode === "single"
          ? "downloads.saveOffline.singleTitle"
          : "downloads.saveOffline.perVolumeTitle",
      );
  }
}
