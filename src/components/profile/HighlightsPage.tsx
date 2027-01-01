// Highlights and notes from every book: the section on the Profile page, and
// the page it opens.

import { useEffect, useMemo, useRef, useState } from "react";
import { formatNum } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";
import { copyText } from "../../lib/clipboard";
import {
  deletePassage,
  loadPassages,
  openPassage,
  type Passage,
  passages,
  passagesDocument,
} from "../../profile/passages";
import { openQuote } from "../../quote/quoteStore";
import { isRtl } from "../../quote/text";
import type { BookIndexEntry } from "../../store/library";
import { back, goProfile } from "../../store/navigation";
import { showNotice } from "../../store/notices";
import { hlBg, hlMark, type Theme, type ThemeKey } from "../../styles/tokens";
import { ActionsMenu, type MenuAnchor } from "../ActionsMenu";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { SearchBox } from "../SearchBox";
import { useFormat } from "./format";
import { type Layout, MiniCover, rootClass, themeVars } from "./parts";

interface Props {
  theme: Theme;
  themeKey: ThemeKey;
  layout: Layout;
  books: BookIndexEntry[];
  covers: Record<string, string>;
}

/** All of them, read again whenever the page shows or the library changes. */
function usePassages(books: BookIndexEntry[]) {
  useEffect(() => {
    void loadPassages(books);
  }, [books]);
  return passages.use();
}

function usePlace() {
  const { tr, locale } = useI18n();
  return ({ first }: Passage) =>
    first.fixed?.fmt === "pdf"
      ? tr("highlights.pageLabel", {
          n: formatNum(first.fixed.page + 1, locale),
        })
      : first.chapterTitle ||
        // A document read as pages has no chapters to name.
        (first.fixed && first.charEnd <= first.charStart
          ? ""
          : tr("highlights.chapterLabel", {
              n: formatNum(first.chapter + 1, locale),
            }));
}

const DAY = 86_400_000;
/** "yesterday", "3 days ago", then the date. */
function useAgo() {
  const { locale } = useI18n();
  const f = useFormat();
  const start = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  return (ts: number) => {
    const days = Math.round((start(Date.now()) - start(ts)) / DAY);
    return days < 7
      ? new Intl.RelativeTimeFormat(locale === "ar" ? "ar-EG" : "en", {
          numeric: "auto",
        }).format(-Math.max(0, days), "day")
      : f.short(new Date(ts));
  };
}

type CardAction = "open" | "copy" | "delete";

function PassageCard({
  theme,
  themeKey,
  layout,
  passage: p,
  cover,
}: {
  theme: Theme;
  themeKey: ThemeKey;
  layout: Layout;
  passage: Passage;
  cover?: string;
}) {
  const { tr } = useI18n();
  const place = usePlace()(p);
  const ago = useAgo()(p.first.ts);
  const title = p.book.title || tr("common.untitled");
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const { color } = p.first;
  const pick = (id: CardAction) => {
    setMenu(null);
    if (id === "open") void openPassage(p);
    else if (id === "copy") {
      void copyText(p.text).then(
        (ok) =>
          ok && showNotice({ tone: "success", title: tr("selection.copied") }),
      );
    } else {
      deletePassage(p).catch((e) =>
        showNotice({
          tone: "error",
          title: tr("passages.deleteError"),
          detail: String(e),
        }),
      );
    }
  };
  return (
    <article className="pf-passage">
      <button
        type="button"
        className="pf-plain"
        aria-label={tr("passages.openIn", { title })}
        onClick={() => void openPassage(p)}
      >
        <p dir={isRtl(p.text) ? "rtl" : "ltr"} className="pf-passage-text">
          <mark style={{ background: hlBg(color, themeKey), color: theme.ink }}>
            {p.text}
          </mark>
        </p>
        {p.note && (
          <p
            dir={isRtl(p.note) ? "rtl" : "ltr"}
            className="pf-passage-note"
            style={{ borderColor: hlMark(color, themeKey) }}
          >
            {p.note}
          </p>
        )}
      </button>
      <div className="pf-passage-foot">
        <span className="pf-passage-cover">
          <MiniCover id={p.book.id} title={title} src={cover} />
        </span>
        <div>
          <div>
            <bdi>{title}</bdi>
          </div>
          <div className="pf-muted pf-passage-place">
            {place && <bdi>{place}</bdi>}
            <span>{place ? ` · ${ago}` : ago}</span>
          </div>
        </div>
        <button
          type="button"
          className="pf-round"
          aria-label={tr("quote.make")}
          onClick={() =>
            openQuote({
              text: p.text,
              bookId: p.book.id,
              title: p.book.title,
              author: p.book.author,
              chapter: place || undefined,
              percent: p.book.progress,
              coverSrc: cover,
            })
          }
        >
          <Icon name="image" size={18} />
        </button>
        <button
          ref={more}
          type="button"
          className="pf-round"
          aria-label={tr("passages.more")}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu(
              menu ? null : { left: r.left, right: r.right, y: r.bottom },
            );
          }}
        >
          <Icon name="more" size={18} />
        </button>
        <ActionsMenu<CardAction>
          theme={theme}
          layout={layout}
          open={menu !== null}
          anchor={menu}
          triggerRef={more}
          title={title}
          label={tr("passages.more")}
          actions={[
            { id: "open", label: tr("passages.open"), icon: "book" },
            { id: "copy", label: tr("selection.copy"), icon: "copy" },
            {
              id: "delete",
              label: tr("highlights.delete"),
              icon: "trash",
              destructive: true,
            },
          ]}
          onPick={pick}
          onClose={() => setMenu(null)}
        />
      </div>
    </article>
  );
}

