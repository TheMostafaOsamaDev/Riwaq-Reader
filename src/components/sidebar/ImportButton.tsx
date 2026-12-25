// Import, in two parts: books, and a folder of them. While an import runs the
// button is its progress, and pressing it opens the details.

import { useI18n } from "../../i18n/useI18n";
import { useImportIndicator } from "../../store/importIndicator";
import {
  setMinimized,
  useAdded,
  useImportProgress,
} from "../../store/importProgress";
import { Icon } from "../Icon";
import { useFormat } from "../profile/format";
import { useJustChanged } from "./parts";

const ADDED_MS = 2600;

export function ImportButton({
  importing,
  onImport,
  onImportFolder,
}: {
  importing: boolean;
  onImport: () => void;
  onImportFolder: () => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  // Reads the shared import store, so a Store import shows here too and a
  // click during a run re-opens the stepper instead of the file picker.
  const ind = useImportIndicator(importing);
  const { files } = useImportProgress();
  const last = useAdded();
  const added = useJustChanged(String(last.seq), ADDED_MS) && !ind.busy;
  const pct = ind.ratio === null ? null : Math.round(ind.ratio * 100);

  return (
    <div className={`sb-import${ind.busy ? " busy" : ""}`}>
      {ind.busy && (
        <span
          aria-hidden="true"
          className="sb-import-fill"
          style={{ width: `${pct ?? 0}%` }}
        />
      )}
      <button
        type="button"
        className="sb-import-main"
        onClick={
          ind.action === "details" ? () => setMinimized(false) : onImport
        }
        disabled={ind.action === "none"}
        aria-busy={ind.busy || undefined}
        title={
          ind.action === "details"
            ? tr("import.progress.openDetails")
            : undefined
        }
      >
        {!ind.busy && (
          <Icon
            key={added ? "check" : "plus"}
            name={added ? "check" : "plus"}
            size={17}
            stroke={2}
            className={added ? "sb-pop" : "sb-plus"}
          />
        )}
        <span className="sb-label">
          {ind.busy
            ? ind.ratio !== null && files && files.of > 1
              ? tr("sidebar.importingCount", {
                  n: f.num(files.at),
                  total: f.num(files.of),
                })
              : tr("sidebar.importing")
            : added
              ? tr("sidebar.imported", { books: f.count(last.count, "book") })
              : tr("sidebar.importBook")}
        </span>
        {ind.busy && pct !== null && (
          <span className="sb-import-pct">{f.num(pct)}%</span>
        )}
      </button>
      {!ind.busy && (
        <button
          type="button"
          className="sb-import-folder"
          onClick={onImportFolder}
          aria-label={tr("sidebar.folderOfBooks")}
          title={tr("sidebar.folderOfBooks")}
        >
          <Icon name="folder" size={17} />
          <span>{tr("sidebar.folder")}</span>
        </button>
      )}
    </div>
  );
}
