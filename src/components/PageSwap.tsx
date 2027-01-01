// Page transitions for the home shell, phone and desktop: "Depth". Pages
// come forward and go back, never sideways, so there is nothing to mirror for
// Arabic.
//
//   - Between main pages (siblings), the old one fades out and the new one
//     swells gently into place. On the desktop the new one only fades in, over
//     the old, along with the sidebar's bar (sidebar/parts.tsx).
//   - Going deeper, the new page rises from below while the one it covers
//     steps back and darkens; going back reverses it exactly. Which way is
//     read from the navigation history (NavState.move), so the system back
//     gesture, the on-screen button and a forward gesture all agree.
//   - The desktop plays smaller, quicker versions beside a still sidebar.
//
// Built on CSS TRANSITIONS flipped a frame after mount, never on a keyframe
// that starts with the node: a webview can skip or indefinitely hold a mount
// keyframe, and a page held at its first frame would sit off-screen (see the
// WebKit mount-animation note). The flip has a timer behind it as well, and
// a final timer lands both slots at rest regardless, so no page can be
// stranded part-way.

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { NavMove } from "../store/navigation";
import { Z_LOCAL } from "../styles/tokens";
import { EASE, MOTION, useReducedMotion } from "../styles/motion";

type Mode = "forward" | "back" | "main";
type Layout = "mobile" | "desktop";

interface Slot {
  key: string;
  node: ReactNode;
}

interface Swap {
  id: number;
  from: Slot;
  mode: Mode;
  /** False for the first frame (start positions, no transition), true once
   *  the transition is running towards rest. */
  running: boolean;
}

/** The whole of each move. */
const MS = {
  mobile: { main: 280, sub: 380, back: 220 },
  desktop: { main: MOTION.tap, sub: 240, back: 150 },
} as const;
/** The old main page is gone by here; the new one starts just before. */
const OUT_MS = 90;
/** Going back: eases off as well as in. EASE.enter covers most of the way at
 *  once, right for a page arriving and abrupt for one leaving. */

export function PageSwap({
  layout,
  viewKey,
  group,
  move,
  seq,
  background,
  keep,
  children,
}: {
  layout: Layout;
  /** Identity of the page on screen. A change animates; the same key just
   *  re-renders in place. */
  viewKey: string;
  /** Which tab the page belongs to. Pages of different groups are
   *  main pages to each other. */
  group: string;
  move: NavMove;
  /** NavState.seq. A key change with no navigation since the last swap
   *  (the library's filter pills) has no direction, so it moves as a main page. */
  seq: number;
  /** The page colour. Every slot is painted with it: a page that brings no
   *  background of its own (the Shelves page, the Store's pages) would
   *  otherwise be see-through while it moves in, and the page it is
   *  covering showed through it — two pages' text on top of each other. */
  background: string;
  /** The key of a page to hold on to, out of sight, once it is left, so
   *  coming back shows it instead of building it. For a big page that needs
   *  nothing done on arrival: it is not mounted again. It keeps its scroll
   *  position, and is not redrawn while away. */
  keep?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  // What was on screen as of the last commit — the page a swap animates
  // away. Read during the render that changes the key, before it updates.
  const lastNode = useRef<ReactNode>(children);
  const [state, setState] = useState<{
    key: string;
    group: string;
    seq: number;
    nextId: number;
    swap: Swap | null;
    /** The `keep` page, while another is on screen. */
    kept: Slot | null;
  }>({ key: viewKey, group, seq, nextId: 1, swap: null, kept: null });

  // A new key starts a swap. Derived from state alone, so a repeated render
  // (React's development double-invoke) computes the same thing.
  if (viewKey !== state.key) {
    const mode: Mode =
      group !== state.group || seq === state.seq
        ? "main"
        : move === "pop"
          ? "back"
          : move === "push"
            ? "forward"
            : "main";
    setState({
      key: viewKey,
      group,
      seq,
      nextId: state.nextId + 1,
      swap: reduced
        ? null
        : {
            id: state.nextId,
            from: { key: state.key, node: lastNode.current },
            mode,
            running: false,
          },
      kept:
        viewKey === keep
          ? null
          : state.key === keep
            ? { key: state.key, node: lastNode.current }
            : state.kept,
    });
  }
  useLayoutEffect(() => {
    lastNode.current = children;
  });
  const swap = state.swap;

  // Start the transition one frame after the start positions have painted,
  // with a timer behind the frame in case frames are not running; then land
  // everything at rest once it has had time to finish.
  const pendingId = swap && !swap.running ? swap.id : null;
  const activeId = swap ? swap.id : null;
  useEffect(() => {
    if (pendingId === null) return;
    const run = () =>
      setState((st) =>
        st.swap && st.swap.id === pendingId && !st.swap.running
          ? { ...st, swap: { ...st.swap, running: true } }
          : st,
      );
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(run);
    });
    const kick = window.setTimeout(run, 60);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(kick);
    };
  }, [pendingId]);
  useEffect(() => {
    if (activeId === null) return;
    const done = window.setTimeout(
      () =>
        setState((st) =>
          st.swap && st.swap.id === activeId ? { ...st, swap: null } : st,
        ),
      MS[layout].sub + 160,
    );
    return () => window.clearTimeout(done);
  }, [activeId, layout]);

  // While the swap is being set up the incoming page has not yet received
  // its start position; the render that sets state above shows the new key
  // with no swap for a moment, which React discards before painting.
  const styles = swap ? slotStyles(swap.mode, swap.running, layout) : null;

  const slots: (Slot & { style?: CSSProperties })[] = [
    {
      key: state.key,
      node: children,
      style: styles ? { ...MOVING, ...styles.to } : undefined,
    },
  ];
  if (swap && styles && swap.from.key !== state.key)
    slots.push({ ...swap.from, style: { ...MOVING, ...styles.from } });
  if (state.kept && slots.every((x) => x.key !== state.kept?.key))
    slots.push({ ...state.kept, style: KEPT });
  // Always in the same order: a node that is moved loses its scroll position
  // and its layout. Which one is on top is up to z-index.
  slots.sort((a, b) => (a.key < b.key ? -1 : 1));

  return (
    <div
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {slots.map((slot) => (
        <div
          // Keyed by the page's own key, whether it is arriving, on screen,
          // leaving or kept: React keeps that instance instead of mounting a
          // second copy — which re-ran a leaving page's fetches (a novel's
          // scrape) and dropped its scroll position.
          key={slot.key}
          aria-hidden={slot.key !== state.key || undefined}
          inert={slot.style === KEPT}
          style={{ ...slotBase, background, ...slot.style }}
        >
          {slot.node}
        </div>
      ))}
      {styles?.shade && <div key="shade" style={styles.shade} />}
    </div>
  );
}

