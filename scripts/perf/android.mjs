// Measures how the Android app feels, so a change can be compared with what
// was there before. Drives the real app on an emulator over the WebView's
// devtools socket. How to run it, and past results: docs/PERFORMANCE.md.
//
//   node scripts/perf/android.mjs <label> [start] [scroll] [tabs] [downloads] [background]
//
// Needs a rooted emulator (`adb root`) and an APK built with devtools:
//   pnpm tauri android build --apk --target aarch64 --features tauri/devtools
//
// The app's own data is put aside first and brought back at the end. The
// novel site is a small server in this file, so the network is not measured.

import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PKG = "com.riwaq.reader";
const DATA = `/data/data/${PKG}`;
const PORT = 8787;
const DEVTOOLS_PORT = 9333;

/** A long web novel, with a picture in every chapter. */
const CHAPTERS = 2000;
/** Three minutes of downloads; more for a long time away. */
const QUEUED = Number(process.env.QUEUED ?? 600);
const BOOKS = 120;
const IMAGE_BYTES = 200 * 1024;
const SITE_DELAY_MS = 60;
/** The emulator runs on a desktop CPU; this brings it nearer a phone. */
const CPU_SLOWDOWN = Number(process.env.SLOWDOWN ?? 4);
/** Seconds away from the app. Chromium slows a hidden page's timers harder
 *  after five minutes, so a short run does not show everything. */
const AWAY_S = Number(process.env.AWAY ?? 30);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...args) =>
  execFileSync("adb", args, { encoding: "utf8", maxBuffer: 1 << 26 }).trim();
const sh = (cmd) => adb("shell", cmd);

// ── the novel site ─────────────────────────────────────────────────────────

