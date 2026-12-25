// The books in a chosen folder, all ticked, before any of them is added.

import { useState } from "react";
import { formatNum } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import type { BookFolder } from "../../store/bookFolder";
import { filenameTitle } from "../../store/importName";
import { addFiles, chooseMore } from "../../store/importSheet";
import type { Theme } from "../../styles/tokens";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { SwitchRow } from "../Switch";
import { EdgeText, Footer, Heading } from "./parts";

export function FolderView({
  theme,
  folder,
}: {
  theme: Theme;
  folder: BookFolder;
}) {
  const { tr, locale } = useI18n();
  const num = (n: number) => formatNum(n, locale);
  const inside = folder.files.filter((f) => f.sub).length;
  // A folder with books only in the folders inside it would look empty.
  const [withInside, setWithInside] = useState(
    inside > 0 && inside === folder.files.length,
  );
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const shown = folder.files.filter((f) => withInside || !f.sub);
  const chosen = shown.filter((f) => !off.has(f.path));

  const toggle = (path: string) => {
    const next = new Set(off);
    if (!next.delete(path)) next.add(path);
    setOff(next);
  };

  return (
    <>
      <Heading
        title={
          shown.length === 0
            ? tr("importSheet.folderEmpty")
            : tr(
                shown.length === 1
                  ? "importSheet.foundOne"
                  : "importSheet.foundOther",
                { n: num(shown.length) },
              )
        }
        detail={folder.name}
      >
        {shown.length > 1 && (
          <Button
            theme={theme}
            variant="outline"
            size="sm"
            shape="pill"
            onClick={() =>
              setOff(
                chosen.length > 0
                  ? new Set(shown.map((f) => f.path))
                  : new Set(),
              )
            }
          >
            {tr(
              chosen.length > 0
                ? "importSheet.selectNone"
                : "importSheet.selectAll",
            )}
          </Button>
        )}
      </Heading>
      <div style={{ padding: "0 20px" }}>
        {inside > 0 && (
          <div
            style={{ padding: "6px 0", borderTop: `0.5px solid ${theme.rule}` }}
          >
            <SwitchRow
              theme={theme}
              label={tr("importSheet.inside")}
              on={withInside}
              onChange={setWithInside}
            />
          </div>
        )}
        {shown.map((f) => (
          <CheckRow
            key={f.path}
            theme={theme}
            checked={!off.has(f.path)}
            onChange={() => toggle(f.path)}
            title={filenameTitle(f.name) || f.name}
            detail={f.name.split(".").pop()?.toUpperCase()}
          />
        ))}
      </div>
      <Footer theme={theme}>
        <Button
          theme={theme}
          variant="outline"
          size="lg"
          fullWidth
          onClick={chooseMore}
        >
          {tr("common.back")}
        </Button>
        {shown.length > 0 && (
          <Button
            theme={theme}
            size="lg"
            fullWidth
            disabled={chosen.length === 0}
            onClick={() =>
              addFiles(chosen.map(({ path, name }) => ({ path, name })))
            }
          >
            {tr(
              chosen.length === 1
                ? "importSheet.addOne"
                : "importSheet.addOther",
              { n: num(chosen.length) },
            )}
          </Button>
        )}
      </Footer>
    </>
  );
}

function CheckRow({
  theme,
  checked,
  onChange,
  title,
  detail,
}: {
  theme: Theme;
  checked: boolean;
  onChange: () => void;
  title: string;
  detail?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onChange}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        minHeight: 56,
        padding: "7px 0",
        border: "none",
        borderTop: `0.5px solid ${theme.rule}`,
        background: "transparent",
        color: theme.ink,
        fontFamily: "inherit",
        textAlign: "start",
        cursor: "pointer",
        // A folder can hold thousands: rows off screen cost nothing.
        contentVisibility: "auto",
        containIntrinsicSize: "auto 56px",
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <EdgeText style={{ fontSize: 14.5 }}>{title}</EdgeText>
        {detail && (
          <span style={{ display: "block", fontSize: 12, color: theme.muted }}>
            {detail}
          </span>
        )}
      </span>
      <span
        aria-hidden
        style={{
          width: 24,
          height: 24,
          boxSizing: "border-box",
          borderRadius: 7,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          border: checked ? "none" : `1.5px solid ${theme.muted}`,
          background: checked ? theme.ink : "transparent",
          color: theme.bg,
        }}
      >
        {checked && <Icon name="check" size={15} stroke={2.4} />}
      </span>
    </button>
  );
}
