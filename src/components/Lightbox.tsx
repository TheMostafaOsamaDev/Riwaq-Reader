// Image lightbox — full-viewport overlay shown when the user taps/clicks
// a chapter image. Opens and closes as a dialog does. Click the
// backdrop, the close button, or press Esc to dismiss.
//
// Mounted at the App root so it overlays both the Library reader and the
// streaming reader without either having to wire its own copy. Triggered
// by a click handler in BookBody.

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { useI18n } from "../i18n/useI18n";
import { Z } from "../styles/tokens";
import { Overlay } from "./Dialog";
import { useEscapeKey } from "../hooks/useEscapeKey";

interface Props {
  /** URL the lightbox displays. When null, the lightbox is unmounted. */
  src: string | null;
  /** Optional caption shown at the bottom of the viewport. */
  alt?: string;
  onClose: () => void;
}

export function Lightbox({ src, ...rest }: Props) {
  return src ? <OpenLightbox src={src} {...rest} /> : null;
}

function OpenLightbox({ src, alt, onClose }: Props & { src: string }) {
  const { tr } = useI18n();
  useEscapeKey(true, onClose);
  // Lock scroll while open: without this, the mouse wheel on the backdrop
  // would scroll the reader underneath.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  const node = (
    <Overlay
      role="dialog"
      aria-modal
      zIndex={Z.lightbox}
      onScrimClick={onClose}
      style={{
        background: "rgba(0,0,0,0.86)",
        padding: 32,
        cursor: "zoom-out",
      }}
    >
      <button
        onClick={onClose}
        aria-label={tr("lightbox.closeImage")}
        style={{
          position: "absolute",
          top: 16,
          insetInlineEnd: 16,
          width: 40,
          height: 40,
          borderRadius: 20,
          background: "rgba(255,255,255,0.12)",
          color: "#fff",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backdropFilter: "blur(4px)",
        }}
      >
        <Icon name="close" size={18} />
      </button>
      <img
        src={src}
        alt={alt ?? ""}
        referrerPolicy="no-referrer"
        data-pop-card
        style={{
          maxWidth: "100%",
          maxHeight: "100%",
          objectFit: "contain",
          borderRadius: 6,
          boxShadow: "0 24px 64px rgba(0,0,0,0.55)",
          cursor: "default",
        }}
      />
      {alt && alt.length > 0 && (
        <div
          style={{
            position: "absolute",
            bottom: 18,
            left: "50%",
            transform: "translateX(-50%)",
            color: "rgba(255,255,255,0.78)",
            fontSize: 13,
            maxWidth: "70%",
            textAlign: "center",
            background: "rgba(0,0,0,0.4)",
            padding: "6px 14px",
            borderRadius: 999,
          }}
        >
          {alt}
        </div>
      )}
    </Overlay>
  );
  return createPortal(node, document.body);
}
