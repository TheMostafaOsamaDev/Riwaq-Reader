const I = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z", book: "M12 6.5C10.5 5 7.5 4.5 4 5v13c3.5-.5 6.5 0 8 1.5 1.5-1.5 4.5-2 8-1.5V5c-3.5-.5-6.5 0-8 1.5zM12 6.5V20",
  layers: "M12 2 2 7l10 5 10-5-10-5zM2 12l10 5 10-5M2 17l10 5 10-5", search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35", left: "M15 18l-6-6 6-6", right: "M9 18l6-6-6-6",
  close: "M18 6L6 18M6 6l12 12", check: "M20 6L9 17l-5-5", plus: "M12 5v14M5 12h14", minus: "M5 12h14", download: "M12 3v12M7 10l5 5 5-5M4 21h16", pencil: "M4 20l4-1 11-11-3-3L5 16l-1 4z",
  headphones: "M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H5a1 1 0 0 1-1-1zM20 15h-3v5h2a1 1 0 0 0 1-1z", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", lock: "M6.5 10.5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7.5a4 4 0 0 1 8 0v3",
  globe: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", bookmark: "M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z", sun: "M12 3v2M12 19v2M5.64 5.64l1.42 1.42M16.95 16.95l1.41 1.41M3 12h2M19 12h2M5.64 18.36l1.42-1.42M16.95 7.05l1.41-1.41M12 7a5 5 0 100 10 5 5 0 000-10z",
  type: "M4 7V5h16v2M9 20h6M12 5v15", doc: "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6", info: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 11v6M12 7.5h.01", slider: "M3 12h6M15 12h6M10 12a2 2 0 104 0 2 2 0 10-4 0",
  heart: "M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.500 2.900C20.500 15.400 12 20.500 12 20.500z", person: "M12 12a4.200 4.200 0 1 0 0-8.400 4.200 4.200 0 0 0 0 8.400zM4 20.500c.6-4 3.800-6 8-6s7.400 2 8 6", chart: "M5 20v-7M12 20V5M19 20v-10",
  settings: "M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400zM19.400 13.500a7.600 7.600 0 0 0 0-3l2-1.500-2-3.400-2.300 1a7.600 7.600 0 0 0-2.600-1.500L14.200 2.500h-4l-.4 2.600a7.600 7.600 0 0 0-2.600 1.500l-2.300-1-2 3.400 2 1.500a7.600 7.600 0 0 0 0 3l-2 1.500 2 3.400 2.300-1a7.600 7.600 0 0 0 2.600 1.500l.4 2.600h4l.4-2.600a7.600 7.600 0 0 0 2.600-1.500l2.300 1 2-3.400z",
};
const ic = (n, s = 18, c = "") => `<svg class="i ${c}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (s, r = document) => r.querySelector(s);

// ── state ──
const KEY = "riwaq-profile-mock";
const DEF = { theme: "sepia", lang: "en", dev: innerWidth < 760 ? "phone" : "desktop", data: "full", adds: false, screen: "profile", view: "page", goal: "rings", fsort: "added", tab: "overview", jv: "calendar", jm: 0, day: null, cat: null, filter: "all", range: "month", off: 0, sort: "time", all: false, goalMin: 30, goalBooks: 15, rest: false, track: true, favs: ["season", "moby", "granada", "midaq"], name: { en: "Mostafa", ar: "مصطفى" }, avatar: null, cover: { kind: "arcade", v: 0 } };
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}"), off: 0, jm: 0, day: null, view: "page" }; } catch {}
if (S.range === "year") S.range = "month";
if (innerWidth < 760) S.dev = "phone";
for (const [k, v] of new URLSearchParams(location.hash.slice(1))) if (k in DEF) S[k] = v === "true" ? true : v === "false" ? false : v;
let modal = null, draft = null;
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const t = (k, ...a) => (STR[S.lang][k] ?? k).replace(/\{(\d)\}/g, (_, n) => a[n]);
const ar = () => S.lang === "ar";
const phone = () => S.dev === "phone";
const add = () => `<span class="tag">${t("addTag")}</span>`;

// ── formatting ──
const loc = () => (ar() ? "ar-EG-u-nu-latn" : "en-GB");
const fd = (d, o) => new Intl.DateTimeFormat(loc(), o).format(d);
const short = (d) => fd(d, { day: "numeric", month: "short" });
const dur = (m) => {
  m = Math.round(m); const h = Math.floor(m / 60), r = m % 60, [H, M] = ar() ? ["س", "د"] : ["h", "min"];
  return h >= 100 || (h && !r) ? `${h} ${H}` : h ? `${h} ${H} ${r} ${ar() ? "د" : "m"}` : `${r} ${M}`;
};
const cnt = (n, w) => {
  const W = { day: ["day", "days", "يوم واحد", "يومان", "أيام", "يومًا"], book: ["book", "books", "كتاب واحد", "كتابان", "كتب", "كتابًا"] }[w];
  if (!ar()) return `${n} ${n === 1 ? W[0] : W[1]}`;
  const m = n % 100; return n === 1 ? W[2] : n === 2 ? W[3] : `${n} ${m >= 3 && m <= 10 ? W[4] : W[5]}`;
};
const hour = (h) => fd(new Date(2026, 0, 1, h), { hour: "numeric", hour12: true });
const tip = (a, b) => `data-tip="${esc(a)}\n${esc(b)}"`;

// ── data views ──
const days = () => (S.data === "new" ? DAYS.map((d) => ({ ...d, min: 0, listen: 0, by: {} })) : DAYS);
const at = (d) => days()[dayNo(d)] ?? { date: d, min: 0, listen: 0, by: {}, none: true };
const sum = (a, k = "min") => a.reduce((x, d) => x + d[k], 0);
const isNew = () => S.data === "new";
const finished = () => (isNew() ? [] : BOOKS.filter((b) => b.status === "finished"));

// ── drawing: the arcade ──
// رواق means a colonnade, so the arch is the page's one motif: the default
// cover is a row of them, and each day of the week is one that fills up.
const arch = (x, w, top, bot) => { const h = w * 0.62; return `M${x} ${bot}V${top + h}Q${x} ${top + h * 0.38} ${x + w / 2} ${top}Q${x + w} ${top + h * 0.38} ${x + w} ${top + h}V${bot}Z`; };
const ARC = [
  ["#7a4a30", "#9a6340", "#c98a55", "#f0c987", "#5c3521"],
  ["#1e2a35", "#2b3d4b", "#45606d", "#d9b878", "#141d26"],
  ["#3b4632", "#515f43", "#7d8a5f", "#e6d6a0", "#2a3323"],
  ["#4a2a35", "#653a48", "#935a62", "#ecc09a", "#341c25"],
];
function arcade(v) {
  const [a, b, c, glow, dk] = ARC[v]; let s = "";
  for (let i = -1; i < 13; i++) {
    const x = i * 100;
    s += `<path d="${arch(x + 9, 82, 34, 240)}" fill="${b}"/><path d="${arch(x + 19, 62, 58, 240)}" fill="${c}"/><path d="${arch(x + 29, 42, 84, 240)}" fill="${glow}"/><path d="${arch(x + 29, 42, 84, 240)}" fill="url(#g${v})"/><path d="M${x + 50} 34V66" stroke="${dk}" stroke-width="1"/><path d="M${x + 45} 66h10l-2 11h-6z" fill="${dk}"/><circle cx="${x + 50}" cy="71" r="2" fill="${glow}"/><path d="M${x - 9} 100h18v8h-18z" fill="${dk}" opacity=".45"/>`;
  }
  return `<svg viewBox="0 0 1200 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="g${v}" x1="0" y1="0" x2="0" y2="1"><stop offset=".2" stop-color="${c}" stop-opacity="0"/><stop offset="1" stop-color="${a}" stop-opacity=".85"/></linearGradient></defs><path d="M0 0h1200v240H0z" fill="${a}"/><path d="M0 14h1200M0 20h1200" stroke="${dk}" stroke-width="1.500" opacity=".6"/>${s}<path d="M0 228h1200v12H0z" fill="${dk}"/></svg>`;
}
const coverArt = (c) => (c.kind === "img" ? `<div class="img" style="background-image:url('${c.src}');background-position:50% ${c.y ?? 50}%"></div>` : arcade(c.v));
const face = (av, nm) => (av ? `<div class="img" style="width:100%;height:100%;background-image:url('${av}');background-position:center"></div>` : `<div class="face">${esc([...nm.trim()][0] ?? "?")}</div>`);

