// Horizontal-scrolling row of novel cards with left/right arrow buttons.
//
// Built on Embla Carousel (embla-carousel-react) — the same engine HeroUI Pro's
// carousel uses. Embla owns the hard parts that a hand-rolled scroller kept
// getting wrong: buttery pointer dragging with real flick momentum, correct RTL
// in every browser engine, and edge detection for the arrows. We only supply the
// "multiple slides" layout (callers size each slide) and our own themed arrows.
// Touch and trackpad/wheel still work; the arrows are an extra affordance.

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import useEmblaCarousel from "embla-carousel-react";
import type { Theme } from "../styles/tokens";
import { Icon } from "./Icon";
import { useI18n } from "../i18n/useI18n";
import { Z_LOCAL } from "../styles/tokens";

interface Props {
  theme: Theme;
  /** Whether the UI language direction is RTL. Passed to Embla so dragging,
   *  momentum and the prev/next edges all run in reading order. */
  rtl?: boolean;
  /** Accepted for API compatibility with earlier callers; Embla advances by the
   *  visible slides, so an explicit step is no longer needed. */
  step?: number;
  /** Accepted for API compatibility; Embla measures slide widths from the
   *  children the caller renders, so this is unused. */
  cardWidth?: number;
  /** Gap between cards. */
  gap?: number;
  children: ReactNode;
}

export function SectionCarousel({
  theme,
  rtl = false,
  gap = 14,
  children,
}: Props) {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    // "Multiple slides": the viewport shows as many fixed-width slides as fit;
    // the caller sizes each slide. align:start keeps the row left/right-flush.
    align: "start",
    containScroll: "trimSnaps",
    // Free momentum scrolling — glides and coasts like native touch, no hard
    // snap-to-card jump (the jump was the complaint with the old scroller).
    dragFree: true,
    // Arrow clicks advance by a page of visible slides.
    slidesToScroll: "auto",
    direction: rtl ? "rtl" : "ltr",
  });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  // Embla reports edges in reading order, so canScrollPrev is the logical start
  // in both LTR and RTL — no manual scrollLeft-convention math any more.
  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCanPrev(emblaApi.canScrollPrev());
    setCanNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect).on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect).off("reInit", onSelect);
    };
  }, [emblaApi, onSelect]);

  return (
    <div style={{ position: "relative" }}>
      <ArrowButton
        theme={theme}
        edge="start"
        visible={canPrev}
        onClick={() => emblaApi?.scrollPrev()}
      />
      <ArrowButton
        theme={theme}
        edge="end"
        visible={canNext}
        onClick={() => emblaApi?.scrollNext()}
      />
      {/* Viewport: clips the off-screen slides. Embla translates the track. */}
      <div ref={emblaRef} style={{ overflow: "hidden" }}>
        {/* Track: the flex row of slides (the caller's children). */}
        <div
          style={{
            display: "flex",
            gap,
            paddingBottom: 8,
            // Breathing room so the arrows don't sit on top of the end cards.
            paddingInline: 4,
            // Draggable affordance. Static "grab": Embla moves the track but
            // does not change the cursor, so there's no "grabbing" swap to
            // claim here.
            cursor: "grab",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

interface ArrowProps {
  theme: Theme;
  /** Which end of the row this arrow sits at, in reading order — not a
   *  physical side. Under RTL "start" is the right-hand edge. */
  edge: "start" | "end";
  visible: boolean;
  onClick: () => void;
}

function ArrowButton({ theme, edge, visible, onClick }: ArrowProps) {
  const { tr } = useI18n();
  return (
    <button
      onClick={onClick}
      aria-label={
        edge === "start" ? tr("carousel.scrollStart") : tr("carousel.scrollEnd")
      }
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      style={{
        position: "absolute",
        top: "50%",
        // Logical inset: whether there is more row to reach is decided in
        // reading order, so the arrow announcing it has to sit on the matching
        // edge. Pinned physically, both arrows landed on the wrong side of an
        // RTL row and scrolled away from the cards they pointed at.
        [edge === "start" ? "insetInlineStart" : "insetInlineEnd"]: 4,
        transform: "translateY(-50%)",
        width: 32,
        height: 32,
        borderRadius: 16,
        background: theme.raised,
        color: theme.ink,
        border: `0.5px solid ${theme.rule}`,
        boxShadow: `0 2px 8px ${theme.shadow}`,
        cursor: visible ? "pointer" : "default",
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
        transition: "opacity 160ms ease",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        // Carousel arrows compete with the scroller behind for hover
        // events; the arrow stays above by virtue of z-index.
        zIndex: Z_LOCAL.raised,
      }}
    >
      {/* `rtl-flip-x` mirrors the glyph under RTL, so "toward the start" still
          points at the start rather than away from it. */}
      <Icon
        name={edge === "start" ? "arrowL" : "arrowR"}
        size={14}
        className="rtl-flip-x"
      />
    </button>
  );
}
