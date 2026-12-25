import { useEffect, useRef } from "react";
import { Button, type ButtonVariant } from "./Button";
import { FONT_SERIF_DISPLAY, type Theme } from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { dialogCard } from "../styles/surfaces";
import { useEscapeKey } from "../hooks/useEscapeKey";

interface Props {
  theme: Theme;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: ButtonVariant;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  theme,
  title,
  message,
  confirmLabel,
  cancelLabel,
  confirmVariant = "destructive",
  onConfirm,
  onCancel,
}: Props) {
  // Every current call site passes explicit labels (tr()'d by the caller) —
  // these are just a locale-aware safety net for any future caller that
  // doesn't.
  const { tr } = useI18n();
  const resolvedConfirmLabel = confirmLabel ?? tr("common.confirm");
  const resolvedCancelLabel = cancelLabel ?? tr("common.cancel");
  // Focus Cancel by default so a stray Enter press doesn't confirm a
  // destructive action. Esc cancels for keyboard parity with the OS dialog
  // we replaced.
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);
  useEscapeKey(true, onCancel);

  return (
    // The scrim, centering, and enter/exit animation live in AnimatedDialog
    // at the call site. This component just renders the card.
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      style={dialogCard(theme, 420)}
    >
      <div style={{ padding: "20px 22px 16px" }}>
        <div
          id="confirm-dialog-title"
          style={{
            fontFamily: FONT_SERIF_DISPLAY,
            fontSize: 20,
            color: theme.ink,
            marginBottom: 8,
          }}
        >
          {title}
        </div>
        <div style={{ fontSize: 13.5, color: theme.muted, lineHeight: 1.5 }}>
          {message}
        </div>
      </div>
      <div
        style={{
          padding: "12px 22px 16px",
          display: "flex",
          justifyContent: "flex-end",
          gap: 8,
        }}
      >
        <Button
          ref={cancelRef}
          theme={theme}
          variant="outline"
          size="sm"
          onClick={onCancel}
        >
          {resolvedCancelLabel}
        </Button>
        <Button
          theme={theme}
          variant={confirmVariant}
          size="sm"
          onClick={onConfirm}
        >
          {resolvedConfirmLabel}
        </Button>
      </div>
    </div>
  );
}