// Same idea as store/palette.ts: a warm three-colour cover from the id.
const HUES = [28, 12, 200, 150, 260, 340, 90, 45];
const pal = (id) => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const u = HUES[h % 8] + ((h >> 8) % 20) - 10; return [`oklch(.3 .06 ${u})`, `oklch(.52 .085 ${u})`, `oklch(.88 .04 ${u})`]; };
const cv = (b, heart) => { const [a, m, l] = pal(b.id); return `<div class="cv" style="background:linear-gradient(155deg,${a} 45%,${m});color:${l}"><b dir="auto">${b.title}</b><em dir="auto">${b.author}</em>${heart && S.favs.includes(b.id) ? `<span class="ht">${ic("heart", 13, "fill")}</span>` : ""}</div>`; };
const card = (b, heart = true, act = "stats") => `<button class="book" data-act="${act}" data-id="${b.id}" data-book="${b.id}">${cv(b, heart)}<div class="t" dir="auto">${b.title}</div><div class="a" dir="auto">${b.author}</div>${b.progress && b.progress < 1 && !isNew() ? `<div class="pg"><i style="width:${b.progress * 100}%"></i></div>` : ""}</button>`;

// ── profile ──
function weekArches() {
  const g = S.goalMin;
  return days().slice(-7).map((d, i) => {
    const f = Math.min(1, d.min / g), p = arch(1, 38, 1, 58), y = 58 - 57 * f;
    return `<div class="${i === 6 ? "now" : ""}" ${tip(fd(d.date, { weekday: "long", day: "numeric", month: "short" }), d.min ? dur(d.min) : t("none"))}><svg viewBox="0 0 40 60"><clipPath id="a${i}"><path d="${p}"/></clipPath><path d="${p}" fill="var(--bg)"/><g clip-path="url(#a${i})"><rect x="0" y="${y}" width="40" height="60" fill="var(--accent)"/></g><path d="${p}" fill="none" stroke="var(--rule2)" stroke-width="1.500"/>${f >= 1 ? `<path d="M14 36l4.500 4.500L27 31" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>` : ""}</svg>${i === 6 ? t("today") : fd(d.date, { weekday: ar() ? "long" : "short" }).replace("يوم ", "")}</div>`;
  }).join("");
}
function spines() {
  const fin = finished();
  return Array.from({ length: Math.max(S.goalBooks, fin.length) }, (_, i) => {
    const b = fin[i]; if (!b) return `<i style="height:${66 + ((i * 13) % 24)}%"></i>`;
    const l = pal(b.id)[2], m = pal(b.id)[1].replace(".52 .085", ".47 .05"); return `<button data-act="stats" data-id="${b.id}" aria-label="${b.title}" ${tip(b.title, fd(b.last, { day: "numeric", month: "long" }))} style="height:${68 + ((b.title.length * 7) % 32)}%;background:${m};color:${l}"></button>`;
  }).join("");
}
function overview() {
  const ds = days(), read = ds.filter((d) => d.min), st = streaks(ds, S.rest), u = (n, w) => { const s = cnt(n, w); const m = s.match(/^(\d+) (.+)/); return m ? `${m[1]} <small>${m[2]}</small>` : s; };
  const it = [[t("total"), dur(sum(ds))], [t("streak"), u(st.cur, "day")], [t("best"), u(st.best, "day")], [t("daysRead"), read.length], [t("done"), finished().length], [t("avg"), dur(read.length ? sum(ds) / read.length : 0)]];
  return `<section><div class="hd"><h2>${t("overview")}</h2></div><dl class="over">${it.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl></section>`;
}
function bars(ds, { goal, every = 1, label }) {
  const mx = Math.max(goal || 0, ...ds.map((d) => d.min), 30), step = mx > 90 ? 60 : mx > 45 ? 30 : 15, top = Math.ceil((mx * 1.05) / step) * step, y = (v) => (v / top) * 100, ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return `<div class="plot"><div class="yax">${ticks.map((v) => `<span style="bottom:${y(v)}%">${dur(v).replace(/^0.*/, "0")}</span>`).join("")}</div><div class="area" role="img" aria-label="${label}">${ticks.slice(1).map((v) => `<hr style="bottom:${y(v)}%">`).join("")}<div class="cols">${ds.map((d) => `<div ${tip(fd(d.date, { weekday: "short", day: "numeric", month: "short" }), d.min ? dur(d.min) : t("none"))}><i style="height:${y(d.min)}%"></i></div>`).join("")}</div>${goal ? `<hr class="goalln" style="bottom:${y(goal)}%"><span class="goaltx" style="bottom:${y(goal)}%">${t("goal", dur(goal))}</span>` : ""}</div><div class="xax num">${ds.map((d, i) => `<span>${every === 1 ? fd(d.date, { weekday: "short" }) : i % every === 0 ? d.date.getDate() : ""}</span>`).join("")}</div></div>`;
}
function heatmap() {
    const ds = Array.from({ length: 365 }, (_, i) => at(new Date(2026, 0, 1 + i)));
    const first = ar() ? 6 : 1, row = (d) => (d.getDay() - first + 7) % 7; let col = 1, out = "", m = -1;
    ds.forEach((d, i) => {
      if (i && row(d.date) === 0) col++;
      if (d.date.getMonth() !== m) { m = d.date.getMonth(); out += `<b style="grid-area:1/${col + (row(d.date) > 0 && m ? 1 : 0)}">${fd(d.date, { month: "short" })}</b>`; }
      const v = !d.min ? 0 : d.min < 20 ? 28 : d.min < 35 ? 52 : d.min < 50 ? 76 : 100;
      out += `<i style="grid-area:${row(d.date) + 2}/${col};--v:${v}%${d.date > TODAY ? ";opacity:.4" : ""}" ${tip(fd(d.date, { weekday: "short", day: "numeric", month: "short" }), d.min ? dur(d.min) : t("none"))}></i>`;
    });
    return `<div class="heatbox"><div class="heat" role="img" aria-label="${t("activity")}, 2026">${out}</div></div><div class="key"><span>${t("less")}</span>${[0, 28, 52, 76, 100].map((v) => `<i style="--v:${v}%"></i>`).join("")}<span>${t("more")}</span></div>`;
}
function activity() {
  let ds, title, hasPrev, body;
  if (S.range === "week") {
    const end = addDays(TODAY, S.off * 7); ds = Array.from({ length: 7 }, (_, i) => at(addDays(end, i - 6)));
    title = `${short(ds[0].date)} – ${short(end)}`; hasPrev = ds[0].date > START;
  } else if (S.range === "month") {
    const a = new Date(2026, 11 + S.off, 1), n = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    ds = Array.from({ length: n }, (_, i) => at(addDays(a, i))); title = fd(a, { month: "long", year: "numeric" }); hasPrev = a > START;
  }
  const past = ds.filter((d) => d.date <= TODAY && d.date >= START), tot = sum(ds), li = sum(ds, "listen"), label = `${t("activity")}, ${title}: ${dur(tot)}`;
  body = bars(ds, { goal: S.goalMin, every: S.range === "week" ? 1 : phone() ? 5 : 2, label });
  return `<section><div class="hd"><h2>${t("activity")}</h2><div class="seg">${["week", "month"].map((r) => `<button data-act="range" data-id="${r}" aria-pressed="${S.range === r}">${t(r)}</button>`).join("")}</div></div>
  <div class="per"><div class="sum"><span class="muted">${title}</span><b class="num">${dur(tot)}</b><span class="muted">${t("perDay", dur(past.length ? tot / past.length : 0))}</span></div><button class="ico" data-act="off" data-id="-1" aria-label="${t("prev")}" ${hasPrev ? "" : "disabled"}>${ic("left", 18, "flip")}</button><button class="ico" data-act="off" data-id="1" aria-label="${t("next")}" ${S.off < 0 ? "" : "disabled"}>${ic("right", 18, "flip")}</button></div>${body}
  <div class="split num"><span>${ic("book", 16)}${t("withEyes", `<b>${dur(tot - li)}</b>`)}</span><span>${ic("headphones", 16)}${t("withEars", `<b>${dur(li)}</b>`)}</span>${add()}</div>${yearChart()}</section>`;
}
function yearChart() {
  const y = days(), rd = y.filter((d) => d.min).length;
  return `<div class="yrc"><div class="per"><div class="sum"><span class="muted">2026</span><b class="num">${dur(sum(y))}</b><span class="muted">${t("readOn", cnt(rd, "day"))}</span></div></div>${heatmap()}</div>`;
}
// The profile shows the latest few; the rest live on their own page.
const favLimit = () => (phone() ? 6 : 7);
function favs() {
  const f = S.favs.map(book).reverse(), more = f.length > favLimit();
  return `<section><div class="hd"><h2>${t("favourites")}</h2>${more ? `<button class="btn bare" data-act="go" data-id="favs">${t("seeAll", f.length)}${ic("right", 16, "flip")}</button>` : ""}</div>${f.length ? `<div class="favs">${f.slice(0, favLimit()).map((b) => card(b, false)).join("")}</div>` : `<div class="empty">${ic("heart", 24)}<p>${t("favEmpty")}<br>${t(phone() ? "hintP" : "hintD")}</p></div>`}</section>`;
}
function favsPage() {
  const f = S.favs.map(book).reverse(); if (S.fsort === "title") f.sort((a, b) => a.title.localeCompare(b.title, S.lang));
  return `<div class="wrap favpage">${backBtn(t("backP"))}<div class="hd"><h1>${t("favourites")}<span class="muted num">${cnt(f.length, "book")}</span></h1>${f.length > 1 ? `<div class="seg">${["added", "title"].map((k) => `<button data-act="fsort" data-id="${k}" aria-pressed="${S.fsort === k}">${t(k === "added" ? "byAdded" : "byTitle")}</button>`).join("")}</div>` : ""}</div>${f.length ? `<div class="grid">${f.map((b) => card(b, false)).join("")}</div>` : `<div class="empty">${ic("heart", 24)}<p>${t("favEmpty")}<br>${t(phone() ? "hintP" : "hintD")}</p></div>`}</div>`;
}
function byBook() {
  if (isNew()) return "";
  const l = BOOKS.filter((b) => b.min).sort((a, b) => (S.sort === "time" ? b.min - a.min : b.last - a.last)), mx = Math.max(...l.map((b) => b.min));
  return `<section><div class="hd"><h2>${t("byBook")}</h2><div class="seg">${["time", "recent"].map((r) => `<button data-act="sort" data-id="${r}" aria-pressed="${S.sort === r}">${t(r === "time" ? "byTime" : "byRecent")}</button>`).join("")}</div></div>${(S.all ? l : l.slice(0, 5)).map((b) => `<button class="tb" data-act="stats" data-id="${b.id}" data-book="${b.id}">${cv(b)}<div class="nm"><div dir="auto">${b.title}</div><div>${t("daysOn", cnt(b.sessions, "day"), short(b.last))}</div></div><div class="mt"><div class="meter" style="width:${(b.min / mx) * 100}%"></div></div><div class="tm num">${dur(b.min)}</div><span class="go muted">${ic("right", 16, "flip")}</span></button>`).join("")}<button class="btn bare more" data-act="all">${S.all ? t("showLess") : t("showAll", l.length)}</button></section>`;
}
function hoursChart() {
  const mx = Math.max(...HOURS), tot = HOURS.reduce((a, b) => a + b), pk = HOURS.indexOf(mx);
  return `<section><div class="hd"><h2>${t("when")}${add()}</h2></div><p style="margin-bottom:16px">${t("whenSay", hour(pk))}</p><div class="hours" role="img" aria-label="${t("whenSay", hour(pk))}">${HOURS.map((v, h) => `<div ${tip(hour(h), Math.round((v / tot) * 100) + "%")}><i style="height:${(v / mx) * 100}%"></i></div>`).join("")}</div><div class="hx num">${[0, 6, 12, 18, 23].map((h) => `<span>${hour(h)}</span>`).join("")}</div></section>`;
}
const profile = () => (S.view === "tabs" ? tabsView() : S.view === "journal" ? journalView() : pageView());
function pageView() {
  const nm = S.name[S.lang];
  return `<div class="wrap"><div class="cover">${coverArt(S.cover)}${phone() ? `<button class="ico gear" data-act="go" data-id="settings" aria-label="${t("settings")}">${ic("settings", 20)}</button>` : ""}</div>
  <div class="who"><div class="ava">${face(S.avatar, nm)}</div><div class="id"><h1><bdi>${esc(nm)}</bdi></h1><p class="muted">${t("since", fd(isNew() ? TODAY : START, { month: "long", year: "numeric" }))}</p></div><div class="acts" ><button class="btn" data-act="edit">${ic("pencil", 16)}${t("edit")}</button>${phone() ? "" : `<button class="btn" data-act="go" data-id="settings">${ic("settings", 16)}${t("settings")}</button>`}</div></div>
  ${goals()}${isNew() ? `<section><div class="empty">${ic("chart", 24)}<p><b style="color:var(--ink);font-weight:500">${t("startT")}</b><br>${t("nothing")}</p></div></section>${favs()}` : overview() + activity() + favs() + byBook()}
  <p class="note">${ic("lock", 16)}<span>${t("local")} ${add()}</span></p></div>`;
}

