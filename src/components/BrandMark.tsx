import type { CSSProperties } from "react";
import type { ThemeKey } from "../styles/tokens";
import { PHOENIX_BODY, PHOENIX_GOLD, PHOENIX_VIEWBOX } from "./phoenixPaths";

/** The phoenix's two colours in each theme, and the tile BrandMark sets it
 *  on. The same pairs as LIGHT and DARK in scripts/app-icons.py. */
interface MarkColors {
  body: string;
  gold: string;
  tile: string;
}

const PALE: MarkColors = { body: "#3d2115", gold: "#c78629", tile: "#f7efd7" };
const DARK: MarkColors = { body: "#f1e3c2", gold: "#e3ae4e", tile: "#2b1d14" };

const MARK_COLORS: Record<ThemeKey, MarkColors> = {
  light: PALE,
  sepia: PALE,
  dark: DARK,
  oled: DARK,
};

/** The bare phoenix, in the theme's colours, fitted inside a square. */
export function Phoenix({
  themeKey,
  size,
  style,
}: {
  themeKey: ThemeKey;
  size: number;
  style?: CSSProperties;
}) {
  const { body, gold } = MARK_COLORS[themeKey];
  return (
    <svg
      width={size}
      height={size}
      viewBox={PHOENIX_VIEWBOX}
      aria-hidden="true"
      style={{ display: "block", ...style }}
    >
      <path d={PHOENIX_BODY} fill={body} fillRule="evenodd" />
      <path d={PHOENIX_GOLD} fill={gold} fillRule="evenodd" />
    </svg>
  );
}

/** The app mark: the phoenix on a rounded tile, like the installed icon. */
export function BrandMark({
  themeKey,
  size = 88,
  style,
}: {
  themeKey: ThemeKey;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <span
      role="img"
      aria-label="رواق"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        background: MARK_COLORS[themeKey].tile,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {/* The phoenix's share of the launcher icon's tile. */}
      <Phoenix themeKey={themeKey} size={Math.round(size * 0.82)} />
    </span>
  );
}
