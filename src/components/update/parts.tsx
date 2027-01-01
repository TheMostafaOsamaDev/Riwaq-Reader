// Small pieces both update UIs draw, the phone's (UpdatePill, UpdateSheet,
// SettingsUpdateCard) and the desktop's (SidebarUpdateCard,
// DesktopUpdateLayer, DesktopSettingsUpdateCard). Kept here so neither
// platform's components import the other's.

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
} from "react";
import type { Tr } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import { isPrerelease } from "../../store/updateVersion";
import type { UpdateToast as ToastKind } from "../../store/updateStore";
import { FONT_STACKS, type Theme, TOUCH_TARGET_MIN } from "../../styles/tokens";
import { Button } from "../Button";
import { Icon, type IconProps } from "../Icon";
import { Spinner } from "../Spinner";
import { showNotice, withdrawNotice } from "../../store/notices";
import { useEscapeKey } from "../../hooks/useEscapeKey";

/** Read by screen readers, never drawn. */
/** The phone pill's geometry. The button is a TOUCH_TARGET_MIN (44px) tall
 *  hit area; the visible face inside it is shorter, centred vertically. */
export const PILL_FACE_HEIGHT = 36;
/** The button's bottom offset (plus the safe area). MobileBottomNav is 75px
 *  tall as rendered (10 + 14 padding, the 50px import button, a 1px top
 *  border), so this puts the face's bottom edge 20px above the bar. */
export const PILL_BOTTOM_PX = 91;
/** Where the visible face's bottom edge lands: the hit area's spare height
 *  is split above and below the face. */
export const PILL_FACE_BOTTOM_PX = PILL_BOTTOM_PX + (44 - PILL_FACE_HEIGHT) / 2;

export const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
  border: 0,
};

/** Bytes as MB with one decimal: 19230841 → "18.3". */
export function mb(bytes: number): string {
  return (bytes / 1_048_576).toFixed(1);
}

/** "5.1 of 12.0 MB", or just "Downloading…" before the size is known. */
export function progressText(tr: Tr, bytes: number, total: number): string {
  return total
    ? tr("update.dl.of", { a: mb(bytes), b: mb(total) })
    : tr("update.downloading");
}

/** A determinate bar, scaled rather than resized so a progress tick never
 *  relayouts what is around it. */
export function ProgressBar({
  theme,
  bytes,
  total,
  label,
  dir,
  height = 4,
  track = theme.rule,
}: {
  theme: Theme;
  bytes: number;
  total: number;
  label: string;
  dir: "ltr" | "rtl";
  height?: number;
  track?: string;
}) {
  const pct = total ? Math.min(100, (bytes / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(pct)}
      style={{
        height,
        borderRadius: height / 2,
        background: track,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          height: "100%",
          width: "100%",
          borderRadius: height / 2,
          background: theme.ink,
          transform: `scaleX(${pct / 100})`,
          transformOrigin: dir === "rtl" ? "right" : "left",
          transition: "transform 300ms ease-out",
        }}
      />
    </div>
  );
}

/** The rounded square an update card or dialog leads with. `ring` draws it
 *  as an outline in that colour (the failed state) instead of a tint. */
export function IconBadge({
  theme,
  icon,
  size,
  radius,
  iconSize,
  stroke = 2.2,
  color = theme.ink,
  ring,
}: {
  theme: Theme;
  icon: IconProps["name"];
  size: number;
  radius: number;
  iconSize: number;
  stroke?: number;
  color?: string;
  ring?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        flex: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: ring ? "transparent" : theme.hover,
        border: ring ? `1px solid ${ring}` : "none",
        color,
      }}
    >
      <Icon name={icon} size={iconSize} stroke={stroke} />
    </span>
  );
}

/** "Beta" beside a version's name; nothing for a release. */
export function BetaTag({ version, theme }: { version: string; theme: Theme }) {
  const { tr } = useI18n();
  if (!isPrerelease(version)) return null;
  return (
    <span
      data-beta-tag
      style={{
        display: "inline-flex",
        alignItems: "center",
        flex: "none",
        height: 18,
        padding: "0 7px",
        borderRadius: 6,
        border: `1px solid ${theme.ruleStrong}`,
        background: theme.hover,
        color: theme.ink,
        fontFamily: FONT_STACKS.sans,
        fontSize: 10.5,
        fontWeight: 600,
        lineHeight: 1,
        whiteSpace: "nowrap",
        verticalAlign: "middle",
      }}
    >
      {tr("update.beta")}
    </span>
  );
}

