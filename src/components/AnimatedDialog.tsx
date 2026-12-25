import type { ReactNode } from "react";
import { Z } from "../styles/tokens";
import { Overlay } from "./Dialog";

/** `Overlay` behind an `open` flag, for callers that render their dialog all
 *  the time. The children are the card; ConfirmDialog is one. */
export function AnimatedDialog({
  open,
  onScrimClick,
  children,
  zIndex = Z.dialog,
}: {
  open: boolean;
  /** Usually the same as the dialog's own cancel. */
  onScrimClick?: () => void;
  children: ReactNode;
  zIndex?: number;
}) {
  if (!open) return null;
  return (
    <Overlay zIndex={zIndex} onScrimClick={onScrimClick}>
      {children}
    </Overlay>
  );
}
