// The full-window drag-and-drop overlay.
//
// Three states, not two. Refusing has to be VISIBLE — an overlay that
// simply never appears for an unsupported file reads as a broken app —
// and it names the formats, because an error should say how to fix
// itself. "Received" closes the gesture: the drop landed, and a mixed drop
// (some supported, some not) says here what got skipped — the import that
// follows only ever sees the books. The import's own progress and result are
// the background-import toast's to report.
//
// Purely presentational: it takes state and renders. The drag plumbing
// lives in hooks/useFileDrop.ts, and the state in store/dropOverlay.ts.

import { useEffect, useRef, useState } from "react";
import type { DropState } from "../store/dropOverlay";
import { useI18n } from "../i18n/useI18n";
import { EASE, MOTION, useReducedMotion } from "../styles/motion";
import { FONT_STACKS, type Theme, Z } from "../styles/tokens";
import { Icon } from "./Icon";

interface Props {
  state: DropState;
  theme: Theme;
}

export function DropOverlay({ state, theme }: Props) {
  const { tr } = useI18n();
  const reduced = useReducedMotion();
  const idle = state.kind === "idle";

  // Entrance only plays on the idle → non-idle edge, not on every content
  // change while the overlay stays mounted (accept → received happens
  // without a leave in between, and re-animating there would read as a
  // pop rather than a confirmation).
  const [entered, setEntered] = useState(false);
  const wasIdle = useRef(true);

  useEffect(() => {
    if (idle) {
      wasIdle.current = true;
      setEntered(false);
      return;
    }
    if (!wasIdle.current) return;
    wasIdle.current = false;
    if (reduced) {
      // Reduced motion collapses enter/exit to an instant toggle — no
      // frame-deferred transition, just show it.
      setEntered(true);
      return;
    }
    // Two rAFs: one for layout settle, one for the transition to actually
    // run. This repo has been bitten before by WKWebView skipping a CSS
    // @keyframes animation applied to a freshly-mounted node — the enter
    // snaps instead of animating — and macOS (this overlay's only target;
    // drag-and-drop is desktop-only) *is* WKWebView. Driving the enter
    // with a plain transition plus this two-frame defer (the same idiom
    // Lightbox.tsx uses) sidesteps that engine quirk entirely, so it's
    // used here instead of a mount-time keyframe.
    const r1 = requestAnimationFrame(() => {
      const r2 = requestAnimationFrame(() => setEntered(true));
      return () => cancelAnimationFrame(r2);
    });
    return () => cancelAnimationFrame(r1);
  }, [idle, reduced]);

  // Kept mounted through an exit transition would need a presence
  // wrapper; the overlay is transient enough that an instant unmount on
  // idle is honest and much simpler.
  if (idle) return null;

  const accepting = state.kind === "accept";
  const received = state.kind === "received";
  const skippedCount = received ? state.skipped : 0;

  const icon = received ? "check" : accepting ? "download" : "info";
  const title = received
    ? tr("drop.received")
    : accepting
      ? tr("drop.accept")
      : tr("drop.refuse");
  const subtitle = accepting
    ? tr(state.count === 1 ? "drop.acceptCountOne" : "drop.acceptCountOther", {
        count: String(state.count),
      })
    : received
      ? null
      : tr("drop.formats");

  const cardTransition = reduced
    ? "none"
    : `opacity ${MOTION.med}ms ${EASE.enter}, transform ${MOTION.med}ms ${EASE.enter}`;

  return (
    <div
      // Tauri owns the drag: a pointer-catching overlay would swallow the
      // drop it exists to advertise.
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        display: "grid",
        placeItems: "center",
        // The top of the app band, deliberately: it must clear `Z.lightbox`,
        // the tallest layer before this one existed, so a drag started while
        // an image lightbox is open still reads. Raising something past this
        // is a choice to make in `tokens.ts`, on purpose.
        zIndex: Z.drop,
        // The same scrim as behind every dialog. The blur, not the tint, is
        // what reads as "dismissed".
        background: theme.scrim,
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
      // Announced rather than silent, for the same reason the refusing
      // state is visible at all.
      role="status"
      aria-live="polite"
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          padding: "32px 40px",
          borderRadius: 14,
          background: theme.raised,
          // `ruleStrong` rather than `rule`: with the scrim now a flat
          // black instead of a theme tint, oled's card still sits on a
          // near-black backdrop (the underlying content is blurred and
          // darkened, not replaced), so the border carries more of the
          // separation than it would in ConfirmDialog. `ruleStrong` is
          // documented for exactly this — an edge that has to register
          // against shadows or larger surfaces.
          border: `1px solid ${theme.ruleStrong}`,
          boxShadow: `0 24px 64px ${theme.shadow}`,
          fontFamily: FONT_STACKS.sans,
          // Centred, icon over text — no directional flip needed for RTL.
          textAlign: "center",
          width: "min(380px, calc(100vw - 32px))",
          opacity: entered ? 1 : 0,
          transform: entered ? "scale(1)" : "scale(0.98)",
          transition: cardTransition,
        }}
      >
        <Icon
          name={icon}
          size={28}
          style={{ color: accepting || received ? theme.accent : theme.muted }}
        />
        <div
          style={{
            fontSize: 17,
            fontWeight: 600,
            color: accepting || received ? theme.ink : theme.muted,
          }}
        >
          {title}
        </div>
        {subtitle ? (
          <div style={{ fontSize: 14, color: theme.muted }}>{subtitle}</div>
        ) : null}
        {skippedCount > 0 ? (
          <div style={{ fontSize: 13, color: theme.muted }}>
            {tr(skippedCount === 1 ? "drop.skippedOne" : "drop.skippedOther", {
              count: String(skippedCount),
            })}
          </div>
        ) : null}
        {accepting ? (
          <div
            style={{
              width: 48,
              height: 2,
              borderRadius: 2,
              background: theme.accent,
              marginTop: 4,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
