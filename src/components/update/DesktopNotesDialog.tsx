import { useEffect, useRef, useState } from "react";
import { useArmed } from "../../hooks/useArmed";
import { useI18n } from "../../i18n/useI18n";
import { fetchNotes, type Invoke, lazyInvoke } from "../../store/fetchNotes";
import type { ReleaseNotes } from "../../store/releaseNotes";
import {
  FONT_SERIF_DISPLAY,
  type Theme,
  TOUCH_TARGET_MIN,
} from "../../styles/tokens";
import { AnimatedDialog } from "../AnimatedDialog";
import { Button } from "../Button";
import { NotesView } from "./NotesView";
import { isPrerelease } from "../../store/updateVersion";
import { BetaTag, NotesLoading, useDialogKeys } from "./parts";
import { dialogCard } from "../../styles/surfaces";

type Notes = { notes: ReleaseNotes | null; highlightImage?: string };

/** The next version's notes, opened from the update banner or the desktop
 *  sidebar card. The primary button is the caller's own action, passed in,
 *  so install/download logic lives in exactly one place.
 *
 *  With `onLater` the footer is the desktop flow's: Skip this version,
 *  Later, and the action. Without it, Close and the action, as before. */
export function DesktopNotesDialog({
  open,
  version,
  theme,
  actionLabel,
  actionBusy,
  actionDisabled = false,
  actionArmKey,
  onAction,
  onClose,
  onLater,
  onSkip,
  body,
  preloaded,
  invokeImpl = lazyInvoke,
}: {
  open: boolean;
  version: string;
  theme: Theme;
  actionLabel: string;
  actionBusy: boolean;
  /** Shown but not pressable (with no spinner): the state it names is
   *  under way somewhere else, e.g. "Downloading…". */
  actionDisabled?: boolean;
  /** Set for an action that must not take a stray click (Restart now): the
   *  action ignores clicks for ARM_MS after the dialog opens or this key
   *  changes. Omitted, the action is live at once. */
  actionArmKey?: string;
  onAction: () => void;
  onClose: () => void;
  onLater?: () => void;
  onSkip?: () => void;
  /** A sentence above the notes (the manual channel's "can't update
   *  itself"). */
  body?: string;
  /** Notes someone already fetched: undefined fetches them here, null is
   *  still loading. */
  preloaded?: Notes | null;
  invokeImpl?: Invoke;
}) {
  const { tr } = useI18n();
  const [state, setState] = useState<{
    notes: ReleaseNotes | null;
    image?: string;
  } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const armedNow = useArmed(open ? actionArmKey : null);
  const armed = actionArmKey === undefined || armedNow;

  useEffect(() => {
    if (!open || preloaded !== undefined) return;
    let live = true;
    setState(null);
    void fetchNotes(invokeImpl, version).then((r) => {
      if (live) setState({ notes: r.notes, image: r.highlightImage });
    });
    return () => {
      live = false;
    };
  }, [open, version, invokeImpl, preloaded]);
  const shown =
    preloaded === undefined
      ? state
      : preloaded && {
          notes: preloaded.notes,
          image: preloaded.highlightImage,
        };

  useDialogKeys(open, onClose, closeRef);

  return (
    <AnimatedDialog open={open} onScrimClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="desktop-notes-title"
        style={dialogCard(theme, 520)}
      >
        <div style={{ padding: "20px 22px 12px", flex: "none" }}>
          <div
            id="desktop-notes-title"
            style={{
              fontFamily: FONT_SERIF_DISPLAY,
              fontSize: 20,
              color: theme.ink,
            }}
          >
            {tr("whatsNew.title", { v: version })}{" "}
            <BetaTag version={version} theme={theme} />
          </div>
        </div>
        <div
          style={{
            padding: "0 22px 8px",
            overflowY: "auto",
            minHeight: 80,
            flex: "1 1 auto",
          }}
        >
          {isPrerelease(version) && (
            <p
              style={{
                margin: "0 0 12px",
                fontSize: 13,
                lineHeight: 1.5,
                color: theme.ink,
              }}
            >
              {tr("update.beta.body")}
            </p>
          )}
          {body && (
            <p
              style={{
                margin: "0 0 12px",
                fontSize: 13,
                lineHeight: 1.5,
                color: theme.ink,
              }}
            >
              {body}
            </p>
          )}
          {shown === null ? (
            <NotesLoading theme={theme} />
          ) : (
            <NotesView
              notes={shown.notes}
              theme={theme}
              fallbackVersion={version}
              imageUrl={(n) =>
                n === shown.notes?.highlight?.image ? shown.image : undefined
              }
            />
          )}
        </div>
        <div
          style={{
            padding: "12px 22px 16px",
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            flex: "none",
          }}
        >
          {onSkip && (
            <Button
              theme={theme}
              variant="ghost"
              size="sm"
              style={{ minHeight: TOUCH_TARGET_MIN, marginInlineEnd: "auto" }}
              onClick={onSkip}
            >
              {tr("update.sheet.skip")}
            </Button>
          )}
          <Button
            ref={closeRef}
            theme={theme}
            variant="outline"
            size="sm"
            style={onLater ? { minHeight: TOUCH_TARGET_MIN } : undefined}
            onClick={onLater ?? onClose}
          >
            {onLater ? tr("update.action.later") : tr("common.close")}
          </Button>
          <Button
            // A new element when the action changes, never the old one
            // re-labelled.
            key={actionArmKey ?? "action"}
            theme={theme}
            variant="primary"
            size="sm"
            style={{
              ...(onLater || actionArmKey
                ? { minHeight: TOUCH_TARGET_MIN }
                : {}),
              ...(armed ? {} : { opacity: 0.6 }),
            }}
            loading={actionBusy}
            disabled={actionBusy || actionDisabled}
            aria-disabled={!armed || undefined}
            onClick={() => {
              if (armed) onAction();
            }}
          >
            {actionLabel}
          </Button>
        </div>
      </div>
    </AnimatedDialog>
  );
}
