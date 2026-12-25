import type { CSSProperties } from "react";
import type { ThemeKey } from "../styles/tokens";
import { PHOENIX_BODY, PHOENIX_GOLD, PHOENIX_VIEWBOX } from "./phoenixPaths";

/** The phoenix's two colours in each theme, and the tile BrandMark sets it
 *  on. The pale and dark pairs are the ones the OS launcher icon uses. */
interface MarkColors {
  body: string;
  gold: string;
  tile: string;
}

const PALE: MarkColors = { body: "#44331d", gold: "#c4973f", tile: "#efe3bc" };
const DARK: MarkColors = { body: "#e5d9c2", gold: "#bf923b", tile: "#181413" };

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
      <Phoenix themeKey={themeKey} size={Math.round(size * 0.87)} />
    </span>
  );
}