/** The release notes are on their way. */
export function NotesLoading({ theme }: { theme: Theme }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        padding: "28px 0",
        color: theme.muted,
      }}
    >
      <Spinner size={22} />
    </div>
  );
}

/** While `open`: focus `focusRef` (a button, or the first button inside
 *  it) and close on Escape. */
export function useDialogKeys(
  open: boolean,
  onClose: () => void,
  focusRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    const el = focusRef.current;
    (el instanceof HTMLButtonElement
      ? el
      : el?.querySelector<HTMLButtonElement>("button")
    )?.focus();
  }, [open, focusRef]);
  useEscapeKey(open, onClose);
}

const UPDATE_NOTICE = "update";

/** The "Later" and "Skip" confirmations, the same on both platforms; only
 *  where "Show" leads differs. Pass module-level (stable) callbacks. */
export function useUpdateNotice({
  kind,
  seq,
  version,
  onShow,
  onUndo,
  onDismiss,
}: {
  kind: ToastKind;
  /** The store's toastSeq: a new value is a new message, even of the same
   *  kind, and restarts its timer. */
  seq: number;
  version: string;
  onShow: () => void;
  onUndo: () => void;
  onDismiss: () => void;
}): void {
  const { tr } = useI18n();
  useEffect(() => {
    if (kind === null) {
      withdrawNotice(UPDATE_NOTICE);
      return;
    }
    showNotice({
      key: UPDATE_NOTICE,
      ...(kind === "later"
        ? {
            tone: "info",
            title: tr("update.toast.later"),
            actions: [{ label: tr("update.toast.show"), onClick: onShow }],
          }
        : {
            tone: "removed",
            title: tr("update.toast.skipped", { v: version }),
            actions: [{ label: tr("update.toast.undo"), onClick: onUndo }],
          }),
      onClose: onDismiss,
    });
  }, [kind, seq, version, tr, onShow, onUndo, onDismiss]);
}

/** Settings → About's update card, on both platforms: the icon, a title,
 *  the date (and size) line, an optional note, the release's one-line
 *  summary, then What's new beside the state's primary action. `children`
 *  goes below that row (desktop's separate Restart now). */
export function SettingsCard({
  theme,
  label,
  title,
  version,
  icon,
  danger = false,
  meta,
  note,
  summary,
  onSeeNew,
  primary,
  children,
}: {
  theme: Theme;
  label: string;
  title: string;
  /** The version on offer, for the Beta tag. */
  version: string;
  icon: IconProps["name"];
  danger?: boolean;
  meta?: string;
  note?: string;
  summary?: string;
  onSeeNew: () => void;
  primary: { label: string; onClick: () => void; busy?: boolean } | null;
  children?: ReactNode;
}) {
  const { tr } = useI18n();
  const accent = danger ? theme.danger : theme.ink;
  return (
    <section
      data-settings-update
      aria-label={label}
      style={{
        marginTop: 10,
        padding: 14,
        borderRadius: 12,
        background: theme.raised,
        border: `0.5px solid ${danger ? theme.danger : theme.rule}`,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <IconBadge
          theme={theme}
          icon={icon}
          size={32}
          radius={10}
          iconSize={16}
          color={accent}
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: accent }}>
            {title} <BetaTag version={version} theme={theme} />
          </div>
          {meta && (
            <div
              style={{
                fontSize: 11.5,
                color: theme.muted,
                marginTop: 2,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {meta}
            </div>
          )}
          {note && (
            <div
              style={{
                fontSize: 12.5,
                lineHeight: 1.45,
                color: theme.muted,
                marginTop: 6,
              }}
            >
              {note}
            </div>
          )}
          {summary && (
            <div
              style={{
                fontSize: 12.5,
                lineHeight: 1.45,
                color: theme.ink,
                marginTop: 6,
              }}
            >
              {summary}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <Button
          theme={theme}
          variant="outline"
          size="sm"
          fullWidth
          style={{ minHeight: TOUCH_TARGET_MIN }}
          onClick={onSeeNew}
        >
          {tr("settings.updates.seeNew")}
        </Button>
        {primary && (
          <Button
            theme={theme}
            variant="primary"
            size="sm"
            fullWidth
            loading={primary.busy}
            disabled={primary.busy}
            style={{ minHeight: TOUCH_TARGET_MIN }}
            onClick={primary.onClick}
          >
            {primary.label}
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}
