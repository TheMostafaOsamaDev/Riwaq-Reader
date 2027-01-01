import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "../Icon";
import {
  type DownloadJob,
  getState as getQueueState,
  isActive,
  isUserJob,
  subscribe as subscribeToQueue,
} from "../../store/downloadQueue";
import { Spinner } from "../Spinner";
import { useImportIndicator } from "../../store/importIndicator";
import { setMinimized } from "../../store/importProgress";
import { getImportSheet, openImportSheet } from "../../store/importSheet";
import type { Theme } from "../../styles/tokens";
import { useI18n } from "../../i18n/useI18n";
import { flowInput, useAndroidUpdateSelect } from "../../store/androidUpdate";
import { attentionDot } from "../../store/updateFlow";
import type { LibraryTab } from "./tabs";
import type { HomeBarStyle } from "../../types/reader";
import {
  indicatorBaseStyle,
  useSlidingIndicator,
} from "../../hooks/useSlidingIndicator";
import { EASE, MOTION, useReducedMotion } from "../../styles/motion";
import { afterNextPaint } from "../../lib/afterNextPaint";
import { withAlpha, Z_LOCAL } from "../../styles/tokens";
import { profile } from "../../profile/profileStore";
import { ProfilePicture } from "../profile/ProfilePicture";

export interface MobileBottomNavProps {
  theme: Theme;
  importing: boolean;
  tab: LibraryTab;
  shelvesActive: boolean;
  onOpenShelves: () => void;
  onSetStore: () => void;
  onOpenQueue: () => void;
  onImport: () => void;
  onOpenProfile: () => void;
  /** Which bar to draw (Settings ▸ Appearance). The default when omitted. */
  style?: HomeBarStyle;
  /** The Library tab: the whole library, from any other tab. */
  onGoLibrary: () => void;
  /** The tab on screen. Downloads and Profile are tabs of the phone shell
   *  too, so this cannot be worked out from `tab` alone. */
  current: NavKey;
  /** Which of the two home tabs — the library or the store — the user is on,
   *  or will return to. Unlike `current`, this stays put while Downloads or
   *  Profile is open, so the switch bar keeps its toggle on the right side
   *  instead of emptying out. */
  homeTab: "library" | "store";
}

/** Every style is exactly this tall. The update pill and its toasts float a
 *  fixed distance above the bar (components/update/parts.tsx), so a style
 *  that grew would put the bar under them. */
export const HOME_BAR_HEIGHT = 75;

/** The phone home screen's navigation, in the style the reader picked. */
export function MobileBottomNav(props: MobileBottomNavProps) {
  switch (props.style ?? "switch") {
    case "raised":
      return <RaisedNav {...props} />;
    case "switch":
      return <SwitchNav {...props} />;
    case "expanding":
      return <ExpandingNav {...props} />;
  }
}

function showRunningImport() {
  if (getImportSheet().running) openImportSheet();
  else setMinimized(false);
}

export interface NavFabButtonProps {
  theme: Theme;
  importing: boolean;
  onClick: () => void;
  /** Diameter. 50 in the classic bar; the header copy is smaller. */
  size?: number;
  /** "ink" is the classic filled button; "accent" the dock's copper one. */
  tone?: "ink" | "accent";
  /** A ring in the page colour, for a button raised out of the bar's edge. */
  ring?: boolean;
}

export function NavFabButton({
  theme,
  importing,
  onClick,
  size = 50,
  tone = "ink",
  ring = false,
}: NavFabButtonProps) {
  // The focal action — filled + slightly larger than the outlined siblings
  // (50px vs 38px) + a soft drop shadow so it reads as the primary
  // affordance. Sits flush with the bar rather than protruding above it.
  //
  // While an import runs this is the *only* progress indicator in the app,
  // so it stays tappable: a tap opens what is being imported (the sheet, or
  // the stepper for a Store book) instead of the choice of files.
  // `useImportIndicator` also picks up Store imports, which never reach this
  // component's `importing` prop.
  const { tr } = useI18n();
  const ind = useImportIndicator(importing);
  const details = ind.action === "details";
  const label = details
    ? tr("import.progress.openDetails")
    : ind.busy
      ? tr("sidebar.importing")
      : tr("library.importEpub");
  return (
    <button
      onClick={details ? showRunningImport : onClick}
      disabled={ind.action === "none"}
      aria-label={label}
      aria-busy={ind.busy || undefined}
      title={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        border: ring ? `4px solid ${theme.bg}` : "none",
        background: tone === "accent" ? theme.accent : theme.ink,
        color: tone === "accent" ? theme.onAccent : theme.bg,
        cursor: ind.action === "none" ? "progress" : "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow:
          tone === "accent"
            ? `0 8px 20px ${withAlpha(theme.accent, 0.38)}`
            : `0 3px 10px ${theme.shadow}`,
        // Dimmed only while it genuinely can't be pressed. A tappable
        // control at 0.6 reads as disabled.
        opacity: ind.action === "none" ? 0.6 : 1,
        flexShrink: 0,
      }}
    >
      {ind.busy ? (
        // Determinate whenever the pipeline has a real ratio — a 200 MB book
        // takes long enough that a bare spinner reads as a hang.
        <Spinner
          size={22}
          strokeWidth={2.5}
          {...(ind.ratio === null ? {} : { value: ind.ratio })}
        />
      ) : (
        <Icon name="plus" size={20} />
      )}
    </button>
  );
}

