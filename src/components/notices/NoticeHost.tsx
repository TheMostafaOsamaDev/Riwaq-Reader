import { useRef } from "react";
import { formatNum } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import { useNotices } from "../../store/notices";
import { MOTION, EASE, useReducedMotion } from "../../styles/motion";
import { FONT_STACKS, type Theme, Z } from "../../styles/tokens";
import { NoticeCard } from "./NoticeCard";
import { useNoticeLift } from "./useNoticeLift";

/** Draws every notice (store/notices.ts), once, at the app root: stacked in
 *  the trailing bottom corner on desktop, across the bottom on a phone, and
 *  always above whatever bar is there. */
export function NoticeHost({
  theme,
  layout,
}: {
  theme: Theme;
  layout: "desktop" | "mobile";
}) {
  const { tr, locale } = useI18n();
  const reduced = useReducedMotion();
  const notices = useNotices();
  const ref = useRef<HTMLDivElement>(null);
  const lift = useNoticeLift(notices.length > 0, ref);
  const mobile = layout === "mobile";
  // The newest ones. The rest wait, their timers not started, and step in as
  // these leave.
  const shown = notices.slice(mobile ? -2 : -3);
  const waiting = notices.length - shown.length;
  const gap = mobile ? 12 : 20;

  if (notices.length === 0) return null;
  return (
    <div
      ref={ref}
      data-notice-host
      style={{
        position: "fixed",
        zIndex: Z.toast,
        ...(mobile
          ? { insetInline: 12 }
          : { insetInlineEnd: 20, width: 360, maxWidth: "calc(100vw - 40px)" }),
        bottom:
          lift > 0 ? lift + 10 : `calc(var(--safe-bottom, 0px) + ${gap}px)`,
        transition: reduced ? "none" : `bottom ${MOTION.fast}ms ${EASE.enter}`,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        pointerEvents: "none",
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {shown.map((n, i) => (
        <NoticeCard
          key={n.id}
          theme={theme}
          notice={n}
          touch={mobile}
          more={
            waiting > 0 && i === shown.length - 1
              ? tr("notice.more", { n: formatNum(waiting, locale) })
              : undefined
          }
        />
      ))}
    </div>
  );
}
