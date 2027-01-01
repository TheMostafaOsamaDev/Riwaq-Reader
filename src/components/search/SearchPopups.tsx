// What the search page opens over itself: which website to read a novel on,
// and, on the phone, which websites to show. A bottom sheet on the phone, a
// dialog on desktop. Mounted by the Store, outside its sliding pages.

import { useI18n } from "../../i18n/useI18n";
import type { NovelGroup } from "../../sources/globalSearch";
import { getSourceMeta } from "../../sources/registry";
import {
  FONT_STACKS,
  type Theme,
  Z,
  onCard,
  onPanel,
} from "../../styles/tokens";
import { Dialog } from "../Dialog";
import { Icon } from "../Icon";
import { MobileSheet } from "../MobileSheet";
import { SourceIcon } from "../SourceIcon";
import { SitesSheet } from "./SitesSheet";

export type SearchPopup =
  | { kind: "sites" }
  | { kind: "choose"; group: NovelGroup };

type OpenNovel = (sourceId: string, novelUrl: string) => void;

export function SearchPopups({
  theme: page,
  layout,
  popup,
  onClose,
  onOpenNovel,
}: {
  theme: Theme;
  layout: "desktop" | "mobile";
  popup: SearchPopup | null;
  onClose: () => void;
  onOpenNovel: OpenNovel;
}) {
  const theme = layout === "mobile" ? onPanel(page) : onCard(page);
  const { tr } = useI18n();
  const isMobile = layout === "mobile";
  const chooser = popup?.kind === "choose" && (
    <Chooser
      theme={theme}
      group={popup.group}
      onPick={(sourceId, url) => {
        onOpenNovel(sourceId, url);
        onClose();
      }}
    />
  );
  if (isMobile) {
    return (
      <>
        <MobileSheet
          overShell
          theme={theme}
          open={popup?.kind === "sites"}
          onClose={onClose}
          label={tr("store.search.websites")}
          fitContent
        >
          <SitesSheet theme={theme} onDone={onClose} />
        </MobileSheet>
        <MobileSheet
          overShell
          theme={theme}
          open={popup?.kind === "choose"}
          onClose={onClose}
          label={tr("store.search.choose")}
          fitContent
        >
          {chooser}
        </MobileSheet>
      </>
    );
  }
  if (!chooser) return null;
  return (
    <Dialog
      theme={theme}
      zIndex={Z.dialog}
      width={420}
      onClose={onClose}
      label={tr("store.search.choose")}
    >
      {chooser}
    </Dialog>
  );
}

function Chooser({
  theme,
  group,
  onPick,
}: {
  theme: Theme;
  group: NovelGroup;
  onPick: OpenNovel;
}) {
  const { tr } = useI18n();
  return (
    <div
      style={{
        overflowY: "auto",
        fontFamily: FONT_STACKS.sans,
        paddingBlock: "14px max(12px, calc(var(--safe-bottom, 0px) + 8px))",
        paddingInline: 10,
      }}
    >
      <div style={{ padding: "0 10px 10px" }}>
        <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.35 }}>
          {group.title}
        </div>
        <div style={{ fontSize: 13, color: theme.muted, marginTop: 3 }}>
          {tr("store.search.choose")}
        </div>
      </div>
      {group.offers.map(({ sourceId, card }) => {
        const meta = getSourceMeta(sourceId);
        return (
          <button
            key={sourceId}
            type="button"
            onClick={() => onPick(sourceId, card.url)}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = theme.hover;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 13,
              width: "100%",
              minHeight: 56,
              padding: "8px 10px",
              border: 0,
              borderRadius: 10,
              background: "transparent",
              color: theme.ink,
              font: "inherit",
              textAlign: "start",
              cursor: "pointer",
            }}
          >
            <SourceIcon
              theme={theme}
              iconUrl={meta?.iconUrl}
              size={36}
              radius={8}
              glyphSize={18}
            />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{ display: "block", fontSize: 14.5, fontWeight: 500 }}
              >
                {meta?.name ?? sourceId}
              </span>
              {card.subtitle && (
                <span
                  style={{
                    display: "block",
                    marginTop: 1,
                    fontSize: 12.5,
                    color: theme.muted,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {card.subtitle}
                </span>
              )}
            </span>
            <Icon
              name="chevronR"
              size={16}
              className="rtl-flip-x"
              style={{ color: theme.muted, flexShrink: 0 }}
            />
          </button>
        );
      })}
    </div>
  );
}
