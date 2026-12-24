// The Read aloud settings page: how it plays (speed, sleep timer, following
// along), who reads each language, and, folded behind one row, what the
// voices take on disk and the library to download them from.
//
// Spec: docs/superpowers/specs/2026-12-17-read-aloud-voices-design.md,
// "The Read aloud settings page".

import { useCallback, useEffect, useState } from "react";
import { Button } from "../components/Button";
import { createPortal } from "react-dom";
import { AnimatedDialog } from "../components/AnimatedDialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useI18n } from "../i18n/useI18n";
import { FONT_STACKS, type Theme, Z } from "../styles/tokens";
import {
  assignVoice,
  cancelVoiceInstall,
  clearVoiceCache,
  deleteVoice,
  deviceInfo,
  edgeOnlyTest,
  installVoice,
  isEdgeRef,
  loadEdgeVoices,
  isSystemVoice,
  type ModelView,
  modelViews,
  refreshVoices,
  setEdgeOnlyTest,
  type VoiceStorage,
  voiceFor,
  voices,
  voiceStorage,
} from "../store/voices";
import { READ_ALOUD_LANGS, type ReadAloudLang } from "./language";
import { type ManifestModel, modelBytes } from "./manifest";
import {
  changeVoice,
  RATES,
  readAloud,
  setRate,
  stopReadAloud,
} from "./controller";
import { edgeConsent, revokeEdgeConsent } from "./edgeConsent";
import { Icon } from "../components/Icon";
import {
  readAloudPrefs,
  type SleepDefault,
  setReadAloudPref,
  takeLibraryRequest,
} from "./prefs";
import { Segmented } from "./Segmented";
import { currentVoice, VoicePicker, voiceOptions } from "./VoicePicker";
import { Voiceprint } from "./Voiceprint";

export function formatBytes(n: number, locale: string): string {
  const units = ["B", "KB", "MB", "GB"];
  let v = n;
  let u = 0;
  while (v >= 1000 && u < units.length - 1) {
    v /= 1000;
    u++;
  }
  const digits = v >= 100 || u === 0 ? 0 : 1;
  return `${v.toLocaleString(locale === "ar" ? "ar" : "en", { maximumFractionDigits: digits })} ${units[u]}`;
}

