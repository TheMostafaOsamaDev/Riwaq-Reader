// The Profile page and the page with every favorite. Drawn inside the library's
// shell (DesktopLibrary, MobileLibrary), whose books, covers and book menu they
// use.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import {
  type ActivityLog,
  addDays,
  allDays,
  type DayStat,
  dayKey,
  dayRange,
  firstDay,
  foldLooseNovels,
  streaks,
  sumListen,
  sumTotal,
} from "../../profile/activity";
import { activity, loadActivity } from "../../profile/activityStore";
import { loadProfile, profile } from "../../profile/profileStore";
import { useToday } from "../../profile/useToday";
import { flowInput, useAndroidUpdateSelect } from "../../store/androidUpdate";
import { dotFor, useDesktopUpdateSelect } from "../../store/desktopUpdate";
import type { BookIndexEntry } from "../../store/library";
import {
  back,
  getState as getNavState,
  goProfile,
} from "../../store/navigation";
import { paletteForId } from "../../store/palette";
import { attentionDot } from "../../store/updateFlow";
import type { Theme, ThemeKey } from "../../styles/tokens";
import { BookCover } from "../BookCover";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { favoritesHint } from "../library/EmptyState";
import { EditProfileDialog, GoalsDialog } from "./dialogs";
import { type Format, useFormat } from "./format";
import {
  Avatar,
  BookButton,
  BookTile,
  CoverArt,
  DayBars,
  dayTip,
  type Layout,
  Meter,
  MiniCover,
  type OpenMenu,
  Pager,
  rootClass,
  Segments,
  themeVars,
  Tips,
} from "./parts";
import {
  type BookRow,
  bookRows,
  currentBook,
  favoritesOf,
  type FinishedBook,
  finishedCount,
  finishedIn,
  heatLevel,
  readingSince,
} from "./profileData";
import { HighlightsSection } from "./HighlightsPage";

export { BookStatsDialog } from "./dialogs";
export { HighlightsPage } from "./HighlightsPage";

interface PageProps {
  theme: Theme;
  themeKey: ThemeKey;
  layout: Layout;
  books: BookIndexEntry[];
  covers: Record<string, string>;
  /** Open a book's reading stats. */
  onStats: (id: string) => void;
  onContextMenu: OpenMenu;
}

/** What the reader had open on the page, kept while they are on a page opened
 *  from it, so Back lands where they left. Any other way in starts afresh. */
interface PageView {
  scroll: number;
  range: "week" | "month";
  /** Weeks or months back from now, and years back in the year chart. */
  offset: number;
  yearOffset: number;
  sort: "time" | "recent";
  all: boolean;
}
const FRESH: PageView = {
  scroll: 0,
  range: "month",
  offset: 0,
  yearOffset: 0,
  sort: "time",
  all: false,
};
let left: PageView = FRESH;

