// The shell every centered dialog shares: a backdrop over the window, a card
// in the middle, Escape and a click outside to close, and the pop.
//
//  - `Overlay` is the backdrop and the motion, for a caller with its own card.
//  - `Dialog` adds the card and Escape.
//  - `MenuDialog` is a short list of choices under a heading.
//
// Mount one to open it and unmount it to close it (styles/pop.ts plays the
// way out). AnimatedDialog wraps Overlay for callers that keep an `open` flag.

import {
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  useRef,
} from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { usePop } from "../styles/pop";
import { dialogCard } from "../styles/surfaces";
import { FONT_STACKS, type Theme } from "../styles/tokens";

interface OverlayProps extends HTMLAttributes<HTMLDivElement> {
  zIndex: number;
  /** A click on the backdrop. */
  onScrimClick?: () => void;
}

export function Overlay({
  zIndex,
  onScrimClick,
  style,
  ...rest
}: OverlayProps) {
  const ref = useRef<HTMLDivElement>(null);
  usePop(ref, "dialog");
  // A drag that starts in the dialog and ends outside it can be reported as a
  // click on the backdrop. It isn't one.
  const pressedInside = useRef(false);
  return (
    <div
      {...rest}
      ref={ref}
      data-scrim
      onPointerDownCapture={(e) => {
        pressedInside.current = e.target !== e.currentTarget;
      }}
      onClick={(e) => {
        const dragged = pressedInside.current;
        pressedInside.current = false;
        if (e.target === e.currentTarget && !dragged) onScrimClick?.();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--scrim)",
        fontFamily: FONT_STACKS.sans,
        ...style,
      }}
    />
  );
}

interface DialogProps {
  theme: Theme;
  zIndex: number;
  /** Escape and a click outside. */
  onClose: () => void;
  /** Width in px, where the window allows it. */
  width: number;
  role?: "dialog" | "menu";
  /** Its name for a screen reader: the words, or the id of its heading. */
  label?: string;
  labelledBy?: string;
  cardStyle?: CSSProperties;
  overlayStyle?: CSSProperties;
  children: ReactNode;
}

export function Dialog({
  theme,
  zIndex,
  onClose,
  width,
  role = "dialog",
  label,
  labelledBy,
  cardStyle,
  overlayStyle,
  children,
}: DialogProps) {
  useEscapeKey(true, onClose);
  return (
    <Overlay zIndex={zIndex} onScrimClick={onClose} style={overlayStyle}>
      <div
        role={role}
        aria-modal={role === "dialog" ? true : undefined}
        aria-label={label}
        aria-labelledby={labelledBy}
        style={{ ...dialogCard(theme, width), ...cardStyle }}
      >
        {children}
      </div>
    </Overlay>
  );
}

export function MenuDialog({
  title,
  children,
  ...dialog
}: Pick<DialogProps, "theme" | "zIndex" | "onClose" | "cardStyle"> & {
  title: string;
  children: ReactNode;
}) {
  const { theme } = dialog;
  return (
    <Dialog {...dialog} role="menu" label={title} width={300}>
      <div
        style={{
          flexShrink: 0,
          padding: "14px 16px 10px",
          fontSize: 12.5,
          fontWeight: 600,
          color: theme.muted,
          borderBottom: `0.5px solid ${theme.rule}`,
        }}
      >
        {title}
      </div>
      {children}
    </Dialog>
  );
}
