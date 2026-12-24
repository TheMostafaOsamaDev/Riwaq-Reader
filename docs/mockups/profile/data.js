// Sample data. Every figure on the page is worked out from `DAYS`, so the
// totals, streaks, charts and per-book times always agree with each other.
const TODAY = new Date(2026, 11, 24), START = new Date(2026, 2, 3);
const DAY = 864e5, addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayNo = (d) => Math.round((d - START) / DAY);
const B = (id, title, author, status, progress = 0, kind = "EPUB") => ({ id, title, author, status, progress, kind });
const BOOKS = [
  B("khaldun", "مقدمة ابن خلدون", "ابن خلدون", "reading", 0.41, "PDF"),
  B("moby", "Moby-Dick", "Herman Melville", "reading", 0.63),
  B("middle", "Middlemarch", "George Eliot", "reading", 0.28),
  B("kalila", "كليلة ودمنة", "ابن المقفع", "reading", 0.77),
  B("cristo", "The Count of Monte Cristo", "Alexandre Dumas", "reading", 0.12),
  B("season", "موسم الهجرة إلى الشمال", "الطيب صالح", "finished", 1),
  B("crime", "Crime and Punishment", "Fyodor Dostoevsky", "finished", 1),
  B("men", "رجال في الشمس", "غسان كنفاني", "finished", 1),
  B("franken", "Frankenstein", "Mary Shelley", "finished", 1),
  B("midaq", "زقاق المدق", "نجيب محفوظ", "finished", 1),
  B("dune", "Dune", "Frank Herbert", "finished", 1),
  B("days", "الأيام", "طه حسين", "finished", 1),
  B("granada", "ثلاثية غرناطة", "رضوى عاشور", "finished", 1),
  B("oldman", "The Old Man and the Sea", "Ernest Hemingway", "finished", 1),
  B("haifa", "عائد إلى حيفا", "غسان كنفاني", "finished", 1),
  B("1984", "Nineteen Eighty-Four", "George Orwell", "finished", 1),
  B("emma", "Emma", "Jane Austen", "finished", 1),
  B("gebelawi", "أولاد حارتنا", "نجيب محفوظ", "wishlist"),
  B("ulysses", "Ulysses", "James Joyce", "wishlist"),
];
const book = (id) => BOOKS.find((b) => b.id === id);
const N = dayNo(TODAY) + 1;
const DAYS = (() => {
  let s = 41;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const zero = new Set([N - 13, N - 24, N - 25, N - 41, N - 42, N - 59, N - 70, N - 71]);
  let i = N - 71; // the longest run (31 days) sits just before this
  i -= 32; zero.add(i); zero.add(i - 1); i--;
  while (i > 6) { i -= 5 + Math.floor(r() * 13); zero.add(i); if (r() < 0.5) zero.add(--i); }
  const fin = BOOKS.filter((b) => b.status === "finished"), cur = BOOKS.filter((b) => b.status === "reading");
  const span = (N - 18) / fin.length;
  return Array.from({ length: N }, (_, n) => {
    const date = addDays(START, n), wd = date.getDay();
    if (zero.has(n)) return { date, min: 0, listen: 0, by: {} };
    const min = n === N - 1 ? 24 : Math.round(12 + r() * 38 + (wd === 5 || wd === 6 ? 24 : 0));
    const main = n < N - 18 ? fin[Math.floor(n / span)] : cur[Math.floor(r() * 2)];
    const by = { [main.id]: min };
    if (n < N - 1 && n > 60 && r() < 0.45) {
      const o = cur[Math.floor(r() * cur.length)], m = Math.round(min * 0.4);
      if (o !== main) { by[main.id] -= m; by[o.id] = m; }
    }
    return { date, min, listen: r() < 0.3 ? Math.round(min * 0.55) : 0, by };
  });
})();
for (const b of BOOKS) {
  const d = DAYS.filter((x) => x.by[b.id]);
  b.min = d.reduce((a, x) => a + x.by[b.id], 0);
  b.sessions = d.length;
  if (d.length) { b.first = d[0].date; b.last = d.at(-1).date; }
}
const HOURS = [9, 4, 1, 0, 0, 2, 6, 9, 5, 3, 2, 3, 5, 7, 4, 3, 5, 8, 9, 11, 16, 24, 31, 21];
const QUOTES = [
  { book: "moby", text: "It is not down in any map; true places never are.", h: "#d4a84a" },
  { book: "middle", text: "What do we live for, if it is not to make life less difficult to each other?", h: "#7ba570" },
  { book: "franken", text: "Beware; for I am fearless, and therefore powerful.", h: "#c2708c" },
];
// A missed day ends the streak. With rest days on, one missed day in any
// seven is forgiven (it doesn't add to the count either).
function streaks(days, rest) {
  let run = 0, best = 0, lastRest = -99, cur = 0;
  days.forEach((d, i) => {
    if (d.min >= 5) run++;
    else if (i === days.length - 1) { /* today isn't over yet */ }
    else if (rest && run && i - lastRest >= 7) lastRest = i;
    else run = 0;
    best = Math.max(best, run); cur = run;
  });
  return { cur, best };
}