// ── library + settings ──
const FILT = ["all", "reading", "finished", "wishlist", "fav"];
const flabel = (f) => t(f === "all" ? "lib" : f === "fav" ? "favourites" : f);
function library() {
  const l = BOOKS.filter((b) => (S.filter === "all" ? true : S.filter === "fav" ? S.favs.includes(b.id) : b.status === S.filter));
  return `<div class="lib"><h1>${phone() ? t("lib") : S.filter === "all" ? t("shelf") : flabel(S.filter)}</h1>${phone() ? `<div class="pills">${FILT.map((f) => `<button class="${S.filter === f ? "on" : ""}" data-act="filter" data-id="${f}">${flabel(f)}</button>`).join("")}</div>` : ""}<p class="hint">${t(phone() ? "hintP" : "hintD")}</p>${l.length ? `<div class="grid">${l.map((b) => card(b)).join("")}</div>` : `<div class="empty">${ic("heart", 24)}<p>${t("favEmpty")}</p></div>`}</div>`;
}
const CATS = [["appearance", "sun"], ["reading", "type"], ["aloud", "headphones"], ["general", "settings"], ["downloads", "download"], ["backup", "doc"], ["about", "info"]];
const swi = (on, act, title, sub, tag = "") => `<button class="line tog" role="switch" aria-checked="${on}" data-act="${act}"><span class="x">${title} ${tag}<small>${sub}</small></span><span class="sw"></span></button>`;
function setBody(c) {
  if (c === "appearance") return `<div class="box"><div class="line"><b style="font-weight:500">${t("appApp")}</b></div><div class="themes">${["light", "sepia", "dark", "oled"].map((k) => `<button data-act="theme" data-id="${k}" data-theme="${k}" aria-pressed="${S.theme === k}">${t(k)}</button>`).join("")}</div></div>`;
  if (c === "backup") return `<div class="box">${swi(S.track, "track", t("trk"), t("trkS"), add())}<div class="line"><span class="x">${t("expH")} ${add()}<small>${t("expS")}</small></span><button class="btn" data-act="nope">${t("expBtn")}</button></div><div class="line"><span class="x">${t("clrH")} ${add()}<small>${t("clrS")}</small></span><button class="btn danger" data-act="nope">${t("clrBtn")}</button></div></div>`;
  return `<p class="muted">${t("same")}</p>`;
}
const setRows = (cls) => CATS.map(([k, i]) => `<button class="${cls} ${cls === "nav" && (S.cat || "appearance") === k ? "on" : ""}" data-act="cat" data-id="${k}">${ic(i)}<span class="x">${t(k)}</span>${cls === "line" ? ic("right", 16, "flip") : ""}</button>`).join("");
const backBtn = (label) => `<button class="btn bare" data-act="back" style="margin:0 0 10px -10px;align-self:flex-start">${ic("left", 16, "flip")}${label}</button>`;
function settingsPhone() { return `<div class="set">${backBtn(S.cat ? t("settings") : t("backP"))}<h1>${t(S.cat || "settings")}</h1>${S.cat ? setBody(S.cat) : `<div class="box">${setRows("line")}</div>`}</div>`; }

