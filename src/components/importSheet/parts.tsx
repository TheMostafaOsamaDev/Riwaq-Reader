// What the import sheet's steps share.

import type { CSSProperties, ReactNode } from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type Theme,
} from "../../styles/tokens";
import { SheetFooter } from "../sheet/SheetContext";

/** A book or folder name, on one line. Written in its own direction but
 *  aligned by the app's, so Arabic and English names keep one edge. */
export function EdgeText({
  style,
  children,
}: {
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { dir } = useI18n();
  return (
    <span
      dir="auto"
      style={{
        display: "block",
        textAlign: dir === "rtl" ? "right" : "left",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </span>
  );
}

/** A step's title row, with room for one button at its end. */
export function Heading({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "4px 20px 12px",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2
          role="status"
          style={{
            margin: 0,
            fontFamily: FONT_SERIF_DISPLAY,
            fontWeight: 400,
            fontSize: 21,
            lineHeight: 1.3,
          }}
        >
          {title}
        </h2>
        {detail && (
          <EdgeText style={{ fontSize: 12.5, opacity: 0.75 }}>
            {detail}
          </EdgeText>
        )}
      </div>
      {children}
    </div>
  );
}

/** The buttons that stay put while the list scrolls. */
export function Footer({
  theme,
  children,
}: {
  theme: Theme;
  children: ReactNode;
}) {
  return (
    <SheetFooter>
      <div
        style={{
          display: "flex",
          gap: 10,
          padding: "12px 20px calc(var(--safe-bottom) + 14px)",
          borderTop: `0.5px solid ${theme.rule}`,
          fontFamily: FONT_STACKS.sans,
        }}
      >
        {children}
      </div>
    </SheetFooter>
  );
}
