// The Profile page's dialogs: goals, the profile itself, one book's stats.

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  addDays,
  dayRange,
  foldLooseNovels,
  secondsLeft,
  sumTotal,
  timeByBook,
} from "../../profile/activity";
import { activity, loadActivity } from "../../profile/activityStore";
import {
  COVER_PATTERNS,
  GOAL_BOOKS,
  GOAL_MINUTES,
  IMAGE_CENTER,
  NAME_MAX,
  prepareImage,
  type PreparedImage,
  type ProfileCover,
  profile,
  updateProfile,
} from "../../profile/profileStore";
import { type BookIndexEntry, readImageFile } from "../../store/library";
import { paletteForId } from "../../store/palette";
import type { Theme } from "../../styles/tokens";
import { BookCover } from "../BookCover";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { useFormat } from "./format";
import { ImagePosition } from "./ImagePosition";
import { Avatar, CoverArt, DayBars, type Layout, ProfileDialog } from "./parts";

interface DialogProps {
  theme: Theme;
  layout: Layout;
  onClose: () => void;
}

function Footer({
  theme,
  error,
  busy,
  onCancel,
  onSave,
}: {
  theme: Theme;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { tr } = useI18n();
  return (
    <div className="pf-dialog-foot">
      <p role="alert">{error}</p>
      <Button theme={theme} variant="outline" onClick={onCancel}>
        {tr("common.cancel")}
      </Button>
      <Button theme={theme} variant="primary" onClick={onSave} disabled={busy}>
        {tr("common.save")}
      </Button>
    </div>
  );
}

/** Save, then close; or say why not and stay open. */
function useSave() {
  const { tr } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<void>, close: () => void) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await save();
      close();
    } catch (e) {
      console.error("[profile] save failed:", e);
      setError(tr("profile.saveError"));
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function Stepper({
  value,
  range,
  text,
  onChange,
}: {
  value: number;
  range: { min: number; max: number; step: number };
  text: string;
  onChange: (v: number) => void;
}) {
  const { tr } = useI18n();
  const button = (dir: -1 | 1) => {
    const next = value + dir * range.step;
    return (
      <button
        type="button"
        className="pf-round"
        aria-label={tr(dir < 0 ? "profile.decrease" : "profile.increase")}
        disabled={next < range.min || next > range.max}
        onClick={() => onChange(next)}
      >
        <Icon name={dir < 0 ? "minus" : "plus"} size={18} />
      </button>
    );
  };
  return (
    <div className="pf-stepper">
      {button(-1)}
      <output className="pf-num">{text}</output>
      {button(1)}
    </div>
  );
}

export function GoalsDialog({
  theme,
  layout,
  onClose,
  average,
  finishedThisYear,
}: DialogProps & {
  /** Seconds on an average reading day, 0 with no history. */
  average: number;
  finishedThisYear: number;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const saved = profile.state.data;
  const [minutes, setMinutes] = useState(saved.goalMinutes);
  const [books, setBooks] = useState(saved.goalBooks);
  const [restDays, setRestDays] = useState(saved.restDays);
  const { busy, error, run } = useSave();
  return (
    <ProfileDialog
      theme={theme}
      layout={layout}
      title={tr("profile.goals")}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className="pf-field">
            <h3>{tr("profile.dailyGoal")}</h3>
            <Stepper
              value={minutes}
              range={GOAL_MINUTES}
              text={f.dur(minutes * 60)}
              onChange={setMinutes}
            />
            <div className="pf-acts">
              {[15, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="pf-chip pf-num"
                  aria-pressed={m === minutes}
                  onClick={() => setMinutes(m)}
                >
                  {f.dur(m * 60)}
                </button>
              ))}
            </div>
            {average >= 60 && (
              <p style={{ marginTop: 10 }}>
                {tr("profile.dailyHint", { time: f.dur(average) })}
              </p>
            )}
          </div>
          <div className="pf-field">
            <h3>{tr("profile.yearlyGoal")}</h3>
            <Stepper
              value={books}
              range={GOAL_BOOKS}
              text={f.count(books, "book")}
              onChange={setBooks}
            />
            <p>
              {finishedThisYear > 0
                ? tr("profile.yearlyHint", {
                    books: f.count(finishedThisYear, "book"),
                  })
                : tr("profile.yearHint")}
            </p>
          </div>
          <div className="pf-field">
            <button
              type="button"
              role="switch"
              aria-checked={restDays}
              className="pf-plain pf-toggle"
              onClick={() => setRestDays(!restDays)}
            >
              <span>
                {tr("profile.restDays")}
                <small>{tr("profile.restDaysHint")}</small>
              </span>
              <span className="pf-switch" />
            </button>
          </div>
          <Footer
            theme={theme}
            error={error}
            busy={busy}
            onCancel={close}
            onSave={() =>
              void run(
                () =>
                  updateProfile({
                    goalMinutes: minutes,
                    goalBooks: books,
                    restDays,
                  }),
                close,
              )
            }
          />
        </>
      )}
    </ProfileDialog>
  );
}

