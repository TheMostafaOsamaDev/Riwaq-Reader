// The end of the Shelves branch: a + that turns into the new shelf's name, on
// the line where the shelf will be.

import { useEffect, useRef } from "react";
import { useI18n } from "../../i18n/useI18n";
import { Icon } from "../Icon";
import { KID } from "./parts";

/** The row's height, which the bar has to know: see Marker. */
export const newShelfHeight = (draft: string | null, taken: boolean) =>
  draft === null ? KID : taken ? 56 : 36;

export function NewShelfRow({
  draft,
  taken,
  onDraft,
  onCreate,
}: {
  /** The name being typed; null while there is only the +. */
  draft: string | null;
  /** Another shelf has this name. */
  taken: boolean;
  onDraft: (draft: string | null) => void;
  onCreate: (name: string) => void;
}) {
  const { tr } = useI18n();
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const writing = draft !== null;
  const wasWriting = useRef(false);
  const backToButton = useRef(false);
  useEffect(() => {
    if (writing) input.current?.focus();
    else if (wasWriting.current && backToButton.current)
      button.current?.focus();
    wasWriting.current = writing;
    backToButton.current = false;
  }, [writing]);

  if (draft === null)
    return (
      <button
        ref={button}
        type="button"
        className="sb-new"
        onClick={() => onDraft("")}
      >
        <span className="sb-new-plus">
          <Icon name="plus" size={12} stroke={2.2} />
        </span>
        {tr("sidebar.newShelf")}
      </button>
    );

  const name = draft.trim();
  const ok = name !== "" && !taken;
  const cancel = () => {
    backToButton.current = true;
    onDraft(null);
  };
  return (
    <form
      className={`sb-name${taken ? " taken" : ""}`}
      style={{ height: newShelfHeight(draft, taken) }}
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onCreate(name);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        cancel();
      }}
      // Clicking away gives up only an empty name; a typed one waits.
      onBlur={(e) => {
        if (!name && !e.currentTarget.contains(e.relatedTarget)) onDraft(null);
      }}
    >
      <div>
        <input
          ref={input}
          value={draft}
          maxLength={80}
          onChange={(e) => onDraft(e.target.value)}
          placeholder={tr("sidebar.shelfName")}
          aria-label={tr("sidebar.shelfName")}
          aria-invalid={taken || undefined}
        />
        <button type="submit" disabled={!ok} aria-label={tr("shelves.create")}>
          <Icon name="check" size={13} stroke={2.4} />
        </button>
      </div>
      {taken && <p role="alert">{tr("sidebar.shelfTaken")}</p>}
    </form>
  );
}
