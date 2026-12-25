// Small popover offering the two ways to add books to a shelf: pick from
// the existing library, or import new files straight onto this shelf.
// Self-contained overlay (owns its own scrim + centering + a light fade/pop
// animation) — same shape as NewShelfDialog, so it is rendered directly by
// Library.tsx rather than wrapped in AnimatedDialog.

import { forwardRef, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconProps } from "./Icon";
import { type Theme, Z } from "../styles/tokens";
import { useI18n } from "../i18n/useI18n";
import { MenuDialog } from "./Dialog";

interface Props {
  theme: Theme;
  onFromLibrary: () => void;
  onFromDevice: () => void;
  onClose: () => void;
}

export function AddToShelfMenu({
  theme,
  onFromLibrary,
  onFromDevice,
  onClose,
}: Props) {
  const { tr } = useI18n();
  const firstRowRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRowRef.current?.focus();
  }, []);

  return (
    <MenuDialog
      theme={theme}
      zIndex={Z.menu}
      onClose={onClose}
      title={tr("shelves.addBook")}
    >
      <div style={{ padding: 6 }}>
        <MenuRow
          ref={firstRowRef}
          theme={theme}
          icon="grid"
          label={tr("shelves.addFromLibrary")}
          onClick={() => {
            onFromLibrary();
            onClose();
          }}
        />
        <MenuRow
          theme={theme}
          icon="download"
          label={tr("shelves.addFromDevice")}
          onClick={() => {
            onFromDevice();
            onClose();
          }}
        />
      </div>
      <div
        style={{
          borderTop: `0.5px solid ${theme.rule}`,
          padding: 6,
        }}
      >
        <MenuRow
          theme={theme}
          label={tr("common.cancel")}
          onClick={onClose}
          muted
          centered
        />
      </div>
    </MenuDialog>
  );
}

interface MenuRowProps {
  theme: Theme;
  icon?: IconProps["name"];
  label: ReactNode;
  onClick: () => void;
  muted?: boolean;
  centered?: boolean;
}

const MenuRow = forwardRef<HTMLButtonElement, MenuRowProps>(function MenuRow(
  { theme, icon, label, onClick, muted, centered },
  ref,
) {
  const [hover, setHover] = useState(false);
  return (
    <button
      ref={ref}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: centered ? "center" : "flex-start",
        gap: 12,
        border: "none",
        background: hover ? theme.hover : "transparent",
        color: muted ? theme.muted : theme.ink,
        borderRadius: 8,
        padding: "10px 12px",
        font: "inherit",
        fontSize: 13.5,
        fontWeight: 500,
        cursor: "pointer",
        transition: "background 120ms ease",
        textAlign: "start",
      }}
    >
      {icon && (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 22,
            flexShrink: 0,
            color: theme.ink,
          }}
        >
          <Icon name={icon} size={17} stroke={1.7} />
        </span>
      )}
      <span>{label}</span>
    </button>
  );
});