export function ProfilePage({
  theme,
  themeKey,
  layout,
  books,
  covers,
  onOpen,
  onStats,
  onContextMenu,
  onOpenSettings,
  onGoLibrary,
  showBack = false,
}: PageProps & {
  onOpen: (id: string) => void;
  onOpenSettings: () => void;
  onGoLibrary: () => void;
  /** Phone, on a bar where Profile is a side-trip: a way back. */
  showBack?: boolean;
}) {
  const { tr, dir } = useI18n();
  const f = useFormat();
  const phone = layout === "mobile";
  const today = useToday();
  const { data, pictureSrc, coverSrc } = profile.use();
  const raw = activity.useSelect((s) => s.log);
  const loaded = activity.useSelect((s) => s.loaded);
  useEffect(() => {
    void loadProfile();
    void loadActivity();
  }, []);
  const androidDot = useAndroidUpdateSelect((s) => attentionDot(flowInput(s)));
  const desktopDot = useDesktopUpdateSelect(dotFor);
  const updateDot = androidDot || desktopDot;

  const [view, setView] = useState<PageView>(() =>
    getNavState().move === "pop" ? left : FRESH,
  );
  const patch = (p: Partial<PageView>) => setView((v) => ({ ...v, ...p }));
  const viewRef = useRef(view);
  viewRef.current = view;
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    el.scrollTop = viewRef.current.scroll;
    let scroll = el.scrollTop;
    const onScroll = () => {
      scroll = el.scrollTop;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      left = { ...viewRef.current, scroll };
    };
  }, []);

  const [dialog, setDialog] = useState<"goals" | "edit" | null>(null);
  const log = useMemo(() => foldLooseNovels(raw, books), [raw, books]);
  const days = useMemo(() => allDays(log, today), [log, today]);
  const read = days.filter((d) => d.total >= 60);
  const average = read.length ? sumTotal(read) / read.length : 0;
  const finished = finishedIn(today.getFullYear(), books, log);
  const name = data.name || tr("profile.unnamed");
  const since = readingSince(data.since, books, firstDay(log));
  const dialogProps = {
    theme,
    layout,
    onClose: () => setDialog(null),
  };

  return (
    <div
      ref={root}
      className={rootClass(layout, "pf-page")}
      style={themeVars(theme)}
      dir={dir}
    >
      <div className="pf-wrap">
        <div className="pf-cover">
          <CoverArt cover={data.cover} src={coverSrc} />
          {phone && showBack && (
            <button
              type="button"
              className="pf-on-cover"
              style={{ insetInlineStart: 14 }}
              aria-label={tr("common.back")}
              onClick={() => back()}
            >
              <Icon name="arrowL" size={20} className="rtl-flip-x" />
            </button>
          )}
          {phone && (
            <button
              type="button"
              className="pf-on-cover"
              style={{ insetInlineEnd: 14 }}
              aria-label={tr(
                updateDot ? "sidebar.settingsUpdate" : "sidebar.settings",
              )}
              onClick={onOpenSettings}
            >
              <Icon name="settings" size={20} />
              {updateDot && <UpdateDot theme={theme} corner />}
            </button>
          )}
        </div>
        <div className="pf-who">
          <Avatar src={pictureSrc} at={data.pictureAt} name={name} />
          <div className="pf-id">
            <h1>
              <bdi>{name}</bdi>
            </h1>
            <p className="pf-muted">
              {tr("profile.since", {
                date: f.date(since, { month: "long", year: "numeric" }),
              })}
            </p>
          </div>
          <div className="pf-acts">
            <Button
              theme={theme}
              variant="outline"
              onClick={() => setDialog("edit")}
              leadingIcon={<Icon name="pencil" size={15} />}
            >
              {tr("profile.edit")}
            </Button>
            {!phone && (
              <Button
                theme={theme}
                variant="outline"
                onClick={onOpenSettings}
                leadingIcon={<Icon name="settings" size={15} />}
                {...(updateDot
                  ? { "aria-label": tr("sidebar.settingsUpdate") }
                  : {})}
              >
                {tr("sidebar.settings")}
                {updateDot && <UpdateDot theme={theme} />}
              </Button>
            )}
          </div>
        </div>

        <section className="pf-section">
          <div className="pf-hd">
            <h2>{tr("profile.goals")}</h2>
            <button
              type="button"
              className="pf-link"
              onClick={() => setDialog("goals")}
            >
              <Icon name="pencil" size={15} />
              {tr("profile.editGoals")}
            </button>
          </div>
          <div className="pf-goals">
            <TodayGoal
              theme={theme}
              layout={layout}
              days={dayRange(log, addDays(today, -6), 7)}
              goalMinutes={data.goalMinutes}
              book={currentBook(books)}
              covers={covers}
              onOpen={onOpen}
              onStats={onStats}
              onContextMenu={onContextMenu}
              onGoLibrary={onGoLibrary}
            />
            <YearGoal
              layout={layout}
              year={today.getFullYear()}
              finished={finished}
              goal={data.goalBooks}
              covers={covers}
              onStats={onStats}
              onContextMenu={onContextMenu}
            />
          </div>
        </section>

        {/* Not before the log has been read: an old reader must not be told
            for a moment that nothing was ever recorded. */}
        {loaded && read.length === 0 && (
          <section className="pf-section">
            <div className="pf-empty">
              <Icon name="chart" size={24} />
              <p>
                <b>{tr("profile.startTitle")}</b>
                {tr("profile.startBody")}
              </p>
            </div>
          </section>
        )}
        <Overview
          days={days}
          read={read.length}
          average={average}
          restDays={data.restDays}
          finished={finishedCount(books, log)}
        />
        <Activity
          log={log}
          layout={layout}
          today={today}
          goalMinutes={data.goalMinutes}
          view={view}
          patch={patch}
        />

        <HighlightsSection
          theme={theme}
          themeKey={themeKey}
          layout={layout}
          books={books}
          covers={covers}
        />
        <Favorites
          layout={layout}
          books={books}
          covers={covers}
          onStats={onStats}
          onContextMenu={onContextMenu}
        />
        <ByBook
          rows={bookRows(log, books, view.sort)}
          layout={layout}
          covers={covers}
          view={view}
          patch={patch}
          onStats={onStats}
          onContextMenu={onContextMenu}
        />

        <p className="pf-note">
          <Icon name={data.track ? "lock" : "pause"} size={16} />
          <span>{tr(data.track ? "profile.private" : "profile.paused")}</span>
        </p>
      </div>
      <Tips root={root} />
      {dialog === "goals" && (
        <GoalsDialog
          {...dialogProps}
          average={average}
          finishedThisYear={finished.length}
        />
      )}
      {dialog === "edit" && <EditProfileDialog {...dialogProps} />}
    </div>
  );
}