const IN_SECTION = 3;

/** On the Profile page: how many there are, and the latest. */
export function HighlightsSection({
  theme,
  themeKey,
  layout,
  books,
  covers,
}: Props) {
  const { tr } = useI18n();
  const f = useFormat();
  const { loaded, list } = usePassages(books);
  if (!loaded) return null;
  const stats = [
    ["passages.highlights", list.length],
    ["passages.notes", list.filter((p) => p.note).length],
    ["passages.books", new Set(list.map((p) => p.book.id)).size],
  ] as const;
  return (
    <section className="pf-section">
      <div className="pf-hd">
        <h2>{tr("passages.title")}</h2>
        {list.length > 0 && (
          <button
            type="button"
            className="pf-link"
            onClick={() => goProfile("highlights")}
          >
            {tr("passages.seeAll")}
            <Icon name="arrowR" size={16} className="rtl-flip-x" />
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <div className="pf-empty">
          <Icon name="highlight" size={24} />
          <p>{tr("passages.empty")}</p>
        </div>
      ) : (
        <>
          <dl className="pf-passage-stats">
            {stats.map(([label, n]) => (
              <div key={label}>
                <dt className="pf-muted">{tr(label)}</dt>
                <dd className="pf-num">{f.num(n)}</dd>
              </div>
            ))}
          </dl>
          <div className="pf-passages">
            {list.slice(0, IN_SECTION).map((p) => (
              <PassageCard
                key={p.key}
                theme={theme}
                themeKey={themeKey}
                layout={layout}
                passage={p}
                cover={covers[p.book.id]}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Cards drawn at first, and again each time the end is reached. */
const STEP = 40;

/** The same word however it is typed: no case, no Arabic vowel marks. */
const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .toLocaleLowerCase();

export function HighlightsPage({
  theme,
  themeKey,
  layout,
  books,
  covers,
}: Props) {
  const { tr, dir } = useI18n();
  const f = useFormat();
  const place = usePlace();
  const { loaded, list } = usePassages(books);
  const [query, setQuery] = useState("");
  const [notesOnly, setNotesOnly] = useState(false);
  const [bookId, setBookId] = useState<string | null>(null);
  const [limit, setLimit] = useState(STEP);

  const byBook = useMemo(() => {
    const counts = new Map<string, { book: BookIndexEntry; n: number }>();
    for (const { book } of list) {
      const c = counts.get(book.id);
      if (c) c.n++;
      else counts.set(book.id, { book, n: 1 });
    }
    return [...counts.values()];
  }, [list]);
  const shown = useMemo(() => {
    const q = plain(query.trim());
    return list.filter(
      (p) =>
        (!notesOnly || p.note) &&
        (!bookId || p.book.id === bookId) &&
        (!q || plain(`${p.text} ${p.note ?? ""} ${p.book.title}`).includes(q)),
    );
  }, [list, query, notesOnly, bookId]);
  const filter = (change: () => void) => {
    change();
    setLimit(STEP);
  };
  const notes = list.filter((p) => p.note).length;

  const exportAll = async () => {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const path = await save({
        defaultPath: "riwaq-highlights.md",
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!path) return;
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      await writeTextFile(path, passagesDocument(shown, place));
      showNotice({ tone: "success", title: tr("passages.exported") });
    } catch (e) {
      console.error("highlights export failed", e);
      showNotice({ tone: "error", title: tr("passages.exportError") });
    }
  };

  return (
    <div
      className={rootClass(layout, "pf-page")}
      style={themeVars(theme)}
      dir={dir}
    >
      <div className="pf-wrap pf-favpage">
        <button type="button" className="pf-link" onClick={() => back()}>
          <Icon name="arrowL" size={16} className="rtl-flip-x" />
          {tr("common.back")}
        </button>
        <div className="pf-hd">
          <h1>{tr("passages.title")}</h1>
          {list.length > 0 && (
            <>
              <SearchBox
                theme={theme}
                value={query}
                onChange={(q) => filter(() => setQuery(q))}
                label={tr("passages.search")}
                clearLabel={tr("toc.clearSearch")}
                style={{
                  flex: layout === "mobile" ? "1 0 100%" : "0 1 290px",
                  minHeight: 44,
                  padding: "0 12px",
                  borderRadius: 12,
                }}
              />
              {shown.length > 0 && layout === "desktop" && (
                <Button
                  theme={theme}
                  variant="outline"
                  onClick={() => void exportAll()}
                  leadingIcon={<Icon name="download" size={15} />}
                >
                  {tr("passages.export")}
                </Button>
              )}
            </>
          )}
        </div>
        {loaded && list.length === 0 ? (
          <div className="pf-empty">
            <Icon name="highlight" size={24} />
            <p>{tr("passages.empty")}</p>
          </div>
        ) : (
          <div className="pf-passage-page">
            <nav aria-label={tr("passages.books")}>
              <div className="pf-chips">
                {[
                  { on: false, label: "passages.all", n: list.length } as const,
                  {
                    on: true,
                    label: "passages.withNotes",
                    n: notes,
                  } as const,
                ].map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    aria-pressed={notesOnly === c.on}
                    onClick={() => filter(() => setNotesOnly(c.on))}
                  >
                    {tr(c.label, { n: f.num(c.n) })}
                  </button>
                ))}
              </div>
              {byBook.length > 1 && (
                <div className="pf-passage-books">
                  {byBook.map(({ book, n }) => {
                    const title = book.title || tr("common.untitled");
                    const on = bookId === book.id;
                    return (
                      <button
                        key={book.id}
                        type="button"
                        className="pf-plain"
                        aria-pressed={on}
                        aria-label={title}
                        onClick={() =>
                          filter(() => setBookId(on ? null : book.id))
                        }
                      >
                        <span className="pf-passage-cover">
                          <MiniCover
                            id={book.id}
                            title={title}
                            src={covers[book.id]}
                          />
                        </span>
                        <span className="pf-wide-only pf-passage-book">
                          <span dir="auto">{title}</span>
                          <span dir="auto" className="pf-muted">
                            {book.author || tr("common.unknownAuthor")}
                          </span>
                        </span>
                        <span className="pf-wide-only pf-muted pf-num">
                          {f.num(n)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </nav>
            <div>
              <div className="pf-passages">
                {shown.slice(0, limit).map((p) => (
                  <PassageCard
                    key={p.key}
                    theme={theme}
                    themeKey={themeKey}
                    layout={layout}
                    passage={p}
                    cover={covers[p.book.id]}
                  />
                ))}
              </div>
              {loaded && shown.length === 0 && (
                <p className="pf-muted pf-passage-none">
                  {tr("passages.none")}
                </p>
              )}
              {shown.length > limit && (
                <button
                  type="button"
                  className="pf-link"
                  onClick={() => setLimit(limit + STEP)}
                >
                  {tr("passages.showMore")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
