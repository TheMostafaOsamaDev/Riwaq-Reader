// Choosing who reads a language: every installed voice that speaks it, as a
// cast list grouped by model. Each voice has a sample to hear before
// choosing; tapping the row chooses it. Shared by the Read aloud settings
// page and the player's sheet.

import { Icon } from "../components/Icon";
import type { Tr } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { FONT_STACKS, type Theme } from "../styles/tokens";
import { useEffect, useRef } from "react";
import {
  EDGE_MODEL_ID,
  edgeModel,
  isEdgeRef,
  isSystemVoice,
  loadEdgeVoices,
  SYSTEM_VOICE,
  SYSTEM_VOICE_LANGS,
  type VoiceRef,
  type VoicesState,
  voiceFor,
  voices,
} from "../store/voices";
import { readAloud } from "./controller";
import type { ReadAloudLang } from "./language";
import type { ManifestModel, ManifestVoice } from "./manifest";
import { requestEdgeConsent } from "./edgeConsent";
import { preview, refKey, togglePreview } from "./preview";
import { Avatar } from "./Avatar";

export interface VoiceOption {
  ref: VoiceRef;
  name: string;
  /** "Story · Female" */
  detail: string;
  model: ManifestModel | null;
}

const STYLE_KEYS = {
  story: "readAloud.style.story",
  news: "readAloud.style.news",
  assistant: "readAloud.style.assistant",
  promo: "readAloud.style.promo",
  essay: "readAloud.style.essay",
  gentle: "readAloud.style.gentle",
  calm: "readAloud.style.calm",
  studio: "readAloud.style.studio",
} as const;