function sidebar() {
  const on = (k) => (S.screen === k || (k === "profile" && S.screen === "favs") ? "on" : ""), dark = S.theme === "dark" || S.theme === "oled";
  if (S.screen === "settings") return `<aside class="side"><div>${backBtn(t("backP"))}</div>${setRows("nav")}</aside>`;
  return `<aside class="side"><div class="brand"><img src="../../../public/brand/mark-${dark ? "cream" : "ink"}.webp" alt="">${ar() ? "رواق" : "Riwaq"}</div><div class="search">${ic("search", 16)}<span>${t("search")}</span></div>
  <button class="nav ${on("library")}" data-act="filter" data-id="all">${ic("grid")}${t("lib")}</button><div class="tree">${FILT.slice(1).map((f) => `<button class="${S.screen === "library" && S.filter === f ? "on" : ""}" data-act="filter" data-id="${f}">${flabel(f)} ${f === "fav" ? add() : ""}</button>`).join("")}</div>
  <button class="nav" data-act="nope">${ic("layers")}${t("shelves")}</button><button class="nav" data-act="nope">${ic("globe")}${t("store")}</button><button class="nav" data-act="nope">${ic("download")}${t("downloads")}</button>
  <button class="nav ${on("profile")}" data-act="go" data-id="profile">${S.avatar ? `<span class="mini">${face(S.avatar, "")}</span>` : ic("person")}${t("profile")}</button><button class="btn pri" data-act="nope">${ic("plus", 16)}${t("import")}</button></aside>`;
}
const tabs = () => `<nav class="tabs">${[["library", "book", "lib"], ["store", "globe", "store"], ["dl", "download", "downloads"], ["profile", "person", "profile"]].map(([k, i, l]) => `<button class="${S.screen === k || (k === "profile" && ["settings", "favs"].includes(S.screen)) ? "on" : ""}" data-act="${k === "store" || k === "dl" ? "nope" : "go"}" data-id="${k}"><span class="p">${k === "profile" && S.avatar ? `<span class="mini">${face(S.avatar, "")}</span>` : ic(i, 19)}</span>${t(l)}</button>`).join("")}</nav>`;

