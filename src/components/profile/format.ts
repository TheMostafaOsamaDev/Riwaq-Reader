// Numbers, durations, counts and dates as the Profile page writes them.

import { useMemo } from "react";
import { formatNum, type Locale, type MsgKey, type Tr } from "../../i18n";
import { useI18n } from "../../i18n/useI18n";

export interface Format {
  num: (n: number) => string;
  /** Seconds as "1 h 5 m", in whole minutes. Rounds down, so a goal never
   *  reads as met before it is. */
  dur: (seconds: number) => string;
  /** "1 day", "3 books", with Arabic's own forms for one, two and few. */
  count: (n: number, what: "day" | "book") => string;
  date: (d: Date, options: Intl.DateTimeFormatOptions) => string;
  /** "24 Dec", with the year when it isn't this one. */
  short: (d: Date) => string;
}

export function makeFormat(tr: Tr, locale: Locale): Format {
  const num = (n: number) => formatNum(n, locale);
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  const plural = new Intl.PluralRules(locale);
  const date = (d: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, options).format(d);
  return {
    num,
    dur(seconds) {
      const all = Math.floor(seconds / 60);
      const h = Math.floor(all / 60);
      const m = all % 60;
      if (h === 0) return tr("profile.dur.m", { m: num(m) });
      // Past a hundred hours the minutes are noise.
      if (m === 0 || h >= 100) return tr("profile.dur.h", { h: num(h) });
      return tr("profile.dur.hm", { h: num(h), m: num(m) });
    },
    count(n, what) {
      const rule = plural.select(n);
      const form =
        rule === "one" || rule === "two" || rule === "few" ? rule : "many";
      return tr(`profile.${what}.${form}` as MsgKey, { n: num(n) });
    },
    date,
    short: (d) =>
      date(d, {
        day: "numeric",
        month: "short",
        ...(d.getFullYear() === new Date().getFullYear()
          ? {}
          : { year: "numeric" }),
      }),
  };
}

export function useFormat(): Format {
  const { tr, locale } = useI18n();
  return useMemo(() => makeFormat(tr, locale), [tr, locale]);
}