/** Badge count = work the user might want to address. That includes
 *  jobs that were interrupted by the app dying mid-flight — the
 *  Downloads page is where they Retry, so the badge should advertise
 *  it. Done / cancelled / errored without retry intent don't count. */
export function activeJobCount(s: { jobs: DownloadJob[] }): number {
  let n = 0;
  for (const j of s.jobs) {
    if (isUserJob(j) && (isActive(j) || j.status === "interrupted")) n++;
  }
  return n;
}

// ── The other styles ────────────────────────────────────────────────────────
//
// Each is HOME_BAR_HEIGHT tall, carries the same downloads count and update
// dot as the classic bar, and keeps the import button's progress state (it
// is the same NavFabButton, wherever it sits). The styles without an import
// button here put it in the header instead — see MobileLibrary.

/** "profile" holds Settings too, which opens from it. */
export type NavKey = "library" | "store" | "downloads" | "profile";
/** The four destinations, in bar order. */
const NAV_KEYS: readonly NavKey[] = [
  "library",
  "store",
  "downloads",
  "profile",
];
const NAV_ICON = {
  library: "book",
  store: "globe",
  downloads: "download",
  profile: "person",
} as const;
const NAV_LABEL = {
  library: "sidebar.library",
  store: "sidebar.store",
  downloads: "sidebar.downloads",
  profile: "sidebar.profile",
} as const;

type HomeBarNav = ReturnType<typeof useHomeBarNav>;

/** How many downloads want attention, kept current. `enabled` false skips
 *  the subscription (a button that shows no count). */
function useQueuedCount(enabled = true): number {
  const [n, setN] = useState(() => activeJobCount(getQueueState()));
  useEffect(() => {
    if (!enabled) return;
    return subscribeToQueue((s) => setN(activeJobCount(s)));
  }, [enabled]);
  return n;
}

/** The longest the bar shows a tap the app has not followed. */
const TAP_HOLD_MS = 1000;

/** The tab to show as chosen: the tapped one at once, before its page exists.
 *  Building a page can take a phone a tenth of a second or more, and the bar
 *  used to sit still until that was over. */
function useTappedTab(current: NavKey) {
  const [tapped, setTapped] = useState<NavKey | null>(null);
  const callOff = useRef<(() => void) | null>(null);
  // Arrived, or it never will (Back already took the reader elsewhere).
  useEffect(() => {
    if (tapped === null) return;
    if (tapped === current) {
      setTapped(null);
      return;
    }
    const t = window.setTimeout(() => setTapped(null), TAP_HOLD_MS);
    return () => window.clearTimeout(t);
  }, [tapped, current]);
  const tap = useCallback((k: NavKey, go: () => void) => {
    // A second tap before the first has been followed replaces it.
    callOff.current?.();
    setTapped(k);
    callOff.current = afterNextPaint(() => {
      callOff.current = null;
      go();
    });
  }, []);
  return { shown: tapped ?? current, tap };
}

function go(p: MobileBottomNavProps, k: NavKey) {
  if (k === "library") p.onGoLibrary();
  // Not the classic globe's toggle: tapping the tab you are on stays.
  else if (k === "store") {
    if (p.current !== "store") p.onSetStore();
  } else if (k === "downloads") p.onOpenQueue();
  else p.onOpenProfile();
}

