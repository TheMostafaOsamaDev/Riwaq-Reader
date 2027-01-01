// The foot of the desktop sidebar: the reader's picture ringed with today's
// goal, their name and minutes, opening Profile; and a gear that goes straight to
// Settings. No box: a hairline sets them off from Import. Profile fills when its
// page is open, as a nav row does; the gear only turns orange, because in
// Settings the solid bar is on the open section.

import { useMemo } from "react";
import { useI18n } from "../../i18n/useI18n";
import { allDays, dayStat, streaks } from "../../profile/activity";
import { activity } from "../../profile/activityStore";
import { profile } from "../../profile/profileStore";
import { useToday } from "../../profile/useToday";
import { MOTION } from "../../styles/motion";
import { type Theme, withAlpha } from "../../styles/tokens";
import { Icon } from "../Icon";
import { useFormat } from "./format";
import { ProfilePicture } from "./ProfilePicture";

const RING = 42;
const STROKE = 2.5;
const RADIUS = RING / 2 - 1.5;
const LENGTH = 2 * Math.PI * RADIUS;
const TRANSITION = `background ${MOTION.fast}ms ease, color ${MOTION.fast}ms ease`;

export function SidebarProfile({
  theme,
  active,
  settingsActive,
  updateDot,
  onOpenProfile,
  onOpenSettings,
}: {
  theme: Theme;
  /** Profile, or its Favorites page, is the open destination. */
  active: boolean;
  settingsActive: boolean;
  /** An app update waits in Settings. */
  updateDot: boolean;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const today = useToday();
  const { data, pictureSrc } = profile.use();
  const { loaded, log } = activity.use();

  const goal = data.goalMinutes * 60;
  const { total } = dayStat(log, today);
  const met = total >= goal;
  const streak = useMemo(
    () => (met ? streaks(allDays(log, today), data.restDays).current : 0),
    [met, log, today, data.restDays],
  );
  const fresh = !data.name && Object.keys(log.days).length === 0;
  const status = !loaded
    ? // A space holds the line, so nothing shifts when the log arrives.
      "\u00a0"
    : !data.track
      ? data.name && tr("sidebar.profile")
      : fresh
        ? tr("sidebar.setUpProfile")
        : met
          ? tr("sidebar.goalMet", { days: f.count(streak, "day") })
          : tr("sidebar.goalToday", {
              n: f.num(Math.floor(total / 60)),
              goal: f.num(data.goalMinutes),
            });
  const part = (on: boolean) => ({
    style: {
      border: 0,
      background: on ? theme.ink : "transparent",
      color: on ? theme.paper : theme.ink,
      font: "inherit",
      cursor: "pointer",
      transition: TRANSITION,
    } as const,
    "aria-current": on ? ("page" as const) : undefined,
    onMouseEnter: (e: { currentTarget: HTMLElement }) => {
      if (on) return;
      e.currentTarget.style.background = theme.hover;
    },
    onMouseLeave: (e: { currentTarget: HTMLElement }) => {
      if (!on) e.currentTarget.style.background = "transparent";
    },
  });
  const profilePart = part(active);
  const settingsPart = part(false);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        marginTop: 10,
        paddingTop: 8,
        borderTop: `1px solid ${theme.rule}`,
      }}
    >
      <button
        {...profilePart}
        type="button"
        onClick={onOpenProfile}
        aria-label={[tr("sidebar.profile"), data.name, status.trim()]
          .filter((s, i, all) => s && all.indexOf(s) === i)
          .join(", ")}
        style={{
          ...profilePart.style,
          flex: 1,
          minWidth: 0,
          height: 52,
          display: "flex",
          alignItems: "center",
          gap: 9,
          padding: "0 7px",
          borderRadius: 10,
          textAlign: "start",
        }}
      >
        <span
          style={{
            position: "relative",
            width: RING,
            height: RING,
            flexShrink: 0,
            display: "grid",
            placeItems: "center",
          }}
        >
          {data.track && (
            <svg
              width={RING}
              height={RING}
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                transform: "rotate(-90deg)",
              }}
            >
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={RADIUS}
                fill="none"
                stroke={withAlpha(theme.accent, 0.25)}
                strokeWidth={STROKE}
              />
              {/* Under a minute a round cap would still draw a dot. */}
              {total >= 60 && (
                <circle
                  data-goal-ring
                  cx={RING / 2}
                  cy={RING / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={theme.accent}
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${LENGTH * Math.min(1, total / goal)} ${LENGTH}`}
                />
              )}
            </svg>
          )}
          {pictureSrc ? (
            <ProfilePicture src={pictureSrc} at={data.pictureAt} size={34} />
          ) : (
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                background: active ? theme.paper : theme.ink,
                color: active ? theme.ink : theme.paper,
                fontSize: 15,
                fontWeight: 500,
              }}
            >
              {[...data.name.trim()][0]?.toLocaleUpperCase() ?? (
                <Icon name="person" size={17} />
              )}
            </span>
          )}
        </span>
        <span style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
          <span
            style={{
              display: "block",
              fontSize: 13.5,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            <bdi>{data.name || tr("sidebar.profile")}</bdi>
          </span>
          {status && (
            <span
              style={{
                display: "block",
                fontSize: 11.5,
                fontVariantNumeric: "tabular-nums",
                color: active ? "inherit" : theme.muted,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {status}
            </span>
          )}
        </span>
      </button>
      <button
        {...settingsPart}
        type="button"
        className="sb-gear"
        aria-current={settingsActive ? "true" : undefined}
        // Already there, whichever section is open.
        onClick={settingsActive ? undefined : onOpenSettings}
        aria-label={tr(
          updateDot ? "sidebar.settingsUpdate" : "sidebar.settings",
        )}
        title={tr("sidebar.settings")}
        style={{
          ...settingsPart.style,
          position: "relative",
          width: 40,
          height: 40,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          padding: 0,
          borderRadius: 10,
          // The orange that reads on this theme, from the sidebar.
          color: settingsActive ? "var(--sb-accent-text)" : theme.ink,
        }}
      >
        <Icon name="settings" size={18} />
        {updateDot && (
          <span
            data-update-dot
            aria-hidden="true"
            style={{
              position: "absolute",
              top: 7,
              insetInlineEnd: 6,
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: theme.danger,
            }}
          />
        )}
      </button>
    </div>
  );
}
