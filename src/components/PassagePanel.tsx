// What the panels for a passage are made of: the one for text just selected
// (SelectionPopover) and the one for a highlight (HighlightActionPopover).
// Beside the passage, a floating bar on a phone and a one-line toolbar on
// desktop: the note, the colours, and what can be done with it.

import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { useTrackedAnchor } from "../hooks/useTrackedAnchor";
import { useI18n } from "../i18n/useI18n";
import type { AnchorBox } from "../lib/popoverPlacement";
import { isRtl } from "../quote/text";
import { useBackLayer } from "../store/useBackLayer";
import {
  FONT_STACKS,
  HIGHLIGHT_COLORS,
  type HighlightColor,
  inkAlpha,
  type Theme,
  themeScope,
  Z,
} from "../styles/tokens";
import { EDGE_ALPHA, HighlightColorRail } from "./HighlightColorRail";
import { Icon, type IconProps } from "./Icon";
import "./passagePanel.css";

export interface PanelAnchor {
  /** Re-measures the passage, every scroll frame. */
  getAnchor: () => AnchorBox | null;
  /** The reader's chrome heights, so the panel stays inside ITS reading
   *  region. See useTrackedAnchor. */
  insets: { top: number; bottom: number };
  /** Distance kept from the passage when the default is too tight: the
   *  phone's selection handles hang past the selected lines. */
  gap?: number;
  /** Stand aside for now: a selection edge is being dragged, or the page is
   *  moving. */
  held?: boolean;
}

interface SurfaceProps {
  theme: Theme;
  anchor: PanelAnchor;
  label: string;
  /** A note is being written. */
  editing: boolean;
  onDismiss: () => void;
  children: ReactNode;
}

function panelVars(theme: Theme): CSSProperties {
  const vars: Record<`--pp-${string}`, string> = {
    "--pp-bg": theme.bg,
    "--pp-ink": theme.ink,
    "--pp-rule": theme.rule,
    "--pp-edge": theme.control,
    "--pp-control": theme.chrome,
    "--pp-accent": theme.accent,
    "--pp-on-accent": theme.onAccent,
  };
  return { ...themeScope(theme), ...vars, fontFamily: FONT_STACKS.sans };
}

/** Keep the selection while the panel is used: a mousedown would collapse it.
 *  Not in a text field, which needs it to take the focus. */
const keepSelection = (e: MouseEvent) => {
  if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
};

/** The room a phone's colours take when they are opened. */
const COLOURS_H = 56;

/** Beside the passage, following it as the page scrolls. */
export function PassageSurface({
  phone,
  ...p
}: SurfaceProps & { phone: boolean }) {
  const track = useTrackedAnchor({
    ...p.anchor,
    placement: phone ? "below" : "auto",
    spare: phone ? COLOURS_H : 0,
  });
  useBackLayer(true, p.onDismiss);
  useEscapeKey(true, p.onDismiss);
  return (
    <div
      role={p.editing ? "dialog" : "toolbar"}
      aria-label={p.label}
      data-popover="highlight"
      data-side={track.side}
      ref={track.ref}
      className={phone ? "pp-bar" : "pp-card"}
      onMouseDown={keepSelection}
      style={{
        ...panelVars(p.theme),
        ...track.style,
        // The keyboard has the other end of the screen; and words being typed
        // stay, wherever the passage has gone.
        ...(phone &&
          p.editing && {
            top: "calc(12px + env(safe-area-inset-top, 0px))",
            opacity: 1,
            pointerEvents: "auto",
            transition: undefined,
          }),
        zIndex: Z.modal,
      }}
    >
      {p.children}
    </div>
  );
}

/** The colours and the buttons. `question` takes the buttons' place, and no
 *  more or less room than they had: nothing moves under the pointer. */
export function PassageTools({
  phone,
  theme,
  color,
  colours,
  question,
  children,
}: {
  phone: boolean;
  theme: Theme;
  /** Shown on the phone's button for the colours. */
  color: HighlightColor;
  colours: ReactNode;
  question?: ReactNode;
  children: ReactNode;
}) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="pp-tools">
      {!phone && colours}
      <div className="pp-actions">
        <div
          className="pp-row"
          style={{ visibility: question ? "hidden" : undefined }}
        >
          {phone && (
            <button
              type="button"
              className="pp-button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <i
                className="pp-dot"
                style={{
                  background: HIGHLIGHT_COLORS[color].dot,
                  boxShadow: `inset 0 0 0 1.5px ${inkAlpha(theme, EDGE_ALPHA)}`,
                }}
              />
              <span>{tr("selection.color")}</span>
            </button>
          )}
          {children}
        </div>
        {question && <div className="pp-row">{question}</div>}
      </div>
      {phone && open && !question && colours}
    </div>
  );
}

export function PanelButton({
  icon,
  label,
  other,
  say,
  kind,
  disabled,
  onClick,
}: {
  icon?: IconProps["name"];
  label: string;
  /** What it says at other times. It keeps the room for both. */
  other?: string;
  /** The full sentence for a screen reader, where the label is a short one. */
  say?: string;
  kind?: "main" | "danger" | "sure";
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="pp-button"
      data-kind={kind}
      aria-label={say}
      disabled={disabled}
      onClick={onClick}
    >
      {icon && <Icon name={icon} size={20} />}
      <span data-other={other}>{label}</span>
    </button>
  );
}

// ── the note ──────────────────────────────────────────────────────────────

let unsaved = 0;
/** Words are typed and not saved. The readers then leave the panel open when
 *  the page is tapped. */
export const noteUnsaved = (): boolean => unsaved > 0;

export function NoteForm({
  theme,
  title,
  note,
  saved,
  color,
  onColor,
  onNote,
  onCancel,
  onSave,
}: {
  theme: Theme;
  title: string;
  note: string;
  /** What is kept already. Emptying it removes the note. */
  saved: string;
  /** Left out where the colour is chosen elsewhere. */
  color?: HighlightColor;
  onColor?: (c: HighlightColor) => void;
  onNote: (v: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { tr } = useI18n();
  const dirty = note.trim() !== saved.trim();
  useEffect(() => {
    if (!dirty) return;
    unsaved += 1;
    return () => {
      unsaved -= 1;
    };
  }, [dirty]);
  const able = Boolean(note.trim() || saved.trim());
  return (
    <div className="pp-form">
      <h2>{title}</h2>
      {onColor && (
        <HighlightColorRail theme={theme} selected={color} onPick={onColor} />
      )}
      <textarea
        // Opened by a tap on "Add note": the caret belongs in it.
        autoFocus
        onFocus={(e) => {
          // At the end of what is there, ready to go on.
          const end = e.target.value.length;
          e.target.setSelectionRange(end, end);
        }}
        rows={3}
        dir={note ? (isRtl(note) ? "rtl" : "ltr") : undefined}
        value={note}
        aria-label={title}
        placeholder={tr("highlights.whyMatterPlaceholder")}
        onChange={(e) => onNote(e.target.value)}
        onKeyDown={(e) => {
          if (able && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSave();
          }
        }}
      />
      <div className="pp-row">
        <PanelButton label={tr("common.cancel")} onClick={onCancel} />
        <PanelButton
          kind="main"
          label={tr("common.save")}
          disabled={!able}
          onClick={onSave}
        />
      </div>
    </div>
  );
}