interface PickedImage {
  /** The picked file itself, on screen while the smaller copy is made. */
  url: string;
  image: Promise<PreparedImage | null>;
}

export function EditProfileDialog({ theme, layout, onClose }: DialogProps) {
  const { tr, locale } = useI18n();
  const f = useFormat();
  const saved = profile.state;
  const [name, setName] = useState(saved.data.name);
  // undefined: as saved. null: taken off.
  const [picture, setPicture] = useState<PickedImage | null | undefined>();
  const [pictureAt, setPictureAt] = useState(saved.data.pictureAt);
  const [cover, setCover] = useState<ProfileCover>(saved.data.cover);
  const [coverImage, setCoverImage] = useState<PickedImage | null>(null);
  const { busy, error, setError, run } = useSave();

  // The previews' URLs, let go of when the dialog is gone.
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL(u);
    },
    [],
  );
  const pick = async (kind: "picture" | "cover") => {
    setError(null);
    try {
      const picked = await readImageFile();
      if (!picked) return;
      const image = prepareImage(kind, picked.bytes);
      const url = URL.createObjectURL(new Blob([picked.bytes.slice().buffer]));
      urls.current.push(url);
      const before = { picture, pictureAt, cover, coverImage };
      if (kind === "picture") {
        setPicture({ url, image });
        setPictureAt(IMAGE_CENTER);
      } else {
        setCoverImage({ url, image });
        // The file name comes with saving; until then the preview stands in.
        setCover({ kind: "image", file: "", ...IMAGE_CENTER });
      }
      if (!(await image)) {
        if (kind === "picture") {
          setPicture(before.picture);
          setPictureAt(before.pictureAt);
        } else {
          setCoverImage(before.coverImage);
          setCover(before.cover);
        }
        throw new Error("not a readable image");
      }
    } catch (e) {
      console.error("[profile] image pick failed:", e);
      setError(tr("profile.badImage"));
    }
  };

  const save = async () => {
    const newPicture = picture ? await picture.image : null;
    const newCover =
      cover.kind === "image" && coverImage ? await coverImage.image : null;
    await updateProfile(
      {
        name: name.trim(),
        ...(picture === null ? { picture: null } : {}),
        pictureAt: pictureSrc ? pictureAt : IMAGE_CENTER,
        cover,
      },
      {
        ...(newPicture ? { picture: newPicture } : {}),
        ...(newCover ? { cover: newCover } : {}),
      },
    );
  };

  const pictureSrc =
    picture === undefined ? saved.pictureSrc : (picture?.url ?? null);
  const coverSrc = coverImage?.url ?? saved.coverSrc;
  return (
    <ProfileDialog
      theme={theme}
      layout={layout}
      title={tr("profile.edit")}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className="pf-field">
            <h3>{tr("profile.picture")}</h3>
            {pictureSrc && (
              <ImagePosition
                kind="picture"
                src={pictureSrc}
                at={pictureAt}
                onChange={setPictureAt}
              />
            )}
            <div className="pf-acts">
              {!pictureSrc && (
                <Avatar
                  src={null}
                  at={IMAGE_CENTER}
                  name={name || tr("profile.unnamed")}
                />
              )}
              <Button
                theme={theme}
                variant="outline"
                onClick={() => void pick("picture")}
              >
                {tr("profile.chooseImage")}
              </Button>
              {pictureSrc && (
                <Button
                  theme={theme}
                  variant="destructiveGhost"
                  onClick={() => setPicture(null)}
                >
                  {tr("profile.removePicture")}
                </Button>
              )}
            </div>
          </div>
          <label className="pf-field" style={{ display: "block" }}>
            <h3>{tr("profile.name")}</h3>
            <input
              className="pf-input riwaq-field"
              dir={name ? "auto" : locale === "ar" ? "rtl" : "ltr"}
              maxLength={NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="pf-field">
            <h3>{tr("profile.cover")}</h3>
            {cover.kind === "image" && coverSrc ? (
              <ImagePosition
                kind="cover"
                src={coverSrc}
                at={cover}
                onChange={(at) => setCover({ ...cover, ...at })}
              />
            ) : (
              <div className="pf-preview">
                <CoverArt cover={cover} src={null} />
              </div>
            )}
            <div className="pf-patterns">
              {Array.from({ length: COVER_PATTERNS }, (_, v) => (
                <button
                  // biome-ignore lint/suspicious/noArrayIndexKey: the index is the pattern
                  key={v}
                  type="button"
                  className="pf-plain"
                  aria-label={tr("profile.coverN", { n: f.num(v + 1) })}
                  aria-pressed={cover.kind === "pattern" && cover.v === v}
                  onClick={() => setCover({ kind: "pattern", v })}
                >
                  <CoverArt cover={{ kind: "pattern", v }} src={null} />
                </button>
              ))}
            </div>
            <Button
              theme={theme}
              variant="outline"
              onClick={() => void pick("cover")}
            >
              {tr("profile.chooseImage")}
            </Button>
          </div>
          <Footer
            theme={theme}
            error={error}
            busy={busy}
            onCancel={close}
            onSave={() => void run(save, close)}
          />
        </>
      )}
    </ProfileDialog>
  );
}