const served = [];
const image = Buffer.alloc(IMAGE_BYTES, 0);
for (let i = 0; i < image.length; i++) image[i] = (i * 7919) & 255;
const site = createServer((req, res) => {
  setTimeout(() => {
    if (req.url.startsWith("/img/")) {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(image);
      return;
    }
    const chapter = req.url.match(/^\/chapter\/(\d+)/);
    if (!chapter) {
      res.writeHead(404).end();
      return;
    }
    served.push(Date.now());
    const lines = Array.from({ length: 70 }, (_, i) => ({
      type: "text",
      content: `${i}. ${"The lamps along the river were lit one by one. ".repeat(4)}`,
    }));
    lines.splice(5, 0, {
      type: "image",
      content: `http://10.0.2.2:${PORT}/img/${chapter[1]}.jpg`,
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(lines));
  }, SITE_DELAY_MS);
});

const EXTENSION = `export default (host) => ({
  canHandle: (u) => u.startsWith("http://10.0.2.2:${PORT}/"),
  getHomeSections: async () => [],
  search: async (query, page = 1) => ({ cards: [], hasMore: false, query, page }),
  getNovel: async () => { throw new Error("offline"); },
  getChapterContent: async (c) => JSON.parse((await host.fetch(c.url)).text),
});`;

// ── the library it runs with ───────────────────────────────────────────────

function seed() {
  const dir = mkdtempSync(join(tmpdir(), "riwaq-perf-"));
  const put = (path, body) => {
    const full = join(dir, "riwaq", path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, typeof body === "string" ? body : JSON.stringify(body));
  };
  const now = Date.now();
  const novel = {
    id: "perf-novel",
    title: "The Long Novel",
    author: "Perf",
    language: "en",
    chapterCount: CHAPTERS,
    addedAt: now,
    progress: 0,
    kind: "source",
    sourceId: "perf",
    novelUrl: `http://10.0.2.2:${PORT}/novel`,
  };
  const books = Array.from({ length: BOOKS }, (_, i) => ({
    id: `perf-${i}`,
    title: `Book number ${i} of the shelf`,
    author: `Author ${i % 17}`,
    language: "en",
    chapterCount: 20,
    addedAt: now - i * 1000,
    progress: (i % 10) / 10,
    coverFile: "cover.webp",
    thumbFile: "cover.webp",
    ...(i < 5 && { lastReadAt: now - i * 60_000 }),
  }));
  put("library.json", { version: 1, books: [novel, ...books] });
  for (const b of books) put(`books/${b.id}/.keep`, "");
  const chapters = Array.from({ length: CHAPTERS }, (_, i) => ({
    id: i + 1,
    title: `Chapter ${i + 1}: The one where something happens`,
    url: `http://10.0.2.2:${PORT}/chapter/${i + 1}`,
  }));
  put("books/perf-novel/source.json", {
    version: 1,
    sourceId: "perf",
    novelUrl: novel.novelUrl,
    title: novel.title,
    author: novel.author,
    language: "en",
    direction: "ltr",
    tags: [],
    meta: [],
    volumes: [{ id: 1, title: "All", chapters, chaptersLoaded: true }],
    fetchedAt: now,
  });
  put("downloadQueue.json", {
    version: 1,
    jobs: chapters.slice(0, QUEUED).map((c) => ({
      id: `dl-${c.id}-perf`,
      kind: "chapter",
      libraryEntryId: novel.id,
      chapterId: c.id,
      novelTitle: novel.title,
      chapterTitle: c.title,
      status: "interrupted",
      progress: 0,
      enqueuedAt: now,
      updatedAt: now,
    })),
  });
  const ext = "extensions/installed/perf";
  put(`${ext}/index.js`, EXTENSION);
  put(`${ext}/manifest.json`, {
    id: "perf",
    name: "Perf",
    version: "1.0.0",
    apiVersion: 1,
    language: "en",
    baseUrl: `http://10.0.2.2:${PORT}`,
  });
  put(`${ext}/origin.json`, {
    repoUrl: "",
    sha256: "",
    installedAt: new Date().toISOString(),
  });

  sh(`am force-stop ${PKG}`);
  sh(`rm -rf ${DATA}/riwaq`);
  adb("push", join(dir, "riwaq"), `${DATA}/riwaq`);
  adb(
    "push",
    join(REPO, "docs/assets/app-icon.webp"),
    "/data/local/tmp/perf-cover.webp",
  );
  sh(
    `for d in ${DATA}/riwaq/books/perf-[0-9]*; do cp /data/local/tmp/perf-cover.webp $d/cover.webp; done`,
  );
  own();
}

function own() {
  const uid = sh(`stat -c %u ${DATA}`);
  sh(`chown -R ${uid}:${uid} ${DATA}/riwaq ${DATA}/app_webview`);
  sh(`restorecon -RF ${DATA}/riwaq ${DATA}/app_webview`);
}

const there = (path) => sh(`[ -e ${path} ] && echo yes || true`) === "yes";

/** Renames, so nothing of the reader's is copied or can be half-copied. */
function putAside() {
  if (there(`${DATA}/riwaq.aside`)) {
    throw new Error(
      `${DATA}/riwaq.aside is left from a run that did not finish. ` +
        "Move it back to riwaq (and app_webview.aside to app_webview) first.",
    );
  }
  sh(`am force-stop ${PKG}`);
  sh(`mv ${DATA}/riwaq ${DATA}/riwaq.aside`);
  sh(`cp -a ${DATA}/app_webview ${DATA}/app_webview.aside`);
}

function bringBack() {
  sh(`am force-stop ${PKG}`);
  if (!there(`${DATA}/riwaq.aside`)) return;
  sh(`rm -rf ${DATA}/riwaq ${DATA}/app_webview`);
  sh(`mv ${DATA}/riwaq.aside ${DATA}/riwaq`);
  sh(`mv ${DATA}/app_webview.aside ${DATA}/app_webview`);
  own();
}

// ── the app, over devtools ─────────────────────────────────────────────────

async function connect() {
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      const pid = sh(`pidof ${PKG}`);
      adb(
        "forward",
        `tcp:${DEVTOOLS_PORT}`,
        `localabstract:webview_devtools_remote_${pid}`,
      );
      const pages = await (
        await fetch(`http://127.0.0.1:${DEVTOOLS_PORT}/json`)
      ).json();
      const page = pages.find(
        (p) => p.type === "page" && p.url.includes("tauri.localhost"),
      );
      if (!page) continue;
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, no) => {
        ws.onopen = ok;
        ws.onerror = no;
      });
      let id = 0;
      const waiting = new Map();
      ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        const w = waiting.get(msg.id);
        if (!w) return;
        waiting.delete(msg.id);
        if (msg.error) w.no(new Error(msg.error.message));
        else w.ok(msg.result);
      };
      const send = (method, params = {}) =>
        new Promise((ok, no) => {
          id++;
          waiting.set(id, { ok, no });
          ws.send(JSON.stringify({ id, method, params }));
        });
      const run = async (expression) => {
        const r = await send("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        if (r.exceptionDetails) {
          throw new Error(
            r.exceptionDetails.exception?.description ??
              r.exceptionDetails.text,
          );
        }
        return r.result.value;
      };
      return { send, run, close: () => ws.close() };
    } catch {
      // Not up yet.
    }
  }
  throw new Error("The app's devtools never answered. Built with devtools?");
}

