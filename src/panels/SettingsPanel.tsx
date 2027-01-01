// Reader quick-adjust panel — the in-reader surface for on-the-fly appearance
// changes, for BOTH reader families:
//
//   variant "reflow" (EPUB / scraped novels) → typography controls
//   variant "fixed"  (PDF / DOCX)            → flow / fit / tint / zoom
//
// Everything around those controls — the shell, the language row, the theme
// row, the "All settings" footer — is shared, so the two readers can't drift
// into feeling like different apps. The text-colour row under Theme is shared
// too, except on a PDF: its pages are pictures, so only a DOCX (whose pages
// are real text) gets it on the fixed variant. The controls themselves come from
// components/SettingsSection.tsx, the same module the full Settings page
// renders from (same components, same `Tweaks` state).

import { Icon } from "../components/Icon";
import {
  ActionRow,
  Field,
  FixedPageControls,
  LanguageField,
  ReaderThemeField,
  ReadingControls,
  SegRow,
  TextColorField,
} from "../components/SettingsSection";
import type { Theme, ThemeKey } from "../styles/tokens";
import {
  categoryDefault,
  type ReaderThemeSelection,
} from "../styles/readerThemes";
import type { Tweaks } from "../types/reader";
import { PanelShell } from "./PanelShell";
import { useI18n } from "../i18n/useI18n";
import type { UiLangPref } from "../i18n";

interface BaseProps {
  theme: Theme;
  themeKey: ThemeKey;
  /** DOCX only — current reading mode, and the switch. Omitted for every
   *  other format, which is what keeps the row off a PDF's panel.
   *
   *  This lives on the SHARED panel deliberately: both the fixed reader and
   *  the reflow reader render this component, so one row gives both of them
   *  the toggle. Putting it in the fixed reader alone would make flowing
   *  text a one-way door with no way back. */
  docxMode?: "pages" | "flow";
  onDocxModeChange?: (mode: "pages" | "flow") => void;
  /** This book's reader theme and its setter. The reader theme is per book and
   *  independent of the app's global appearance; this panel is where it's
   *  chosen (replacing the old global theme row, which now lives only in the
   *  full Settings page as "App appearance"). Optional only so test harnesses
   *  can mount the panel without a book; every real reader passes both, and
   *  when omitted the picker falls back to the category's default + a no-op. */
  readerThemeSel?: ReaderThemeSelection;
  /** The page's own theme where it differs from the panel's: a PDF or DOCX
   *  wears its theme on the page only, and the reader around it, this panel
   *  included, wears the app's. `themeKey` is then the page's too. */
  pageTheme?: Theme;
  onReaderThemeChange?: (sel: ReaderThemeSelection) => void;
  t: Tweaks;
  setTweak: <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void;
  onClose?: () => void;
  width?: number | string;
  side?: "left" | "right";
  /** Surface mobile-only fields (e.g. tap-to-turn-pages) and size touch
      targets for a finger. The desktop reader doesn't show the mobile-only
      fields because they have no effect there. */
  mobile?: boolean;
  /** Navigate to the full Settings page. When provided, a footer link is shown. */
  onOpenFullSettings?: () => void;
}

/** `zoom` is per-session viewer state owned by FixedPageReader rather than a
 *  `Tweaks` field, so the fixed variant takes it explicitly — and the union
 *  makes omitting it a compile error. */
type Props =
  | (BaseProps & { variant?: "reflow"; zoom?: never; onZoomChange?: never })
  | (BaseProps & {
      variant: "fixed";
      zoom: number;
      onZoomChange: (next: number) => void;
    });

export function SettingsPanel(props: Props) {
  const {
    theme,
    t,
    setTweak,
    onClose,
    width,
    side = "right",
    mobile,
    onOpenFullSettings,
    docxMode,
    onDocxModeChange,
    readerThemeSel,
    onReaderThemeChange,
    pageTheme,
  } = props;
  const { tr } = useI18n();
  // Narrow off `props` (not a destructured copy) so TypeScript carries the
  // discriminant into the branch below and knows `zoom` is present there.
  const fixed = props.variant === "fixed";
  return (
    <PanelShell
      theme={theme}
      title={tr("settings.title")}
      subtitle={fixed ? tr("settings.subtitle.fixed") : tr("settings.subtitle")}
      onClose={onClose}
      icon={<Icon name="type" size={14} />}
      width={width}
      side={side}
    >
      <LanguageField
        theme={theme}
        value={t.uiLang}
        onChange={(v: UiLangPref) => setTweak("uiLang", v)}
      />
      <ReaderThemeField
        theme={theme}
        sel={readerThemeSel ?? categoryDefault(props.themeKey)}
        onChange={onReaderThemeChange ?? (() => {})}
        // A fixed page takes the four main themes and no more: the named
        // ones differ in their text and link colours, which it can't show.
        mainOnly={fixed}
      />
      {(!fixed || docxMode != null) && (
        <TextColorField
          theme={theme}
          pageTheme={pageTheme}
          themeKey={props.themeKey}
          picks={t.textColor}
          fontFamily={t.fontFamily}
          onChange={(v) => setTweak("textColor", v)}
        />
      )}
      {docxMode && onDocxModeChange && (
        <Field label={tr("settings.docxLayout")} theme={theme}>
          <SegRow<"pages" | "flow">
            theme={theme}
            value={docxMode}
            onChange={onDocxModeChange}
            options={[
              { value: "pages", label: tr("settings.docxLayout.pages") },
              { value: "flow", label: tr("settings.docxLayout.flow") },
            ]}
          />
          <div
            style={{
              marginTop: 8,
              fontSize: 12,
              lineHeight: 1.5,
              color: theme.muted,
            }}
          >
            {tr("settings.docxLayout.hint")}
          </div>
        </Field>
      )}
      {props.variant === "fixed" ? (
        <FixedPageControls
          typography={docxMode != null}
          theme={theme}
          t={t}
          setTweak={setTweak}
          zoom={props.zoom}
          onZoomChange={props.onZoomChange}
          mobile={mobile}
        />
      ) : (
        <ReadingControls
          theme={theme}
          t={t}
          setTweak={setTweak}
          showPageTurn={!mobile}
        />
      )}
      {onOpenFullSettings && (
        <ActionRow
          theme={theme}
          icon={<Icon name="settings" size={16} />}
          label={tr("settings.openFull")}
          hint={tr("settings.openFull.hint")}
          onClick={onOpenFullSettings}
          trailing={
            <Icon
              name="chevronR"
              size={16}
              className="rtl-flip-x"
              style={{ color: theme.muted }}
            />
          }
        />
      )}
    </PanelShell>
  );
}