// ── layers ──
const dlg = (title, body, foot = "") => `<div class="scrim" data-act="close"></div><div class="dlg" role="dialog" aria-modal="true" aria-label="${title}"><header><h2>${title}</h2><button class="ico" data-act="close" aria-label="${t("close")}">${ic("close")}</button></header><div class="bd">${body}</div>${foot}</div>`;
const foot = () => `<footer><button class="btn" data-act="close">${t("cancel")}</button><button class="btn pri" data-act="save">${t("save")}</button></footer>`;
const step = (k, v, u) => `<div class="step"><button class="ico" data-act="step" data-id="${k}:-1" aria-label="${t("fewer")}">${ic("minus")}</button><output class="num">${v} <small>${u}</small></output><button class="ico" data-act="step" data-id="${k}:1" aria-label="${t("greater")}">${ic("plus")}</button></div>`;
function layer() {
  if (!modal) return "";
  if (modal.k === "menu") {
    const b = book(modal.id), f = S.favs.includes(b.id), mi = (a, i, l, c = "", x = "") => `<button class="mi ${c}" data-act="${a}" data-id="${b.id}">${i}<span class="x">${l}</span>${x}</button>`;
    return `<div class="scrim ${phone() ? "" : "clear"}" data-act="close"></div><div class="menu" role="menu" style="left:${modal.x}px;top:${modal.y}px"><div class="mh">${cv(b)}<div><div style="font-weight:500"><bdi>${b.title}</bdi></div><div class="muted" style="font-size:12px"><bdi>${b.author}</bdi></div></div></div>${mi("fav", ic("heart", 18, f ? "fill" : ""), t(f ? "remFav" : "addFav"))}${mi("nope", ic("bookmark"), t("status"), "", ic("right", 15, "flip"))}${mi("stats", ic("chart"), `${t("stats")} ${add()}`)}${mi("nope", ic("pencil"), t("details"))}${mi("nope", ic("trash"), t("remove"), "red")}</div>`;
  }
  if (modal.k === "goals") {
    const read = days().filter((d) => d.min);
    return dlg(t("goals"), `<div class="fld"><h3>${t("daily")}</h3>${step("goalMin", draft.goalMin, ar() ? "د" : "min")}<div class="acts">${[15, 30, 45, 60].map((m) => `<button class="chip num" data-act="preset" data-id="${m}" aria-pressed="${draft.goalMin === m}">${dur(m)}</button>`).join("")}</div>${read.length ? `<p style="margin-top:10px">${t("dailyH", dur(sum(read) / read.length))}</p>` : ""}</div><div class="fld"><h3>${t("yearly")}</h3>${step("goalBooks", draft.goalBooks, cnt(draft.goalBooks, "book").replace(/^\d+ /, ""))}${finished().length ? `<p>${t("yearlyH", cnt(finished().length, "book"))}</p>` : ""}</div><div class="fld"><button class="tog" role="switch" aria-checked="${draft.rest}" data-act="rest"><span class="x">${t("rest")} ${add()}<small>${t("restH")}</small></span><span class="sw"></span></button></div>`, foot());
  }
  if (modal.k === "edit") return dlg(t("edit"), `<div class="fld"><h3>${t("picture")}</h3><div class="acts"><div class="ava" style="width:76px;height:76px;border-width:0"><div style="width:100%;height:100%;font-size:0">${face(draft.avatar, draft.name || "?").replace('class="face"', 'class="face" style="font-size:30px"')}</div></div><button class="btn" data-act="file" data-id="avatar">${t("choose")}</button>${draft.avatar ? `<button class="btn bare danger" data-act="noava">${t("removeP")}</button>` : ""}</div></div><div class="fld"><h3><label for="nm">${t("name")}</label></h3><input id="nm" class="txt" dir="auto" maxlength="40" value="${esc(draft.name)}"></div><div class="fld"><h3>${t("cover")}</h3><div class="pv">${coverArt(draft.cover)}</div>${draft.cover.kind === "img" ? `<label class="muted">${t("position")}<input id="cy" type="range" min="0" max="100" value="${draft.cover.y ?? 50}"></label>` : ""}<div class="pre">${ARC.map((_, i) => `<button data-act="arc" data-id="${i}" aria-label="${t("cover")} ${i + 1}" aria-pressed="${draft.cover.kind === "arcade" && draft.cover.v === i}">${arcade(i)}</button>`).join("")}</div><button class="btn" data-act="file" data-id="cover">${t("choose")}</button></div>`, foot());
  const b = book(modal.id), f = S.favs.includes(b.id), has = b.min && !isNew();
  const fx = has ? [[t("time"), dur(b.min)], [t("days"), b.sessions], [t("start"), short(b.first)], [t("last"), short(b.last)], [t("progress"), Math.round(b.progress * 100) + "%"], ...(b.progress < 1 ? [[`${t("remain")} ${add()}`, dur((b.min * (1 - b.progress)) / b.progress)]] : [])] : [];
  return dlg(t("stats"), `<div class="bk">${cv(b)}<div style="flex:1;min-width:0"><h2><bdi>${b.title}</bdi></h2><p class="muted"><bdi>${b.author}</bdi></p><div class="acts" style="margin-top:12px"><button class="btn" data-act="fav" data-id="${b.id}" aria-pressed="${f}" aria-label="${t(f ? "remFav" : "addFav")}">${ic("heart", 17, f ? "fill" : "")}${phone() ? "" : t(f ? "remFav" : "addFav")}</button><button class="btn pri" data-act="nope">${t("resume")}</button></div></div></div>${has ? `<dl class="facts num">${fx.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>${b.last >= addDays(TODAY, -29) ? `<h3 style="margin-bottom:14px">${t("last30")}</h3>${bars(DAYS.slice(-30).map((d) => ({ date: d.date, min: d.by[b.id] || 0 })), { every: 5, label: t("last30") })}` : ""}` : `<p class="muted">${t("noTime")}</p>`}`);
}

// ── render ──
function controls() {
  const g = (k, o) => `<div class="g">${o.map(([v, l]) => `<button data-set="${k}" data-v="${v}" aria-pressed="${S[k] === v}">${l}</button>`).join("")}</div>`;
  $("#bar").innerHTML = `<span>Goals card</span>` + g("goal", [["rings", "A · Rings"], ["bars", "B · Bars"], ["covers", "C · Covers"]]) + (innerWidth < 760 ? "" : g("dev", [["desktop", "Desktop"], ["phone", "Phone"]])) + g("theme", [["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"], ["oled", "OLED"]]) + g("lang", [["en", "English"], ["ar", "العربية"]]) + g("data", [["full", "Reader with history"], ["new", "New reader"]]) + `<span>Favorites</span><div class="g">${[[4, "Few"], [15, "Many"]].map(([n, l]) => `<button data-favs="${n}" aria-pressed="${n === 4 ? S.favs.length <= 7 : S.favs.length > 7}">${l}</button>`).join("")}</div><label><input type="checkbox" id="adds" ${S.adds ? "checked" : ""}> Mark my additions</label>`;
}
function render(top) {
  const fo = document.activeElement?.closest?.("#app [data-act]")?.dataset, fk = fo && { act: fo.act, id: fo.id };
  document.documentElement.dataset.theme = S.theme; document.documentElement.lang = S.lang;
  const st = $("#stage"), old = $(".scroll"), y = old?.scrollTop ?? 0; st.className = `${S.dev} ${S.adds ? "adds" : ""}`; st.dir = ar() ? "rtl" : "ltr";
  const body = S.screen === "library" ? library() : S.screen === "favs" ? favsPage() : S.screen === "settings" ? (phone() ? settingsPhone() : `<div class="set"><h1>${t(S.cat || "appearance")}</h1>${setBody(S.cat || "appearance")}</div>`) : profile();
  $("#app").innerHTML = phone() ? `<div class="scroll">${body}</div>${tabs()}` : `<div class="shell">${sidebar()}<div class="scroll">${body}</div></div>`;
  $(".scroll").scrollTop = top ? 0 : y;
  if (fk && !top) [...document.querySelectorAll("#app [data-act]")].find((e) => e.dataset.act === fk.act && e.dataset.id === fk.id)?.focus({ preventScroll: true, focusVisible: false });
  const h = $(".heatbox"); if (h) h.scrollLeft = ar() ? -9999 : 9999;
  $("#tip").style.opacity = 0; controls(); store();
}
function drawLayer(focus) {
  const bd = $("#layer .bd"), y = bd?.scrollTop ?? 0, el = document.activeElement?.dataset ?? {}, [a, id] = [el.act, el.id];
  $("#layer").innerHTML = layer(); $("#app").inert = !!modal;
  if (!modal) return;
  const m = $(".menu"); if (m && !phone()) { const s = $("#stage"); m.style.left = Math.min(modal.x, s.clientWidth - m.offsetWidth - 8) + "px"; m.style.top = Math.min(modal.y, s.clientHeight - m.offsetHeight - 8) + "px"; }
  if (focus) $("#layer .mi, #layer header button")?.focus({ focusVisible: false });
  else { const n = $("#layer .bd"); if (n) n.scrollTop = y; [...document.querySelectorAll("#layer [data-act]")].find((e) => e.dataset.act === a && e.dataset.id === id)?.focus(); }
}
let opener = null;
const open = (m) => { if (!modal) opener = document.activeElement?.dataset ? { ...document.activeElement.dataset } : null; modal = m; $("#toast").classList.remove("on"); drawLayer(true); };
const close = () => { modal = draft = null; drawLayer(); if (opener?.act) [...document.querySelectorAll("#app [data-act]")].find((e) => e.dataset.act === opener.act && e.dataset.id === opener.id)?.focus({ focusVisible: false, preventScroll: true }); opener = null; };
let tt; const toast = (s) => { const e = $("#toast"); e.textContent = s; e.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("on"), 2200); };
let left = 0;
const go = (s, back) => { if (S.screen === "profile") left = $(".scroll").scrollTop; S.screen = s; if (s !== "settings") S.cat = null; render(true); if (back === true) $(".scroll").scrollTop = left; };

