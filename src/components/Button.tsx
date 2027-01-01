import {
  forwardRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  FONT_STACKS,
  type Theme,
  TOUCH_TARGET_MIN,
  withAlpha,
} from "../styles/tokens";
import { Spinner } from "./Spinner";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive"
  | "destructiveGhost";

export type ButtonSize = "sm" | "md" | "lg";

interface ButtonBaseProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "ref"> {
  theme: Theme;
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
  type?: "button" | "submit" | "reset";
  /** Corner treatment. "rounded" (default) keeps the 8px app radius;
   *  "pill" is the fully-rounded shape used by the hero action cluster. */
  shape?: "rounded" | "pill";
  /** Rendering surface. "default" uses the theme palette. "onImage" swaps to
   *  a theme-independent light-on-dark treatment (solid near-white primary,
   *  translucent "glass" for the rest) for buttons that sit over the hero's
   *  darkened backdrop — readable in every app theme. */
  surface?: "default" | "onImage";
  /** Show a spinner in place of `leadingIcon` while an action is running.
   *  The button keeps whatever `disabled` value it was given — callers
   *  normally pass both, so the control reads as busy rather than merely
   *  unavailable. */
  loading?: boolean;
  /** 0..1 to make the spinner a determinate ring. Omit while the duration is
   *  still unknown. */
  loadingProgress?: number;
}

/** A button whose whole content is its icon, with no label beside it. It
 *  drops the wide label padding — which would stretch a lone glyph into an
 *  oval — for a square TOUCH_TARGET_MIN box.
 *
 *  The label does not disappear, it moves, so the compiler asks for the
 *  `aria-label` that replaces it rather than trusting a reviewer to notice
 *  it missing. Callers should pass the same string as `title` so a pointer
 *  can find it too; there is no tooltip on Android — see DisabledHint on
 *  why that is acceptable and never the only explanation. */
export type ButtonProps = ButtonBaseProps &
  ({ iconOnly: true; "aria-label": string } | { iconOnly?: false });

// The press animation feels right for action buttons but not for chrome
// icon buttons in the reader's header, which have their own toolbar feel.
// So `iconOnly` here is for an icon-only ACTION sitting among labelled
// ones — the novel page's hero cluster. Reader chrome keeps
// ReaderIconButton, and the library's bottom bar keeps NavIconButton.
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      theme,
      variant = "primary",
      size = "md",
      leadingIcon,
      trailingIcon,
      fullWidth,
      type = "button",
      shape = "rounded",
      surface = "default",
      loading = false,
      loadingProgress,
      iconOnly = false,
      disabled,
      style,
      children,
      onMouseEnter,
      onMouseLeave,
      onMouseDown,
      onMouseUp,
      onBlur,
      ...rest
    },
    ref,
  ) {
    const [hover, setHover] = useState(false);
    const [pressed, setPressed] = useState(false);
    const busy = loading && !!disabled;

    const padY = size === "lg" ? 12 : size === "sm" ? 7 : 9;
    // Square for an icon-only button, so the glyph sits in the middle of a
    // circle rather than of an oval. Its actual size comes from the
    // TOUCH_TARGET_MIN floor below — a 16px glyph plus any of these
    // paddings is under it — so `size` only affects a labelled button.
    const padX = iconOnly ? padY : size === "lg" ? 24 : size === "sm" ? 12 : 18;
    const padding = `${padY}px ${padX}px`;
    const fontSize = size === "lg" ? 14 : size === "sm" ? 12 : 13;
    const gap = size === "sm" ? 6 : 8;

    const interactive = !disabled;
    // The spinner replaces the leading icon rather than sitting next to it, so
    // the button's width doesn't jump when a run starts.
    const lead = loading ? (
      <Spinner
        size={size === "lg" ? 15 : size === "sm" ? 12 : 13}
        {...(typeof loadingProgress === "number"
          ? { value: loadingProgress }
          : {})}
      />
    ) : (
      leadingIcon
    );
    const v =
      surface === "onImage"
        ? onImageVariantStyle(variant, interactive && hover)
        : variantStyle(variant, theme, interactive && hover);

    const composed: CSSProperties = {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap,
      padding,
      fontSize,
      fontWeight:
        variant === "primary" || variant === "destructive" ? 600 : 500,
      fontFamily: FONT_STACKS.sans,
      letterSpacing: "-0.005em",
      borderRadius: shape === "pill" ? 999 : 8,
      // "progress" rather than "not-allowed" while busy: the action isn't
      // forbidden, it's already under way.
      cursor: disabled ? (loading ? "progress" : "not-allowed") : "pointer",
      opacity: disabled ? 0.55 : 1,
      transition:
        "transform 90ms ease, background 120ms ease, color 120ms ease, box-shadow 120ms ease",
      transform: interactive && pressed ? "scale(0.97)" : "scale(1)",
      width: fullWidth ? "100%" : undefined,
      minWidth: iconOnly ? TOUCH_TARGET_MIN : undefined,
      minHeight: iconOnly ? TOUCH_TARGET_MIN : undefined,
      flexShrink: iconOnly ? 0 : undefined,
      // Buttons should never wrap their label across lines — they're sized
      // by content. If you need a multi-line button you're using the wrong
      // primitive.
      whiteSpace: "nowrap",
      ...v,
      ...style,
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        aria-busy={busy || undefined}
        style={composed}
        onMouseEnter={(e) => {
          setHover(true);
          onMouseEnter?.(e);
        }}
        onMouseLeave={(e) => {
          setHover(false);
          setPressed(false);
          onMouseLeave?.(e);
        }}
        onMouseDown={(e) => {
          setPressed(true);
          onMouseDown?.(e);
        }}
        onMouseUp={(e) => {
          setPressed(false);
          onMouseUp?.(e);
        }}
        onBlur={(e) => {
          setPressed(false);
          onBlur?.(e);
        }}
        {...rest}
      >
        {lead}
        {children}
        {trailingIcon}
      </button>
    );
  },
);

