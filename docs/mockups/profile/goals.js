// Three designs for the goals card. Each pairs a "Today" with an "In 2026".
//   rings   one ring per goal, small rings for the week, dots per month
//   bars    plain progress bars, the week as a small chart against the goal
//   covers  the book you are on, and the covers you finished this year
const ring = (f, size, w, inner = "") => { const r = (size - w) / 2, c = 2 * Math.PI * r, h = size / 2; return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><g transform="rotate(-90 ${h} ${h})" fill="none" stroke-width="${w}"><circle cx="${h}" cy="${h}" r="${r}" stroke="var(--track)"/>${f > 0 ? `<circle cx="${h}" cy="${h}" r="${r}" stroke="var(--accent)" stroke-linecap="round" stroke-dasharray="${c * Math.min(1, f)} ${c}"/>` : ""}</g>${inner}</svg>`; };
const week7 = () => days().slice(-7).map((d, i) => ({ ...d, now: i === 6, f: Math.min(1, d.min / S.goalMin), lb: i === 6 ? t("today") : fd(d.date, { weekday: ar() ? "long" : "short" }).replace("يوم ", ""), tp: tip(fd(d.date, { weekday: "long", day: "numeric", month: "short" }), d.min ? dur(d.min) : t("none")) }));
const doneList = () => finished().slice().sort((a, b) => b.last - a.last);
const resumeBtn = () => (isNew() ? `<button class="btn pri" data-act="go" data-id="library">${t("start1")}</button>` : `<button class="btn pri" data-act="nope">${ic("book", 16)}${t("resume")}</button>`);
const todaySay = () => { const m = days().at(-1).min; return m >= S.goalMin ? t("met") : t("left", dur(S.goalMin - m)); };
const yearSay = () => { const n = S.goalBooks - finished().length; return n > 0 ? t("booksLeft", cnt(n, "book")) : t("yearMet"); };
const pbar = (f) => `<div class="pbar"><i style="width:${Math.min(1, f) * 100}%"></i></div>`;
const num = (n, of) => `<div class="big num">${n}<small>${of}</small></div>`;

const GOALS = {
  rings() {
    const m = days().at(-1).min, n = finished().length, by = Array(12).fill(0); finished().forEach((b) => by[b.last.getMonth()]++);
    const big = (f, v, of) => `<div class="rg">${ring(f, 136, 11)}<div class="num"><b>${v}</b><span>${of}</span></div></div>`;
    return [`<h3>${t("today")}</h3><div class="rr">${big(m / S.goalMin, m, t("ofMin", S.goalMin))}<div class="rx"><p class="say">${todaySay()}</p>${resumeBtn()}</div></div><div class="wk">${week7().map((d) => `<div class="${d.now ? "now" : ""}" ${d.tp}>${d.f >= 1 ? `<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="var(--accent)"/><path d="M9.500 15.500l3.800 3.800 7.200-7.800" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ring(d.f, 30, 3.5)}<span>${d.lb}</span></div>`).join("")}</div>`,
      `<h3>${t("inYear", 2026)}</h3><div class="rr">${big(n / S.goalBooks, n, t("ofBooks", S.goalBooks))}<div class="rx"><p class="say">${yearSay()}</p></div></div><div class="mo">${by.map((c, i) => `<div ${tip(fd(new Date(2026, i, 1), { month: "long" }), cnt(c, "book"))}><div>${"<i></i>".repeat(Math.min(c, 4)) || '<i class="o"></i>'}</div><span>${ar() ? i + 1 : fd(new Date(2026, i, 1), { month: "narrow" })}</span></div>`).join("")}</div>`];
  },
  bars() {
    const m = days().at(-1).min, n = finished().length, w = week7(), top = Math.max(S.goalMin * 1.25, ...w.map((d) => d.min)), last = doneList()[0];
    return [`<h3>${t("today")}</h3>${num(m, t("ofMin", S.goalMin))}${pbar(m / S.goalMin)}<div class="wb"><hr style="bottom:${(S.goalMin / top) * 100}%">${w.map((d) => `<div ${d.tp}><i class="${d.f >= 1 ? "" : "lo"}" style="height:${(d.min / top) * 100}%"></i></div>`).join("")}</div><div class="wl">${w.map((d) => `<span class="${d.now ? "now" : ""}">${d.lb}</span>`).join("")}</div><div class="row"><p class="muted">${todaySay()}</p>${resumeBtn()}</div>`,
      `<h3>${t("inYear", 2026)}</h3>${num(n, t("ofBooks", S.goalBooks))}${S.goalBooks <= 30 ? `<div class="sg">${Array.from({ length: S.goalBooks }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</div>` : pbar(n / S.goalBooks)}${last ? `<p class="muted lf">${t("lastDone")}</p>${doneList().slice(0, 2).map((b) => `<button class="dr" data-act="stats" data-id="${b.id}" data-book="${b.id}">${cv(b)}<span class="t" dir="auto">${b.title}</span><span class="muted num">${short(b.last)}</span></button>`).join("")}` : ""}<div class="row"><p class="muted">${yearSay()}</p></div>`];
  },
  covers() {
    const m = days().at(-1).min, l = doneList(), n = l.length, b = nowBook(), max = 16, cap = Math.min(max, Math.max(n, S.goalBooks)), shown = n > cap ? l.slice(0, cap - 1) : l;
    return [`<h3>${t("today")}</h3><div class="cw">${isNew() ? `<div class="slot"></div>` : `<button data-act="stats" data-id="${b.id}" data-book="${b.id}" aria-label="${b.title}">${cv(b)}</button>`}<div>${num(m, t("ofMin", S.goalMin))}${pbar(m / S.goalMin)}<p class="muted">${todaySay()}</p>${resumeBtn()}</div></div><div class="wt">${week7().map((d) => `<div class="${d.now ? "now" : ""}" ${d.tp}>${pbar(d.f)}<span>${d.lb}</span></div>`).join("")}</div>`,
      `<h3>${t("inYear", 2026)}</h3>${num(n, t("ofBooks", S.goalBooks))}<div class="cg">${shown.slice().reverse().map((x) => `<button data-act="stats" data-id="${x.id}" data-book="${x.id}" aria-label="${x.title}" ${tip(x.title, short(x.last))}>${cv(x)}</button>`).join("")}${n > cap ? `<div class="slot num">+${n - cap + 1}</div>` : '<div class="slot"></div>'.repeat(cap - n)}</div><div class="row"><p class="muted">${yearSay()}</p></div>`];
  },
};
function goals() {
  const [a, b] = (GOALS[S.goal] || GOALS.rings)();
  return `<section><div class="hd"><h2>${t("goals")}</h2><button class="btn bare" data-act="goals">${ic("pencil", 16)}${t("editGoals")}</button></div><div class="goals g-${S.goal}"><div class="goal">${a}</div><div class="goal">${b}</div></div></section>`;
}