export function ReadAloudSettings({ theme }: { theme: Theme }) {
  const { tr, locale } = useI18n();
  const state = voices.use();
  const [storage, setStorage] = useState<VoiceStorage | null>(null);
  const [filter, setFilter] = useState<"all" | ReadAloudLang | "installed">(
    "all",
  );
  const [confirmDelete, setConfirmDelete] = useState<ManifestModel | null>(
    null,
  );
  // The online voices count as choices for "Who reads": list them now, not
  // only once a picker opens, or a language with no download has no button.
  const edge = !!state.snapshot?.edge;
  useEffect(() => {
    if (edge) void loadEdgeVoices();
  }, [edge]);
  // Folded unless asked for ("Get more voices") or there is nothing yet.
  const [libraryOpen, setLibraryOpen] = useState(
    () =>
      takeLibraryRequest() ||
      Object.keys(voices.state.snapshot?.installed.models ?? {}).length === 0,
  );

  const reloadStorage = useCallback(() => {
    voiceStorage().then(setStorage, () => setStorage(null));
  }, []);

  useEffect(() => {
    void refreshVoices();
    reloadStorage();
  }, [reloadStorage]);

  const installedCount = Object.keys(
    state.snapshot?.installed.models ?? {},
  ).length;
  useEffect(reloadStorage, [installedCount]);

  const install = async (model: ManifestModel) => {
    await installVoice(model.id);
    const snap = voices.state.snapshot;
    if (!snap?.installed.models[model.id]) return;
    // A first natural voice takes over the languages the system voice had:
    // the reason to download one is to hear it.
    for (const { tag } of model.languages) {
      const now = voiceFor(voices.state, tag);
      if ((!now || isSystemVoice(now)) && model.voices[0]) {
        await assignVoice(tag, { model: model.id, voice: model.voices[0].id });
      }
    }
  };

  const views = modelViews(state).filter((v) => {
    if (filter === "all") return true;
    if (filter === "installed") return v.kind === "installed";
    return v.model.languages.some((l) => l.tag === filter);
  });

  const card = {
    background: theme.paper,
    border: `0.5px solid ${theme.rule}`,
    borderRadius: 12,
  } as const;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 22,
        fontFamily: FONT_STACKS.sans,
      }}
    >
      {edgeOnlyTest() && <EdgeOnlyTest theme={theme} on />}

      {/* 1. Playback */}
      <section>
        <Heading theme={theme}>{tr("readAloud.playback")}</Heading>
        <Playback theme={theme} card={card} />
      </section>

      {/* 2. Who reads: the chosen voice per language, the list on demand */}
      <section>
        <Heading theme={theme}>{tr("readAloud.whoReads")}</Heading>
        <div
          style={{
            ...card,
            padding: "2px 14px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {READ_ALOUD_LANGS.map((lang, i) => (
            <Plate key={lang} lang={lang} theme={theme} first={i === 0} />
          ))}
        </div>
        <p style={{ margin: "8px 2px 0", fontSize: 12, color: theme.muted }}>
          {tr("readAloud.whoReads.hint")}
        </p>
        <OnlineConsent theme={theme} card={card} />
      </section>

      {/* 3. Voices & storage, folded */}
      <section>
        <button
          type="button"
          onClick={() => setLibraryOpen((o) => !o)}
          aria-expanded={libraryOpen}
          style={{
            ...card,
            width: "100%",
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            color: theme.ink,
            cursor: "pointer",
            fontFamily: FONT_STACKS.sans,
            textAlign: "start",
          }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14, fontWeight: 650 }}>
              {tr("readAloud.voicesStorage")}
            </span>
            <span
              style={{ display: "block", fontSize: 12, color: theme.muted }}
            >
              {installedCount > 0
                ? tr("readAloud.voicesStorage.summary", {
                    n: installedCount,
                    size: formatBytes(storage?.modelsBytes ?? 0, locale),
                  })
                : tr("readAloud.voicesStorage.none")}
            </span>
          </span>
          <Icon
            name="chevronR"
            size={16}
            className="rtl-flip-x"
            style={{
              opacity: 0.55,
              transform: libraryOpen ? "rotate(90deg)" : "none",
              transition: "transform 160ms ease",
            }}
          />
        </button>
      </section>

      {/* Storage */}
      {libraryOpen &&
        storage &&
        (storage.modelsBytes > 0 || storage.cacheBytes > 0) && (
          <section>
            <Heading theme={theme}>{tr("readAloud.storage")}</Heading>
            <div
              style={{
                ...card,
                padding: "12px 14px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  height: 8,
                  borderRadius: 4,
                  overflow: "hidden",
                  background: theme.rule,
                }}
              >
                <div
                  style={{ flex: storage.modelsBytes, background: theme.ink }}
                />
                <div
                  style={{ flex: storage.cacheBytes, background: theme.muted }}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontSize: 12,
                  color: theme.muted,
                  flexWrap: "wrap",
                }}
              >
                <Legend color={theme.ink}>
                  {tr("readAloud.storage.models", {
                    size: formatBytes(storage.modelsBytes, locale),
                  })}
                </Legend>
                <Legend color={theme.muted}>
                  {tr("readAloud.storage.cache", {
                    size: formatBytes(storage.cacheBytes, locale),
                  })}
                </Legend>
                <span style={{ flex: 1 }} />
                <Button
                  theme={theme}
                  size="sm"
                  variant="ghost"
                  disabled={storage.cacheBytes === 0}
                  onClick={() => void clearVoiceCache().then(reloadStorage)}
                >
                  {tr("readAloud.clearCache")}
                </Button>
              </div>
            </div>
          </section>
        )}

      {/* Library */}
      {libraryOpen && (
        <section>
          <Heading theme={theme}>{tr("readAloud.library")}</Heading>
          <div
            style={{
              display: "flex",
              gap: 6,
              marginBottom: 10,
              flexWrap: "wrap",
            }}
          >
            {(["all", "ar", "en", "installed"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                style={{
                  border: `0.5px solid ${filter === f ? theme.ink : theme.ruleStrong}`,
                  background: filter === f ? theme.ink : "transparent",
                  color: filter === f ? theme.paper : theme.ink,
                  borderRadius: 14,
                  padding: "4px 12px",
                  fontSize: 12,
                  fontFamily: FONT_STACKS.sans,
                  cursor: "pointer",
                }}
              >
                {f === "all"
                  ? tr("readAloud.filter.all")
                  : f === "installed"
                    ? tr("readAloud.filter.installed")
                    : tr(
                        f === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en",
                      )}
              </button>
            ))}
          </div>
          {state.loadError && (
            <p style={{ color: theme.danger, fontSize: 12 }}>
              {state.loadError}
            </p>
          )}
          {state.snapshot && views.length === 0 && (
            <p
              style={{
                ...card,
                margin: 0,
                padding: 16,
                fontSize: 13,
                color: theme.muted,
              }}
            >
              {tr("readAloud.empty")}
            </p>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {views.map((v) => (
              <ModelCard
                key={v.model.id}
                view={v}
                theme={theme}
                onInstall={() => void install(v.model)}
                onCancel={() => void cancelVoiceInstall(v.model.id)}
                onDelete={() => setConfirmDelete(v.model)}
              />
            ))}
          </div>
          <p
            style={{
              margin: "12px 2px 0",
              fontSize: 11.5,
              color: theme.muted,
              lineHeight: 1.5,
            }}
          >
            {tr("readAloud.footer")}
          </p>
        </section>
      )}

      {/* On document.body: the settings page's animated column would
          otherwise trap the scrim and the card inside itself. */}
      {createPortal(
        <div dir={locale === "ar" ? "rtl" : "ltr"}>
          <AnimatedDialog
            open={confirmDelete !== null}
            onScrimClick={() => setConfirmDelete(null)}
            zIndex={Z.dialogAbove}
          >
            {confirmDelete && (
              <ConfirmDialog
                theme={theme}
                title={tr("readAloud.delete")}
                message={tr("readAloud.deleteConfirm", {
                  name: confirmDelete.name,
                })}
                confirmLabel={tr("readAloud.delete")}
                onCancel={() => setConfirmDelete(null)}
                onConfirm={() => {
                  const id = confirmDelete.id;
                  setConfirmDelete(null);
                  void deleteVoice(id).then(reloadStorage);
                }}
              />
            )}
          </AnimatedDialog>
        </div>,
        document.body,
      )}
      {/* Development builds: try the online voices as a new reader would. */}
      {import.meta.env.DEV && !edgeOnlyTest() && (
        <EdgeOnlyTest theme={theme} on={false} />
      )}
    </div>
  );
}

