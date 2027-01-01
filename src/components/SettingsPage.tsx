// Full Settings page — a top-level view (peer of Library/Reader), not a dialog.
// Opened from the Library sidebar/mobile nav and from the reader's quick-panel.
//
// Layout:
//  - Desktop: a left rail matching the app sidebar's chrome. Opening settings
//    slides the category items in (the "morph"); the content pane shows the
//    active category and slides when you switch. A scoped search box filters
//    settings across categories.
//  - Mobile: a drill-down — a category list; tapping slides its page in with a
//    back arrow. Search at the list level filters across categories.
// Controls are the exact same components the reader quick-panel renders
// (SettingsSection), so nothing drifts and everything edits one Tweaks source.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon } from "./Icon";
import { BrandMark } from "./BrandMark";
import { showNotice } from "../store/notices";
import { ConfirmDialog } from "./ConfirmDialog";
import { AnimatedDialog } from "./AnimatedDialog";
import {
  ActionRow,
  CATEGORY_META,
  CATEGORY_ORDER,
  Disclosure,
  Field,
  FieldNote,
  LanguageField,
  SectionHeader,
  SegRow,
  SettingsRowsLook,
  Slider,
  TextColorField,
  ThemeField,
  ToggleField,
  flattenEntriesForSearch,
  readingItems,
  renderEntries,
  type CategoryKey,
  type SettingEntry,
} from "./SettingsSection";
import { ReadAloudSettings } from "../readAloud/ReadAloudSettings";
import { HeroStyleField } from "./HeroStyleField";
import { HomeBarField, ReaderBarField } from "./BarStyleField";
import { Spinner } from "./Spinner";
import {
  activity,
  clearActivity,
  loadActivity,
} from "../profile/activityStore";
import { historyDocument } from "../profile/exportHistory";
import { loadProfile, profile, updateProfile } from "../profile/profileStore";
import { listBooks } from "../store/library";
import { DEFAULT_TWEAKS } from "../hooks/useTweaks";
import { copyText } from "../lib/clipboard";
import { readPreviousLaunch } from "../lib/diagnostics/breadcrumbs";
import { buildBundle, bundleFileName } from "../lib/diagnostics/bundle";
import { flushSession, listSessions } from "../lib/diagnostics/store";
import { useReducedMotion } from "../styles/motion";
import {
  FONT_STACKS,
  homeBarInset,
  PHONE_TAB_TITLE,
  type Theme,
  type ThemeKey,
  Z,
} from "../styles/tokens";
import { back, goSettingsCategory } from "../store/navigation";
import { settingsSearch } from "../store/settingsSearch";
import { SettingsSearchBox } from "./SettingsNav";
import type { Tweaks } from "../types/reader";
import type { UiLangPref } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
import type { CheckResult } from "../store/updates";
import { SettingsUpdateCard } from "./update/SettingsUpdateCard";
import { DesktopSettingsUpdateCard } from "./update/DesktopSettingsUpdateCard";
import { useAndroidUpdateSelect } from "../store/androidUpdate";
import { showsMobileDataSetting } from "../store/updateFlow";

const REPO_URL = "https://github.com/TheMostafaOsamaDev/Riwaq-Reader";
const LICENSE_URL =
  "https://github.com/TheMostafaOsamaDev/Riwaq-Reader/blob/main/LICENSE";

interface Props {
  theme: Theme;
  themeKey: ThemeKey;
  t: Tweaks;
  setTweak: <K extends keyof Tweaks>(key: K, value: Tweaks[K]) => void;
  applyTweaks: (partial: Partial<Tweaks>) => void;
  layout: "mobile" | "desktop";
  onClose: () => void;
  /** Run an update check now, bypassing both the toggle and the hourly throttle
   *  — pressing the button IS the consent the toggle otherwise withholds.
   *  Threaded from App so this page shares the one check, rather than
   *  running a second, independent one. */
  onCheckUpdates: () => void;
  updateChecking: boolean;
  /** The last check's outcome this session, or null before one finishes. */
  updateResult: CheckResult | null;
  /** Reopen this version's release notes. Omitted when none are bundled. */
  onOpenWhatsNew?: () => void;
  /** Android: the in-app update card and the "Over mobile data" row. */
  android?: boolean;
  /** Desktop: Settings → About shows the desktop update card. */
  desktopUpdates?: boolean;
  /** False where a store updates this install (Flatpak): nothing to choose. */
  updatesItself?: boolean;
  /** Phone: the open section, from the navigation history. The phone draws
   *  Settings as a tab of the home shell, under its bottom bar: the list has
   *  a tab title and no back arrow, and a section is a history entry with a
   *  back arrow to the list. */
  category?: string;
}

