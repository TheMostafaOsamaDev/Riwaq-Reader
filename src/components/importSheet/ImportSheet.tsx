// Adding books on the phone, in one bottom sheet: choose files or a folder,
// pick from what the folder holds, then watch each book arrive. The run is
// store/importSheet.ts; hiding the sheet leaves it going, and the + button's
// ring brings it back.

import { useI18n } from "../../i18n/useI18n";
import { closeImportSheet, useImportSheet } from "../../store/importSheet";
import { FONT_STACKS, type Theme, onPanel } from "../../styles/tokens";
import { MobileSheet } from "../MobileSheet";
import { BooksView } from "./BooksView";
import { ChooseView } from "./ChooseView";
import { FolderView } from "./FolderView";

interface Props {
  theme: Theme;
  onOpenBook: (bookId: string) => void;
}

export function ImportSheet({ theme: page, onOpenBook }: Props) {
  const theme = onPanel(page);
  const { tr } = useI18n();
  const { open, view, folder, rows, running } = useImportSheet();
  return (
    <MobileSheet
      theme={theme}
      open={open}
      onClose={closeImportSheet}
      label={tr("importSheet.title")}
      fitContent
    >
      <div style={{ fontFamily: FONT_STACKS.sans, color: theme.ink }}>
        {view === "choose" ? (
          <ChooseView theme={theme} />
        ) : view === "folder" && folder ? (
          <FolderView theme={theme} folder={folder} />
        ) : (
          <BooksView
            theme={theme}
            rows={rows}
            running={running}
            onOpenBook={onOpenBook}
          />
        )}
      </div>
    </MobileSheet>
  );
}