function UpdateDot({ theme, corner }: { theme: Theme; corner?: boolean }) {
  return (
    <span
      data-update-dot
      aria-hidden="true"
      style={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        background: theme.danger,
        ...(corner
          ? { position: "absolute", top: 9, insetInlineEnd: 9 }
          : { marginInlineStart: 8, display: "inline-block" }),
      }}
    />
  );
}

// ── goals ─────────────────────────────────────────────────────────────────

function TodayGoal({
  theme,
  layout,
  days,
  goalMinutes,
  book,
  covers,
  onOpen,
  onStats,
  onContextMenu,
  onGoLibrary,
}: {
  theme: Theme;
  layout: Layout;
  /** The last seven, today last. */
  days: DayStat[];
  goalMinutes: number;
  book: BookIndexEntry | undefined;
  covers: Record<string, string>;
  onOpen: (id: string) => void;
  onStats: (id: string) => void;
  onContextMenu: OpenMenu;
  onGoLibrary: () => void;
}) {
  const { tr, locale } = useI18n();
  const f = useFormat();
  const goal = goalMinutes * 60;
  const { total } = days[days.length - 1];
  const minutes = Math.floor(total / 60);
  return (
    <div className="pf-goal">
      <h3>{tr("profile.today")}</h3>
      <div className="pf-now">
        {book ? (
          <BookButton
            id={book.id}
            layout={layout}
            onClick={() => onStats(book.id)}
            onMenu={onContextMenu}
            aria-label={book.title || tr("common.untitled")}
          >
            <BookCover
              title={book.title}
              author={book.author}
              palette={paletteForId(book.id)}
              size="sm"
              src={covers[book.id]}
              fluid
            />
          </BookButton>
        ) : (
          <div className="pf-slot" />
        )}
        <div>
          <div className="pf-big pf-num">
            {f.num(minutes)}
            <small>{tr("profile.ofMinutes", { n: f.num(goalMinutes) })}</small>
          </div>
          <Meter value={total / goal} />
          <p className="pf-muted">
            {total >= goal
              ? tr("profile.dayMet")
              : tr("profile.toGo", {
                  time: f.dur((goalMinutes - minutes) * 60),
                })}
          </p>
          {book ? (
            <Button
              theme={theme}
              variant="primary"
              onClick={() => onOpen(book.id)}
              leadingIcon={<Icon name="book" size={15} />}
            >
              {tr("profile.resume")}
            </Button>
          ) : (
            <Button theme={theme} variant="primary" onClick={onGoLibrary}>
              {tr("profile.chooseBook")}
            </Button>
          )}
        </div>
      </div>
      <div className="pf-week">
        {days.map((d, i) => {
          const now = i === days.length - 1;
          return (
            <div
              key={d.key}
              className={now ? "pf-is-today" : undefined}
              data-tip={dayTip(d, f, tr("profile.noReading"))}
            >
              <Meter value={d.total / goal} />
              <span>
                {now
                  ? tr("profile.today")
                  : // Arabic's short names are the full ones, with "day".
                    f
                      .date(d.date, {
                        weekday: locale === "ar" ? "long" : "short",
                      })
                      .replace(/^يوم /, "")}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const COVER_SLOTS = 16;

function YearGoal({
  layout,
  year,
  finished,
  goal,
  covers,
  onStats,
  onContextMenu,
}: {
  layout: Layout;
  year: number;
  /** First to last. */
  finished: FinishedBook[];
  goal: number;
  covers: Record<string, string>;
  onStats: (id: string) => void;
  onContextMenu: OpenMenu;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const n = finished.length;
  const slots = Math.min(COVER_SLOTS, Math.max(n, goal));
  // More than fit: the latest, with one slot given to the count of the rest.
  const shown = n > slots ? finished.slice(n - slots + 1) : finished;
  return (
    <div className="pf-goal">
      <h3>
        {tr("profile.inYear", {
          year: f.date(new Date(year, 0, 1), { year: "numeric" }),
        })}
      </h3>
      <div className="pf-big pf-num">
        {f.num(n)}
        <small>{tr("profile.ofBooks", { books: f.count(goal, "book") })}</small>
      </div>
      <div className="pf-covers">
        {n > slots && (
          <div className="pf-slot pf-num">+{f.num(n - slots + 1)}</div>
        )}
        {shown.map((b) => {
          const title = b.title || tr("common.untitled");
          return (
            <BookButton
              key={b.id}
              id={b.id}
              layout={layout}
              onClick={() => onStats(b.id)}
              onMenu={b.entry && onContextMenu}
              aria-label={title}
              data-tip={`${title}\n${f.short(new Date(b.at))}`}
            >
              <MiniCover id={b.id} title={title} src={covers[b.id]} />
            </BookButton>
          );
        })}
        {Array.from({ length: Math.max(0, slots - n) }, (_, i) => (
          <div key={i} className="pf-slot" />
        ))}
      </div>
      <p className="pf-muted">
        {n >= goal
          ? tr("profile.yearMet")
          : n === 0
            ? tr("profile.yearHint")
            : tr("profile.booksToGo", {
                books: f.count(goal - n, "book"),
                date: f.date(new Date(year, 11, 31), {
                  day: "numeric",
                  month: "long",
                }),
              })}
      </p>
    </div>
  );
}

// ── overview ──────────────────────────────────────────────────────────────

function Overview({
  days,
  read,
  average,
  restDays,
  finished,
}: {
  days: DayStat[];
  read: number;
  average: number;
  restDays: boolean;
  finished: number;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const { current, longest } = streaks(days, restDays);
  const items = [
    [tr("profile.timeRead"), f.dur(sumTotal(days))],
    [tr("profile.streak"), f.count(current, "day")],
    [tr("profile.longestStreak"), f.count(longest, "day")],
    [tr("profile.daysRead"), f.num(read)],
    [tr("profile.booksFinished"), f.num(finished)],
    [tr("profile.average"), f.dur(average)],
  ];
  return (
    <section className="pf-section">
      <div className="pf-hd">
        <h2>{tr("profile.overview")}</h2>
      </div>
      <dl className="pf-over">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="pf-num">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ── activity ──────────────────────────────────────────────────────────────

interface ViewProps {
  view: PageView;
  patch: (p: Partial<PageView>) => void;
}

function Activity({
  log,
  layout,
  today,
  goalMinutes,
  view,
  patch,
}: ViewProps & {
  log: ActivityLog;
  layout: Layout;
  today: Date;
  goalMinutes: number;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  const { range, offset } = view;
  const start =
    range === "week"
      ? addDays(today, offset * 7 - 6)
      : new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const count =
    range === "week"
      ? 7
      : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const days = dayRange(log, start, count);
  const first = firstDay(log) ?? today;
  // A day before the first record, or still to come, is not a day off.
  const counted = days.filter((d) => d.date >= first && d.date <= today);
  const total = sumTotal(days);
  const listen = sumListen(days);
  const title =
    range === "week"
      ? `${f.short(days[0].date)} – ${f.short(days[6].date)}`
      : f.date(start, { month: "long", year: "numeric" });
  return (
    <section className="pf-section">
      <div className="pf-hd">
        <h2>{tr("profile.activity")}</h2>
        <Segments
          value={range}
          options={[
            { value: "week", label: tr("profile.week") },
            { value: "month", label: tr("profile.month") },
          ]}
          onChange={(r) => patch({ range: r, offset: 0 })}
        />
      </div>
      <div className="pf-period">
        <div>
          <span className="pf-muted">{title}</span>
          <b className="pf-num">{f.dur(total)}</b>
          <span className="pf-muted">
            {tr("profile.perDay", {
              time: f.dur(counted.length ? total / counted.length : 0),
            })}
          </span>
        </div>
        <Pager
          onEarlier={start > first ? () => patch({ offset: offset - 1 }) : null}
          onLater={offset < 0 ? () => patch({ offset: offset + 1 }) : null}
        />
      </div>
      <DayBars
        days={days}
        goalMinutes={goalMinutes}
        labelEvery={range === "week" ? "weekday" : layout === "mobile" ? 5 : 2}
        label={`${tr("profile.activity")}, ${title}: ${f.dur(total)}`}
      />
      <div className="pf-split pf-num">
        <span>
          <Icon name="book" size={16} />
          {tr("profile.reading")} <b>{f.dur(total - listen)}</b>
        </span>
        <span>
          <Icon name="headphones" size={16} />
          {tr("profile.listening")} <b>{f.dur(listen)}</b>
        </span>
      </div>
      <Year
        log={log}
        today={today}
        firstYear={first.getFullYear()}
        goalMinutes={goalMinutes}
        view={view}
        patch={patch}
      />
    </section>
  );
}

const HEAT_KEY = [0, 1, 2, 3, 4] as const;

function Year({
  log,
  today,
  firstYear,
  goalMinutes,
  view,
  patch,
}: ViewProps & {
  log: ActivityLog;
  today: Date;
  firstYear: number;
  goalMinutes: number;
}) {
  const { tr, dir } = useI18n();
  const f = useFormat();
  const { yearOffset } = view;
  const year = today.getFullYear() + yearOffset;
  const start = new Date(year, 0, 1);
  const days = useMemo(() => {
    const from = new Date(year, 0, 1);
    const count = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
    return dayRange(log, from, count);
  }, [log, year]);
  const box = useRef<HTMLDivElement>(null);
  // A phone fits about half the year: bring today's end of it into view.
  useLayoutEffect(() => {
    const el = box.current;
    const now = el?.querySelector<HTMLElement>("[data-today]");
    if (!el || !now) return;
    const a = el.getBoundingClientRect();
    const b = now.getBoundingClientRect();
    el.scrollLeft +=
      dir === "rtl" ? b.left - a.left - 24 : b.right - a.right + 24;
  }, [year, dir]);
  const read = days.filter((d) => d.total >= 60).length;
  const title = f.date(start, { year: "numeric" });
  return (
    <div className="pf-year">
      <div className="pf-period">
        <div>
          <span className="pf-muted">{title}</span>
          <b className="pf-num">{f.dur(sumTotal(days))}</b>
          <span className="pf-muted">
            {tr("profile.readOn", { days: f.count(read, "day") })}
          </span>
        </div>
        {firstYear < today.getFullYear() && (
          <Pager
            onEarlier={
              year > firstYear
                ? () => patch({ yearOffset: yearOffset - 1 })
                : null
            }
            onLater={
              yearOffset < 0
                ? () => patch({ yearOffset: yearOffset + 1 })
                : null
            }
          />
        )}
      </div>
      <div ref={box} className="pf-heat-box">
        <div
          className="pf-heat"
          role="img"
          aria-label={`${tr("profile.activity")}, ${title}: ${f.dur(sumTotal(days))}`}
        >
          <HeatCells
            days={days}
            today={today}
            goalMinutes={goalMinutes}
            f={f}
          />
        </div>
      </div>
      <div className="pf-key" aria-hidden="true">
        <span>{tr("profile.less")}</span>
        {HEAT_KEY.map((h) => (
          <i key={h} className="pf-cell" data-heat={h} />
        ))}
        <span>{tr("profile.more")}</span>
      </div>
    </div>
  );
}

function HeatCells({
  days,
  today,
  goalMinutes,
  f,
}: {
  days: DayStat[];
  today: Date;
  goalMinutes: number;
  f: Format;
}) {
  const { tr, locale } = useI18n();
  const now = dayKey(today);
  // Weeks start on Saturday in Arabic, on Monday otherwise.
  const weekStart = locale === "ar" ? 6 : 1;
  const row = (d: Date) => (d.getDay() - weekStart + 7) % 7;
  const lead = row(days[0].date);
  return days.map((d, i) => {
    const col = Math.floor((i + lead) / 7) + 1;
    const cell = (
      <i
        key={d.key}
        className="pf-cell"
        data-heat={heatLevel(d.total, goalMinutes)}
        data-future={d.key > now ? "" : undefined}
        data-today={d.key === now ? "" : undefined}
        data-tip={dayTip(d, f, tr("profile.noReading"))}
        style={{ gridArea: `${row(d.date) + 2} / ${col}` }}
      />
    );
    if (d.date.getDate() !== 1) return cell;
    // A month's name sits over its first whole week.
    const at = col + (row(d.date) > 0 && i > 0 ? 1 : 0);
    return [
      <b key={`${d.key}-name`} style={{ gridArea: `1 / ${at}` }}>
        {f.date(d.date, { month: "short" })}
      </b>,
      cell,
    ];
  });
}

// ── favorites ─────────────────────────────────────────────────────────────

function NoFavorites({ layout }: { layout: Layout }) {
  const { tr } = useI18n();
  return (
    <div className="pf-empty">
      <Icon name="heart" size={24} />
      <p>
        {tr("library.emptyFavorites")}
        <br />
        {favoritesHint(layout, tr)}
      </p>
    </div>
  );
}

function Favorites({
  layout,
  books,
  covers,
  onStats,
  onContextMenu,
}: Pick<
  PageProps,
  "layout" | "books" | "covers" | "onStats" | "onContextMenu"
>) {
  const { tr } = useI18n();
  const f = useFormat();
  const all = favoritesOf(books);
  const limit = layout === "mobile" ? 6 : 7;
  return (
    <section className="pf-section">
      <div className="pf-hd">
        <h2>{tr("sidebar.favorites")}</h2>
        {all.length > limit && (
          <button
            type="button"
            className="pf-link"
            onClick={() => goProfile("favorites")}
          >
            {tr("favorites.seeAll", { n: f.num(all.length) })}
            <Icon name="arrowR" size={16} className="rtl-flip-x" />
          </button>
        )}
      </div>
      {all.length === 0 ? (
        <NoFavorites layout={layout} />
      ) : (
        <div className="pf-favs">
          {all.slice(0, limit).map((b) => (
            <BookTile
              key={b.id}
              book={b}
              coverSrc={covers[b.id]}
              layout={layout}
              onClick={() => onStats(b.id)}
              onMenu={onContextMenu}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function FavoritesPage({
  theme,
  layout,
  books,
  covers,
  onStats,
  onContextMenu,
}: Omit<PageProps, "themeKey">) {
  const { tr, dir, locale } = useI18n();
  const f = useFormat();
  const [sort, setSort] = useState<"added" | "title">("added");
  const all = favoritesOf(books);
  if (sort === "title") {
    all.sort((a, b) => a.title.localeCompare(b.title, locale));
  }
  return (
    <div
      className={rootClass(layout, "pf-page")}
      style={themeVars(theme)}
      dir={dir}
    >
      <div className="pf-wrap pf-favpage">
        <button type="button" className="pf-link" onClick={() => back()}>
          <Icon name="arrowL" size={16} className="rtl-flip-x" />
          {/* Opened from Profile and from Shelves. */}
          {tr("common.back")}
        </button>
        <div className="pf-hd">
          <h1>
            {tr("sidebar.favorites")}
            <span className="pf-muted pf-num">
              {f.count(all.length, "book")}
            </span>
          </h1>
          {all.length > 1 && (
            <Segments
              value={sort}
              options={[
                { value: "added", label: tr("favorites.byAdded") },
                { value: "title", label: tr("favorites.byTitle") },
              ]}
              onChange={setSort}
            />
          )}
        </div>
        {all.length === 0 ? (
          <NoFavorites layout={layout} />
        ) : (
          <div className="pf-grid">
            {all.map((b) => (
              <BookTile
                key={b.id}
                book={b}
                coverSrc={covers[b.id]}
                layout={layout}
                onClick={() => onStats(b.id)}
                onMenu={onContextMenu}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── by book ───────────────────────────────────────────────────────────────

const ROWS_SHOWN = 5;

function ByBook({
  rows,
  layout,
  covers,
  view,
  patch,
  onStats,
  onContextMenu,
}: ViewProps & {
  rows: BookRow[];
  layout: Layout;
  covers: Record<string, string>;
  onStats: (id: string) => void;
  onContextMenu: OpenMenu;
}) {
  const { tr } = useI18n();
  const f = useFormat();
  if (rows.length === 0) return null;
  const most = Math.max(...rows.map((r) => r.total));
  return (
    <section className="pf-section">
      <div className="pf-hd">
        <h2>{tr("profile.byBook")}</h2>
        <Segments
          value={view.sort}
          options={[
            { value: "time", label: tr("profile.mostTime") },
            { value: "recent", label: tr("profile.mostRecent") },
          ]}
          onChange={(sort) => patch({ sort })}
        />
      </div>
      {(view.all ? rows : rows.slice(0, ROWS_SHOWN)).map((r) => {
        const title = r.title || tr("common.untitled");
        return (
          <BookButton
            key={r.id}
            id={r.id}
            layout={layout}
            className="pf-row"
            onClick={() => onStats(r.id)}
            onMenu={r.entry && onContextMenu}
          >
            <MiniCover id={r.id} title={title} src={covers[r.id]} />
            <div className="pf-row-name">
              <div dir="auto">{title}</div>
              <div>
                {tr("profile.bookLine", {
                  days: f.count(r.days, "day"),
                  date: f.short(r.last),
                })}
              </div>
            </div>
            <div className="pf-wide-only">
              <div
                className="pf-meter"
                style={{ width: `${(r.total / most) * 100}%` }}
              />
            </div>
            <div className="pf-row-time pf-num">{f.dur(r.total)}</div>
            <span className="pf-wide-only pf-muted">
              <Icon name="arrowR" size={16} className="rtl-flip-x" />
            </span>
          </BookButton>
        );
      })}
      {rows.length > ROWS_SHOWN && (
        <button
          type="button"
          className="pf-link"
          onClick={() => patch({ all: !view.all })}
        >
          {view.all
            ? tr("profile.showLess")
            : tr("profile.showAll", { n: f.num(rows.length) })}
        </button>
      )}
    </section>
  );
}