async function launch() {
  sh(`am force-stop ${PKG}`);
  sh(`am start -n ${PKG}/.MainActivity`);
  const app = await connect();
  for (let i = 0; i < 60; i++) {
    if (await app.run(`!!document.querySelector("[data-home-bar]")`)) break;
    await sleep(500);
  }
  await sleep(2500);
  await app.run(IN_PAGE);
  console.log(
    `emulator speed: ${await app.run(SPEED)} ms (compare like with like)`,
  );
  await app.send("Performance.enable");
  await app.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  return app;
}

/** Runs in the page: what the reader sees after a tap, and freezes. */
const IN_PAGE = `(() => {
  const p = (window.__perf = { freezes: [] });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) p.freezes.push([e.startTime, e.duration]);
  }).observe({ type: "longtask" });
  let tapped = 0;
  addEventListener("pointerup", (e) => { tapped = e.timeStamp; }, true);
  p.half = (i) => document.querySelectorAll('[data-home-bar="switch"] > div > button')[i];
  // Everything that shows which half is chosen, as it is on screen now.
  const look = () => [0, 1].map((i) => {
    const b = p.half(i);
    return [b, ...b.querySelectorAll("[data-ink]")]
      .map((el) => { const c = getComputedStyle(el); return c.color + c.opacity; })
      .join();
  }).join("|");
  // Two still frames in a row at the usual pace, and nothing moving.
  p.quiet = () => new Promise((done) => {
    let last = performance.now(), still = 0;
    const until = last + 3000;
    const tick = () => {
      const now = performance.now();
      const moving = document.querySelector("[data-home-bar]")
        .getAnimations({ subtree: true }).some((a) => a.playState === "running");
      still = !moving && now - last < 50 ? still + 1 : 0;
      last = now;
      if (still >= 5 || now > until) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  p.watch = () => new Promise((done) => {
    tapped = 0;
    const from = look();
    let last = from;
    let started = 0, settled = 0;
    const compositor = new Map();
    const frames = [];
    const begun = performance.now();
    const tick = () => {
      const now = performance.now();
      frames.push(now);
      const s = look();
      if (s !== last) {
        if (tapped) { started ||= now; settled = now; }
        last = s;
      }
      // Opacity and transform run off the main thread, so they are finished
      // on time whatever the page is doing. Everything else needs its frame.
      for (const a of document.querySelector("[data-home-bar]").getAnimations({ subtree: true })) {
        const prop = a.transitionProperty;
        if (prop === "opacity" && a.startTime !== null && a.startTime >= tapped)
          compositor.set(a, [a.startTime, a.startTime + a.effect.getTiming().duration]);
      }
      if (now - (tapped || begun) < 1500) return void requestAnimationFrame(tick);
      if (compositor.size) {
        started = Math.min(...[...compositor.values()].map((t) => t[0]));
        settled = Math.max(...[...compositor.values()].map((t) => t[1]));
      }
      const mine = frames.filter((t) => t >= tapped);
      let gap = 0;
      for (let i = 1; i < mine.length; i++) gap = Math.max(gap, mine[i] - mine[i - 1]);
      done({ start: started - tapped, settle: settled - tapped, freeze: gap, ok: tapped > 0 && started > 0 });
    };
    requestAnimationFrame(tick);
  });
})()`;