function Heading({
  theme,
  children,
}: {
  theme: Theme;
  children: React.ReactNode;
}) {
  return (
    <h3
      style={{
        margin: "0 2px 10px",
        fontSize: 13,
        fontWeight: 650,
        color: theme.ink,
      }}
    >
      {children}
    </h3>
  );
}

function Legend({
  color,
  children,
}: {
  color: string;
  children: React.ReactNode;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span
        style={{ width: 8, height: 8, borderRadius: 2, background: color }}
      />
      {children}
    </span>
  );
}

/** One language: who reads it, and Change to open the cast of voices to
 *  choose from (the same list as the player's). */
function Plate({
  lang,
  theme,
  first,
}: {
  lang: ReadAloudLang;
  theme: Theme;
  first: boolean;
}) {
  const { tr } = useI18n();
  const state = voices.use();
  const current = currentVoice(state, lang, tr);
  const system = !!current && isSystemVoice(current.ref);
  const hasChoices = voiceOptions(state, lang, tr).length > 0;
  const [open, setOpen] = useState(false);
  return (
    <div
      style={{
        padding: "12px 0",
        borderTop: first ? "none" : `0.5px solid ${theme.rule}`,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          aria-hidden
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            display: "grid",
            placeItems: "center",
            border: `0.5px solid ${theme.ruleStrong}`,
            fontSize: lang === "ar" ? 24 : 17,
            fontFamily: lang === "ar" ? FONT_STACKS.sans : FONT_STACKS.serif,
            color: theme.ink,
            flexShrink: 0,
          }}
        >
          {lang === "ar" ? "ع" : "Aa"}
        </div>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <span style={{ fontSize: 11, color: theme.muted }}>
            {tr(lang === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en")}
          </span>
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 14,
              fontWeight: 650,
              color: theme.ink,
            }}
          >
            {current && (
              <Voiceprint
                seed={
                  system ? "system" : current.name + (current.model?.id ?? "")
                }
                color={theme.ink}
                size={18}
              />
            )}
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {current ? (
                <>
                  {current.name}
                  {/* The engine, unless the voice is named after it. */}
                  {current.model &&
                    (current.model.family ?? current.model.name) !==
                      current.name && (
                      <span style={{ fontWeight: 400, color: theme.muted }}>
                        {` · ${current.model.family ?? current.model.name}`}
                      </span>
                    )}
                </>
              ) : (
                tr("readAloud.noArabicVoice")
              )}
            </span>
          </span>
          {(system || !current) && (
            <span style={{ fontSize: 11, color: theme.muted }}>
              {tr(
                current
                  ? "readAloud.systemVoice.hint"
                  : state.snapshot?.edge
                    ? "readAloud.noArabicVoice.hintOnline"
                    : "readAloud.noArabicVoice.hint",
              )}
            </span>
          )}
        </div>
        {hasChoices && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            style={{
              height: 32,
              padding: "0 10px 0 12px",
              borderRadius: 16,
              border: `1px solid ${open ? theme.ink : theme.ruleStrong}`,
              background: open ? theme.ink : "transparent",
              color: open ? theme.paper : theme.ink,
              display: "flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: FONT_STACKS.sans,
              flexShrink: 0,
            }}
          >
            {tr(
              open
                ? "readAloud.done"
                : current
                  ? "readAloud.change"
                  : "readAloud.chooseVoice",
            )}
            {!open && <Icon name="chevronR" size={14} className="rtl-flip-x" />}
          </button>
        )}
      </div>
      {open && (
        <VoicePicker
          lang={lang}
          theme={theme}
          onPick={(ref) => void changeVoice(lang, ref)}
        />
      )}
    </div>
  );
}