const slotBase: CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "flex",
  flexDirection: "column",
  minHeight: 0,
};

/** Layers of their own for the length of the move, so nothing is repainted
 *  on the way. Only while moving: kept on, it would trap a page's dialogs
 *  under the bottom bar. */
const MOVING: CSSProperties = { willChange: "transform, opacity" };

/** Out of sight and out of the way, with its layout kept for the return:
 *  `display: none` would throw that away, and it is most of the cost. */
const KEPT: CSSProperties = {
  visibility: "hidden",
  contentVisibility: "hidden",
  pointerEvents: "none",
};

function slotStyles(
  mode: Mode,
  running: boolean,
  layout: Layout,
): {
  from: CSSProperties;
  to: CSSProperties;
  /** A shade between the two pages: last in the DOM on the lower page's
   *  level, so over that one and under the other, and moving with it. An
   *  overlay's opacity, not a brightness filter, which repaints the whole
   *  page every frame. */
  shade?: CSSProperties;
} {
  const phone = layout === "mobile";
  const ease = (value: string) => (running ? value : "none");

  if (mode === "main" && !phone)
    return {
      // Left as it is under the new page: fading both would let the window
      // show through half-way.
      from: { zIndex: Z_LOCAL.base, pointerEvents: "none" },
      to: {
        zIndex: Z_LOCAL.raised,
        opacity: running ? 1 : 0,
        transition: ease(`opacity ${MS.desktop.main}ms ${EASE.out}`),
      },
    };
  if (mode === "main") {
    const ms = MS[layout].main;
    const wait = OUT_MS - 20;
    return {
      from: {
        zIndex: Z_LOCAL.base,
        pointerEvents: "none",
        opacity: running ? 0 : 1,
        transition: ease(`opacity ${OUT_MS}ms ease-in`),
      },
      to: {
        zIndex: Z_LOCAL.raised,
        opacity: running ? 1 : 0,
        transform: running ? "none" : "scale(0.94)",
        transition: ease(
          `opacity ${ms - wait}ms ${EASE.settle} ${wait}ms, transform ${ms}ms ${EASE.settle}`,
        ),
      },
    };
  }

  const back = mode === "back";
  // Leaving is quicker than arriving: the reader has finished with the page.
  const ms = MS[layout][back ? "back" : "sub"];
  const curve = back ? EASE.leave : EASE.enter;
  // "Open" is the deeper page on top, the other stepped back.
  const open = back ? !running : running;
  const upper: CSSProperties = {
    zIndex: Z_LOCAL.raised,
    opacity: open ? 1 : 0,
    transform: open ? "none" : phone ? "translateY(14%)" : "scale(0.97)",
    // Solid early on the way in, so the two pages' text is not read through
    // each other for long. On the way out it fades for the whole of the move:
    // cut short, the page is seen to vanish part-way down.
    transition: ease(
      `transform ${ms}ms ${curve}, opacity ${
        phone && !back ? "140ms ease-out" : `${ms}ms ${curve}`
      }`,
    ),
  };
  const under: CSSProperties = {
    zIndex: Z_LOCAL.base,
    transform: phone && open ? "scale(0.93)" : "none",
    transition: ease(`transform ${ms}ms ${curve}`),
  };
  const shade: CSSProperties | undefined = phone
    ? {
        position: "absolute",
        inset: 0,
        zIndex: Z_LOCAL.base,
        background: "#000",
        pointerEvents: "none",
        opacity: open ? 0.25 : 0,
        transform: under.transform,
        transition: ease(
          `opacity ${ms}ms ${curve}, transform ${ms}ms ${curve}`,
        ),
      }
    : undefined;
  return back
    ? { from: { ...upper, pointerEvents: "none" }, to: under, shade }
    : { from: { ...under, pointerEvents: "none" }, to: upper, shade };
}
