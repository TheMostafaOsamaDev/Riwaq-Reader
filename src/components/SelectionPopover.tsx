import { useEffect, useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { useI18n } from "../i18n/useI18n";
import { useBackLayer } from "../store/useBackLayer";
import { type HighlightColor, onCard, type Theme } from "../styles/tokens";
import { HighlightColorRail } from "./HighlightColorRail";
import {
  NoteForm,
  type PanelAnchor,
  PanelButton,
  PassageSurface,
  PassageTools,
} from "./PassagePanel";

interface Props {
  theme: Theme;
  phone: boolean;
  anchor: PanelAnchor;
  onPick: (color: HighlightColor) => void;
  onAddNote: (color: HighlightColor, note: string) => void;
  /** The reader owns this because it holds the text; the panel only reports
   *  the tap and confirms it. */
  onCopy: () => void;
  /** Open the quote editor. */
  onQuote: () => void;
  onDismiss: () => void;
}

const DEFAULT_COLOR: HighlightColor = "yellow";

/** How long the Copy button stays confirmed. Long enough to read, short enough
 *  that it is usable again straight away. */
const COPIED_MS = 1400;

/** What selected text shows. */
export function SelectionPopover({
  theme: base,
  phone,
  anchor,
  onPick,
  onAddNote,
  onCopy,
  onQuote,
  onDismiss,
}: Props) {
  const { tr } = useI18n();
  const theme = onCard(base);
  const [editing, setEditing] = useState(false);
  const [color, setColor] = useState<HighlightColor>(DEFAULT_COLOR);
  // Kept when the editor is left with Back, so a stray press loses nothing.
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(t);
  }, [copied]);
  const back = () => setEditing(false);
  useBackLayer(editing, back);
  useEscapeKey(editing, back);

  return (
    <PassageSurface
      phone={phone}
      theme={theme}
      anchor={anchor}
      editing={editing}
      label={tr(editing ? "selection.noteAriaLabel" : "selection.ariaLabel")}
      onDismiss={onDismiss}
    >
      {editing ? (
        <NoteForm
          theme={theme}
          title={tr("highlights.addNote")}
          note={note}
          saved=""
          color={color}
          onColor={setColor}
          onNote={setNote}
          onCancel={() => {
            setNote("");
            setEditing(false);
          }}
          onSave={() => onAddNote(color, note)}
        />
      ) : (
        <PassageTools
          phone={phone}
          theme={theme}
          color={color}
          colours={
            // No ring on one: a tap paints the passage at once.
            <HighlightColorRail theme={theme} onPick={onPick} arrows={!phone} />
          }
        >
          <PanelButton
            kind="main"
            icon="image"
            label={tr("quote.make")}
            onClick={onQuote}
          />
          <PanelButton
            icon="pencil"
            label={tr("highlights.addNote")}
            onClick={() => setEditing(true)}
          />
          <PanelButton
            icon={copied ? "check" : "copy"}
            label={tr(copied ? "selection.copied" : "selection.copy")}
            other={tr(copied ? "selection.copy" : "selection.copied")}
            onClick={() => {
              onCopy();
              setCopied(true);
            }}
          />
        </PassageTools>
      )}
    </PassageSurface>
  );
}
