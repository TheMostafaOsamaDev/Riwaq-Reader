// Which websites the results come from, on the phone: a switch per website.
// The results change under the sheet as the switches do.

import { useI18n } from "../../i18n/useI18n";
import {
  clearSites,
  selectAllSites,
  toggleSite,
} from "../../sources/globalSearch";
import { FONT_STACKS, type Theme } from "../../styles/tokens";
import { Button } from "../Button";
import { useFormat } from "../profile/format";
import { LanguageChips } from "../SiteFilterBar";
import { SourceIcon } from "../SourceIcon";
import { SwitchRow } from "../Switch";
import { type Site, useSites } from "./useSites";

export function SitesSheet({
  theme,
  onDone,
}: {
  theme: Theme;
  onDone: () => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const { sites, languages } = useSites();
  const ids = sites.map((s) => s.meta.id);
  const hint = (s: Site) => {
    // Kept while a website is off, so its row does not jump under the thumb.
    if (!s.status) return undefined;
    if (s.status === "waiting") return tr("store.search.waiting");
    if (s.status === "failed") return tr("store.search.noAnswer");
    return tr(
      s.count === 1 ? "store.search.countOne" : "store.search.countOther",
      {
        n: f.num(s.count),
      },
    );
  };
  const small = { minHeight: 44, paddingInline: 14 };
  return (
    <div
      style={{
        fontFamily: FONT_STACKS.sans,
        paddingBlock: "4px max(16px, calc(var(--safe-bottom) + 8px))",
        paddingInline: 20,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <span style={{ flex: 1, fontSize: 17, fontWeight: 600 }}>
          {tr("store.search.websites")}
        </span>
        <Button
          theme={theme}
          variant="secondary"
          size="sm"
          style={small}
          disabled={sites.every((s) => s.on)}
          onClick={() => selectAllSites(ids)}
        >
          {tr("store.search.selectAll")}
        </Button>
        <Button
          theme={theme}
          variant="secondary"
          size="sm"
          style={small}
          disabled={sites.every((s) => !s.on)}
          onClick={() => clearSites(ids)}
        >
          {tr("store.search.clearAll")}
        </Button>
      </div>
      {languages.languages.length > 1 && (
        <div style={{ marginBottom: 6 }}>
          <LanguageChips theme={theme} filter={languages} />
        </div>
      )}
      {sites.map((s) => (
        <div
          key={s.meta.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 13,
            minHeight: 60,
            borderBottom: `1px solid ${theme.rule}`,
          }}
        >
          <SourceIcon
            theme={theme}
            iconUrl={s.meta.iconUrl}
            size={34}
            radius={8}
            glyphSize={18}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <SwitchRow
              theme={theme}
              label={s.meta.name}
              hint={hint(s)}
              on={s.on}
              onChange={() => toggleSite(s.meta.id)}
            />
          </div>
        </div>
      ))}
      <Button
        theme={theme}
        size="lg"
        style={{ width: "100%", minHeight: 48, marginTop: 16 }}
        onClick={onDone}
      >
        {tr("store.search.done")}
      </Button>
    </div>
  );
}
