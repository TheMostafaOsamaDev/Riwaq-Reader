// Three ways to arrange the same profile. They share data, dialogs and the
// small parts in app.js; what differs is what each one puts first.
//   page    everything on one scroll, under a wide cover
//   tabs    a reader's card that stays put, and three short tabs beside it
//   journal a calendar of the books you read each day

const setBtn = (label = true) => `<button class="btn ${label ? "" : "sq"}" data-act="go" data-id="settings" aria-label="${t("settings")}">${ic("settings", 17)}${label ? t("settings") : ""}</button>`;
const editBtn = () => `<button class="btn" data-act="edit">${ic("pencil", 16)}${t("edit")}</button>`;
const sinceTx = () => t("since", fd(isNew() ? TODAY : START, { month: "long", year: "numeric" }));
const startHint = () => `<section><div class="empty">${ic("chart", 24)}<p><b style="color:var(--ink);font-weight:500">${t("startT")}</b><br>${t("nothing")}</p></div></section>`;
const yearMeter = () => { const n = finished().length; return `<div class="bar2" role="img" aria-label="${n} ${t("ofBooks", S.goalBooks)}"><i style="width:${Math.min(100, (n / S.goalBooks) * 100)}%"></i></div>`; };
const nowBook = () => book(Object.keys(DAYS.at(-1).by)[0]);