const SLEEP_DEFAULTS: SleepDefault[] = ["off", "15", "30", "60", "chapter"];

/** Speed (the same as the player's), the timer every session starts with,
 *  and how the page follows along. */
function Playback({
  theme,
  card,
}: {
  theme: Theme;
  card: React.CSSProperties;
}) {
  const { tr } = useI18n();
  const rate = readAloud.useSelect((r) => r.rate);
  const prefs = readAloudPrefs.use();
  const label: React.CSSProperties = {
    fontSize: 12.5,
    fontWeight: 650,
    color: theme.ink,
    marginBottom: 8,
  };
  return (
    <div
      style={{
        ...card,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <div>
        <div style={label}>{tr("readAloud.defaultSpeed")}</div>
        <Segmented
          theme={theme}
          options={RATES.map((r) => ({ value: String(r), label: `${r}×` }))}
          value={String(rate)}
          onChange={(v) => setRate(Number(v))}
        />
      </div>
      <div>
        <div style={label}>{tr("readAloud.sleepDefault")}</div>
        <Segmented
          theme={theme}
          options={SLEEP_DEFAULTS.map((d) => ({
            value: d,
            label:
              d === "off"
                ? tr("readAloud.sleep.off")
                : d === "chapter"
                  ? tr("readAloud.sleep.chapter")
                  : tr("readAloud.sleep.minutes", { n: Number(d) }),
          }))}
          value={prefs.sleepDefault}
          onChange={(v) => setReadAloudPref("sleepDefault", v as SleepDefault)}
        />
        <p style={{ margin: "6px 2px 0", fontSize: 11.5, color: theme.muted }}>
          {tr("readAloud.sleepDefault.hint")}
        </p>
      </div>
      <Switch
        theme={theme}
        label={tr("readAloud.follow")}
        hint={tr("readAloud.follow.hint")}
        on={prefs.follow}
        onChange={(v) => setReadAloudPref("follow", v)}
      />
      <Switch
        theme={theme}
        label={tr("readAloud.highlight")}
        hint={tr("readAloud.highlight.hint")}
        on={prefs.highlight}
        onChange={(v) => setReadAloudPref("highlight", v)}
      />
    </div>
  );
}

/** The "Edge voices only" test switch: a banner at the top while it is on,
 *  a quiet row at the bottom (development builds) to turn it on. */
function EdgeOnlyTest({ theme, on }: { theme: Theme; on: boolean }) {
  const { tr } = useI18n();
  const toggle = async () => {
    stopReadAloud();
    await setEdgeOnlyTest(!on);
  };
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
        borderRadius: 12,
        border: `${on ? 1 : 0.5}px ${on ? "solid" : "dashed"} ${on ? theme.ink : theme.ruleStrong}`,
        background: on
          ? `color-mix(in srgb, ${theme.ink} 6%, ${theme.paper})`
          : "transparent",
      }}
    >
      <span
        style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}
      >
        <span style={{ fontSize: 13.5, fontWeight: 650, color: theme.ink }}>
          {tr("readAloud.test.edgeOnly")}
        </span>
        <span style={{ fontSize: 11.5, color: theme.muted, lineHeight: 1.4 }}>
          {tr(
            on ? "readAloud.test.edgeOnly.on" : "readAloud.test.edgeOnly.hint",
          )}
        </span>
      </span>
      <Button
        theme={theme}
        variant={on ? "primary" : "outline"}
        size="sm"
        onClick={() => void toggle()}
      >
        {tr(on ? "readAloud.edge.revoke" : "readAloud.test.start")}
      </Button>
    </div>
  );
}