export function SettingsPage({
  theme,
  themeKey,
  t,
  setTweak,
  applyTweaks,
  layout,
  onClose,
  onCheckUpdates,
  updateChecking,
  updateResult,
  onOpenWhatsNew,
  android = false,
  desktopUpdates = false,
  updatesItself = true,
  category,
}: Props) {
  const { tr, locale } = useI18n();
  const isMobile = layout === "mobile";
  const isAr = locale === "ar";
  const reduced = useReducedMotion();

  // The open section lives in the navigation history (null = none picked: the
  // phone's category list). There each one is an entry, so the back gesture
  // steps from a section to the list, and the home shell slides between them.
  // On desktop the sidebar replaces the entry instead: Back leaves Settings.
  const activeCategory: CategoryKey | null =
    category && (CATEGORY_ORDER as readonly string[]).includes(category)
      ? (category as CategoryKey)
      : null;
  const query = settingsSearch.useSelect((s) => s.query);
  useEffect(() => () => settingsSearch.set({ query: "" }), []);
  const [resetOpen, setResetOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const trackReading = profile.useSelect((s) => s.data.track);
  const [version, setVersion] = useState<string>("");
  /** Which diagnostics action is in flight, or null. Assembling the bundle
   *  reads every retained session file over the IPC bridge, so both actions
   *  need a visible busy state and a guard against a second tap. */
  const [diagBusy, setDiagBusy] = useState<null | "export" | "copy">(null);
  // A snapshot of what the previous launch left behind, taken once when the
  // page opens: index.html rotated that record aside before this launch wrote
  // its first mark, so it cannot change while Settings is on screen.
  const [previousLaunch] = useState(() => readPreviousLaunch());

  useEffect(() => {
    let alive = true;
    import("@tauri-apps/api/app")
      .then((m) => m.getVersion())
      .then((v) => alive && setVersion(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const notify = (tone: "success" | "error", title: string) =>
    showNotice({ tone, title });

  const exportSettings = async () => {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        defaultPath: "riwaq-settings.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return;
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      await writeTextFile(path, JSON.stringify(t, null, 2));
      notify("success", tr("settings.exportDone"));
    } catch (e) {
      console.error("settings export failed", e);
      notify("error", tr("settings.exportError"));
    }
  };

  const importSettings = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const picked = await open({
        multiple: false,
        directory: false,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      const path = Array.isArray(picked) ? picked[0] : picked;
      if (!path || typeof path !== "string") return;
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      const parsed = JSON.parse(await readTextFile(path)) as Partial<Tweaks>;
      if (!parsed || typeof parsed !== "object")
        throw new Error("not an object");
      applyTweaks(parsed);
      notify("success", tr("settings.importDone"));
    } catch (e) {
      console.error("settings import failed", e);
      notify("error", tr("settings.importError"));
    }
  };

  const exportHistory = async () => {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        defaultPath: "riwaq-reading-history.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return;
      await Promise.all([loadActivity(), loadProfile()]);
      if (!activity.state.loaded || !profile.state.loaded) {
        throw new Error("the reading history could not be read");
      }
      const doc = historyDocument(
        activity.state.log,
        profile.state.data,
        await listBooks(),
      );
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      await writeTextFile(path, JSON.stringify(doc, null, 2));
      notify("success", tr("settings.history.exportDone"));
    } catch (e) {
      console.error("reading history export failed", e);
      notify("error", tr("settings.history.exportError"));
    }
  };

  const clearHistory = async () => {
    setClearOpen(false);
    try {
      await clearActivity();
      notify("success", tr("settings.history.cleared"));
    } catch (e) {
      console.error("clearing the reading history failed", e);
      notify("error", tr("settings.history.clearError"));
    }
  };

  // One document, two ways out of the device. Both actions build it the same
  // way so a copied report and a saved one are never subtly different.
  const buildDiagnostics = async () => {
    // The session buffer is otherwise only emptied by App's 2-second
    // interval, and `listSessions` reads files — so without this the export
    // ends just before whatever the user tapped Export to report. That tail
    // is the part worth having. `flushSession` swallows its own write failures
    // and no-ops when there is nothing buffered or no bridge, so this cannot
    // turn a flush problem into a failed export.
    await flushSession();
    return buildBundle({
      app: {
        version: version || "dev",
        platform: navigator.platform || "unknown",
        ua: navigator.userAgent,
      },
      verbose: t.verboseDiagnostics,
      launches: previousLaunch ? [previousLaunch] : [],
      sessions: await listSessions(),
    });
  };

  const exportDiagnostics = async () => {
    if (diagBusy) return;
    setDiagBusy("export");
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        defaultPath: bundleFileName(new Date()),
        filters: [{ name: "Text", extensions: ["txt"] }],
      });
      if (!path) return;
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      await writeTextFile(path, await buildDiagnostics());
      notify("success", tr("settings.diagnostics.exportDone"));
    } catch (e) {
      console.error("diagnostics export failed", e);
      notify("error", tr("settings.diagnostics.exportError"));
    } finally {
      // In a finally so a throw — or the early return on a cancelled save
      // dialog — can't leave the row spinning for the rest of the session.
      setDiagBusy(null);
    }
  };

  const copyDiagnostics = async () => {
    if (diagBusy) return;
    setDiagBusy("copy");
    try {
      const ok = await copyText(await buildDiagnostics());
      notify(
        ok ? "success" : "error",
        ok
          ? tr("settings.diagnostics.copied")
          : tr("settings.diagnostics.copyError"),
      );
    } catch (e) {
      console.error("diagnostics copy failed", e);
      notify("error", tr("settings.diagnostics.copyError"));
    } finally {
      setDiagBusy(null);
    }
  };

  // Who updates this install (Android); empty and unused on desktop.
  // Selected, so a download's status polls do not re-render all of Settings.
  const androidChannel = useAndroidUpdateSelect((s) => s.channel);

  const openExternal = async (url: string) => {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
    } catch (e) {
      console.error("open url failed", e);
    }
  };

  // Diagnostics is a support/developer concern, so it folds into About behind
  // a disclosure rather than sitting in the everyday settings. Built here as
  // its own list so the About entry can render it inside <Disclosure>.
  const diagnosticsEntries: SettingEntry[] = [
    // Nothing is rendered when there is no previous launch on record (first
    // ever run, or storage unavailable). An absent row is honest; a row
    // reading "unknown" is noise in the one place a reader is looking for a
    // straight answer.
    ...(previousLaunch
      ? [
          {
            id: "diagnostics-last-launch",
            label: tr("settings.diagnostics"),
            node: (
              <Field label={tr("settings.diagnostics")} theme={theme}>
                {/* Icon AND sentence, both independent of the tint: the
                    colour is reinforcement, and the row has to still say
                    which way it went with colour taken away. */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    lineHeight: 1.5,
                    color: theme.ink,
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      flexShrink: 0,
                      color: previousLaunch.ok ? theme.ink : theme.danger,
                    }}
                  >
                    <Icon
                      name={previousLaunch.ok ? "check" : "xCirc"}
                      size={16}
                    />
                  </span>
                  <span>
                    {previousLaunch.ok
                      ? tr("settings.diagnostics.lastLaunchOk")
                      : tr("settings.diagnostics.lastLaunchBlank", {
                          stage: previousLaunch.stalledAt ?? "—",
                        })}
                  </span>
                </div>
              </Field>
            ),
          },
        ]
      : []),
    {
      id: "diagnostics-verbose",
      label: tr("settings.diagnostics.verbose"),
      node: (
        <ToggleField
          theme={theme}
          label={tr("settings.diagnostics.verbose")}
          hint={tr("settings.diagnostics.verbose.hint")}
          value={t.verboseDiagnostics}
          // The recorder's live tier is pushed from App, off this same
          // tweak — so Import settings and Reset to defaults apply it too,
          // and this stays the plain setter every other toggle here is.
          onChange={(on) => setTweak("verboseDiagnostics", on)}
        />
      ),
    },
    {
      id: "diagnostics-export",
      label: tr("settings.diagnostics.export"),
      node: (
        <ActionRow
          theme={theme}
          // Not the bare `download` this category already uses for Export
          // settings — two rows one above the other with the same glyph
          // read as the same action.
          icon={<Icon name="downloadCirc" size={16} />}
          label={tr("settings.diagnostics.export")}
          onClick={exportDiagnostics}
          trailing={diagBusy === "export" ? <Spinner size={16} /> : undefined}
        />
      ),
    },
    {
      id: "diagnostics-copy",
      label: tr("settings.diagnostics.copy"),
      node: (
        <ActionRow
          theme={theme}
          icon={<Icon name="doc" size={16} />}
          label={tr("settings.diagnostics.copy")}
          onClick={copyDiagnostics}
          trailing={diagBusy === "copy" ? <Spinner size={16} /> : undefined}
        />
      ),
    },
  ];

  // The look-and-feel pickers behind the Appearance "Personalize" disclosure.
  // Defined out here so the same list feeds both the disclosure body and the
  // entry's `children` (the search index) without being written twice.
  const personalizeEntries: SettingEntry[] = [
    // The home bar exists only in the phone layout, so on desktop the picker
    // would change nothing on screen. A desktop window narrowed into the
    // phone layout gets it back.
    ...(isMobile
      ? [
          {
            id: "homeBar",
            label: tr("settings.homeBar"),
            node: (
              <HomeBarField
                theme={theme}
                value={t.homeBar}
                onChange={(v) => setTweak("homeBar", v)}
              />
            ),
          },
        ]
      : []),
    {
      id: "heroStyle",
      label: tr("settings.heroStyle"),
      node: (
        <HeroStyleField
          theme={theme}
          value={t.heroStyle}
          onChange={(v) => setTweak("heroStyle", v)}
        />
      ),
    },
    {
      id: "readerBar",
      label: tr("settings.readerBar"),
      node: (
        <ReaderBarField
          theme={theme}
          value={t.readerBar}
          onChange={(v) => setTweak("readerBar", v)}
        />
      ),
    },
  ];

  // ── build every category's entries (also the search index) ────────────────
  const entriesByCat: Record<CategoryKey, SettingEntry[]> = {
    appearance: [
      {
        id: "language",
        label: tr("settings.language"),
        node: (
          <LanguageField
            theme={theme}
            value={t.uiLang}
            onChange={(v: UiLangPref) => setTweak("uiLang", v)}
          />
        ),
      },
      {
        id: "theme",
        label: tr("settings.theme"),
        node: (
          <ThemeField
            theme={theme}
            pref={t.theme}
            onChange={(p) => setTweak("theme", p)}
          />
        ),
      },
      {
        id: "textColor",
        label: tr("settings.textColor"),
        node: (
          <TextColorField
            theme={theme}
            themeKey={themeKey}
            picks={t.textColor}
            fontFamily={t.fontFamily}
            onChange={(v) => setTweak("textColor", v)}
          />
        ),
      },
      // The look-and-feel pickers (home/continue-reading/reader bar) are
      // advanced personalization — tucked behind a disclosure so the common
      // Language / Theme / Text-color choices lead the section. The home bar
      // leads the group (it is the most-seen chrome), then the library's
      // continue-reading card, then the in-reader bar.
      {
        id: "personalize",
        label: tr("settings.personalize"),
        // Same list drives the disclosure body AND the search index (via
        // `children`), so a query like "reader bar" still reaches these even
        // though they sit one tap behind the disclosure.
        children: personalizeEntries,
        node: (
          <Disclosure
            theme={theme}
            label={tr("settings.personalize")}
            icon={<Icon name="settings" size={16} />}
          >
            {renderEntries(personalizeEntries)}
          </Disclosure>
        ),
      },
    ],
    reading: readingItems({
      theme,
      t,
      setTweak,
      tr,
      showPageTurn: !isMobile,
      grouped: true,
    }),
    readAloud: [
      {
        id: "readAloud",
        label: tr("settings.section.readAloud"),
        node: <ReadAloudSettings theme={theme} />,
      },
    ],
    general: [
      {
        id: "startupView",
        label: tr("settings.startupView"),
        node: (
          <Field label={tr("settings.startupView")} theme={theme}>
            <SegRow<Tweaks["startupView"]>
              theme={theme}
              value={t.startupView}
              onChange={(v) => setTweak("startupView", v)}
              options={[
                { value: "library", label: tr("settings.startup.library") },
                { value: "resume", label: tr("settings.startup.resume") },
              ]}
            />
          </Field>
        ),
      },
      {
        id: "confirmDelete",
        label: tr("settings.confirmDelete"),
        node: (
          <ToggleField
            theme={theme}
            label={tr("settings.confirmDelete")}
            value={t.confirmDelete}
            onChange={(on) => setTweak("confirmDelete", on)}
          />
        ),
      },
      {
        id: "reduceMotion",
        label: tr("settings.reduceMotion"),
        node: (
          <Field label={tr("settings.reduceMotion")} theme={theme}>
            <SegRow<Tweaks["reduceMotion"]>
              theme={theme}
              value={t.reduceMotion}
              onChange={(v) => setTweak("reduceMotion", v)}
              options={[
                { value: "auto", label: tr("settings.reduceMotion.auto") },
                { value: "on", label: tr("settings.on") },
                { value: "off", label: tr("settings.off") },
              ]}
            />
            <FieldNote theme={theme}>
              {tr("settings.reduceMotion.hint")}
            </FieldNote>
          </Field>
        ),
      },
    ],
    downloads: [
      {
        id: "maxConcurrent",
        label: tr("settings.maxConcurrentDownloads", {
          n: t.maxConcurrentDownloads,
        }),
        node: (
          <Field
            label={tr("settings.maxConcurrentDownloads", {
              n: t.maxConcurrentDownloads,
            })}
            theme={theme}
          >
            <Slider
              theme={theme}
              ariaLabel={tr("settings.maxConcurrentDownloads", {
                n: t.maxConcurrentDownloads,
              })}
              min={1}
              max={5}
              step={1}
              value={t.maxConcurrentDownloads}
              onChange={(n) => setTweak("maxConcurrentDownloads", n)}
              // One tick per selectable value — the range is only 1–5.
              ticks={5}
            />
          </Field>
        ),
      },
      // Wi-Fi-only downloads was removed here: the web gate (meteredHold in
      // downloadQueue) fails open wherever navigator.connection is absent —
      // which is every desktop webview — so the toggle did nothing there and
      // was unreliable on Android. The tweak + queue plumbing stay; the
      // control returns once a native connectivity check backs it. See the
      // Downloads follow-up.
    ],
    backup: [
      {
        id: "export",
        label: tr("settings.exportSettings"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="download" size={16} />}
            label={tr("settings.exportSettings")}
            onClick={exportSettings}
          />
        ),
      },
      {
        id: "import",
        label: tr("settings.importSettings"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="folder" size={16} />}
            label={tr("settings.importSettings")}
            onClick={importSettings}
          />
        ),
      },
      {
        id: "trackReading",
        label: tr("settings.history.track"),
        node: (
          <ToggleField
            theme={theme}
            label={tr("settings.history.track")}
            hint={tr("settings.history.trackHint")}
            value={trackReading}
            onChange={(on) =>
              void updateProfile({ track: on }).catch(() =>
                notify("error", tr("profile.saveError")),
              )
            }
          />
        ),
      },
      {
        id: "exportHistory",
        label: tr("settings.history.export"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="chart" size={16} />}
            label={tr("settings.history.export")}
            onClick={exportHistory}
          />
        ),
      },
      // The destructive actions come last, apart from the ordinary backup rows
      // above.
      {
        id: "clearHistory",
        label: tr("settings.history.clear"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="clock" size={16} />}
            label={tr("settings.history.clear")}
            onClick={() => setClearOpen(true)}
            danger
          />
        ),
      },
      {
        id: "reset",
        label: tr("settings.resetSettings"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="trash" size={16} />}
            label={tr("settings.resetSettings")}
            onClick={() => setResetOpen(true)}
            danger
          />
        ),
      },
    ],
    about: [
      {
        id: "about-info",
        label: tr("settings.about.version", { n: version || "" }),
        node: (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              padding: "14px 18px 26px",
            }}
          >
            <BrandMark themeKey={themeKey} size={56} />
            <span
              style={{ fontSize: 12, color: theme.muted, textAlign: "center" }}
            >
              {tr("settings.about.tagline")}
            </span>
            {version && (
              <span style={{ fontSize: 11.5, color: theme.muted }}>
                {tr("settings.about.version", { n: version })}
              </span>
            )}
          </div>
        ),
      },
      {
        id: "updates",
        label: tr("settings.updates"),
        node: (
          <Field label={tr("settings.updates")} theme={theme}>
            <Button
              theme={theme}
              variant="secondary"
              size="sm"
              fullWidth
              loading={updateChecking}
              disabled={updateChecking}
              onClick={onCheckUpdates}
            >
              {updateChecking
                ? tr("settings.updates.checking")
                : tr("settings.updates.checkNow")}
            </Button>
            {/* Always mounted so the live region exists before its text
                changes — screen readers ignore a region that arrives filled.
                minHeight reserves the line so a result doesn't push the
                hint down. */}
            <p
              role="status"
              aria-live="polite"
              style={{
                margin: "8px 2px 0",
                minHeight: 18,
                fontSize: 12,
                lineHeight: 1.45,
                color:
                  updateResult?.kind === "failed" ? theme.danger : theme.muted,
              }}
            >
              {!updateChecking &&
                updateResult &&
                updateStatusText(updateResult, tr)}
            </p>
            <FieldNote theme={theme}>{tr("settings.updates.hint")}</FieldNote>
            {android && (
              <SettingsUpdateCard
                theme={theme}
                onOpenUrl={(url) => void openExternal(url)}
              />
            )}
            {desktopUpdates && <DesktopSettingsUpdateCard theme={theme} />}
          </Field>
        ),
      },
      ...((
        android
          ? androidChannel?.kind === "in-app"
          : desktopUpdates && updatesItself
      )
        ? [
            {
              id: "betaUpdates",
              label: tr("settings.updates.beta"),
              node: (
                <ToggleField
                  theme={theme}
                  label={tr("settings.updates.beta")}
                  hint={
                    android
                      ? `${tr("settings.updates.beta.hint")} ${tr("update.beta.noReturn")}`
                      : tr("settings.updates.beta.hint")
                  }
                  value={t.betaUpdates}
                  onChange={(on) => setTweak("betaUpdates", on)}
                />
              ),
            },
          ]
        : []),
      ...(onOpenWhatsNew
        ? [
            {
              id: "whatsNew",
              label: tr("settings.updates.whatsNew"),
              node: (
                <ActionRow
                  theme={theme}
                  icon={<Icon name="doc" size={16} />}
                  label={tr("settings.updates.whatsNew")}
                  onClick={onOpenWhatsNew}
                  trailing={
                    <Icon
                      name="chevronR"
                      size={16}
                      className="rtl-flip-x"
                      style={{ color: theme.muted }}
                    />
                  }
                />
              ),
            },
          ]
        : []),
      ...(android && showsMobileDataSetting(androidChannel)
        ? [
            {
              id: "updateOverMobile",
              label: tr("settings.updates.overMobile"),
              node: (
                <Field label={tr("settings.updates.overMobile")} theme={theme}>
                  <SegRow<Tweaks["updateOverMobile"]>
                    theme={theme}
                    value={t.updateOverMobile}
                    onChange={(v) => setTweak("updateOverMobile", v)}
                    options={[
                      {
                        value: "ask",
                        label: tr("settings.updates.mobileAsk"),
                      },
                      {
                        value: "always",
                        label: tr("settings.updates.mobileAlways"),
                      },
                      {
                        value: "wifi",
                        label: tr("settings.updates.mobileWifi"),
                      },
                    ]}
                  />
                </Field>
              ),
            },
          ]
        : []),
      {
        id: "sourceCode",
        label: tr("settings.about.sourceCode"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="globe" size={16} />}
            label={tr("settings.about.sourceCode")}
            onClick={() => void openExternal(REPO_URL)}
            trailing={
              <Icon
                name="chevronR"
                size={16}
                className="rtl-flip-x"
                style={{ color: theme.muted }}
              />
            }
          />
        ),
      },
      {
        id: "license",
        label: tr("settings.about.license"),
        node: (
          <ActionRow
            theme={theme}
            icon={<Icon name="doc" size={16} />}
            label={tr("settings.about.license")}
            onClick={() => void openExternal(LICENSE_URL)}
            trailing={
              <Icon
                name="chevronR"
                size={16}
                className="rtl-flip-x"
                style={{ color: theme.muted }}
              />
            }
          />
        ),
      },
      // Troubleshooting, folded away so it doesn't clutter the everyday
      // About rows. Omitted entirely when there is nothing to report.
      ...(diagnosticsEntries.length > 0
        ? [
            {
              id: "diagnostics",
              label: tr("settings.diagnostics"),
              // Flattened into the search index so "verbose", "export", etc.
              // remain findable behind this disclosure.
              children: diagnosticsEntries,
              node: (
                <Disclosure
                  theme={theme}
                  label={tr("settings.diagnostics")}
                  icon={<Icon name="settings" size={16} />}
                >
                  {renderEntries(diagnosticsEntries)}
                </Disclosure>
              ),
            },
          ]
        : []),
    ],
  };

  const q = query.trim().toLowerCase();
  const searching = q.length > 0;

  // Each category (and the search results) starts at its top. The scroller
  // outlives the keyed content inside it, so without this a click on About
  // while scrolled down Reading landed About part-way down, or clamped.
  // Layout effect: reset before the new content's first paint, not after.
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [activeCategory, searching]);
  const results = searching
    ? CATEGORY_ORDER.map((c) => ({
        cat: c,
        entries: flattenEntriesForSearch(entriesByCat[c]).filter(
          // Group-header rows (grp-*) are dividers, not settings — keep them
          // out of search results so a query can't surface a lone heading.
          (e) => !e.id.startsWith("grp-") && e.label.toLowerCase().includes(q),
        ),
      })).filter((g) => g.entries.length > 0)
    : [];

  const searchResults = (
    <div>
      {results.length === 0 ? (
        <p
          style={{
            textAlign: "center",
            color: theme.muted,
            fontSize: 13,
            padding: "40px 0",
          }}
        >
          {tr("settings.searchNoResults")}
        </p>
      ) : (
        results.map((g, i) => (
          <section key={g.cat}>
            <SectionHeader
              theme={theme}
              label={tr(CATEGORY_META[g.cat].labelKey)}
              first={i === 0}
            />
            {renderEntries(g.entries)}
          </section>
        ))
      )}
    </div>
  );

  // ── mobile: drill-down ────────────────────────────────────────────────────
  if (isMobile) {
    const inCategory = activeCategory !== null;
    return (
      <Shell theme={theme} isAr={isAr}>
        {/* Both levels open from somewhere (Profile or a book, then the
            list), so both carry a back arrow to it. */}
        <Header
          theme={theme}
          isAr={isAr}
          title={tr(
            inCategory
              ? CATEGORY_META[activeCategory].labelKey
              : "sidebar.settings",
          )}
          onBack={inCategory ? back : onClose}
        />
        <div
          ref={scrollRef}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            // Clear of the phone shell's floating bottom bar.
            paddingBottom: homeBarInset(),
            // A layer of its own. Without it Android's WebView painted one of
            // these rows a second time, up over the status bar, after most
            // moves to this page. (Opacity, which unlike transform does not
            // hold fixed pop-ups inside the scroller.)
            willChange: "opacity",
          }}
        >
          <div style={{ padding: "4px 18px 48px" }}>
            {inCategory ? (
              // No motion of its own: the shell brings the whole page in.
              <div key={activeCategory}>
                {renderEntries(entriesByCat[activeCategory])}
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 16 }}>
                  <SettingsSearchBox theme={theme} />
                </div>
                {searching
                  ? searchResults
                  : CATEGORY_ORDER.map((c) => (
                      <ActionRow
                        key={c}
                        theme={theme}
                        icon={<Icon name={CATEGORY_META[c].icon} size={18} />}
                        label={tr(CATEGORY_META[c].labelKey)}
                        onClick={() => goSettingsCategory(c)}
                        trailing={
                          <Icon
                            name="chevronR"
                            size={16}
                            className="rtl-flip-x"
                            style={{ color: theme.muted }}
                          />
                        }
                      />
                    ))}
              </>
            )}
          </div>
        </div>
        {overlays()}
      </Shell>
    );
  }

  // ── desktop: a page of the library's shell. The sections and the search are
  // in the sidebar (SettingsNav); this is the open section. ────────────────
  const displayCategory: CategoryKey = activeCategory ?? "appearance";
  return (
    <Shell theme={theme} isAr={isAr}>
      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div
          style={{
            maxWidth: 680,
            margin: "0 auto",
            padding: "28px 28px 60px",
          }}
        >
          <h1
            style={{
              margin: "0 0 18px",
              ...PHONE_TAB_TITLE,
              lineHeight: 1.3,
            }}
          >
            {tr(
              searching
                ? "sidebar.settings"
                : CATEGORY_META[displayCategory].labelKey,
            )}
          </h1>
          {searching ? (
            searchResults
          ) : (
            <div
              key={displayCategory}
              className={reduced ? undefined : "riwaq-settings-content-in"}
            >
              {renderEntries(entriesByCat[displayCategory])}
            </div>
          )}
        </div>
      </div>
      {overlays()}
    </Shell>
  );

  function overlays() {
    return (
      <>
        <AnimatedDialog
          open={resetOpen}
          onScrimClick={() => setResetOpen(false)}
          zIndex={Z.dialogAbove}
        >
          {resetOpen && (
            <ConfirmDialog
              theme={theme}
              title={tr("settings.reset.confirmTitle")}
              message={tr("settings.reset.confirmBody")}
              confirmLabel={tr("settings.reset.confirmCta")}
              cancelLabel={tr("common.cancel")}
              onConfirm={() => {
                applyTweaks(DEFAULT_TWEAKS);
                setResetOpen(false);
              }}
              onCancel={() => setResetOpen(false)}
            />
          )}
        </AnimatedDialog>
        <AnimatedDialog
          open={clearOpen}
          onScrimClick={() => setClearOpen(false)}
          zIndex={Z.dialogAbove}
        >
          {clearOpen && (
            <ConfirmDialog
              theme={theme}
              title={tr("settings.history.clearTitle")}
              message={tr("settings.history.clearBody")}
              confirmLabel={tr("settings.history.clearConfirm")}
              cancelLabel={tr("common.cancel")}
              onConfirm={() => void clearHistory()}
              onCancel={() => setClearOpen(false)}
            />
          )}
        </AnimatedDialog>
      </>
    );
  }
}

