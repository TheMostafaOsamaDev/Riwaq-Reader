// The app's one place for passing messages: "Added to your library",
// "Couldn't import …", "Removed from Wishlist" with its Undo.
//
// Any screen calls showNotice; NoticeHost, mounted once at the app root, draws
// them. A screen never draws or places its own, so two can't land on top of
// each other and a message outlives the screen that sent it.
//
// Not for a wrong value in a form (say it beside the field) or a decision the
// user has to make (a dialog).

import { createStore } from "./updateStore";

/** What happened. It picks the card's colours and its icon. */
export type NoticeTone =
  | "working"
  | "success"
  | "warn"
  | "error"
  | "removed"
  | "info";

export interface NoticeAction {
  label: string;
  onClick: () => void;
}

export interface NoticeInput {
  tone: NoticeTone;
  title: string;
  detail?: string;
  /** Primary first. At most two, so a phone-width card never wraps them.
   *  Pressing one closes the notice first. */
  actions?: NoticeAction[];
  /** A notice with the same key is updated in place instead of stacking. */
  key?: string;
  /** Milliseconds before it goes on its own; null to stay. The default is
   *  by what it asks of the reader — see defaultTtl. */
  ttl?: number | null;
  /** False for a passing state the user can't close. */
  closable?: boolean;
  closeLabel?: string;
  /** Closed by the user or by its timer; not when the sender withdraws it. */
  onClose?: () => void;
}

export interface Notice extends NoticeInput {
  id: number;
  /** Bumped by every update in place, so its timer starts again. */
  rev: number;
  ttl: number | null;
}

const SHORT_MS = 4500;
const LONG_MS = 7000;
/** Far more than fit on screen; older ones that would leave by themselves go
 *  first, so a failure is never pushed out. */
const MAX_HELD = 8;

function defaultTtl(n: NoticeInput): number | null {
  if (n.tone === "error" || n.tone === "working") return null;
  return n.tone === "warn" || n.actions?.length ? LONG_MS : SHORT_MS;
}

const store = createStore<{ notices: readonly Notice[] }>(() => ({
  notices: [],
}));
let lastId = 0;

export const useNotices = () => store.use().notices;
export const getNotices = () => store.getState().notices;

export function showNotice(input: NoticeInput): void {
  const all = getNotices();
  // The same plain message twice is one message, said again.
  const same = all.find((n) =>
    input.key
      ? n.key === input.key
      : !n.key &&
        !n.actions?.length &&
        !input.actions?.length &&
        n.tone === input.tone &&
        n.title === input.title &&
        n.detail === input.detail,
  );
  const next: Notice = {
    ...input,
    id: same?.id ?? ++lastId,
    rev: (same?.rev ?? 0) + 1,
    ttl: input.ttl === undefined ? defaultTtl(input) : input.ttl,
  };
  let notices = same ? all.map((n) => (n === same ? next : n)) : [...all, next];
  if (notices.length > MAX_HELD) {
    const drop = notices.find((n) => n.ttl !== null) ?? notices[0];
    notices = notices.filter((n) => n !== drop);
  }
  store.set({ notices });
}

/** The user closed it, or its time ran out. */
export function closeNotice(id: number): void {
  const n = getNotices().find((x) => x.id === id);
  if (!n) return;
  store.set({ notices: getNotices().filter((x) => x !== n) });
  n.onClose?.();
}

/** The sender takes it back: what it said no longer holds. */
export function withdrawNotice(key: string): void {
  if (getNotices().some((n) => n.key === key)) {
    store.set({ notices: getNotices().filter((n) => n.key !== key) });
  }
}

/** Test-only. */
export function resetNotices(): void {
  store.reset();
}