/** Once the reader has allowed Microsoft's online voices: say so, and let
 *  them take it back. Turning it off stops an Edge voice mid-reading; the
 *  next Edge voice asks again. */
function OnlineConsent({
  theme,
  card,
}: {
  theme: Theme;
  card: React.CSSProperties;
}) {
  const { tr } = useI18n();
  const given = edgeConsent.useSelect((c) => c.given);
  if (!given) return null;
  const turnOff = () => {
    revokeEdgeConsent();
    const s = readAloud.state;
    const ref = s.active && s.lang ? voiceFor(voices.state, s.lang) : null;
    if (ref && isEdgeRef(ref)) stopReadAloud();
  };
  return (
    <div
      style={{
        ...card,
        marginTop: 12,
        padding: "12px 14px",
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <span aria-hidden style={{ color: theme.ink, display: "flex" }}>
        <Icon name="globe" size={18} />
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        <span style={{ fontSize: 13.5, fontWeight: 600, color: theme.ink }}>
          {tr("readAloud.edge.allowed")}
        </span>
        <span style={{ fontSize: 11.5, color: theme.muted, lineHeight: 1.4 }}>
          {tr("readAloud.edge.allowed.hint")}
        </span>
      </span>
      <Button theme={theme} variant="outline" size="sm" onClick={turnOff}>
        {tr("readAloud.edge.revoke")}
      </Button>
    </div>
  );
}

function Switch({
  theme,
  label,
  hint,
  on,
  onChange,
}: {
  theme: Theme;
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: 44,
        padding: 0,
        border: "none",
        background: "transparent",
        color: theme.ink,
        cursor: "pointer",
        textAlign: "start",
        fontFamily: FONT_STACKS.sans,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13, fontWeight: 600 }}>
          {label}
        </span>
        <span style={{ display: "block", fontSize: 11.5, color: theme.muted }}>
          {hint}
        </span>
      </span>
      <span
        aria-hidden
        style={{
          position: "relative",
          width: 40,
          height: 24,
          borderRadius: 12,
          flexShrink: 0,
          background: on ? theme.ink : theme.ruleStrong,
          transition: "background 0.15s",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 3,
            insetInlineStart: on ? 19 : 3,
            width: 18,
            height: 18,
            borderRadius: 9,
            background: theme.paper,
            boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
            transition: "inset-inline-start 0.15s",
          }}
        />
      </span>
    </button>
  );
}

