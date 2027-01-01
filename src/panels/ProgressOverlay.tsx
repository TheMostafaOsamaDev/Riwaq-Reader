import { FONT_SERIF_DISPLAY, FONT_STACKS, type Theme } from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";

interface Props {
  theme: Theme;
  currentChapter: number;
  chapterCount: number;
  chapterTitle: string;
  /** Inside a panel that already has the title and the surface: only the
   *  figures, no card of their own. */
  bare?: boolean;
}

export function ProgressOverlay({
  theme,
  currentChapter,
  chapterCount,
  chapterTitle,
  bare = false,
}: Props) {
  const { tr, locale } = useI18n();
  const isAr = locale === "ar";
  const pct =
    chapterCount > 0
      ? Math.round(((currentChapter + 1) / chapterCount) * 100)
      : 0;
  const chaptersLeft = Math.max(0, chapterCount - currentChapter - 1);

  // Evenly-spaced chapter ticks — skip the tick at the current position so
  // the scrubber reads cleanly on top of it.
  const ticks =
    chapterCount > 1
      ? Array.from(
          { length: chapterCount - 1 },
          (_, i) => (i + 1) / chapterCount,
        )
      : [];

  return (
    <div
      style={{
        color: theme.ink,
        padding: 22,
        ...(bare
          ? null
          : {
              background: theme.raised,
              borderRadius: 14,
              minWidth: 340,
              boxShadow: `0 20px 60px ${theme.shadow}`,
              border: `0.5px solid ${theme.rule}`,
            }),
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {!bare && (
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: isAr ? "normal" : "0.08em",
            textTransform: isAr ? "none" : "uppercase",
            color: theme.muted,
            marginBottom: 14,
          }}
        >
          {tr("reader.readingProgress")}
        </div>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 8,
          marginBottom: 4,
        }}
      >
        <span
          style={{
            fontFamily: FONT_SERIF_DISPLAY,
            fontSize: 42,
            fontWeight: 400,
            color: theme.ink,
            letterSpacing: "-0.02em",
            lineHeight: 1,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {pct}
        </span>
        <span style={{ fontSize: 18, color: theme.muted, fontWeight: 400 }}>
          %
        </span>
        <span
          style={{
            fontSize: 11,
            color: theme.muted,
            marginInlineStart: "auto",
          }}
        >
          {tr("progress.ofBook")}
        </span>
      </div>

      <div
        style={{
          fontSize: 12,
          color: theme.muted,
          marginBottom: 16,
          lineHeight: 1.4,
        }}
      >
        <span
          style={{
            fontFamily: FONT_SERIF_DISPLAY,
            color: theme.ink,
          }}
        >
          {chapterTitle}
        </span>
        {" · "}
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {tr("progress.chapterOfTotal", {
            n: currentChapter + 1,
            total: chapterCount,
          })}
        </span>
        {chaptersLeft > 0 && (
          <>
            {" · "}
            <span style={{ fontVariantNumeric: "tabular-nums" }}>
              {tr("progress.chaptersLeft", { n: chaptersLeft })}
            </span>
          </>
        )}
      </div>

      <div
        style={{
          position: "relative",
          height: 6,
          background: theme.rule,
          borderRadius: 3,
          marginBottom: 6,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            width: `${pct}%`,
            background: theme.ink,
            borderRadius: 3,
          }}
        />
        {ticks.map((p, i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              insetInlineStart: `${p * 100}%`,
              top: -3,
              width: 1.5,
              height: 12,
              background: theme.muted,
              opacity: 0.5,
            }}
          />
        ))}
      </div>
    </div>
  );
}