/** A real tap, through Android. Devtools' own touches add ~290 ms before the
 *  click that a finger does not get. */
async function tapHalf(app, i) {
  const [x, y] = await app.run(`(() => {
    const r = __perf.half(${i}).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2]
      .map((v) => Math.round(v * devicePixelRatio));
  })()`);
  await new Promise((ok, no) =>
    execFile("adb", ["shell", `input tap ${x} ${y}`], (e) =>
      e ? no(e) : ok(),
    ),
  );
}

const sorted = (xs) => [...xs].sort((a, b) => a - b);
const median = (xs) => Math.round(sorted(xs)[Math.floor(xs.length / 2)]);
const worst = (xs) => Math.round(Math.max(...xs));

/** Library ⇄ Store, over and over. */
async function tabs(app, rounds = 14) {
  const runs = [];
  const before = await pageWork(app);
  for (let i = 0; i < rounds; i++) {
    await app.run("__perf.quiet()");
    const watching = app.run("__perf.watch()");
    await sleep(120);
    await tapHalf(app, i % 2 === 0 ? 1 : 0);
    const r = await watching;
    // The first visit to each tab also loads its code.
    if (r.ok && i >= 2) runs.push(r);
  }
  const work = await pageWork(app);
  const each = (k) => Math.round(((work[k] - before[k]) * 1000) / rounds);
  const of = (k) => runs.map((r) => r[k]);
  return {
    taps: runs.length,
    "colour starts, ms (median)": median(of("start")),
    "colour done, ms (median)": median(of("settle")),
    "colour done, ms (worst)": worst(of("settle")),
    "longest gap between frames, ms (median)": median(of("freeze")),
    "longest gap between frames, ms (worst)": worst(of("freeze")),
    "scripts, ms per switch": each("ScriptDuration"),
    "styles, ms per switch": each("RecalcStyleDuration"),
    "layout, ms per switch": each("LayoutDuration"),
  };
}

/** From the launcher's tap to the library on screen, app not running. */
async function start(app) {
  const times = [];
  for (let i = 0; i < 5; i++) {
    app.close();
    sh(`am force-stop ${PKG}`);
    await sleep(1500);
    const from = Number(sh("date +%s%3N"));
    sh(`am start -n ${PKG}/.MainActivity`);
    app = await connect();
    // Read from the page's own record, so when devtools got in is no matter.
    let painted = 0;
    while (!painted) {
      try {
        painted = await app.run(`new Promise((done) => {
      const look = () => {
        const [fcp] = performance.getEntriesByName("first-contentful-paint");
        if (fcp && document.querySelector("[data-home-bar]"))
          done(performance.timeOrigin + fcp.startTime);
        else setTimeout(look, 50);
      };
      look();
    })`);
      } catch {
        // Attached before the page itself had loaded.
        app = await connect();
      }
    }
    times.push(painted - from);
  }
  app.close();
  return {
    "tap to first picture, ms (median)": median(times),
    "tap to first picture, ms (worst)": worst(times),
  };
}

/** Flings through the library: 120 covers. */
async function scroll(app) {
  await app.run(`(() => {
    const at = (__perf.frames = []);
    const tick = (t) => { at.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  })()`);
  const gaps = [];
  for (let i = 0; i < 8; i++) {
    const [a, b] = i % 4 < 2 ? [1700, 500] : [500, 1700];
    await app.run("__perf.frames.length = 0");
    sh(`input swipe 540 ${a} 540 ${b} 120`);
    await sleep(900);
    const at = await app.run("__perf.frames");
    for (let k = 1; k < at.length; k++) gaps.push(at[k] - at[k - 1]);
  }
  const late = gaps.filter((g) => g > 34).length;
  return {
    frames: gaps.length,
    "frames late by one or more, %": Math.round((late / gaps.length) * 100),
    "longest gap between frames, ms": worst(gaps),
  };
}