function ModelCard({
  view,
  theme,
  onInstall,
  onCancel,
  onDelete,
}: {
  view: ModelView;
  theme: Theme;
  onInstall: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const { tr, locale } = useI18n();
  const state = voices.use();
  const m = view.model;
  const size = formatBytes(modelBytes(m), locale);
  const langs = m.languages
    .map((l) => tr(l.tag === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en"))
    .join(" · ");
  const usedFor = READ_ALOUD_LANGS.filter((l) => {
    const r = voiceFor(state, l);
    return !!r && !isSystemVoice(r) && r.model === m.id;
  });
  const device = state.snapshot ? deviceInfo(state.snapshot) : null;
  const desktopOnly =
    device && !m.requirements.platforms.includes(device.platform);

  let fit: string;
  if (desktopOnly) fit = tr("readAloud.fit.desktop");
  else if (view.kind === "blocked") fit = tr("readAloud.fit.newer");
  else if (view.kind === "unfit")
    fit = tr("readAloud.fit.ram", {
      gb: Math.ceil(m.requirements.minRamMb / 1024),
    });
  else fit = tr("readAloud.fit.ok");

  let action: React.ReactNode;
  let detail: React.ReactNode = null;
  switch (view.kind) {
    case "installed":
      action = (
        <Button
          theme={theme}
          size="sm"
          variant="destructiveGhost"
          onClick={onDelete}
        >
          {tr("readAloud.delete")}
        </Button>
      );
      break;
    case "installing": {
      const p = view.progress;
      const pct = p.total > 0 ? Math.floor((p.bytes / p.total) * 100) : 0;
      detail = (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            marginTop: 8,
          }}
        >
          <div
            style={{
              height: 4,
              borderRadius: 2,
              background: theme.rule,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${pct}%`,
                height: "100%",
                background: theme.ink,
                transition: "width 0.3s",
              }}
            />
          </div>
          <span style={{ fontSize: 11, color: theme.muted }}>
            {p.phase === "verify"
              ? tr("readAloud.verifying")
              : tr("readAloud.downloading", { pct })}
            {p.total > 0 &&
              ` · ${formatBytes(p.bytes, locale)} / ${formatBytes(p.total, locale)}`}
          </span>
        </div>
      );
      action = (
        <Button theme={theme} size="sm" variant="ghost" onClick={onCancel}>
          {tr("readAloud.cancel")}
        </Button>
      );
      break;
    }
    case "failed":
      detail = (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: theme.danger }}>
          {view.error === "network"
            ? tr("readAloud.err.network")
            : view.error === "checksum"
              ? tr("readAloud.err.checksum")
              : view.error === "disk"
                ? tr("readAloud.err.disk")
                : tr("readAloud.err.other")}
        </p>
      );
      action = (
        <Button theme={theme} size="sm" variant="secondary" onClick={onInstall}>
          {tr("readAloud.retry")}
        </Button>
      );
      break;
    case "available":
      action = (
        <Button theme={theme} size="sm" variant="primary" onClick={onInstall}>
          {tr("readAloud.download", { size })}
        </Button>
      );
      break;
    default:
      action = (
        <Button theme={theme} size="sm" variant="secondary" disabled>
          {tr("readAloud.download", { size })}
        </Button>
      );
  }

  return (
    <div
      style={{
        padding: 14,
        borderRadius: 12,
        background: theme.paper,
        border: `0.5px solid ${theme.rule}`,
        opacity: desktopOnly ? 0.6 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Voiceprint
          seed={m.name}
          color={theme.ink}
          size={34}
          active={view.kind === "installing"}
        />
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 3,
          }}
        >
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 650, color: theme.ink }}>
              {m.name}
            </span>
            {m.status === "candidate" && (
              <span
                style={{
                  fontSize: 10,
                  padding: "1px 6px",
                  borderRadius: 6,
                  border: `0.5px solid ${theme.ruleStrong}`,
                  color: theme.muted,
                }}
              >
                {tr("readAloud.testing")}
              </span>
            )}
            {usedFor.length > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: "1px 6px",
                  borderRadius: 6,
                  background: theme.ink,
                  color: theme.paper,
                }}
              >
                {tr("readAloud.inUse", {
                  langs: usedFor
                    .map((l) =>
                      tr(
                        l === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en",
                      ),
                    )
                    .join(" · "),
                })}
              </span>
            )}
          </span>
          <span style={{ fontSize: 12, color: theme.muted }}>
            {m.family} · {langs} · {size}
          </span>
          <span style={{ fontSize: 11.5, color: theme.muted }}>
            {fit} ·{" "}
            <a
              href={m.license.url}
              target="_blank"
              rel="noreferrer"
              style={{ color: theme.muted }}
            >
              {tr("readAloud.license", { spdx: m.license.spdx })}
            </a>
          </span>
        </div>
        <div style={{ flexShrink: 0 }}>{action}</div>
      </div>
      {detail}
    </div>
  );
}
