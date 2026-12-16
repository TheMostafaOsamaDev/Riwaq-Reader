import type { Theme } from "../../styles/tokens";
import { useI18n } from "../../i18n/useI18n";
import { ThemedSkeleton } from "../Skeleton";

export interface VolumeChaptersSkeletonProps {
  theme: Theme;
  rows: number;
}

/** Placeholder rows shown inside an expanded but still-loading lazy
 *  volume. Mirrors the row layout the real chapter list uses (number
 *  on the left, title bar in the middle) so the swap-in feels smooth.
 *
 *  Two deliberate choices make this read as "loading" rather than as a
 *  blank/broken pane:
 *   - It uses `ThemedSkeleton`, which carries the app-wide shimmer
 *     (`.riwaq-skeleton` in global.css). The old static grey bars sat
 *     motionless and were easy to mistake for a layout glitch.
 *   - The row count is clamped and the whole block is capped to the same
 *     ~360px the real (virtualized) chapter list scrolls within, so the
 *     placeholder never grows taller than the content it stands in for. */
export function VolumeChaptersSkeleton({
  theme,
  rows,
}: VolumeChaptersSkeletonProps) {
  const n = Math.min(Math.max(3, rows), 9);
  return (
    <ul
      style={{
        listStyle: "none",
        margin: 0,
        padding: "4px 0 8px",
        borderTop: `0.5px solid ${theme.rule}`,
        maxHeight: 360,
        overflow: "hidden",
      }}
    >
      {Array.from({ length: n }).map((_, i) => (
        <li
          key={i}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px 10px 32px",
          }}
        >
          <ThemedSkeleton theme={theme} width={22} height={9} radius={4} />
          {/* Deterministic width variation (index-based, not Math.random)
              so the bars look like real titles without jittering on every
              re-render — this component re-renders on each download tick. */}
          <ThemedSkeleton
            theme={theme}
            width={`${58 + ((i * 17) % 34)}%`}
            height={11}
            radius={4}
          />
        </li>
      ))}
    </ul>
  );
}

export interface VolumeErrorPanelProps {
  theme: Theme;
  message: string;
  onRetry: () => void;
}

export function VolumeErrorPanel({
  theme,
  message,
  onRetry,
}: VolumeErrorPanelProps) {
  const { tr } = useI18n();
  return (
    <div
      style={{
        padding: "14px 18px",
        borderTop: `0.5px solid ${theme.rule}`,
        background: "rgba(180,60,60,0.08)",
        color: theme.ink,
        fontSize: 12.5,
        lineHeight: 1.55,
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <span style={{ flex: 1 }}>
        {tr("novel.chaptersLoadError", { error: message })}
      </span>
      <button
        onClick={onRetry}
        style={{
          padding: "4px 10px",
          borderRadius: 6,
          border: `0.5px solid ${theme.rule}`,
          background: theme.bg,
          color: theme.ink,
          fontFamily: "inherit",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        {tr("common.retry")}
      </button>
    </div>
  );
}

// ── per-chapter download button ────────────────────────────────────────────
//
// Lives inside each chapter row in the volumes accordion. Its job is
// to show the chapter's download status (idle / queued / downloading /
// done / failed) and to enqueue/cancel a download when the user
// clicks. Filled in by task 10 once the queue module exists.