export function BookStatsDialog({
  theme,
  layout,
  bookId,
  books,
  covers,
  onOpen,
  onToggleFavorite,
  onMarkFinished,
  onClose,
}: DialogProps & {
  bookId: string;
  books: BookIndexEntry[];
  covers: Record<string, string>;
  onOpen: (id: string) => void;
  onToggleFavorite: (book: BookIndexEntry) => void;
  onMarkFinished: (id: string) => void;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const raw = activity.useSelect((s) => s.log);
  useEffect(() => void loadActivity(), []);
  const log = useMemo(() => foldLooseNovels(raw, books), [raw, books]);
  const time = useMemo(
    () => timeByBook(log).find((t) => t.id === bookId),
    [log, bookId],
  );
  const book = books.find((b) => b.id === bookId);
  const today = new Date();
  const last30 = dayRange(log, addDays(today, -29), 30, bookId);

  const title = book?.title || time?.title || tr("common.untitled");
  const author = book?.author || time?.author || tr("common.unknownAuthor");
  const left = time && book ? secondsLeft(time, book.progress) : null;
  const facts: [string, string][] = time
    ? [
        [tr("profile.time"), f.dur(time.total)],
        [tr("profile.days"), f.num(time.days)],
        [tr("profile.started"), f.short(time.first)],
        [tr("profile.lastRead"), f.short(time.last)],
        ...(book
          ? ([
              [
                tr("profile.progress"),
                `${f.num(Math.round(book.progress * 100))}%`,
              ],
            ] as [string, string][])
          : []),
        ...(left === null
          ? []
          : ([[tr("profile.timeLeft"), f.dur(left)]] as [string, string][])),
      ]
    : [];
  const favorite = book?.favoriteAt !== undefined;

  return (
    <ProfileDialog
      theme={theme}
      layout={layout}
      title={tr("profile.stats")}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className="pf-book">
            <div>
              <BookCover
                title={title}
                author={author}
                palette={paletteForId(bookId)}
                size="sm"
                src={covers[bookId]}
                fluid
              />
            </div>
            <div>
              <h2 dir="auto">{title}</h2>
              <p className="pf-muted" dir="auto">
                {author}
              </p>
              {book ? (
                <div className="pf-acts">
                  <Button
                    theme={theme}
                    variant="primary"
                    onClick={() => {
                      close();
                      onOpen(book.id);
                    }}
                  >
                    {tr("profile.resume")}
                  </Button>
                  <Button
                    theme={theme}
                    variant="outline"
                    iconOnly
                    aria-pressed={favorite}
                    aria-label={tr(
                      favorite ? "favorites.remove" : "favorites.add",
                    )}
                    title={tr(favorite ? "favorites.remove" : "favorites.add")}
                    onClick={() => onToggleFavorite(book)}
                    leadingIcon={
                      <Icon
                        name="heart"
                        size={17}
                        fill={favorite ? "currentColor" : undefined}
                      />
                    }
                  />
                  {/* The last chapter being open is not the same as having
                      finished, so it is asked rather than assumed. */}
                  {book.progress >= 1 && book.status !== "finished" && (
                    <Button
                      theme={theme}
                      variant="outline"
                      onClick={() => onMarkFinished(book.id)}
                    >
                      {tr("profile.markFinished")}
                    </Button>
                  )}
                </div>
              ) : (
                <p className="pf-muted">{tr("profile.deletedBook")}</p>
              )}
            </div>
          </div>
          {time ? (
            <>
              <dl className="pf-facts pf-num">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {sumTotal(last30) >= 60 && (
                <>
                  <h3 className="pf-chart-title">{tr("profile.last30")}</h3>
                  <DayBars
                    days={last30}
                    labelEvery={5}
                    label={`${tr("profile.last30")}: ${f.dur(sumTotal(last30))}`}
                  />
                </>
              )}
            </>
          ) : (
            <p className="pf-muted">{tr("profile.noTime")}</p>
          )}
        </>
      )}
    </ProfileDialog>
  );
}