async function startDownloads(app) {
  // The Store loads the extensions.
  await tapHalf(app, 1);
  await sleep(1500);
  await app.run(
    `document.querySelector('[data-home-bar="switch"] > button').click()`,
  );
  await sleep(1500);
  const found = await app.run(`(() => {
    const b = [...document.querySelectorAll("section button")]
      .find((x) => /retry all|إعادة/i.test(x.textContent));
    b?.click();
    return !!b;
  })()`);
  if (!found) throw new Error("No Retry all button on the Downloads page.");
  await sleep(2500);
}

/** Seconds the page has worked, by kind. */
async function pageWork(app) {
  const { metrics } = await app.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}
const taskSeconds = async (app) => (await pageWork(app)).TaskDuration;

/** A fixed piece of work, before the slowdown: an emulator's speed changes
 *  with what the computer is doing, and two runs only compare if this does. */
const SPEED = `(() => {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < 2e8; i++) x = (x + i * 31) | 0;
  return Math.round(performance.now() - t) + (x === 0.5 ? 1 : 0);
})()`;

/** How busy the page is while chapters arrive and nobody touches it. */
async function downloads(app) {
  await startDownloads(app);
  await tapHalf(app, 0);
  await sleep(1500);
  const seconds = 15;
  await app.run("__perf.freezes.length = 0");
  const busy = await taskSeconds(app);
  const from = served.length;
  await sleep(seconds * 1000);
  const chapters = served.length - from;
  const work = (await taskSeconds(app)) - busy;
  const freezes = (await app.run("__perf.freezes")).map((f) => f[1]);
  const out = {
    "chapters per minute": Math.round((chapters / seconds) * 60),
    "page busy, % of the time": Math.round((work / seconds) * 100),
    "page work per chapter, ms": Math.round((work * 1000) / chapters),
    "freezes over 50 ms, per minute": Math.round(
      (freezes.length / seconds) * 60,
    ),
    "longest freeze, ms": freezes.length ? worst(freezes) : 0,
  };
  const during = await tabs(app, 10);
  for (const [k, v] of Object.entries(during)) out[`while switching: ${k}`] = v;
  return out;
}

/** Chapters asked for while the app is not on screen. */
async function background(app) {
  await startDownloads(app);
  await app.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  // Devtools can keep a page awake by itself.
  app.close();
  adb("forward", "--remove", `tcp:${DEVTOOLS_PORT}`);
  const count = async (seconds) => {
    const from = served.length;
    await sleep(seconds * 1000);
    return Math.round(((served.length - from) / seconds) * 60);
  };
  const open = await count(10);
  if (open === 0) throw new Error("No downloads to measure.");
  sh("input keyevent KEYCODE_HOME");
  await sleep(3000);
  const away = [];
  for (let s = 0; s < AWAY_S; s += 15) away.push(await count(15));
  sh("input keyevent KEYCODE_SLEEP");
  await sleep(2000);
  const off = await count(15);
  if (served.length >= QUEUED)
    throw new Error("Ran out of chapters: set QUEUED higher.");
  sh("input keyevent KEYCODE_WAKEUP");
  sh("wm dismiss-keyguard");
  return {
    "app open, chapters per minute": open,
    "at the home screen, chapters per minute, each 15 s": away.join(" "),
    "screen off, chapters per minute": off,
  };
}

// ── run ────────────────────────────────────────────────────────────────────

const [label = "run", ...only] = process.argv.slice(2);
const parts = { start, scroll, tabs, downloads, background };
adb("root");
await sleep(1500);
await new Promise((ok) => site.listen(PORT, ok));
putAside();
const results = {};
try {
  for (const [name, part] of Object.entries(parts)) {
    if (only.length && !only.includes(name)) continue;
    seed();
    const app = await launch();
    results[name] = await part(app);
    app.close();
    console.log(`\n${label}: ${name}`);
    console.table(results[name]);
  }
} finally {
  bringBack();
  site.close();
}
console.log(JSON.stringify({ label, slowdown: CPU_SLOWDOWN, results }));
process.exit(0);