function variantStyle(
  variant: ButtonVariant,
  theme: Theme,
  hover: boolean,
): CSSProperties {
  switch (variant) {
    case "primary":
      return {
        background: theme.ink,
        color: theme.bg,
        border: "none",
        // A little of the page through the ink on hover: lighter on a pale
        // theme, darker on a dark one, so it shows on both.
        boxShadow: hover
          ? `inset 0 0 0 9999px ${withAlpha(theme.bg, 0.14)}`
          : "none",
      };
    case "secondary":
      return {
        background: hover ? theme.chromeHover : theme.chrome,
        color: theme.ink,
        border: `0.5px solid ${theme.ruleStrong}`,
      };
    case "outline":
      return {
        background: hover ? theme.hover : "transparent",
        color: theme.ink,
        border: `0.5px solid ${theme.ruleStrong}`,
      };
    case "ghost":
      return {
        background: hover ? theme.hover : "transparent",
        color: hover ? theme.ink : theme.muted,
        border: "none",
      };
    case "destructive":
      return {
        background: hover ? withAlpha(theme.danger, 0.1) : "transparent",
        color: theme.danger,
        border: `0.5px solid ${theme.danger}`,
      };
    case "destructiveGhost":
      // Same red as `destructive` but no border — for inline secondary
      // actions like 'Remove from library' on the hero card, where a
      // bordered button would feel too heavy next to a ghost 'Edit
      // details' sibling.
      return {
        background: hover ? withAlpha(theme.danger, 0.1) : "transparent",
        color: theme.danger,
        border: "none",
      };
  }
}

// Theme-independent palette for buttons that sit on the hero's darkened
// backdrop. Values are fixed (not from the Theme) because the scrim behind
// them is always dark regardless of the app theme — so white-on-dark reads
// consistently in light, sepia, dark, and oled. Reds are lightened from the
// theme's own `danger` so they stay legible over the scrim.
function onImageVariantStyle(
  variant: ButtonVariant,
  hover: boolean,
): CSSProperties {
  switch (variant) {
    case "primary":
      // The single, unmistakable CTA — a solid near-white pill, like the
      // reference's "Play" button.
      return {
        background: hover ? "#ffffff" : "rgba(255,255,255,0.94)",
        color: "#161310",
        border: "none",
        boxShadow: "0 2px 12px rgba(0,0,0,0.28)",
      };
    case "secondary":
    case "outline":
      // Frosted glass — subordinate to the white primary but clearly a
      // control against the imagery.
      return {
        background: hover ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.14)",
        color: "#ffffff",
        border: "0.5px solid rgba(255,255,255,0.34)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      };
    case "ghost":
      return {
        background: hover ? "rgba(255,255,255,0.14)" : "transparent",
        color: hover ? "#ffffff" : "rgba(255,255,255,0.86)",
        border: "none",
      };
    case "destructive":
      return {
        background: hover ? "rgba(255,138,117,0.18)" : "rgba(255,255,255,0.10)",
        color: "#ff9c86",
        border: "0.5px solid rgba(255,156,134,0.55)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      };
    case "destructiveGhost":
      return {
        background: hover ? "rgba(255,138,117,0.16)" : "transparent",
        color: "#ff9c86",
        border: "none",
      };
  }
}
