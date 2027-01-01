import type { ReactNode } from "react";
import { Icon } from "../components/Icon";
import { FONT_STACKS, type Theme, themeScope } from "../styles/tokens";
import { READER_BAR_HEIGHT } from "../reader/chrome/ReaderTopBar";
import { useI18n } from "../i18n/useI18n";

interface PanelShellProps {
  theme: Theme;
  title: string;
  subtitle?: string;
  onClose?: () => void;
  children: ReactNode;
  width?: number | string;
  actions?: ReactNode;
  icon?: ReactNode;
  // Side border faces the reader column on desktop. Omit on mobile —
  // the bottom sheet already renders its own chrome edge-to-edge.
  side?: "left" | "right";
}

export function PanelShell({
  theme,
  title,
  subtitle,
  onClose,
  children,
  width = 340,
  actions,
  icon,
  side,
}: PanelShellProps) {
  const { tr } = useI18n();
  const borderSide =
    side === "left"
      ? { borderInlineEnd: `0.5px solid ${theme.rule}` }
      : side === "right"
        ? { borderInlineStart: `0.5px solid ${theme.rule}` }
        : {};
  return (
    <div
      style={{
        width,
        height: "100%",
        background: theme.bg,
        ...themeScope(theme),
        display: "flex",
        flexDirection: "column",
        fontFamily: FONT_STACKS.sans,
        flexShrink: 0,
        ...borderSide,
      }}
    >
      <div
        style={{
          // Beside the reader's top bar its line carries on the bar's own.
          // `--sheet-top` is the notch, where the panel reaches the top of
          // the window (SideSheet sets it).
          ...(side
            ? {
                padding: "calc(15px + var(--sheet-top, 0px)) 18px 13px",
                minHeight: `calc(${READER_BAR_HEIGHT}px + var(--sheet-top, 0px))`,
                boxSizing: "border-box",
              }
            : { padding: "18px 18px 14px" }),
          display: "flex",
          alignItems: side ? "center" : "flex-start",
          justifyContent: "space-between",
          gap: 12,
          borderBottom: `0.5px solid ${theme.rule}`,
          // touch-action: none lets MobileSheet's pointer-down handler
          // (attached to the outer sheet div) start a drag from the
          // header strip without the browser first guessing the touch
          // is a scroll attempt. The X close button still receives its
          // click because MobileSheet's onDragPointerDown early-returns
          // on `closest("button")`.
          touchAction: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            minWidth: 0,
          }}
        >
          {icon && (
            <div style={{ color: theme.chromeInk, paddingTop: 2 }}>{icon}</div>
          )}
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: "-0.01em",
                color: theme.ink,
              }}
            >
              {title}
            </div>
            {subtitle && (
              <div style={{ fontSize: 11, color: theme.muted, marginTop: 2 }}>
                {subtitle}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {actions}
          {onClose && (
            <button
              onClick={onClose}
              aria-label={tr("panel.close")}
              style={{
                width: 26,
                height: 26,
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: theme.chromeInk,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>
      </div>
      <div
        data-sheet-scrollable="true"
        style={{
          flex: 1,
          overflowY: "auto",
          minHeight: 0,
          // Clearance for the phone's gesture bar. The sheet is drawn
          // edge-to-edge, so without this the last control sits under the
          // system navigation — barely tappable, and a mis-tap leaves the app.
          //
          // The `max()` floor is load-bearing, not belt-and-braces: this
          // WebView reports safe-area-inset-TOP correctly (52px) but
          // safe-area-inset-BOTTOM as 0 despite the gesture bar being there,
          // so relying on env() alone would add nothing on Android. Note the
          // env() fallback argument cannot help either — a fallback applies
          // only when env() is unsupported, not when it resolves to 0.
          //
          // Nothing here for the part of a bottom sheet below the screen at
          // its default snap: a swipe up raises the sheet to full before this
          // list scrolls, so the tail is always reached with the sheet fully
          // on screen.
          paddingBottom: "max(40px, calc(var(--safe-bottom) + 24px))",
          // Stop the inner list from chaining its overscroll into the sheet /
          // page, which is what made hitting the end feel like a stutter.
          // MobileSheet's engine moves the list itself when a gesture spans
          // list and sheet, so it never relies on chaining.
          overscrollBehaviorY: "contain",
          WebkitOverflowScrolling: "touch",
        }}
      >
        {children}
      </div>
    </div>
  );
}
