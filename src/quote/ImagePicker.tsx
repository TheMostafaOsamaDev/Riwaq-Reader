// The popup a background is picked from: the reader's own pictures, which can
// be added and deleted, and the ones that come with the app.

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { formatNum } from "../i18n";
import { useI18n } from "../i18n/useI18n";
import { readImageFile } from "../store/library";
import { showNotice } from "../store/notices";
import { useBackLayer } from "../store/useBackLayer";
import { BUILT_IN } from "./backgrounds";
import { useTiles } from "./pictures";
import { addBackground, type QuotePrefs, removeBackground } from "./quotePrefs";

/** Tab goes round inside `el`, a dialog. */
export function keepTabIn(e: KeyboardEvent, el: HTMLElement | null): void {
  if (e.key !== "Tab" || !el) return;
  const all = [
    ...el.querySelectorAll<HTMLButtonElement>("button, input"),
  ].filter((x) => !x.disabled);
  const [first, last] = [all[0], all[all.length - 1]];
  const at = document.activeElement;
  if (e.shiftKey && (at === first || at === el)) {
    e.preventDefault();
    last?.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first?.focus();
  }
}

export function ImagePicker({
  prefs,
  background,
  choose,
  onClose,
}: {
  prefs: QuotePrefs;
  background: string;
  choose: (background: string) => void;
  onClose: () => void;
}) {
  const { tr, locale } = useI18n();
  const tiles = useTiles(prefs.images, BUILT_IN);
  const box = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  /** The one that was asked to be deleted, and not yet answered for. */
  const [asking, setAsking] = useState<string | null>(null);
  const back = () => (asking ? setAsking(null) : onClose());
  useBackLayer(true, back);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    box.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  const use = (name: string) => {
    choose(name);
    onClose();
  };
  const add = async () => {
    setAdding(true);
    try {
      const picture = await readImageFile();
      if (!picture) return;
      const name = await addBackground(picture.bytes);
      if (name) use(name);
      else showNotice({ tone: "error", title: tr("quote.badImage") });
    } catch (e) {
      console.error("[quotes] could not add a background:", e);
      showNotice({ tone: "error", title: tr("quote.addError") });
    } finally {
      setAdding(false);
    }
  };
  const remove = (name: string) => {
    setAsking(null);
    box.current?.focus();
    void removeBackground(name).catch((e) =>
      console.error("[quotes] could not delete a background:", e),
    );
  };

  const tile = (name: string, label: string) => (
    <button
      type="button"
      className="q-tile"
      aria-label={label}
      aria-pressed={name === background}
      onClick={() => use(name)}
      style={
        tiles[name] ? { backgroundImage: `url(${tiles[name]})` } : undefined
      }
    >
      {name === prefs.always && (
        <span className="q-pin" title={tr("quote.always")}>
          <Icon name="check" size={12} />
        </span>
      )}
    </button>
  );
  return (
    <div
      className="q-popup"
      onKeyDown={(e) => {
        // Not for the editor under it, which would close too.
        e.stopPropagation();
        if (e.key === "Escape") back();
        keepTabIn(e, box.current);
      }}
    >
      <div className="q-scrim" onClick={onClose} />
      <div
        ref={box}
        className="q-box"
        role="dialog"
        aria-modal="true"
        aria-label={tr("quote.chooseImage")}
        tabIndex={-1}
      >
        <header className="q-head">
          <h1>{tr("quote.chooseImage")}</h1>
          <button
            type="button"
            className="q-round"
            aria-label={tr("common.close")}
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className="q-shelves">
          <h2>{tr("quote.myImages")}</h2>
          <div className="q-tiles">
            <button
              type="button"
              className="q-add"
              disabled={adding}
              onClick={() => void add()}
            >
              <Icon name="plus" size={22} />
              {tr("quote.addImage")}
            </button>
            {prefs.images.map((name, i) => {
              const n = formatNum(i + 1, locale);
              return (
                <div key={name} className="q-mine">
                  {tile(name, tr("quote.myImage", { n }))}
                  {asking === name ? (
                    <div className="q-ask">
                      {/* Where the bin was, so a double tap deletes nothing. */}
                      <button
                        type="button"
                        autoFocus
                        onClick={() => setAsking(null)}
                      >
                        {tr("common.cancel")}
                      </button>
                      <button
                        type="button"
                        className="q-sure"
                        aria-label={tr("quote.removeImage", { n })}
                        onClick={() => remove(name)}
                      >
                        {tr("quote.delete")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="q-bin"
                      aria-label={tr("quote.askRemove", { n })}
                      onClick={() => setAsking(name)}
                    >
                      <span>
                        <Icon name="trash" size={16} />
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <h2>{tr("quote.riwaqImages")}</h2>
          <div className="q-tiles">
            {BUILT_IN.map((name, i) => (
              <div key={name} className="q-mine">
                {tile(
                  name,
                  tr("quote.riwaqImage", { n: formatNum(i + 1, locale) }),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