/** What the bar needs to know and do, the same for every style. */
function useHomeBarNav(p: MobileBottomNavProps) {
  const updateDot = useAndroidUpdateSelect((s) => attentionDot(flowInput(s)));
  const queued = useQueuedCount();
  const { shown, tap } = useTappedTab(p.current);
  const isActive = (k: NavKey) => shown === k;
  // The tap runs after a paint, by when the props may be newer.
  const latest = useRef(p);
  latest.current = p;
  const act = (k: NavKey) => tap(k, () => go(latest.current, k));
  const { tr } = useI18n();
  /** The button's accessible name; Profile says when an update waits. */
  const aria = (k: NavKey) =>
    k === "profile" && updateDot
      ? tr("sidebar.profileUpdate")
      : tr(NAV_LABEL[k]);
  return { act, isActive, aria, updateDot, queued };
}

/** Every style's frame. Transparent: the bar floats over the page on the
 *  phone shell's frosted glass (MobileLibrary), which also draws the top
 *  hairline, the same glass as the reader's bars. */
const BAR_BASE: CSSProperties = {
  flexShrink: 0,
  position: "relative",
  height: HOME_BAR_HEIGHT,
  boxSizing: "border-box",
  background: "transparent",
};

/** The downloads count, or the update dot, pinned to an icon's corner. */
function Marks({
  theme,
  k,
  queued,
  updateDot,
}: {
  theme: Theme;
  k: NavKey;
  queued: number;
  updateDot: boolean;
}) {
  if (k === "downloads" && queued > 0) {
    return (
      <span
        style={{
          position: "absolute",
          top: -7,
          insetInlineEnd: -10,
          minWidth: 17,
          height: 17,
          padding: "0 4px",
          borderRadius: 9,
          background: theme.ink,
          color: theme.bg,
          fontSize: 10,
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1,
          border: `2px solid ${theme.bg}`,
        }}
      >
        {queued > 99 ? "99+" : queued}
      </span>
    );
  }
  if (k === "profile" && updateDot) {
    return (
      <span
        data-update-dot
        aria-hidden="true"
        style={{
          position: "absolute",
          top: -3,
          insetInlineEnd: -3,
          width: 9,
          height: 9,
          borderRadius: "50%",
          background: theme.danger,
          boxShadow: `0 0 0 2px ${theme.bg}`,
        }}
      />
    );
  }
  return null;
}

/** An icon with its marks, sized for the bar. */
function NavGlyph({
  theme,
  k,
  nav,
  size = 19,
  picture = 30,
}: {
  theme: Theme;
  k: NavKey;
  nav: HomeBarNav;
  size?: number;
  /** The reader's picture, in place of the profile icon: a photo needs more
   *  room than a glyph to be made out. */
  picture?: number;
}) {
  const pictureSrc = profile.useSelect((s) => s.pictureSrc);
  const pictureAt = profile.useSelect((s) => s.data.pictureAt);
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      {k === "profile" && pictureSrc ? (
        <ProfilePicture src={pictureSrc} at={pictureAt} size={picture} />
      ) : (
        <Icon name={NAV_ICON[k]} size={size} />
      )}
      <Marks
        theme={theme}
        k={k}
        queued={nav.queued}
        updateDot={nav.updateDot}
      />
    </span>
  );
}

/** Which item the sliding indicator sits under. */
function activeKey(nav: HomeBarNav): NavKey | null {
  return NAV_KEYS.find((k) => nav.isActive(k)) ?? null;
}

/** The travelling indicator: under the items, never in the way of a tap.
 *  Its colour and shape are the style's; its position is the hook's. */
function Indicator({
  slide,
  style,
}: {
  slide: { indicatorRef: Ref<HTMLDivElement> };
  style: CSSProperties;
}) {
  return (
    <div
      ref={slide.indicatorRef}
      aria-hidden
      style={{ ...indicatorBaseStyle, zIndex: Z_LOCAL.under, ...style }}
    />
  );
}

/** Content colour for an item, eased to match its selection arriving — the
 *  same 200ms the filter pills use. */
const inkTransition = "color 200ms ease";
/** Material's emphasized-decelerate: fast out of the gate, gentle landing. */
const EMPHASIZED_DECEL = "cubic-bezier(0.05, 0.7, 0.1, 1)";

// Each style moves its selection its own way:
//   raised    — the icon lifts and a dot glides under the label
//   switch    — the thumb glides across and lands softly
//   expanding — the tab widens and its name unrolls

