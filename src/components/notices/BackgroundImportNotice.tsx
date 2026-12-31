// The notice for a book opened from outside the app (Open with, the Android
// share sheet, a drag-and-drop): what the background importer
// (store/backgroundImport.ts) is doing, on whatever screen is up. This turns
// its state into one notice, updated in place from "Importing" to the result;
// how a notice looks and behaves is NoticeHost's.

import { useEffect, useRef } from "react";
import { formatNum } from "../../i18n";
import { knownErrorLabel } from "../../i18n/statusLabels";
import { useI18n } from "../../i18n/useI18n";
import {
  type BackgroundImportResult,
  type BackgroundImportView,
  dismissBackgroundImport,
  enqueueImport,
  hideBackgroundImport,
  useBackgroundImport,
} from "../../store/backgroundImport";
import { getState as getNavState, goLibrary } from "../../store/navigation";
import {
  type NoticeAction,
  type NoticeTone,
  showNotice,
  withdrawNotice,
} from "../../store/notices";
import { requestEditBook } from "../../store/uiIntents";

const KEY = "background-import";

export function BackgroundImportNotice({
  onOpenBook,
}: {
  onOpenBook: (bookId: string) => void;
}) {
  const view = useBackgroundImport();
  const { tr, locale } = useI18n();
  const openRef = useRef(onOpenBook);
  openRef.current = onOpenBook;

  useEffect(() => {
    if (view.kind === "idle" || (view.kind === "working" && view.hidden)) {
      withdrawNotice(KEY);
      return;
    }
    const content = describe(view, {
      tr,
      num: (n) => formatNum(n, locale),
      open: (id) => openRef.current(id),
      edit: (id) => {
        requestEditBook(id);
        // The edit dialog belongs to the library; get there first. From the
        // reader that closes the book, which the user just asked for by
        // choosing to edit it.
        if (getNavState().snapshot.base.screen !== "library") {
          goLibrary({ kind: "shelf" });
        }
      },
      viewLibrary: () => goLibrary({ kind: "shelf" }),
      retry: enqueueImport,
    });
    showNotice({
      ...content,
      key: KEY,
      closeLabel: view.kind === "result" ? undefined : tr("bgImport.hide"),
      onClose: () => {
        if (view.kind === "result") dismissBackgroundImport(view.seq);
        else hideBackgroundImport();
      },
    });
  }, [view, tr, locale]);
  return null;
}

/** A plain success, or a result whose only action is optional. */
const SHORT_MS = 4500;
/** A result that offers something worth doing (Open, Edit details). */
const LONG_MS = 7000;

interface Content {
  tone: NoticeTone;
  title: string;
  detail?: string;
  actions: NoticeAction[];
  ttl: number | null;
  closable: boolean;
}

// ── what to say ───────────────────────────────────────────────────────────

interface Helpers {
  tr: ReturnType<typeof useI18n>["tr"];
  num: (n: number) => string;
  open: (bookId: string) => void;
  edit: (bookId: string) => void;
  viewLibrary: () => void;
  retry: (paths: string[]) => void;
}

/** The copy and actions for a state. Exported for tests: the rules about
 *  which result offers what are the part worth pinning down. */
export function describe(
  view: Exclude<BackgroundImportView, { kind: "idle" }>,
  h: Helpers,
): Content {
  const { tr, num } = h;

  if (view.kind === "queued") {
    return {
      tone: "info",
      title:
        view.files === 1
          ? tr("bgImport.queuedOne")
          : tr("bgImport.queuedOther", { n: num(view.files) }),
      detail: tr("bgImport.queuedSub"),
      actions: [],
      ttl: null,
      closable: false,
    };
  }

  if (view.kind === "working") {
    const parts: string[] = [];
    if (view.total > 1) {
      parts.push(
        tr("bgImport.progress", {
          i: num(view.index + 1),
          n: num(view.total),
        }),
      );
    }
    if (view.waiting > 0) {
      parts.push(tr("bgImport.waiting", { n: num(view.waiting) }));
    }
    return {
      tone: "working",
      title: view.name
        ? tr("bgImport.importing", { name: view.name })
        : tr("bgImport.preparing"),
      detail: parts.length > 0 ? parts.join(tr("bgImport.sep")) : undefined,
      actions: [],
      ttl: null,
      closable: true,
    };
  }

  return describeResult(view.result, h);
}

function describeResult(r: BackgroundImportResult, h: Helpers): Content {
  const { tr, num } = h;
  const books = [...r.added, ...r.reused];
  // `retryable` is false for a file that isn't a book: it fails the same way
  // every time, so a Retry button could only disappoint.
  const retryable = r.failed.filter((f) => f.retryable).map((f) => f.path);
  const retry =
    retryable.length > 0
      ? [{ label: tr("common.retry"), onClick: () => h.retry(retryable) }]
      : [];

  if (r.failed.length > 0) {
    const first = r.failed[0];
    const reason = friendlyError(first.message, tr);
    if (books.length === 0) {
      return {
        tone: "error",
        title:
          r.failed.length === 1
            ? tr("bgImport.failedOne", { name: first.name })
            : tr("bgImport.failedOther", { n: num(r.failed.length) }),
        detail: reason,
        actions: retry,
        ttl: null,
        closable: true,
      };
    }
    return {
      tone: "warn",
      title: tr("bgImport.partial", {
        added: num(books.length),
        failed: num(r.failed.length),
      }),
      detail: r.failed.length === 1 ? `${first.name}: ${reason}` : reason,
      actions: retry,
      ttl: null,
      closable: true,
    };
  }

  if (books.length === 1) {
    const book = books[0];
    const isNew = r.added.length === 1;
    const actions: Content["actions"] = [];
    // Opened already, or the user moved on and gets the choice instead.
    if (r.opened !== book.id) {
      actions.push({
        label: tr("bgImport.open"),
        onClick: () => h.open(book.id),
      });
    }
    // Only a new book was given default details; one already in the library
    // has whatever the user set before.
    if (isNew) {
      actions.push({
        label: tr("bgImport.edit"),
        onClick: () => h.edit(book.id),
      });
    }
    return {
      tone: "success",
      title: isNew ? tr("bgImport.added") : tr("bgImport.alreadyHave"),
      detail: book.title,
      actions,
      ttl: actions.length > 0 ? LONG_MS : SHORT_MS,
      closable: true,
    };
  }

  // Several books: nothing opens (no defensible choice of which), so the
  // useful next step is the shelf they landed on.
  const title =
    r.added.length > 0
      ? tr("bgImport.addedOther", { n: num(r.added.length) })
      : tr("bgImport.alreadyHaveOther", { n: num(r.reused.length) });
  const detail =
    r.added.length > 0 && r.reused.length > 0
      ? tr("bgImport.alreadyHaveOther", { n: num(r.reused.length) })
      : undefined;
  return {
    tone: "success",
    title,
    detail,
    actions: [{ label: tr("bgImport.viewLibrary"), onClick: h.viewLibrary }],
    ttl: LONG_MS,
    closable: true,
  };
}

/** A message the app knows how to word, or a plain "couldn't read it". The
 *  raw text of an unknown failure is an OS or provider error ("Permission
 *  Denial: opening provider …"), which helps nobody reading a toast; the
 *  importer logs it. */
function friendlyError(raw: string, tr: Helpers["tr"]): string {
  return knownErrorLabel(raw, tr) ?? tr("bgImport.unreadable");
}
