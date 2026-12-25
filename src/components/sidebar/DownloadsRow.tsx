// Downloads in the sidebar. While chapters come in, a ring fills round the
// icon and the row counts them; then it says they are done, or that some need
// another try, which stays until the reader deals with it.

import { useSyncExternalStore } from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  getDownloadProgress,
  subscribeDownloadProgress,
} from "../../store/downloadProgress";
import { useDownloadsStatus } from "../../store/downloadsStatus";
import { Icon } from "../Icon";
import { useFormat } from "../profile/format";

const R = 13;
const LENGTH = 2 * Math.PI * R;

const usePct = () =>
  useSyncExternalStore(
    subscribeDownloadProgress,
    () => getDownloadProgress().pct,
  );

export function DownloadsRow({
  active,
  onClick,
}: {
  active: boolean;
  onClick: () => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const s = useDownloadsStatus();
  const pct = usePct();
  const starting = s.kind === "active" && s.resolved === 0 && pct < 1;
  const look = starting ? "starting" : s.kind;

  const says =
    s.kind === "idle"
      ? ""
      : s.kind === "done"
        ? tr("sidebar.downloadsDone")
        : s.kind === "attention"
          ? // Failures say more; the page lists both.
            s.failed > 0
            ? tr("downloads.countFailed", { n: f.num(s.failed) })
            : tr("downloads.countInterrupted", { n: f.num(s.stopped) })
          : starting
            ? tr("sidebar.downloadsStarting")
            : s.total === 1
              ? // "0 of 1" says nothing about one long job.
                `${f.num(pct)}%`
              : tr("sidebar.downloadsCount", {
                  n: f.num(s.resolved),
                  total: f.num(s.total),
                });
  // Starting, a short piece of the ring goes round.
  const filled = starting ? 0.12 : s.kind === "active" ? pct / 100 : 1;

  return (
    <button
      type="button"
      title={tr("sidebar.downloads")}
      aria-label={[tr("sidebar.downloads"), says].filter(Boolean).join(", ")}
      aria-current={active ? "page" : undefined}
      data-downloads={look}
      className={`sb-row sb-dl sb-dl-${look}${active ? " on" : ""}`}
      onClick={onClick}
    >
      <span className="sb-dl-icon">
        <Icon name="download" size={18} className="sb-ic sb-ic-download" />
        <Icon name="check" size={14} stroke={2.4} className="sb-dl-check" />
        <Icon name="bang" size={14} stroke={3.2} className="sb-dl-bang" />
        <svg className="sb-ring" viewBox="0 0 30 30" aria-hidden="true">
          <circle cx="15" cy="15" r={R} />
          <circle
            className="v"
            cx="15"
            cy="15"
            r={R}
            strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - filled)}
          />
        </svg>
      </span>
      <span className="sb-label">{tr("sidebar.downloads")}</span>
      <span className="sb-dl-says">{says}</span>
    </button>
  );
}