// ── 2 · tabs ──
function bigArch() {
  const m = days().at(-1).min, g = S.goalMin, f = Math.min(1, m / g), p = arch(2, 196, 2, 268), y = 268 - 266 * f;
  const tx = (c) => `<g fill="${c}" text-anchor="middle"><text x="100" y="176" font-size="64" font-weight="400">${m}</text><text x="100" y="206" font-size="15">${t("ofMin", g)}</text></g>`;
  return `<svg class="bigarch" viewBox="0 0 200 270" role="img" aria-label="${m} ${t("ofMin", g)}"><defs><clipPath id="ba"><path d="${p}"/></clipPath><clipPath id="bf"><rect y="${y}" width="200" height="270"/></clipPath></defs><path d="${p}" fill="var(--chrome)"/>${tx("var(--ink)")}<g clip-path="url(#ba)"><g clip-path="url(#bf)"><rect width="200" height="270" fill="var(--fill)"/>${tx("#fff")}</g></g><path d="${p}" fill="none" stroke="var(--rule2)" stroke-width="2"/></svg>`;
}
function tabOverview() {
  const m = days().at(-1).min, g = S.goalMin, b = nowBook(), ds = days(), read = ds.filter((d) => d.min);
  const it = [[t("total"), dur(sum(ds))], [t("daysRead"), read.length], [t("avg"), dur(read.length ? sum(ds) / read.length : 0)]];
  return `<div class="hero">${bigArch()}<div class="hx2"><p class="muted">${t("today")}</p><h2>${m >= g ? t("met") : t("left", dur(g - m))}</h2>${isNew() ? `<button class="btn pri" data-act="go" data-id="library">${t("start1")}</button>` : `<div class="cur">${cv(b)}<div><div class="t" dir="auto">${b.title}</div><div class="muted num">${Math.round(b.progress * 100)}%</div></div><button class="btn pri" data-act="nope">${t("resume")}</button></div>`}<div class="arches">${weekArches()}</div></div></div>
  ${isNew() ? startHint() : `<dl class="over three">${it.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl>`}${favs()}`;
}
function tabsView() {
  const st = streaks(days(), S.rest), nm = S.name[S.lang], n = finished().length;
  const body = S.tab === "books" ? `<section><div class="hd"><h2>${t("inYear", 2026)}</h2></div><div class="big num">${n}<small>${t("ofBooks", S.goalBooks)}</small></div><div class="spines tall">${spines()}</div></section>${byBook()}` : S.tab === "activity" ? (isNew() ? startHint() : activity() + hoursChart()) : tabOverview();
  return `<div class="tv"><aside class="card"><div class="cover">${coverArt(S.cover)}${phone() ? `<button class="ico gear" data-act="go" data-id="settings" aria-label="${t("settings")}">${ic("settings", 20)}</button>` : ""}</div><div class="ava">${face(S.avatar, nm)}</div><h1><bdi>${esc(nm)}</bdi></h1><p class="muted">${sinceTx()}</p>
  <dl class="pair num"><div><dd>${st.cur}</dd><dt>${t("streak")}</dt></div><div><dd>${st.best}</dd><dt>${t("best")}</dt></div></dl>
  <div class="yr"><div><span>${t("yearly")}</span><span class="num">${n} ${t("ofBooks", S.goalBooks)}</span></div>${yearMeter()}</div>
  <div class="cacts"><button class="btn" data-act="goals">${t("editGoals")}</button><button class="btn" data-act="edit">${t("edit")}</button>${phone() ? "" : setBtn(true)}</div></aside>
  <div class="tmain"><div class="utabs" role="tablist">${["overview", "activity", "books"].map((k) => `<button role="tab" data-act="tab" data-id="${k}" aria-selected="${S.tab === k}">${t(k)}</button>`).join("")}</div>${body}</div></div>`;
}

// ── 3 · journal ──
const selDay = () => (S.day == null ? dayNo(TODAY) : S.day);
function calendar(a) {
  const n = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate(), first = ar() ? 6 : 1, pad = (a.getDay() - first + 7) % 7;
  const heads = Array.from({ length: 7 }, (_, i) => `<span>${fd(new Date(2026, 1, 1 + ((first + i) % 7)), { weekday: phone() && !ar() ? "narrow" : phone() ? "narrow" : "short" })}</span>`).join("");
  const cells = Array.from({ length: n }, (_, i) => {
    const date = addDays(a, i), d = at(date), k = dayNo(date), fut = date > TODAY, bs = Object.entries(d.by).sort((x, y) => y[1] - x[1]).map(([id]) => book(id));
    const cls = d.min >= S.goalMin ? "met" : "", lab = `${fd(date, { weekday: "long", day: "numeric", month: "long" })}, ${d.min ? dur(d.min) : t("none")}`;
    return `<button class="day ${cls} ${fut ? "fut" : ""}" ${i ? "" : `style="grid-column-start:${pad + 1}"`} data-act="day" data-id="${k}" aria-label="${lab}" aria-pressed="${selDay() === k}" ${fut || k < 0 ? "disabled" : ""}><span class="dn num">${i + 1}</span><span class="stk">${bs.slice(0, 2).reverse().map((b) => cv(b)).join("")}</span></button>`;
  }).join("");
  return `<div class="wkd">${heads}</div><div class="cal">${cells}</div>`;
}
function dayPanel() {
  const k = selDay(), d = days()[k], isT = k === dayNo(TODAY), bs = Object.entries(d.by).sort((x, y) => y[1] - x[1]);
  return `<div class="dayp"><h3>${isT ? t("today") : fd(d.date, { weekday: "long", day: "numeric", month: "long" })}</h3><div class="big num">${d.min}<small>${t("ofMin", S.goalMin)}</small></div><div class="bar2"><i style="width:${Math.min(100, (d.min / S.goalMin) * 100)}%"></i></div>
  ${bs.length ? bs.map(([id, m]) => { const b = book(id); return `<button class="dr" data-act="stats" data-id="${id}" data-book="${id}">${cv(b)}<span class="t" dir="auto">${b.title}</span><span class="num">${dur(m)}</span></button>`; }).join("") : `<p class="muted" style="margin:16px 0 4px">${isNew() ? t("nothing") : t("none")}</p>`}
  ${isT ? (isNew() ? `<button class="btn pri wide" data-act="go" data-id="library">${t("start1")}</button>` : `<button class="btn pri wide" data-act="nope">${ic("book", 16)}${t("resume")}</button>`) : `<button class="btn wide" data-act="day" data-id="${dayNo(TODAY)}">${t("toToday")}</button>`}</div>`;
}
function journalView() {
  const nm = S.name[S.lang], a = new Date(2026, 11 + S.jm, 1), n = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate(), ds = Array.from({ length: n }, (_, i) => at(addDays(a, i))), past = ds.filter((d) => d.date <= TODAY && d.date >= START), tot = sum(ds), yr = S.jv === "year", st = streaks(days(), S.rest), fin = finished().length;
  const nav = `<button class="ico" data-act="jm" data-id="-1" aria-label="${t("prev")}" ${a > START && !isNew() ? "" : "disabled"}>${ic("left", 18, "flip")}</button><button class="ico" data-act="jm" data-id="1" aria-label="${t("next")}" ${S.jm < 0 ? "" : "disabled"}>${ic("right", 18, "flip")}</button>`;
  const main = yr ? heatmap() : S.jv === "chart" ? bars(ds, { goal: S.goalMin, every: phone() ? 5 : 2, label: t("activity") }) : calendar(a);
  const it = [[t("total"), dur(sum(days()))], [t("daysRead"), days().filter((d) => d.min).length], [t("done"), fin], [t("avg"), dur(sum(days()) / (days().filter((d) => d.min).length || 1))]];
  return `<div class="wrap jr"><div class="cover">${coverArt(S.cover)}${phone() ? `<button class="ico gear" data-act="go" data-id="settings" aria-label="${t("settings")}">${ic("settings", 20)}</button>` : ""}</div>
  <div class="jid"><div class="ava">${face(S.avatar, nm)}</div><div class="id"><h1><bdi>${esc(nm)}</bdi></h1><p class="muted">${sinceTx()}</p></div><div class="acts">${editBtn()}${phone() ? "" : setBtn()}</div></div>
  <div class="jg"><div class="jmain"><div class="hd"><h2>${yr ? "2026" : fd(a, { month: "long", year: "numeric" })}${yr ? "" : `<span>${nav}</span>`}</h2><div class="seg">${["calendar", "chart", "year"].map((k) => `<button data-act="jv" data-id="${k}" aria-pressed="${S.jv === k}">${t(k)}</button>`).join("")}</div></div><p class="muted num" style="margin:-10px 0 16px">${yr ? dur(sum(days())) : `${dur(tot)} · ${t("perDay", dur(past.length ? tot / past.length : 0))}`}</p>${main}</div>
  <aside class="jside">${dayPanel()}<div class="jgoal"><dl class="pair num"><div><dd>${st.cur}</dd><dt>${t("streak")}</dt></div><div><dd>${st.best}</dd><dt>${t("best")}</dt></div></dl><div class="yr"><div><span>${t("yearly")}</span><span class="num">${fin} ${t("ofBooks", S.goalBooks)}</span></div>${yearMeter()}</div><button class="btn wide" data-act="goals">${t("editGoals")}</button></div></aside></div>
  ${isNew() ? "" : `<section><div class="hd"><h2>${t("overview")}</h2></div><dl class="over four">${it.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl></section>`}${favs()}${byBook()}</div>`;
}