export function voiceDetail(v: ManifestVoice, tr: Tr): string {
  const style = v.style?.toLowerCase();
  const parts = [
    style && style in STYLE_KEYS
      ? tr(STYLE_KEYS[style as keyof typeof STYLE_KEYS])
      : v.style,
    v.gender === "female"
      ? tr("readAloud.voice.female")
      : v.gender === "male"
        ? tr("readAloud.voice.male")
        : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

export interface VoiceGroup {
  key: string;
  /** The group's heading; null for the system voice, which has none. */
  title: string | null;
  /** The model every option belongs to; null for the suggestions, which mix
   *  models, and for the system voice. */
  model: ManifestModel | null;
  options: VoiceOption[];
}

/** Who reads each language best, best first: the voices put at the top of
 *  the list as suggestions, when they are installed (or, for Edge, offered). */
export const SUGGESTED: Record<ReadAloudLang, readonly string[]> = {
  ar: [
    "edge/ar-SA-ZariyahNeural",
    "edge/ar-SA-HamedNeural",
    "moss-tts-nano/ar-f",
    "moss-tts-nano/ar-m",
    "tiny-voca-arabic/sf1",
    "silma-tts-quality/ar",
  ],
  en: [
    "edge/en-US-AriaNeural",
    "edge/en-US-GuyNeural",
    "moss-tts-nano/Ava",
    "moss-tts-nano/Adam",
    "silma-tts-quality/en",
  ],
};
const SUGGESTION_COUNT = 4;

/** The rest of the list, a group per model, in the order they read the
 *  language best. Offline models first, then the online voices, then the
 *  system's own. A model not named here goes after the named ones. */
export const MODEL_ORDER: Record<ReadAloudLang, readonly string[]> = {
  ar: [
    "moss-tts-nano",
    "tiny-voca-arabic",
    "silma-tts-quality",
    "silma-tts-fast",
    "tiny-voca-saudi",
    "edge",
  ],
  en: ["moss-tts-nano", "silma-tts-quality", "silma-tts-fast", "edge"],
};

function rank(order: readonly string[], id: string): number {
  const i = order.indexOf(id);
  return i < 0 ? order.length - 0.5 : i;
}

/** Every voice that can read `lang`: a few suggestions first, then the rest
 *  grouped by model. Only voices native to `lang` are listed (a voice made
 *  for another language reads it with a heavy accent), except Edge's
 *  multilingual voice, which is made to read both. */
export function voiceOptions(
  state: VoicesState,
  lang: ReadAloudLang,
  tr: Tr,
): VoiceGroup[] {
  const groups: VoiceGroup[] = [];
  const models = (state.snapshot?.manifest.models ?? []).filter(
    (m) =>
      state.snapshot?.installed.models[m.id] &&
      m.languages.some((l) => l.tag === lang),
  );
  if (state.snapshot?.edge) models.push(edgeModel(state));
  for (const m of models) {
    const options = m.voices
      .filter((v) => !v.lang || v.lang === lang)
      .map((v) => ({
        ref: { model: m.id, voice: v.id } as VoiceRef,
        name: v.name,
        detail: voiceDetail(v, tr),
        model: m,
      }));
    if (options.length)
      groups.push({ key: m.id, title: m.name, model: m, options });
  }
  groups.sort(
    (a, b) => rank(MODEL_ORDER[lang], a.key) - rank(MODEL_ORDER[lang], b.key),
  );

  // Suggestions come out of their groups, so no voice is listed twice.
  const all = new Map(
    groups.flatMap((g) => g.options.map((o) => [refKey(o.ref), o] as const)),
  );
  const picks = SUGGESTED[lang]
    .map((k) => all.get(k))
    .filter((o): o is VoiceOption => !!o)
    .slice(0, SUGGESTION_COUNT);
  if (picks.length) {
    const taken = new Set(picks.map((o) => refKey(o.ref)));
    for (const g of groups)
      g.options = g.options.filter((o) => !taken.has(refKey(o.ref)));
    groups.unshift({
      key: "suggested",
      title: tr("readAloud.suggested"),
      model: null,
      options: picks.map((o) => ({
        ...o,
        // Where it comes from, and (for Edge) that it needs the internet:
        // the Suggested group mixes engines, so no heading says so.
        detail: [
          o.model?.family ?? o.model?.name,
          o.model?.id === EDGE_MODEL_ID ? tr("readAloud.edge.online") : null,
          o.detail,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    });
  }

  if (SYSTEM_VOICE_LANGS.includes(lang)) {
    groups.push({
      key: "system",
      title: null,
      model: null,
      options: [
        {
          ref: SYSTEM_VOICE,
          name: tr("readAloud.systemVoice"),
          detail: tr("readAloud.systemVoice.hint"),
          model: null,
        },
      ],
    });
  }
  return groups.filter((g) => g.options.length > 0);
}

/** The current voice for `lang` as a VoiceOption, if any. */
export function currentVoice(
  state: VoicesState,
  lang: ReadAloudLang,
  tr: Tr,
): VoiceOption | null {
  const ref = voiceFor(state, lang);
  if (!ref) return null;
  for (const g of voiceOptions(state, lang, tr))
    for (const o of g.options) if (refKey(o.ref) === refKey(ref)) return o;
  if (isSystemVoice(ref))
    return {
      ref,
      name: tr("readAloud.systemVoice"),
      detail: "",
      model: null,
    };
  // Assigned to a voice made for the other language.
  const m =
    ref.model === "edge"
      ? edgeModel(state)
      : state.snapshot?.manifest.models.find((x) => x.id === ref.model);
  const v = m?.voices.find((x) => x.id === ref.voice);
  return m && v
    ? { ref, name: v.name, detail: voiceDetail(v, tr), model: m }
    : null;
}

export function VoicePicker({
  lang,
  theme,
  query = "",
  onPick,
}: {
  lang: ReadAloudLang;
  theme: Theme;
  /** Show only voices whose name, description or engine contains this. */
  query?: string;
  onPick: (ref: VoiceRef) => void;
}) {
  const { tr } = useI18n();
  const state = voices.use();
  const pv = preview.use();
  const current = voiceFor(state, lang);
  useEffect(() => {
    if (state.snapshot?.edge) void loadEdgeVoices();
  }, [state.snapshot?.edge]);
  const all = voiceOptions(state, lang, tr);
  const q = query.trim().toLowerCase();
  const groups = q
    ? all
        .map((g) => ({
          ...g,
          options: g.options.filter((o) =>
            [o.name, o.detail, o.model?.name, g.title]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(q),
          ),
        }))
        .filter((g) => g.options.length > 0)
    : all;
  // Whether the chosen voice is the one reading this book right now.
  // "preparing" while the first clip of a paragraph is still being made.
  const live = readAloud.useSelect((r): "reading" | "preparing" | null =>
    !(r.active && r.playing && (r.lang ?? lang) === lang)
      ? null
      : !r.system && r.ahead[r.index] !== "ready" && r.progress === 0
        ? "preparing"
        : "reading",
  );
  // The list is long: bring the chosen voice into view when it opens.
  const chosenRow = useRef<HTMLDivElement | null>(null);
  const hasGroups = groups.length > 0;
  useEffect(() => {
    if (hasGroups) chosenRow.current?.scrollIntoView({ block: "nearest" });
  }, [hasGroups]);
  // Edge voices send text to Microsoft: choosing one, or hearing its
  // sample, waits for the reader's yes (asked once, then remembered).
  const pick = async (ref: VoiceRef) => {
    if (isEdgeRef(ref) && !(await requestEdgeConsent())) return;
    onPick(ref);
  };
  const hear = async (ref: VoiceRef) => {
    if (isEdgeRef(ref) && !(await requestEdgeConsent())) return;
    void togglePreview(ref, lang);
  };
  if (q && groups.length === 0 && all.length > 0) {
    return (
      <p style={{ margin: 0, fontSize: 13, color: theme.muted }}>
        {tr("readAloud.noVoiceMatches", { query: query.trim() })}
      </p>
    );
  }
  if (groups.length === 0) {
    return (
      <p style={{ margin: 0, fontSize: 13, color: theme.muted }}>
        {tr("readAloud.noVoices", {
          lang: tr(lang === "ar" ? "readAloud.lang.ar" : "readAloud.lang.en"),
        })}
      </p>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {groups.map((g) => (
        <div key={g.key}>
          {g.title && (
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 650,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: theme.muted,
                margin: "0 2px 6px",
              }}
            >
              {g.title}
              {g.model?.id === "edge" && ` · ${tr("readAloud.edge.online")}`}
            </div>
          )}
          <div
            role="radiogroup"
            aria-label={g.title ?? tr("readAloud.systemVoice")}
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fill, minmax(min(100%, 220px), 1fr))",
              gap: 6,
            }}
          >
            {g.options.map((o) => {
              const key = refKey(o.ref);
              const selected = !!current && refKey(current) === key;
              const sampling = pv.key === key;
              return (
                <VoiceRow
                  key={key}
                  rowRef={selected ? chosenRow : undefined}
                  option={o}
                  theme={theme}
                  selected={selected}
                  live={selected ? live : null}
                  sampling={sampling ? pv.phase : null}
                  onPick={() => void pick(o.ref)}
                  onPreview={() => void hear(o.ref)}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function VoiceRow({
  rowRef,
  option,
  theme,
  selected,
  live,
  sampling,
  onPick,
  onPreview,
}: {
  rowRef?: React.Ref<HTMLDivElement>;
  option: VoiceOption;
  theme: Theme;
  selected: boolean;
  /** Selected, and reading (or about to read) the book at this moment. */
  live: "reading" | "preparing" | null;
  sampling: "preparing" | "playing" | null;
  onPick: () => void;
  onPreview: () => void;
}) {
  const { tr } = useI18n();
  // The chosen voice is drawn inverted, ink on paper, like the other "on"
  // controls (speed chip, Voices button). Ink and paper are each theme's AA
  // text pair, so the swap reads in all four themes.
  const fg = selected ? theme.paper : theme.ink;
  const bg = selected ? theme.ink : theme.paper;
  const soft = selected
    ? `color-mix(in srgb, ${theme.paper} 72%, ${theme.ink})`
    : theme.muted;
  const state = !selected
    ? null
    : tr(
        live === "reading"
          ? "readAloud.readingNow"
          : live === "preparing"
            ? "readAloud.preparing"
            : "readAloud.chosen",
      );
  return (
    <div
      ref={rowRef}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        paddingBlock: 8,
        paddingInlineStart: 10,
        paddingInlineEnd: 8,
        borderRadius: 12,
        background: bg,
        color: fg,
        border: `0.5px solid ${selected ? theme.ink : theme.rule}`,
        transition: "background 0.18s, color 0.18s, border-color 0.18s",
      }}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-current={live === "reading" ? "true" : undefined}
        onClick={onPick}
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          gap: 10,
          border: "none",
          background: "transparent",
          padding: 0,
          cursor: "pointer",
          color: fg,
          textAlign: "start",
          fontFamily: FONT_STACKS.sans,
        }}
      >
        <Avatar
          seed={option.name + (option.model?.id ?? "")}
          size={36}
          color={fg}
          tint={selected ? 16 : 8}
          speaking={sampling === "playing" || live === "reading"}
          busy={sampling === "preparing" || live === "preparing"}
        />
        {/* Always two lines, so choosing a voice never moves the list. */}
        <span
          style={{
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            lineHeight: 1.3,
          }}
        >
          <span
            style={{
              fontSize: 14,
              fontWeight: selected ? 700 : 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {option.name}
          </span>
          {(state || option.detail) && (
            <span
              style={{
                fontSize: 11.5,
                color: soft,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {state && (
                <span style={{ color: fg, fontWeight: 650 }}>{state}</span>
              )}
              {state && option.detail && " · "}
              {option.detail}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={onPreview}
        aria-label={
          sampling
            ? tr("readAloud.previewStop")
            : tr("readAloud.preview", { name: option.name })
        }
        title={
          sampling
            ? tr("readAloud.previewStop")
            : tr("readAloud.preview", { name: option.name })
        }
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          border: `0.5px solid ${
            selected
              ? `color-mix(in srgb, ${theme.paper} 40%, transparent)`
              : theme.ruleStrong
          }`,
          background: sampling ? fg : "transparent",
          color: sampling ? bg : fg,
          cursor: "pointer",
        }}
      >
        {sampling === "preparing" ? (
          <span
            aria-hidden
            style={{
              width: 12,
              height: 12,
              borderRadius: 6,
              border: `1.5px solid currentColor`,
              borderTopColor: "transparent",
              animation: "riwaq-ra-spin 0.9s linear infinite",
            }}
          />
        ) : (
          <Icon
            name={sampling ? "pause" : "play"}
            size={12}
            fill="currentColor"
          />
        )}
        <style>
          {"@keyframes riwaq-ra-spin { to { transform: rotate(360deg); } }"}
        </style>
      </button>
    </div>
  );
}
