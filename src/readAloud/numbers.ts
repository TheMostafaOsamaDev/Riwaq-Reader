// Cardinal numbers as words, for voices that would otherwise spell digits
// out one by one or skip them. Integers up to 999,999,999,999 and simple
// decimals. Anything larger is left as digits: the model reads it badly
// either way, and a wrong word is worse than a mispronounced digit string.

const MAX = 999_999_999_999;

// ---------------------------------------------------------------- English

const EN_ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const EN_TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const EN_SCALES: [number, string][] = [
  [1_000_000_000, "billion"],
  [1_000_000, "million"],
  [1_000, "thousand"],
];

function enBelow100(n: number): string {
  if (n < 20) return EN_ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${EN_TENS[t]}-${EN_ONES[o]}` : EN_TENS[t];
}

function enBelow1000(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (!h) return enBelow100(rest);
  return rest
    ? `${EN_ONES[h]} hundred ${enBelow100(rest)}`
    : `${EN_ONES[h]} hundred`;
}

export function englishCardinal(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > MAX) return null;
  if (n === 0) return "zero";
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of EN_SCALES) {
    const count = Math.floor(rest / size);
    if (count) parts.push(`${enBelow1000(count)} ${name}`);
    rest %= size;
  }
  if (rest) parts.push(enBelow1000(rest));
  return parts.join(" ");
}

/** "1948" → "nineteen forty-eight", the way years are said. Only for the
 *  four-digit range where that reading is the normal one; 2000-2009 are
 *  said as cardinals ("two thousand five"), so they return null here. */
export function englishYear(n: number): string | null {
  if (!Number.isInteger(n) || n < 1100 || n > 2099) return null;
  if (n >= 2000 && n < 2010) return null;
  const hi = Math.floor(n / 100);
  const lo = n % 100;
  if (lo === 0) return `${enBelow100(hi)} hundred`;
  if (lo < 10) return `${enBelow100(hi)} oh ${EN_ONES[lo]}`;
  return `${enBelow100(hi)} ${enBelow100(lo)}`;
}

// ----------------------------------------------------------------- Arabic
//
// Masculine cardinal forms in the nominative, which is the form used when a
// number is read on its own. Agreement with a counted noun (gender, case)
// needs grammar the normaliser doesn't have; the neutral form is what a
// human reader falls back to as well.

const AR_ONES = [
  "صفر",
  "واحد",
  "اثنان",
  "ثلاثة",
  "أربعة",
  "خمسة",
  "ستة",
  "سبعة",
  "ثمانية",
  "تسعة",
  "عشرة",
];
const AR_TENS = [
  "",
  "عشرة",
  "عشرون",
  "ثلاثون",
  "أربعون",
  "خمسون",
  "ستون",
  "سبعون",
  "ثمانون",
  "تسعون",
];
const AR_HUNDREDS = [
  "",
  "مئة",
  "مئتان",
  "ثلاثمئة",
  "أربعمئة",
  "خمسمئة",
  "ستمئة",
  "سبعمئة",
  "ثمانمئة",
  "تسعمئة",
];

function arBelow100(n: number): string {
  if (n <= 10) return AR_ONES[n];
  if (n === 11) return "أحد عشر";
  if (n === 12) return "اثنا عشر";
  if (n < 20) return `${AR_ONES[n - 10]} عشر`;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${AR_ONES[o]} و${AR_TENS[t]}` : AR_TENS[t];
}

function arBelow1000(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (!h) return arBelow100(rest);
  return rest ? `${AR_HUNDREDS[h]} و${arBelow100(rest)}` : AR_HUNDREDS[h];
}

/** One scale group (thousands, millions, billions) with Arabic number-noun
 *  agreement: 1 → singular, 2 → dual, 3-10 → plural, 11-99 → accusative
 *  singular (tanwin), 100+ and round hundreds → singular. */
function arScale(
  count: number,
  [singular, dual, plural, accusative]: [string, string, string, string],
): string {
  if (count === 1) return singular;
  if (count === 2) return dual;
  const last2 = count % 100;
  const head = arBelow1000(count);
  if (last2 >= 3 && last2 <= 10) return `${head} ${plural}`;
  if (last2 >= 11) return `${head} ${accusative}`;
  return `${head} ${singular}`;
}

const AR_SCALES: [number, [string, string, string, string]][] = [
  [1_000_000_000, ["مليار", "ملياران", "مليارات", "مليارًا"]],
  [1_000_000, ["مليون", "مليونان", "ملايين", "مليونًا"]],
  [1_000, ["ألف", "ألفان", "آلاف", "ألفًا"]],
];

export function arabicCardinal(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > MAX) return null;
  if (n === 0) return AR_ONES[0];
  const parts: string[] = [];
  let rest = n;
  for (const [size, forms] of AR_SCALES) {
    const count = Math.floor(rest / size);
    if (count) parts.push(arScale(count, forms));
    rest %= size;
  }
  if (rest) parts.push(arBelow1000(rest));
  return parts.join(" و");
}

// ---------------------------------------------------------------- shared

/** Read a numeral string (ASCII digits, optional thousands commas, optional
 *  decimal part) in the given language. Returns null when it can't, so the
 *  caller leaves the digits as they were. */
export function numberToWords(
  numeral: string,
  lang: "ar" | "en",
  { asYear = false }: { asYear?: boolean } = {},
): string | null {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(numeral);
  if (!m) return null;
  const intPart = Number(m[1].replace(/,/g, ""));
  const cardinal = lang === "ar" ? arabicCardinal : englishCardinal;
  if (asYear && lang === "en" && !m[2] && !m[1].includes(",")) {
    const year = englishYear(intPart);
    if (year) return year;
  }
  const whole = cardinal(intPart);
  if (whole === null) return null;
  if (!m[2]) return whole;
  // Decimals are read digit by digit: "3.14" → "three point one four".
  const digits = [...m[2]].map((d) => cardinal(Number(d))).join(" ");
  return lang === "ar"
    ? `${whole} فاصلة ${digits}`
    : `${whole} point ${digits}`;
}
