// One file on its way into the library: its cover, what is happening to it,
// and what can be done about it.

import { memo, type ReactNode, useLayoutEffect, useRef } from "react";
import {
  closeImportSheet,
  type ImportRow,
  retryRow,
  stopRow,
} from "../../store/importSheet";
import { paletteForId } from "../../store/palette";
import { requestEditBook } from "../../store/uiIntents";
import { useI18n } from "../../i18n/useI18n";
import { EASE, isReducedMotion } from "../../styles/motion";
import { type Theme, TOUCH_TARGET_MIN } from "../../styles/tokens";
import { BOOK_COVER_DIMS, BookCover } from "../BookCover";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { EdgeText } from "./parts";

interface Props {
  theme: Theme;
  row: ImportRow;
  /** Why it failed, worded for a reader. */
  error?: string;
  onOpenBook: (bookId: string) => void;
}

export const ImportRowView = memo(function ImportRowView({
  theme,
  row,
  error,
  onOpenBook,
}: Props) {
  const { tr } = useI18n();
  const { id, status, entry } = row;
  const title = row.title || tr("common.untitled");
  const failed = status === "failed";

  return (
    <li
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: 84,
        boxSizing: "border-box",
        padding: "9px 0",
        borderTop: `0.5px solid ${theme.rule}`,
        contentVisibility: "auto",
        containIntrinsicSize: "auto 84px",
      }}
    >
      <RowCover theme={theme} row={row} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <EdgeText style={{ fontSize: 14.5, fontWeight: 500 }}>{title}</EdgeText>
        <div
          style={{
            marginTop: 3,
            fontSize: 12.5,
            // Room for an alef's hamza and damma ("أُضيف") under the title.
            lineHeight: 1.6,
            color: failed ? theme.danger : theme.muted,
          }}
        >
          {failed ? error : tr(`importSheet.status.${status}`)}
        </div>
      </div>
      {entry ? (
        <>
          {/* Added without asking, so this is where its title is put right. */}
          {status === "added" &&
            (entry.kind === "pdf" || entry.kind === "docx") && (
              <IconAction
                theme={theme}
                label={tr("bgImport.edit")}
                onClick={() => requestEditBook(entry.id)}
              >
                <Icon name="pencil" size={17} />
              </IconAction>
            )}
          <Button
            theme={theme}
            variant="outline"
            size="sm"
            shape="pill"
            onClick={() => {
              closeImportSheet();
              onOpenBook(entry.id);
            }}
          >
            {tr("bgImport.open")}
          </Button>
        </>
      ) : status === "stopped" || (failed && row.retryable) ? (
        <Button
          theme={theme}
          variant="outline"
          size="sm"
          shape="pill"
          onClick={() => retryRow(id)}
        >
          {tr("common.retry")}
        </Button>
      ) : failed ? null : (
        <IconAction
          theme={theme}
          label={tr("importSheet.stop", { title })}
          onClick={() => stopRow(id)}
        >
          <Icon name="close" size={17} />
        </IconAction>
      )}
    </li>
  );
});

function IconAction({
  theme,
  label,
  onClick,
  children,
}: {
  theme: Theme;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{
        width: TOUCH_TARGET_MIN,
        height: TOUCH_TARGET_MIN,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        border: "none",
        borderRadius: "50%",
        background: "transparent",
        color: theme.ink,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

const COVER_W = 44;
const COVER_H = (COVER_W * BOOK_COVER_DIMS.sm.h) / BOOK_COVER_DIMS.sm.w;

/** A blank book with a ring that fills, then the cover, which pops in. The
 *  real cover is not known until the file has been read. */
function RowCover({ theme, row }: { theme: Theme; row: ImportRow }) {
  const { status, entry } = row;
  const busy = status === "copying" || status === "reading";
  return (
    <div style={{ width: COVER_W, flexShrink: 0 }}>
      {entry ? (
        <Pop key="cover">
          <BookCover
            title={row.title}
            author={entry.author}
            palette={paletteForId(entry.id)}
            size="sm"
            src={row.cover}
          />
        </Pop>
      ) : (
        <div
          role={busy ? "progressbar" : undefined}
          aria-valuemin={busy ? 0 : undefined}
          aria-valuemax={busy ? 100 : undefined}
          aria-valuenow={busy ? Math.round(row.progress * 100) : undefined}
          style={{
            height: COVER_H,
            display: "grid",
            placeItems: "center",
            borderRadius: 4,
            background: theme.chrome,
            border: `0.5px solid ${theme.ruleStrong}`,
            boxSizing: "border-box",
            color: status === "failed" ? theme.danger : theme.ink,
          }}
        >
          {busy ? (
            // A sliver even at 0, so the ring reads as started.
            <Spinner
              size={26}
              strokeWidth={3}
              value={Math.max(0.03, row.progress)}
            />
          ) : status === "failed" ? (
            <Icon name="bang" size={20} />
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Plays once as it mounts. No fill: were the webview to drop the animation,
 *  what is left is the cover. */
function Pop({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (typeof el?.animate !== "function" || isReducedMotion()) return;
    const pop = el.animate(
      [
        { opacity: 0, transform: "scale(0.8)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing: EASE.settle },
    );
    return () => pop.cancel();
  }, []);
  // The shelf's cover, shrunk whole: laid out at this width, a drawn cover's
  // title would not fit it. Physical `left`, to match the scale's origin.
  return (
    <div ref={ref} style={{ position: "relative", height: COVER_H }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: BOOK_COVER_DIMS.sm.w,
          transform: `scale(${COVER_W / BOOK_COVER_DIMS.sm.w})`,
          transformOrigin: "left top",
        }}
      >
        {children}
      </div>
    </div>
  );
}
