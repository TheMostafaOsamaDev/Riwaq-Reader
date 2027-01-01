import { useEffect, useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { useI18n } from "../i18n/useI18n";
import { isRtl } from "../quote/text";
import type { Highlight } from "../store/library";
import { useBackLayer } from "../store/useBackLayer";
import {
  type HighlightColor,
  hlMark,
  onCard,
  type Theme,
  type ThemeKey,
} from "../styles/tokens";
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
  themeKey: ThemeKey;
  phone: boolean;
  highlight: Highlight;
  /** Its note, which may be kept on another part of it (see noteHolder). */
  note: string;
  anchor: PanelAnchor;
  onDelete: () => void;
  /** Saved at once, as is the colour; the panel stays open. An empty one
   *  removes the note. */
  onUpdateNote: (note: string) => void;
  onUpdateColor: (color: HighlightColor) => void;
  /** Open the quote editor. */
  onQuote: () => void;
  onDismiss: () => void;
}

/** Words typed and not saved, by highlight: Back can close the panel in the
 *  middle of a sentence. They are there again when
 *  the highlight is next opened. */
const drafts = new Map<string, string>();

/** What a highlight shows when it is tapped. Another one starts afresh. */
export const HighlightActionPopover = (p: Props) => (
  <Panel key={p.highlight.id} {...p} />
);

function Panel({
  theme: base,
  themeKey,
  phone,
  highlight,
  note,
  anchor,
  onDelete,
  onUpdateNote,
  onUpdateColor,
  onQuote,
  onDismiss,
}: Props) {
  const { tr } = useI18n();
  const theme = onCard(base);
  const { id } = highlight;
  // Shown as picked and as written, before the library has stored it.
  const [color, setColor] = useState(highlight.color);
  const [saved, setSaved] = useState(note.trim());
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  // Deleting one with a note throws the writing away, and nothing brings it
  // back. A bare highlight is one tap to make again, so that isn't asked.
  const [confirming, setConfirming] = useState(false);

  const write = (text: string) => {
    setDraft(text);
    if (text.trim() === saved) drafts.delete(id);
    else drafts.set(id, text);
  };
  const edit = () => {
    setDraft(drafts.get(id) ?? saved);
    setEditing(true);
  };
  // After the panel itself is up, so that Back leaves the editor first.
  useEffect(() => {
    if (drafts.has(id)) edit();
  }, []);

  /** One step back: out of the editor or the question, not of the panel. */
  const inside = editing || confirming;
  const back = () => {
    setEditing(false);
    setConfirming(false);
  };
  useBackLayer(inside, back);
  useEscapeKey(inside, back);

  const title = tr(saved ? "highlights.editNote" : "highlights.addNote");
  return (
    <PassageSurface
      phone={phone}
      theme={theme}
      anchor={anchor}
      editing={editing}
      label={editing ? title : tr("highlights.actions")}
      onDismiss={onDismiss}
    >
      {editing ? (
        <NoteForm
          theme={theme}
          title={title}
          note={draft}
          saved={saved}
          onNote={write}
          onCancel={() => {
            drafts.delete(id);
            setEditing(false);
          }}
          onSave={() => {
            const text = draft.trim();
            drafts.delete(id);
            if (text !== saved) onUpdateNote(text);
            setSaved(text);
            setEditing(false);
          }}
        />
      ) : (
        <>
          {saved && (
            <div
              className="pp-note"
              dir={isRtl(saved) ? "rtl" : "ltr"}
              // The colour that marks it in the margin of the page.
              style={{ borderInlineStartColor: hlMark(color, themeKey) }}
            >
              {saved}
            </div>
          )}
          <PassageTools
            phone={phone}
            theme={theme}
            color={color}
            colours={
              <HighlightColorRail
                theme={theme}
                selected={color}
                arrows={!phone}
                onPick={(c) => {
                  setColor(c);
                  setConfirming(false);
                  onUpdateColor(c);
                }}
              />
            }
            question={
              confirming && (
                // Cancel is where Delete was, so a double tap deletes nothing.
                <>
                  <PanelButton
                    kind="sure"
                    icon="trash"
                    label={tr("highlights.deleteConfirm")}
                    say={tr("highlights.delete")}
                    onClick={onDelete}
                  />
                  <PanelButton label={tr("common.cancel")} onClick={back} />
                </>
              )
            }
          >
            <PanelButton
              kind="main"
              icon="image"
              label={tr("quote.make")}
              onClick={onQuote}
            />
            <PanelButton icon="pencil" label={title} onClick={edit} />
            <PanelButton
              kind="danger"
              icon="trash"
              label={tr("highlights.deleteShort")}
              say={tr("highlights.delete")}
              onClick={() => (saved ? setConfirming(true) : onDelete())}
            />
          </PassageTools>
        </>
      )}
    </PassageSurface>
  );
}