function pick(k) {
  const f = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
  f.onchange = async () => {
    try {
      const bmp = await createImageBitmap(f.files[0]), mx = k === "avatar" ? 320 : 1600, s = Math.min(1, mx / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
      c.width = bmp.width * s; c.height = bmp.height * s; c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const src = c.toDataURL("image/jpeg", 0.85); if (!draft) return;
      if (k === "avatar") draft.avatar = src; else draft.cover = { kind: "img", src, y: 50 };
      drawLayer();
    } catch { toast(t("badImg")); }
  };
  f.click();
}
const ACT = {
  tab: (id) => { S.tab = id; const s = $(".scroll"), c = phone() ? $(".utabs").offsetTop : 0; render(); $(".scroll").scrollTop = Math.min($(".scroll").scrollTop, c); }, jv: (id) => { S.jv = id; render(); }, jm: (id) => { S.jm += +id; render(); }, day: (id) => { S.day = +id; const d = addDays(START, S.day); S.jm = d.getMonth() - 11; render(); },
  go: (id) => go(id), back: () => (phone() && S.cat ? ((S.cat = null), render(true)) : go("profile", true)), fsort: (id) => { S.fsort = id; render(); }, cat: (id) => { S.cat = id; render(true); },
  filter: (id) => { S.filter = id; go("library"); }, range: (id) => { S.range = id; S.off = 0; render(); }, off: (id) => { S.off += +id; render(); }, sort: (id) => { S.sort = id; render(); }, all: () => { S.all = !S.all; render(); },
  theme: (id) => { S.theme = id; render(); }, track: () => { S.track = !S.track; render(); }, nope: () => toast(t("noSuch")), close,
  stats: (id) => open({ k: "book", id }), goals: () => { draft = { goalMin: S.goalMin, goalBooks: S.goalBooks, rest: S.rest }; open({ k: "goals" }); }, edit: () => { draft = { name: S.name[S.lang], avatar: S.avatar, cover: S.cover }; open({ k: "edit" }); },
  fav: (id) => { const on = S.favs.includes(id); S.favs = on ? S.favs.filter((x) => x !== id) : [...S.favs, id]; render(); if (modal.k === "menu") close(); else drawLayer(); toast(t(on ? "removed" : "added", book(id).title)); },
  step: (id) => { const [k, d] = id.split(":"), s = k === "goalMin" ? 5 : 1; draft[k] = Math.max(s, Math.min(k === "goalMin" ? 480 : 200, draft[k] + d * s)); drawLayer(); }, preset: (id) => { draft.goalMin = +id; drawLayer(); }, rest: () => { draft.rest = !draft.rest; drawLayer(); },
  arc: (id) => { draft.cover = { kind: "arcade", v: +id }; drawLayer(); }, noava: () => { draft.avatar = null; drawLayer(); }, file: pick,
  save: () => { const { name, ...r } = draft; if (name !== undefined && name.trim()) S.name = { ...S.name, [S.lang]: name.trim() }; Object.assign(S, r); close(); render(); toast(t("saved")); },
};

// ── events ──
let held = false, timer, from;
const menuFor = (el, x, y) => { const r = $("#stage").getBoundingClientRect(); el.focus({ focusVisible: false, preventScroll: true }); $("#tip").style.opacity = 0; open({ k: "menu", id: el.dataset.book, x: x - r.left, y: y - r.top }); };
document.addEventListener("click", (e) => {
  if (held) { held = false; e.preventDefault(); return; }
  const s = e.target.closest("[data-set]"); if (s) { S[s.dataset.set] = s.dataset.v; modal = draft = null; S.off = S.jm = 0; S.day = null; if (s.dataset.set === "view") S.screen = "profile"; render(["dev", "view"].includes(s.dataset.set)); drawLayer(); return; }
  const q = e.target.closest("[data-favs]"); if (q) { S.favs = q.dataset.favs === "4" ? [...DEF.favs] : ["emma", "dune", "days", "kalila", "1984", "oldman", "haifa", "crime", "men", "franken", "khaldun", ...DEF.favs]; modal = draft = null; render(); drawLayer(); return; }
  if (e.target.id === "adds") { S.adds = e.target.checked; render(); return; }
  const a = e.target.closest("[data-act]"); if (a && !a.disabled) ACT[a.dataset.act](a.dataset.id);
});
document.addEventListener("input", (e) => { if (e.target.id === "nm") draft.name = e.target.value; if (e.target.id === "cy") { draft.cover = { ...draft.cover, y: +e.target.value }; $(".pv .img").style.backgroundPosition = `50% ${e.target.value}%`; } });
document.addEventListener("contextmenu", (e) => { const b = e.target.closest("#app [data-book]"); if (!b) return; e.preventDefault(); if (modal) return; clearTimeout(timer); const r = b.getBoundingClientRect(); menuFor(b, e.clientX || r.left + 20, e.clientY || r.top + 20); });
document.addEventListener("pointerdown", (e) => { held = false; const b = e.target.closest("#app [data-book]"); if (!b || e.button || !phone()) return; from = [e.clientX, e.clientY]; timer = setTimeout(() => { held = true; navigator.vibrate?.(15); menuFor(b, ...from); }, 500); });
document.addEventListener("pointermove", (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) clearTimeout(timer); });
for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, () => { clearTimeout(timer); from = null; if (held) setTimeout(() => (held = false), 60); });
document.addEventListener("pointerover", (e) => { const h = e.target.closest?.("[data-tip]"), p = $("#tip"); if (!h) { p.style.opacity = 0; return; } p.textContent = h.dataset.tip; p.dir = ar() ? "rtl" : "ltr"; const r = h.getBoundingClientRect(), w = p.offsetWidth; p.style.transform = `translate(${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px,${Math.max(6, r.top - p.offsetHeight - 6)}px)`; p.style.opacity = 1; });
document.addEventListener("keydown", (e) => {
  if (!modal) return; if (e.key === "Escape") return close();
  const f = [...document.querySelectorAll("#layer button, #layer input")]; const i = f.indexOf(document.activeElement);
  if (modal.k === "menu" && /Arrow(Up|Down)/.test(e.key)) { e.preventDefault(); f[(i + (e.key === "ArrowDown" ? 1 : -1) + f.length) % f.length].focus(); }
  if (e.key === "Tab") { e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
});
render(true);
