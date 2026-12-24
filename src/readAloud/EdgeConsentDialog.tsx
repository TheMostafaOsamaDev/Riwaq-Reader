// The question asked before the first Edge voice: what is sent to
// Microsoft, what isn't, and a clear choice. Mounted once in App and drawn
// over everything (the player sheet, the desktop voices panel, Settings), so
// it is portalled to <body>: those surfaces are transformed, and a fixed
// layer inside them would be clipped to them.

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatedDialog } from "../components/AnimatedDialog";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n/useI18n";
import { useBackLayer } from "../store/useBackLayer";
import {
  FONT_SERIF_DISPLAY,
  FONT_STACKS,
  type Theme,
  Z,
} from "../styles/tokens";
import { answerEdgeConsent, edgeConsent } from "./edgeConsent";

export function EdgeConsentDialog({ theme }: { theme: Theme }) {
  const asking = edgeConsent.useSelect((c) => c.asking);
  const decline = () => answerEdgeConsent(false);
  // System Back closes it like any sheet, as "not now".
  useBackLayer(asking, decline);
  // Esc is "not now" too, and stops there: on the document, so the voices
  // panel or sheet underneath (listening on window) doesn't close as well.
  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      answerEdgeConsent(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [asking]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatedDialog open={asking} onScrimClick={decline} zIndex={Z.modal}>
      {asking && <Card theme={theme} />}
    </AnimatedDialog>,
    document.body,
  );
}

function Card({ theme }: { theme: Theme }) {
  const { tr, dir } = useI18n();
  // "Not now" has the focus, so a stray Enter sends nothing.
  const notNow = useRef<HTMLButtonElement>(null);
  useEffect(() => notNow.current?.focus(), []);
  const point = (icon: "globe" | "lock", text: string) => (
    <li style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <span
        aria-hidden
        style={{ color: theme.ink, flexShrink: 0, marginTop: 1 }}
      >
        <Icon name={icon} size={15} />
      </span>
      <span>{text}</span>
    </li>
  );
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="edge-consent-title"
      aria-describedby="edge-consent-body"
      dir={dir}
      style={{
        width: "min(400px, calc(100vw - 32px))",
        background: theme.bg,
        color: theme.ink,
        borderRadius: 16,
        boxShadow: "0 24px 64px rgba(0,0,0,0.35)",
        border: `0.5px solid ${theme.rule}`,
        fontFamily: FONT_STACKS.sans,
        padding: "22px 22px 16px",
      }}
    >
      <div
        aria-hidden
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          display: "grid",
          placeItems: "center",
          background: `color-mix(in srgb, ${theme.ink} 8%, transparent)`,
          marginBottom: 12,
        }}
      >
        <Icon name="globe" size={20} />
      </div>
      <div
        id="edge-consent-title"
        style={{
          fontFamily: FONT_SERIF_DISPLAY,
          fontSize: 20,
          lineHeight: 1.25,
          marginBottom: 10,
        }}
      >
        {tr("readAloud.edge.consentTitle")}
      </div>
      <ul
        id="edge-consent-body"
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          fontSize: 13.5,
          lineHeight: 1.5,
          color: theme.muted,
        }}
      >
        {point("globe", tr("readAloud.edge.consentSent"))}
        {point("lock", tr("readAloud.edge.consentLocal"))}
      </ul>
      <p
        style={{
          margin: "12px 0 0",
          fontSize: 12,
          lineHeight: 1.45,
          color: theme.muted,
        }}
      >
        {tr("readAloud.edge.consentChange")}
      </p>
      <div
        style={{
          marginTop: 18,
          display: "flex",
          justifyContent: "flex-end",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <Button
          ref={notNow}
          theme={theme}
          variant="outline"
          size="sm"
          onClick={() => answerEdgeConsent(false)}
        >
          {tr("readAloud.edge.consentNo")}
        </Button>
        <Button
          theme={theme}
          variant="primary"
          size="sm"
          onClick={() => answerEdgeConsent(true)}
        >
          {tr("readAloud.edge.consentYes")}
        </Button>
      </div>
    </div>
  );
}