/** One line height for every tab label, so a label in a button and one in a
 *  plain column (Raised's "Add") share a baseline. */
const LABEL_LINE = "15px";

/** An icon over its name. `children` decorates the 58x30 icon slot (the
 *  labelled style's pill); `lift` raises the icon a little (raised style). */
function TabWithLabel({
  k,
  nav,
  theme,
  children,
  lift = false,
  labelRef,
}: {
  k: NavKey;
  nav: HomeBarNav;
  theme: Theme;
  children?: ReactNode;
  lift?: boolean;
  labelRef?: Ref<HTMLSpanElement>;
}) {
  const { tr } = useI18n();
  const reduced = useReducedMotion();
  const on = nav.isActive(k);
  return (
    <button
      type="button"
      onClick={() => nav.act(k)}
      aria-current={on ? "page" : undefined}
      aria-label={nav.aria(k)}
      style={{
        position: "relative",
        zIndex: Z_LOCAL.base,
        border: "none",
        background: "transparent",
        cursor: "pointer",
        display: "grid",
        justifyItems: "center",
        gap: 4,
        padding: "4px 0",
        fontFamily: "inherit",
        fontSize: 11.5,
        lineHeight: LABEL_LINE,
        fontWeight: on ? 500 : 400,
        color: on ? theme.ink : theme.chromeInk,
        transition: inkTransition,
        minWidth: 0,
      }}
    >
      <span
        style={{
          position: "relative",
          width: 58,
          height: 30,
          display: "grid",
          placeItems: "center",
        }}
      >
        {children}
        <span
          style={{
            position: "relative",
            display: "inline-flex",
            transform: lift && on ? "translateY(-3px)" : "none",
            transition: reduced
              ? "none"
              : `transform 280ms ${EMPHASIZED_DECEL}`,
          }}
        >
          <NavGlyph theme={theme} k={k} nav={nav} />
        </span>
      </span>
      <span
        ref={labelRef}
        style={{
          maxWidth: "100%",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {tr(NAV_LABEL[k])}
      </span>
    </button>
  );
}

/** A four-tab layout with names, and Add raised out of the middle. The
 *  selected tab's icon lifts and a small dot glides along under the labels
 *  to it. */
function RaisedNav(p: MobileBottomNavProps) {
  const { theme } = p;
  const { tr } = useI18n();
  const nav = useHomeBarNav(p);
  const slide = useSlidingIndicator<NavKey>(activeKey(nav));
  const tab = (k: NavKey) => (
    <TabWithLabel k={k} nav={nav} theme={theme} lift>
      {/* The dot's anchor: a 4px box centred under the icon slot, which the
          indicator measures. */}
      <span
        ref={slide.register(k)}
        aria-hidden
        style={{
          position: "absolute",
          left: "50%",
          bottom: -27,
          width: 4,
          height: 4,
          marginLeft: -2,
        }}
      />
    </TabWithLabel>
  );
  return (
    <nav
      ref={slide.containerRef}
      data-home-bar="raised"
      style={{
        ...BAR_BASE,
        display: "grid",
        gridTemplateColumns: "1fr 1fr 72px 1fr 1fr",
        alignItems: "center",
        padding: "0 4px",
      }}
    >
      <Indicator
        slide={slide}
        style={{ borderRadius: 2, background: theme.ink }}
      />
      {tab("library")}
      {tab("store")}
      {/* Laid out exactly like TabWithLabel — 4px, a 30px slot, a 4px gap,
          the label, 4px — so "Add" shares the other labels' baseline. The
          button hangs from the slot. */}
      <span
        style={{
          position: "relative",
          zIndex: Z_LOCAL.base,
          display: "grid",
          justifyItems: "center",
          gap: 4,
          padding: "4px 0",
          fontSize: 11.5,
          lineHeight: LABEL_LINE,
          color: theme.chromeInk,
        }}
      >
        <span style={{ height: 30 }} />
        {/* Out of the bar's top edge by only 14px: the update pill floats
            centred 20px above the bar (update/parts.tsx), and a button
            raised further would run into it. The bar's top edge sits 8px
            above this column (75px bar, 59px column, centred). */}
        <span
          style={{
            position: "absolute",
            top: -14 - 8,
            left: "50%",
            transform: "translateX(-50%)",
          }}
        >
          <NavFabButton
            theme={theme}
            importing={p.importing}
            onClick={p.onImport}
            size={54}
            ring
          />
        </span>
        <span aria-hidden>{tr("library.nav.add")}</span>
      </span>
      {tab("downloads")}
      {tab("profile")}
    </nav>
  );
}

/** One half of the switch, drawn twice: in its resting colour, and over it in
 *  its chosen one, which fades in and out. Opacity and not `color`: a colour
 *  is repainted by the page's own thread, so it waited for the page being
 *  opened while the thumb, on the compositor, was already across. The curve
 *  and length are the thumb's. */
function SwitchHalf({
  k,
  chosen,
  rest,
  ink,
}: {
  k: "library" | "store";
  chosen: boolean;
  /** Colour when not chosen, and when chosen. */
  rest: string;
  ink: string;
}) {
  const { tr } = useI18n();
  const reduced = useReducedMotion();
  const layer = (on: boolean) => (
    <span
      data-ink
      aria-hidden
      style={{
        gridArea: "1 / 1",
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        color: on ? ink : rest,
        fontWeight: on ? 500 : 400,
        opacity: on === chosen ? 1 : 0,
        transition: reduced
          ? "none"
          : `opacity ${MOTION.fast}ms ${EASE.settle}`,
        willChange: "opacity",
      }}
    >
      <Icon name={NAV_ICON[k]} size={17} />
      <span
        style={{
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {tr(NAV_LABEL[k])}
      </span>
    </span>
  );
  return (
    <>
      {layer(false)}
      {layer(true)}
    </>
  );
}

/** Your books or books to get: one big two-way switch, with Downloads and
 *  Profile either side. The thumb glides across. Import lives in the header.
 *
 *  Downloads and Profile are side-trips, not a third and fourth home: while
 *  one of them is open the switch keeps its thumb on the library/store side
 *  you came from (`homeTab`), so it reads as "you are in Profile, with the
 *  Store behind you" rather than emptying out. Tapping the side button again,
 *  the other side-button, or either half of the switch leaves for that
 *  destination; the system Back (or the page's own back arrow) returns you to
 *  the home the thumb points at. */
function SwitchNav(p: MobileBottomNavProps) {
  const { theme } = p;
  const nav = useHomeBarNav(p);
  const reduced = useReducedMotion();
  // The thumb follows the home tab that is current, and otherwise holds the
  // one the user will return to — so a side-trip never leaves it homeless.
  const homeSide: "library" | "store" = nav.isActive("store")
    ? "store"
    : nav.isActive("library")
      ? "library"
      : p.homeTab;
  // Is a home tab what's actually on screen? When not (Downloads/Profile),
  // the thumb steps back to a quiet outline so the filled side button is the
  // single "you are here", and the thumb only marks where Back will land.
  const homeIsCurrent = nav.isActive("library") || nav.isActive("store");
  const slide = useSlidingIndicator<NavKey, HTMLDivElement>(homeSide, "glide");
  const hasPicture = profile.useSelect((s) => s.pictureSrc !== null);
  const side = (k: NavKey) => {
    const on = nav.isActive(k);
    // The picture is the whole button, so "you are here" is a ring round it.
    const photo = k === "profile" && hasPicture;
    return (
      <button
        type="button"
        onClick={() => nav.act(k)}
        aria-label={nav.aria(k)}
        aria-current={on ? "page" : undefined}
        title={nav.aria(k)}
        // The same single-shot pop the other bars give a newly selected item.
        className={on && !reduced ? "riwaq-nav-pop" : undefined}
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          flexShrink: 0,
          padding: 0,
          border: on || photo ? "none" : `0.5px solid ${theme.ruleStrong}`,
          background: on && !photo ? theme.ink : "transparent",
          color: on ? theme.bg : theme.ink,
          boxShadow:
            on && photo
              ? `0 0 0 2px ${theme.chrome}, 0 0 0 4px ${theme.ink}`
              : "none",
          transition: reduced
            ? "none"
            : "background 200ms ease, color 200ms ease, box-shadow 200ms ease",
          cursor: "pointer",
          display: "grid",
          placeItems: "center",
        }}
      >
        <NavGlyph theme={theme} k={k} nav={nav} size={18} picture={46} />
      </button>
    );
  };
  return (
    <nav
      data-home-bar="switch"
      style={{
        ...BAR_BASE,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "0 14px",
      }}
    >
      {side("downloads")}
      <div
        ref={slide.containerRef}
        style={{
          position: "relative",
          flex: 1,
          minWidth: 0,
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          padding: 4,
          borderRadius: 26,
          background: theme.hover,
          border: `0.5px solid ${theme.rule}`,
        }}
      >
        <Indicator
          slide={slide}
          // On a home tab the selected half takes the theme's primary fill —
          // the same ink every other style selects with. On a side-trip it
          // drops to an outline so it reads as "where Back goes", not "here".
          style={
            homeIsCurrent
              ? {
                  borderRadius: 22,
                  background: theme.ink,
                  boxShadow: `0 1px 4px ${theme.shadow}`,
                }
              : {
                  borderRadius: 22,
                  background: "transparent",
                  boxShadow: `inset 0 0 0 1.5px ${theme.ruleStrong}`,
                }
          }
        />
        {(["library", "store"] as const).map((k) => {
          // The toggle's own selection is the home side; aria-current, though,
          // only marks a half when that half is the page actually on screen.
          const selected = homeSide === k;
          const current = nav.isActive(k);
          return (
            <button
              key={k}
              ref={slide.register(k)}
              type="button"
              onClick={() => nav.act(k)}
              aria-label={nav.aria(k)}
              aria-current={current ? "page" : undefined}
              style={{
                position: "relative",
                zIndex: Z_LOCAL.base,
                height: 42,
                border: "none",
                borderRadius: 22,
                background: "transparent",
                fontFamily: "inherit",
                fontSize: 13.5,
                cursor: "pointer",
                display: "grid",
                alignItems: "center",
                minWidth: 0,
              }}
            >
              <SwitchHalf
                k={k}
                chosen={selected}
                rest={theme.chromeInk}
                ink={homeIsCurrent ? theme.bg : theme.ink}
              />
            </button>
          );
        })}
      </div>
      {side("profile")}
    </nav>
  );
}

/** How wide a name may unroll to in the expanding style. Generous for the
 *  longest label in either language ("Downloads", "التنزيلات"). */
const EXPAND_LABEL_MAX = 110;

/** Icons, except the screen you are on: its tab widens into a filled pill
 *  and its name unrolls beside the icon, while the tab it left narrows back
 *  to an icon. Both tabs animate at once, so the bar trades width between
 *  them. Import lives in the header. */
function ExpandingNav(p: MobileBottomNavProps) {
  const { theme } = p;
  const { tr } = useI18n();
  const nav = useHomeBarNav(p);
  const reduced = useReducedMotion();
  const hasPicture = profile.useSelect((s) => s.pictureSrc !== null);
  const t = (props: string, ms: number) =>
    reduced
      ? "none"
      : props
          .split(",")
          .map((x) => `${x.trim()} ${ms}ms ${EMPHASIZED_DECEL}`)
          .join(", ");
  return (
    <nav
      data-home-bar="expanding"
      style={{
        ...BAR_BASE,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 12px",
      }}
    >
      {NAV_KEYS.map((k) => {
        const on = nav.isActive(k);
        const photo = k === "profile" && hasPicture;
        return (
          <button
            key={k}
            type="button"
            onClick={() => nav.act(k)}
            aria-current={on ? "page" : undefined}
            aria-label={nav.aria(k)}
            style={{
              height: 46,
              minWidth: 46,
              paddingBlock: 0,
              // The picture sits as close to the pill's end as to its edges.
              paddingInlineStart: photo ? 6 : on ? 16 : 13,
              paddingInlineEnd: on ? 18 : photo ? 6 : 13,
              borderRadius: 23,
              border: "none",
              background: on ? theme.ink : "transparent",
              color: on ? theme.bg : theme.chromeInk,
              transition: t("padding, background-color, color", 320),
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "inherit",
              fontSize: 13.5,
              fontWeight: 500,
            }}
          >
            <NavGlyph theme={theme} k={k} nav={nav} size={18} picture={34} />
            {/* Always rendered, clipped to nothing when not selected: the name
                unrolls by widening its box, never by mounting — a mount
                animation is what a webview can skip or freeze. */}
            <span
              aria-hidden={!on}
              style={{
                display: "inline-block",
                overflow: "hidden",
                whiteSpace: "nowrap",
                maxWidth: on ? EXPAND_LABEL_MAX : 0,
                marginInlineStart: on ? 8 : 0,
                opacity: on ? 1 : 0,
                transition: t("max-width, margin, opacity", 320),
              }}
            >
              {tr(NAV_LABEL[k])}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
