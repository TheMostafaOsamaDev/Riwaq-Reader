// The books arriving, one row each, and then how it went.

import { formatNum } from "../../i18n";
import { knownErrorLabel } from "../../i18n/statusLabels";
import { useI18n } from "../../i18n/useI18n";
import {
  chooseMore,
  closeImportSheet,
  type ImportRow,
  isSettled,
} from "../../store/importSheet";
import type { Theme } from "../../styles/tokens";
import { Button } from "../Button";
import { ImportRowView } from "./ImportRowView";
import { Footer, Heading } from "./parts";

export function BooksView({
  theme,
  rows,
  running,
  onOpenBook,
}: {
  theme: Theme;
  rows: readonly ImportRow[];
  running: boolean;
  onOpenBook: (bookId: string) => void;
}) {
  const { tr, locale } = useI18n();
  const num = (n: number) => formatNum(n, locale);
  const settled = rows.filter(isSettled).length;
  const count = (s: ImportRow["status"]) =>
    rows.filter((r) => r.status === s).length;
  const added = count("added");
  const failed = count("failed");

  const title = running
    ? tr("importSheet.adding", {
        i: num(Math.min(settled + 1, rows.length)),
        n: num(rows.length),
      })
    : [
        added > 0 && tr("importSheet.added", { n: num(added) }),
        failed > 0 && tr("importSheet.failed", { n: num(failed) }),
      ]
        .filter(Boolean)
        .join(tr("bgImport.sep")) || tr("importSheet.noneAdded");

  return (
    <>
      <Heading title={title} />
      <ul style={{ listStyle: "none", margin: 0, padding: "0 20px" }}>
        {rows.map((r) => (
          <ImportRowView
            key={r.id}
            theme={theme}
            row={r}
            error={
              r.error === undefined
                ? undefined
                : (knownErrorLabel(r.error, tr) ?? tr("importSheet.unreadable"))
            }
            onOpenBook={onOpenBook}
          />
        ))}
      </ul>
      <Footer theme={theme}>
        {running ? (
          <Button
            theme={theme}
            variant="outline"
            size="lg"
            fullWidth
            onClick={closeImportSheet}
          >
            {tr("importSheet.hide")}
          </Button>
        ) : (
          <>
            <Button
              theme={theme}
              variant="outline"
              size="lg"
              fullWidth
              onClick={chooseMore}
            >
              {tr("importSheet.more")}
            </Button>
            <Button
              theme={theme}
              size="lg"
              fullWidth
              onClick={closeImportSheet}
            >
              {tr("importSheet.done")}
            </Button>
          </>
        )}
      </Footer>
    </>
  );
}
