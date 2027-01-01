// Small modal to name and create a new shelf. (Shelves are UI-only for
// now; the real feature — persistence + book assignment — lands on its
// own branch.)

import { useEffect, useRef, useState } from "react";
import { type Theme, Z, onCard } from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { Dialog } from "./Dialog";
import { FIELD_CLASS, fieldBox } from "../styles/surfaces";

interface Props {
  theme: Theme;
  existing: string[];
  /** When renaming, the current name (prefilled) and the value excluded from
   *  the duplicate check so re-saving the same name is allowed. */
  initialName?: string;
  title?: string;
  hint?: string;
  confirmLabel?: string;
  onCreate: (name: string) => void;
  onClose: () => void;
}

export function NewShelfDialog({
  theme: page,
  existing,
  initialName,
  title,
  hint,
  confirmLabel,
  onCreate,
  onClose,
}: Props) {
  const theme = onCard(page);
  const { tr } = useI18n();
  const [name, setName] = useState(initialName ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = name.trim();
  const dupe = existing.some(
    (s) =>
      s.toLowerCase() === trimmed.toLowerCase() &&
      s.toLowerCase() !== (initialName ?? "").trim().toLowerCase(),
  );
  const valid = trimmed.length > 0 && !dupe;
  const create = () => {
    if (valid) {
      onCreate(trimmed);
      onClose();
    }
  };

  return (
    <Dialog
      theme={theme}
      zIndex={Z.overlayDialog}
      onClose={onClose}
      width={400}
      label={title ?? tr("shelves.newShelf")}
      cardStyle={{ padding: 22 }}
      // Near the top, to stay clear of a phone's keyboard.
      overlayStyle={{ alignItems: "flex-start", paddingTop: "16vh" }}
    >
      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
        {title ?? tr("shelves.newShelf")}
      </div>
      <div style={{ fontSize: 12.5, color: theme.muted, marginBottom: 16 }}>
        {hint ?? tr("shelves.dialogHint")}
      </div>
      <input
        ref={inputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") create();
        }}
        placeholder={tr("shelves.namePlaceholder")}
        aria-invalid={dupe || undefined}
        className={FIELD_CLASS}
        style={{
          ...fieldBox(theme, dupe),
          width: "100%",
          boxSizing: "border-box",
          borderRadius: 10,
          padding: "11px 13px",
          font: "inherit",
          fontSize: 14,
          outline: "none",
        }}
      />
      <div
        style={{
          minHeight: 16,
          marginTop: 6,
          fontSize: 11.5,
          color: theme.danger,
        }}
      >
        {dupe ? tr("shelves.duplicateName") : ""}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: 10,
          marginTop: 12,
        }}
      >
        <button
          onClick={onClose}
          style={{
            border: `1px solid ${theme.ruleStrong}`,
            background: "transparent",
            color: theme.ink,
            borderRadius: 10,
            padding: "9px 16px",
            font: "inherit",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          {tr("common.cancel")}
        </button>
        <button
          onClick={create}
          disabled={!valid}
          style={{
            border: 0,
            background: theme.ink,
            color: theme.paper,
            borderRadius: 10,
            padding: "9px 18px",
            font: "inherit",
            fontSize: 13,
            fontWeight: 600,
            cursor: valid ? "pointer" : "default",
            opacity: valid ? 1 : 0.5,
          }}
        >
          {confirmLabel ?? tr("shelves.create")}
        </button>
      </div>
    </Dialog>
  );
}