/** Full-viewport settings shell (theme + RTL). On the phone it sits inside
 *  the home shell, which already keeps clear of the system bars. */
function Shell({
  theme,
  isAr,
  children,
}: {
  theme: Theme;
  isAr: boolean;
  children: ReactNode;
}) {
  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      style={{
        width: "100%",
        height: "100%",
        background: theme.bg,
        color: theme.ink,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: FONT_STACKS.sans,
      }}
    >
      <SettingsRowsLook>{children}</SettingsRowsLook>
    </div>
  );
}

/** Sticky header with a back button + title (mobile + shared). */
function Header({
  theme,
  isAr,
  title,
  onBack,
}: {
  theme: Theme;
  isAr: boolean;
  title: string;
  onBack: () => void;
}) {
  const { tr } = useI18n();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "16px 18px 12px",
        flexShrink: 0,
      }}
    >
      <button
        onClick={onBack}
        aria-label={tr("common.back")}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          border: `1px solid ${theme.rule}`,
          background: theme.bg,
          color: theme.ink,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon name="arrowL" size={18} className="rtl-flip-x" />
      </button>
      <h1
        style={{
          ...PHONE_TAB_TITLE,
          fontSize: 26,
          margin: 0,
          ...(isAr && { letterSpacing: "normal" }),
        }}
      >
        {title}
      </h1>
    </div>
  );
}

/** One line for the last check's outcome. Every kind gets words, not just a
 *  colour: "failed" and "up to date" were indistinguishable once, and that is
 *  how an update check that never worked shipped five times. */
function updateStatusText(
  r: CheckResult,
  tr: ReturnType<typeof useI18n>["tr"],
): string {
  switch (r.kind) {
    case "update":
      return tr("update.available", { v: r.info.version });
    case "upToDate":
      return tr("settings.updates.upToDate", { v: r.current });
    case "managed":
      return tr("settings.updates.managed");
    case "failed":
      return tr("settings.updates.failed");
  }
}
