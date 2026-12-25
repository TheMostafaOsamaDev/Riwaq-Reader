// The import sheet's first step: files, or a folder of them.

import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { addFiles, showFolder } from "../../store/importSheet";
import { chooseBookFiles, chooseBookFolder } from "../../store/library";
import type { Theme } from "../../styles/tokens";
import { Icon } from "../Icon";
import { Heading } from "./parts";

export function ChooseView({ theme }: { theme: Theme }) {
  const { tr } = useI18n();
  const [failed, setFailed] = useState(false);
  // The system's picker is on top while this waits, so nothing shows busy.
  const ask = async (choose: () => Promise<void>) => {
    setFailed(false);
    try {
      await choose();
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn("[importSheet] picker failed:", e);
      setFailed(true);
    }
  };
  const files = () =>
    ask(async () => {
      const paths = await chooseBookFiles();
      if (paths) addFiles(paths.map((path) => ({ path })));
    });
  const folder = () =>
    ask(async () => {
      const chosen = await chooseBookFolder();
      if (chosen) showFolder(chosen);
    });
  return (
    <>
      <Heading title={tr("importSheet.title")} />
      <div
        style={{
          display: "grid",
          gap: 10,
          padding: "0 20px calc(var(--safe-bottom) + 20px)",
        }}
      >
        <Choice
          theme={theme}
          icon="doc"
          title={tr("importSheet.files")}
          detail={tr("importSheet.filesDetail")}
          onClick={files}
        />
        <Choice
          theme={theme}
          icon="folder"
          title={tr("importSheet.folder")}
          detail={tr("importSheet.folderDetail")}
          onClick={folder}
        />
        {failed && (
          <div role="alert" style={{ fontSize: 13, color: theme.danger }}>
            {tr("importSheet.pickFailed")}
          </div>
        )}
      </div>
    </>
  );
}

function Choice({
  theme,
  icon,
  title,
  detail,
  onClick,
}: {
  theme: Theme;
  icon: "doc" | "folder";
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        minHeight: 74,
        padding: "10px 18px",
        border: `0.5px solid ${theme.ruleStrong}`,
        borderRadius: 16,
        background: "transparent",
        color: theme.ink,
        fontFamily: "inherit",
        textAlign: "start",
        cursor: "pointer",
      }}
    >
      <Icon name={icon} size={24} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15.5, fontWeight: 500 }}>
          {title}
        </span>
        <span style={{ display: "block", fontSize: 13, color: theme.muted }}>
          {detail}
        </span>
      </span>
    </button>
  );
}
