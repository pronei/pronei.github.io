#!/usr/bin/env node
// The checks of the status board's refresh in the browser (assets/js/status-live.ts).
// How to run them: README.md. Each build is Hugo's, at a fixed clock (--clock), against a fake
// Orpheus; each page is served from its own origin and driven by Playwright with the page's
// clock set to the same time, in UTC and en-US unless a check says otherwise. Exit status 1 when
// a check fails.
"use strict";
const fs = require("fs");
const path = require("path");
const L = require("./lib.cjs");
const pw = require("playwright-core");

// ── options ──
const opt = { browser: "chromium", checks: [1, 2, 3, 4, 5, 6, 7] };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === "--browser") opt.browser = process.argv[++i];
  else if (a === "--checks") opt.checks = process.argv[++i].split(",").map(Number);
  else throw new Error(`unknown argument ${a} (use --browser chromium|firefox|webkit, --checks 1,2,3,4,5,6,7)`);
}

// ── times: the samples are all generated at T0; Hugo and the page both run at clock C ──
const T0 = "2026-12-02T14:15:00Z";
const T1 = L.shift(T0, 5); // a newer document
const C = L.shift(T0, 30); // the build's clock and the page's: the samples are half an hour old
const H13 = L.shift(C, 13 * 60); // 13 h later: more than two six-hour slots
const H30 = L.shift(C, 30 * 60); // 30 h later: a service's "last known" reads its date

const F = (name, at) => (at ? L.dated(L.fixture(name), at) : L.fixture(name));
const SAMPLES = ["all-up", "one-down", "degraded", "stale", "endpoints"];

// stale, with its silent service's last probe three days before the snapshot
function staleDays(at) {
  const d = F("stale", at);
  d.projects.find((p) => p.name === "slug-mcp").services[0].checkedAt = L.shift(T0, -3 * 24 * 60 - 155);
  return d;
}

// a sample (all-up unless named), without caltrip's "live" or slug-mcp, with a project and a
// service the page lacks
function mismatched(at, base = "all-up") {
  const d = F(base, at);
  const caltrip = d.projects.find((p) => p.name === "caltrip");
  caltrip.services = caltrip.services.filter((s) => s.name !== "live");
  d.projects = d.projects.filter((p) => p.name !== "slug-mcp");
  const g = d.projects.find((p) => p.name === "grepthink2");
  g.services.push({ ...g.services[1], name: "worker", status: "down", latencyMs: null });
  d.projects.push({ ...g, name: "not-on-the-page", status: "down" });
  return d;
}

// a guest document whose one service went down, newer than the one the row was built from
function guestDown(at) {
  const d = F("belladonna", at);
  const s = d.project.services[0];
  d.project.status = "down";
  s.status = "down";
  s.latencyMs = null;
  s.history = [...s.history.slice(0, -2), "down", "down"];
  return d;
}

// the guest sample (one service, "site") with its project and service changed by `change`
function guestWith(change) {
  const d = F("belladonna");
  change(d.project, d.project.services[0]);
  return d;
}

// a guest document whose service is stale, last probed at 11:40 UTC (3 h 5 min before C)
const guestStale = () => guestWith((p, s) => Object.assign(s, { stale: true, checkedAt: "2026-12-02T11:40:00Z" }));

// ── report ──
let failures = 0;
function report(name, problem) {
  if (problem) {
    failures++;
    console.log(`FAIL ${name}\n${problem}`);
  } else console.log(`ok   ${name}`);
}

// ── the page: an init script that keeps count of the script's attempts and lets the check
// hide and show the tab. noTimeout: a browser without AbortSignal.timeout (Safari before 16).
// throwOnce: the first main document the script reads throws when it asks for its generatedAt,
// so that the script throws after its answer, before it changes anything. intl: "throws", every
// new Intl.DateTimeFormat throws; "nameless", its parts have no zone name. Either keeps the
// native prototype, which Playwright's clock wraps ──
function pageHook({ skin, noTimeout, throwOnce, intl }) {
  if (skin) sessionStorage.setItem("chaos3", JSON.stringify({ skin }));
  if (intl) {
    const Native = Intl.DateTimeFormat;
    const Planted = function (...args) {
      if (intl === "throws") throw new Error("planted: no Intl.DateTimeFormat");
      const f = new Native(...args);
      const parts = f.formatToParts.bind(f);
      f.formatToParts = (d) => parts(d).filter((p) => p.type !== "timeZoneName");
      return f;
    };
    Planted.prototype = Native.prototype;
    Planted.supportedLocalesOf = Native.supportedLocalesOf;
    Intl.DateTimeFormat = Planted;
  }
  window.__before = null;
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.querySelector(".board");
    window.__before = b ? b.outerHTML : null;
  });
  let hidden = false;
  Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => hidden });
  window.__setHidden = (h) => {
    hidden = h;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  // an attempt is settled once its answer has been read in full (the script reads the same
  // body), and 50 ms more for the script to draw
  window.__live = { started: 0, settled: 0, times: [], timeouts: [] };
  // Playwright's clock puts AbortSignal.timeout on the page's clock, like the script's other
  // timers; once it is in place (by DOMContentLoaded, before the script asks), keep the times the
  // script asks for, or take it away
  document.addEventListener("DOMContentLoaded", () => {
    const timeout = AbortSignal.timeout;
    if (noTimeout) delete AbortSignal.timeout;
    else if (typeof timeout === "function") {
      AbortSignal.timeout = (ms) => {
        window.__live.timeouts.push(ms);
        return timeout.call(AbortSignal, ms);
      };
    }
  });
  if (throwOnce) {
    const json = Response.prototype.json;
    let armed = true;
    Response.prototype.json = async function () {
      const d = await json.call(this);
      if (armed && d && Array.isArray(d.projects)) {
        armed = false;
        Object.defineProperty(d, "generatedAt", { get() { throw new Error("planted: a document the script cannot read"); } });
      }
      return d;
    };
  }
  const f = window.fetch;
  window.fetch = function (input, init) {
    const p = f.call(this, input, init);
    if (/\/v1\/public\/status/.test(String((input && input.url) || input))) {
      window.__live.started++;
      window.__live.times.push(Date.now());
      p.then((r) => r.clone().text()).catch(() => {}).finally(() => setTimeout(() => window.__live.settled++, 50));
    }
    return p;
  };
}

(async () => {
  const orf = await L.fakeOrpheus();
  const tmp = L.scratchDir();
  const browser = await pw[opt.browser].launch();
  console.log(`status-live checks: ${opt.browser} ${browser.version()}, hugo ${L.HUGO}, scratch ${tmp}`);

  // ── builds, each once ──
  const builds = new Map();
  function site(key, main, { clock = C, guest = F("belladonna"), base = orf.base, deployed = null } = {}) {
    if (!builds.has(key)) {
      builds.set(key, (async () => {
        await (builds.last || Promise.resolve()).catch(() => {});
        orf.answers.main = main ? { body: main } : null;
        orf.answers.guest = guest ? { body: guest } : null;
        orf.answers.deployed = deployed ? { body: deployed } : null;
        return L.build(tmp, { clock, base, deployed: `${orf.base}/status.json` });
      })());
      builds.last = builds.get(key);
    }
    return builds.get(key);
  }

  // rewrite(path, html): a change to the page's HTML, or to a guest fragment's, before the browser
  // reads it
  async function open(dir, { clock = C, script = true, skin = null, js = true, still = false, noTimeout = false, throwOnce = false, cookie = false, zone = "UTC", locale = "en-US", intl = null, rewrite = null } = {}) {
    const srv = await L.serveDir(dir);
    const ctx = await browser.newContext({ javaScriptEnabled: js, viewport: { width: 1280, height: 900 }, reducedMotion: still ? "reduce" : "no-preference",
      timezoneId: zone, locale });
    if (!script) await ctx.route(/\/js\/status-live\.[0-9a-f]+\.js$/, (r) => r.abort());
    if (rewrite) {
      await ctx.route((u) => u.pathname === "/" || u.pathname.startsWith("/status/"), async (r) => {
        const res = await r.fetch();
        await r.fulfill({ response: res, body: rewrite(new URL(r.request().url()).pathname, await res.text()) });
      });
    }
    // a cookie for Orpheus's host, which a request with credentials would carry
    if (cookie) await ctx.addCookies([{ name: "visitor", value: "1", url: orf.base }]);
    if (js) await ctx.addInitScript(pageHook, { skin, noTimeout, throwOnce, intl });
    const page = await ctx.newPage();
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    if (js) await page.clock.install({ time: new Date(clock) });
    await page.goto(srv.url, { waitUntil: "load" });
    return {
      page,
      requests,
      settled: (n) => page.waitForFunction((k) => window.__live.settled >= k, n, { timeout: 10_000 }),
      board: (skip = "", sel = ".board") => page.evaluate(L.serializeInPage, { sel, skip }),
      close: async () => { await ctx.close(); await srv.close(); },
    };
  }

  // Hugo's board for a build: the page with the script blocked (nothing else changes the board)
  async function hugoBoard(dir, clock = C, skip = "") {
    const p = await open(dir, { clock, script: false });
    const b = await p.board(skip);
    await p.close();
    return b;
  }

  // the board after the script's first attempt, the main route answering `answer`: whole, and
  // without the parts it does not own
  async function afterFirst(dir, answer, clock = C) {
    orf.answers.main = answer;
    const p = await open(dir, { clock });
    await p.settled(1);
    const b = { whole: await p.board(), owned: await p.board(L.NOT_OWNED),
      changed: await p.page.evaluate(() => window.__before !== document.querySelector(".board").outerHTML) };
    await p.close();
    return b;
  }

  // check 1's two comparisons: (a) with Hugo's build of the document, in every part the script
  // owns; (b) with Hugo's build of the page's document with the script's fields taken from the
  // new one (L.merged), the whole board: the parts it does not own are as built
  async function equivalence(name, pageDoc, pageDir, doc, { plain = true } = {}) {
    const got = await afterFirst(pageDir, { body: doc });
    if (!got.changed) report(`${name}: the script changed the board`, "  the board is as built");
    if (plain) report(`${name}: = Hugo's build of it, in the parts the script owns`, L.difference(await hugoBoard(await site(`hugo:${name}`, doc), C, L.NOT_OWNED), got.owned));
    report(`${name}: = Hugo's build of the page's document with its fields, whole board`, L.difference(await hugoBoard(await site(`merged:${name}`, L.merged(pageDoc, doc))), got.whole));
  }

  try {
    // ── 1. equivalence: a page built from one snapshot, after the script applies X, has the board
    // Hugo builds from X ──
    if (opt.checks.includes(1)) {
      console.log("\n1. equivalence: the script's board = Hugo's board for the same document and clock");
      for (const x of [...SAMPLES, "stale-days"]) {
        const from = x === "all-up" ? "one-down" : "all-up";
        const doc = x === "stale-days" ? staleDays(T1) : F(x, T1);
        await equivalence(`${from} page, ${x} applied`, F(from, T0), await site(`page:${from}`, F(from, T0)), doc);
      }
      // built from the repository's sample (everything unknown), taken out by a fresh document
      await equivalence("sample page (unknown), one-down applied", F("all-up"), await site("page:sample", null), F("one-down", T1));
      // a document that lacks a project and a service the page has, and has ones it lacks: the
      // rows it has are drawn from it, the others stay as built, and the header counts the rows
      await equivalence("one-down page, a document with other projects and services", F("one-down", T0),
        await site("page:one-down", F("one-down", T0)), mismatched(T1), { plain: false });
    }

    // ── 2. byte for byte: nothing applicable leaves the board exactly as built ──
    if (opt.checks.includes(2)) {
      console.log("\n2. byte for byte: the board's HTML after the first attempt = before the script ran");
      const pageDir = await site("page:all-up", F("all-up", T0));
      const one = F("one-down", T1);
      const cases = [
        ["503 with Retry-After", { code: 503 }],
        ["404", null],
        ["an older document", { body: F("one-down", L.shift(T0, -5)) }],
        ["an equal generatedAt", { body: F("one-down", T0) }],
        ["schemaVersion 2", { body: { ...one, schemaVersion: 2 } }],
        ["a body that does not parse", { body: "{ not json" }],
        ["no projects, on a board with rows", { body: { ...one, projects: [] } }],
      ];
      const byteForByte = async (dir, answer) => {
        orf.answers.main = answer;
        const p = await open(dir);
        await p.settled(1);
        const [before, after] = await p.page.evaluate(() => [window.__before, document.querySelector(".board").outerHTML]);
        await p.close();
        return before && before === after ? "" : `  the board changed:\n${L.difference(before, after)}`;
      };
      for (const [name, answer] of cases) report(name, await byteForByte(pageDir, answer));
      // a dead port: the page is built from the deployed copy, with base at a port nothing serves
      {
        const dead = `http://127.0.0.1:${await L.deadPort()}`;
        const deadDir = await site("page:dead", null, { base: dead, deployed: F("all-up", T0), guest: null });
        report("a dead port", await byteForByte(deadDir, null));
      }
      // an attempt that fails other than by its answer: no answer within the script's 20 s, or a
      // throw in the script after its answer is read. The board stays as built, and the next
      // attempt, a minute later, still applies a document (= check 1's board for it)
      {
        const want = await hugoBoard(await site("merged:all-up page, one-down applied", L.merged(F("all-up", T0), one)));
        const recovers = async (first, wait, hook) => {
          orf.answers.main = first;
          const p = await open(pageDir, hook);
          const problems = [];
          try {
            await p.page.waitForFunction(() => window.__live.started >= 1, null, { timeout: 10_000 });
            if (wait) await p.page.clock.fastForward(wait);
            await p.settled(1).catch(() => { throw new Error("the first attempt never ended"); });
            const [before, after] = await p.page.evaluate(() => [window.__before, document.querySelector(".board").outerHTML]);
            if (!before || before !== after) problems.push(`  after the failed attempt, the board changed:\n${L.difference(before, after)}`);
            orf.answers.main = { body: one };
            await p.page.clock.fastForward(60_000);
            await p.settled(2).catch(() => { throw new Error("no attempt a minute later"); });
            problems.push(L.difference(want, await p.board()));
          } catch (e) {
            problems.push(`  ${e.message.split("\n")[0]}`);
          }
          const timeouts = await p.page.evaluate(() => window.__live.timeouts);
          await p.close();
          return { problem: problems.filter(Boolean).join("\n"), timeouts };
        };
        const hang = await recovers({ hang: true }, 20_000, {});
        const asked = hang.timeouts.length && hang.timeouts.every((ms) => ms === 20_000);
        report(`no answer within 20 s (timeout asked: ${[...new Set(hang.timeouts)].map((ms) => `${ms / 1000} s`).join(", ") || "none"}): the board as built; a minute later a newer document applies`,
          hang.problem || (asked ? "" : "  the script asked for no 20 s timeout"));
        report("an attempt that throws after its answer: the board as built; a minute later the document applies",
          (await recovers({ body: one }, 0, { throwOnce: true })).problem);
        // Safari before 16: no AbortSignal.timeout, so no timeout, and nothing else changes
        orf.answers.main = { body: one };
        const p = await open(pageDir, { noTimeout: true });
        await p.settled(1);
        const got = await p.board();
        const gone = await p.page.evaluate(() => typeof AbortSignal.timeout === "undefined" && window.__live.timeouts.length === 0);
        await p.close();
        report("no AbortSignal.timeout (Safari before 16): a newer document applies", gone ? L.difference(want, got) : "  AbortSignal.timeout was still there");
      }
      // an empty board: a document with projects is left for the next build; an empty newer one
      // moves its "as of" line only, as Hugo would draw it
      {
        const emptyDir = await site("page:empty", { ...F("all-up", T0), projects: [] });
        report("empty board, a document with projects", await byteForByte(emptyDir, { body: one }));
        const want = await hugoBoard(await site("hugo:empty", { ...F("all-up", T1), projects: [] }));
        const got = await afterFirst(emptyDir, { body: { ...one, projects: [] } });
        report("empty board, a newer empty document: its \"as of\" line moves (= Hugo's build)", got.changed ? L.difference(want, got.whole) : "  the board is as built");
      }
    }

    // ── 3. the visitor's clock ──
    if (opt.checks.includes(3)) {
      console.log("\n3. clock: \"everything unknown\" by the visitor's clock");
      const pageDir = await site("page:all-up", F("all-up", T0));
      // a newer document still older than two slots by the 13 h clock, then a fresh one
      const stillOld = F("one-down", T1);
      const fresh = F("degraded", L.shift(H13, -5));
      // Hugo builds each at the page's clock then; "shipped 3d ago" and the other relative times
      // are the page's build's, so the parts the script does not own are left out on both sides
      const at = (doc, key, clock) => site(key, doc, { clock }).then((dir) => hugoBoard(dir, clock, L.NOT_OWNED));
      const want = {
        "13 h": await at(F("all-up", T0), "hugo:all-up@13 h", H13),
        "30 h": await at(F("all-up", T0), "hugo:all-up@30 h", H30),
        old: await at(stillOld, "hugo:one-down@13 h", L.shift(H13, 1)),
        fresh: await at(fresh, "hugo:degraded@13 h", L.shift(H13, 2)),
      };
      for (const [label, clock] of [["13 h", H13], ["30 h", H30]]) {
        orf.answers.main = { code: 503 };
        const p = await open(pageDir, { clock });
        await p.settled(1);
        report(`fresh build viewed ${label} later, every fetch failing = Hugo's build at that clock`, L.difference(want[label], await p.board(L.NOT_OWNED)));
        if (label === "13 h") {
          orf.answers.main = { body: stillOld };
          await p.page.clock.fastForward(60_000);
          await p.settled(2);
          report("then a newer document that is still old: drawn, still unknown", L.difference(want.old, await p.board(L.NOT_OWNED)));
          orf.answers.main = { body: fresh };
          await p.page.clock.fastForward(60_000);
          await p.settled(3);
          report("then a fresh document takes it out", L.difference(want.fresh, await p.board(L.NOT_OWNED)));
        }
        await p.close();
      }
      // a document that lacks a project and a service the page has (slug-mcp, caltrip's "live"),
      // then the clock 13 h on with every fetch failing: those rows go unknown with the others, as
      // in Hugo's build at that clock; a fresh document that still lacks them gives them back the
      // look they had before (here, the build's)
      {
        const page = F("all-up", T0);
        const lacks = mismatched(T1);
        const back = mismatched(L.shift(H13, -5), "degraded");
        const wantLacks = {
          unknown: await at(L.merged(page, lacks), "hugo:merged lacks@13 h", L.shift(H13, 1)),
          back: await at(L.merged(page, back), "hugo:merged lacks, fresh@13 h", L.shift(H13, 2)),
        };
        // the marks of slug-mcp's row, its service (mark and sub-row) and caltrip's "live"
        const marks = (p) => p.page.evaluate(() => {
          const name = (el) => el.querySelector(".name")?.firstChild?.textContent;
          const slug = [...document.querySelectorAll(".board .rows > .proj")].find((li) => name(li) === "slug-mcp");
          const live = [...document.querySelectorAll(".board .rows > .proj .svcs > .svc")].find((li) => name(li) === "live");
          return [slug, ...slug.querySelectorAll(".pip, .svc:not(.repo)"), live].map((el) => el.dataset.status);
        });
        const all = (got, k) => (got.every((x) => x === k) ? "" : `  slug-mcp, its service, caltrip's live: ${got.join(", ")} (want ${k})`);
        orf.answers.main = { body: lacks };
        const p = await open(pageDir);
        await p.settled(1);
        orf.answers.main = { code: 503 };
        await p.page.clock.fastForward(13 * 3_600_000);
        await p.settled(2);
        let got = await marks(p);
        report(`a document lacking a project and a service the page has, then 13 h later, every fetch failing: those rows read ${got.join(", ")} = Hugo's build at that clock`,
          [all(got, "unknown"), L.difference(wantLacks.unknown, await p.board(L.NOT_OWNED))].filter(Boolean).join("\n"));
        orf.answers.main = { body: back };
        await p.page.clock.fastForward(60_000);
        await p.settled(3);
        got = await marks(p);
        report(`then a fresh document that still lacks them: they read ${got.join(", ")} again, as built = Hugo's build at that clock`,
          [all(got, "operational"), L.difference(wantLacks.back, await p.board(L.NOT_OWNED))].filter(Boolean).join("\n"));
        await p.close();
      }
    }

    // ── 4. JavaScript off, cadence, guest ──
    if (opt.checks.includes(4)) {
      console.log("\n4. JavaScript off, cadence, guest row");
      const pageDir = await site("page:all-up", F("all-up", T0));
      {
        const off = await open(pageDir, { js: false });
        const noScript = await off.board();
        const parts = await off.page.evaluate(() => {
          const b = document.querySelector(".board");
          return {
            headline: b.querySelector(".state")?.textContent,
            tally: b.querySelector(".tally")?.textContent,
            rows: b.querySelectorAll(".rows > .proj").length,
            services: b.querySelectorAll(".svc:not(.repo)").length,
            marks: [...b.querySelectorAll(".svc .trace .strip")].map((s) => s.children.length).join(","),
            asOf: b.querySelector(".foot-when")?.textContent,
          };
        });
        await off.close();
        const want = await hugoBoard(pageDir);
        const complete = parts.headline === "all systems operational" && parts.rows === 7 && parts.services === 5
          && parts.marks === "28,28,28,28,28" && parts.asOf === "as of 2026-12-02 14:15 UTC" && /all up/.test(parts.tally);
        report(`JavaScript off: the board is complete (${JSON.stringify(parts)})`, complete ? L.difference(want, noScript) : "  something is missing");
      }
      {
        orf.answers.main = { body: F("all-up", T0) };
        const before = orf.count("main");
        const p = await open(pageDir, { cookie: true });
        const n = () => orf.count("main") - before;
        const steps = [];
        const step = async (what, ms, want) => {
          if (ms) await p.page.clock.fastForward(ms);
          await p.page.waitForTimeout(400); // real time, for a request to reach the fake Orpheus
          steps.push(`${what}: ${n()}${n() === want ? "" : ` (want ${want})`}`);
          return n() === want;
        };
        let ok = true;
        await p.settled(1);
        // from here the page's time moves only when the check moves it
        const first = await p.page.evaluate(() => window.__live.times[0]);
        await p.page.clock.pauseAt(new Date((await p.page.evaluate(() => Date.now())) + 1));
        const since = async (ms) => ms - ((await p.page.evaluate(() => Date.now())) - first);
        ok = (await step("first attempt at idle", 0, 1)) && ok;
        ok = (await step("30 s after it", await since(30_000), 1)) && ok;
        ok = (await step("59 s after it", await since(59_000), 1)) && ok;
        ok = (await step("60 s after it ended (+1.5 s)", 1_500, 2)) && ok;
        await p.page.evaluate(() => window.__setHidden(true));
        ok = (await step("hidden, +5 min", 300_000, 2)) && ok;
        await p.page.evaluate(() => window.__setHidden(false));
        ok = (await step("visible again after >= 60 s: at once", 0, 3)) && ok;
        await p.page.evaluate(() => window.__setHidden(true));
        await p.page.clock.fastForward(10_000);
        await p.page.evaluate(() => window.__setHidden(false));
        ok = (await step("hidden 10 s, visible: nothing yet", 0, 3)) && ok;
        ok = (await step("+49 s (59 s since the last)", 49_000, 3)) && ok;
        ok = (await step("+1.5 s (60.5 s since the last)", 1_500, 4)) && ok;
        const times = await p.page.evaluate(() => window.__live.times);
        const gaps = times.slice(1).map((t, i) => t - times[i]);
        ok = ok && gaps.every((g) => g >= 60_000);
        steps.push(`seconds between attempts: ${gaps.map((g) => (g / 1000).toFixed(1)).join(", ")}`);
        // the request: nothing but the browser's own headers; no Referer and no Cookie, though the
        // jar has a cookie for Orpheus's host that a request with credentials carries (the control)
        const sent = orf.log.filter((r) => r.route === "main").slice(-1)[0].headers;
        const extra = Object.keys(sent).filter((h) => !/^(host|connection|accept|accept-encoding|accept-language|user-agent|origin|if-none-match|sec-|cache-control|pragma|priority)/i.test(h));
        ok = ok && !sent.cookie && !sent.referer && extra.length === 0;
        steps.push(`request headers: ${Object.keys(sent).sort().join(" ")}`);
        await p.page.evaluate((u) => fetch(u, { credentials: "include" }).catch(() => {}), `${orf.base}/status.json`);
        await p.page.waitForTimeout(300);
        const control = orf.log.filter((r) => r.route === "deployed").slice(-1)[0];
        steps.push(`no Referer: ${!sent.referer}; no Cookie: ${!sent.cookie} (control, a request with credentials: ${control && control.headers.cookie ? "Cookie sent" : "no Cookie"})`);
        const timeouts = await p.page.evaluate(() => window.__live.timeouts);
        ok = ok && timeouts.length === times.length && timeouts.every((ms) => ms === 20_000);
        steps.push(`timeout asked for: ${timeouts.map((ms) => `${ms / 1000} s`).join(", ")}`);
        await p.close();
        report(`cadence and request\n       ${steps.join("\n       ")}`, ok ? "" : "  see above");
      }
      {
        const guestBefore = () => orf.count("guest");
        const twoTicks = async (skin) => {
          orf.answers.main = { body: F("all-up", T0) };
          orf.answers.guest = { body: guestDown(T1) };
          const g0 = guestBefore();
          const p = await open(pageDir, { skin });
          await p.settled(1);
          await p.page.clock.fastForward(60_000);
          await p.settled(2);
          await p.close();
          return guestBefore() - g0;
        };
        report("no skin: no guest request over two attempts", (await twoTicks(null)) ? "  the guest document was fetched" : "");
        report("grepthink skin: no guest request", (await twoTicks("grepthink")) ? "  the guest document was fetched" : "");
        // Belladonna: the row chaos.ts adds is brought up to a newer guest document. First the
        // guest route answers the document the row was built from (nothing to do), then a newer one.
        const newer = guestDown(T1);
        const wantDir = await site("hugo:guest-down", F("all-up", T1), { guest: newer });
        const frag = fs.readdirSync(path.join(wantDir, "status")).find((f) => f.endsWith(".html"));
        orf.answers.main = { body: F("all-up", T0) };
        orf.answers.guest = { body: F("belladonna") };
        const p = await open(pageDir, { skin: "belladonna" });
        await p.page.waitForSelector(".board .rows > .guest", { state: "attached", timeout: 10_000 });
        await p.settled(1);
        const idle = async () => {
          const n = await p.page.evaluate(() => window.__live.started);
          await p.page.clock.fastForward(60_000);
          await p.page.waitForFunction((k) => window.__live.started > k && window.__live.settled >= window.__live.started, n);
          await p.page.waitForTimeout(100);
        };
        await idle(); // the row is in the page by now: its document is fetched, and is not newer
        const asBuilt = await p.board("", ".board .rows > .guest");
        const g1 = guestBefore();
        orf.answers.guest = { body: newer };
        await idle();
        const got = await p.board("", ".board .rows > .guest");
        const want = await p.page.evaluate(L.serializeInPage, { html: fs.readFileSync(path.join(wantDir, "status", frag), "utf8") });
        report(`belladonna skin: a newer guest document updates the guest row (= Hugo's fragment for it; ${guestBefore() - g1} guest request)`,
          asBuilt === got ? "  the row did not change" : L.difference(want, got));
        // the skin taken off (✕): no guest request after
        await p.page.click("#chaos-off");
        const g0 = guestBefore();
        await p.page.clock.fastForward(60_000);
        await p.page.waitForTimeout(400);
        const left = await p.page.evaluate(() => document.querySelector(".board .rows > .guest") === null);
        report("skin off: no guest request after", guestBefore() - g0 || !left ? `  ${guestBefore() - g0} guest request(s), row gone: ${left}` : "");
        await p.close();
      }
    }

    // ── 5. skins: the same look with and without the script, and no font fetched by it ──
    if (opt.checks.includes(5)) {
      console.log("\n5. skins: a board the script drew looks like Hugo's (pixels), and it fetches no font");
      // Screenshots are taken with reduced motion, which the site honours by stopping every
      // animation and transition (preferences.css): in motion, two screenshots of the same page
      // differ by a few hundred pixels of text.
      const pageDir = await site("page:all-up", F("all-up", T0));
      // the reference: Hugo's build of the page's document with the script's fields from the new
      // one, the board check 1 found equal to the script's, element for element
      const doc = F("degraded", T1);
      const hugoDir = await site("merged:all-up page, degraded applied", L.merged(F("all-up", T0), doc));
      const shot = async (dir, skin, script) => {
        orf.answers.main = { body: doc };
        orf.answers.guest = { body: F("belladonna") };
        const p = await open(dir, { skin, script, still: true });
        if (script) await p.settled(1);
        if (skin) await p.page.waitForFunction((s) => document.documentElement.classList.contains(`skin-${s}`), skin);
        if (skin === "belladonna") await p.page.waitForSelector(".board .rows > .guest", { state: "attached" });
        await p.page.clock.fastForward(2_000); // the skin's 1.5 s wait for its fonts
        await p.page.evaluate(async () => {
          await document.fonts.ready;
          document.querySelectorAll(".board details").forEach((d) => { d.open = true; });
        });
        await p.page.waitForTimeout(300);
        const png = await p.page.locator(".board").screenshot({ animations: "disabled" });
        const requests = p.requests.slice();
        await p.close();
        return { png, requests };
      };
      for (const skin of [null, "belladonna", "grepthink", "caltrip", "manteion"]) {
        const a = await shot(hugoDir, skin, false);
        const b = await shot(pageDir, skin, true);
        const name = skin || "default";
        fs.writeFileSync(path.join(tmp, `skin-${name}-hugo.png`), a.png);
        fs.writeFileSync(path.join(tmp, `skin-${name}-script.png`), b.png);
        report(`${skin || "default look"}: pixels equal (${b.png.length} bytes)`, a.png.equals(b.png) ? "" : `  the screenshots differ: ${path.join(tmp, `skin-${name}-*.png`)}`);
      }
      // fonts: the requests a page makes with the script, less those it makes without it
      const withScript = (await shot(pageDir, null, true)).requests;
      const without = new Set((await shot(pageDir, null, false)).requests.map((u) => u.replace(/^http:\/\/127\.0\.0\.1:\d+/, "")));
      const added = withScript.map((u) => u.replace(/^http:\/\/127\.0\.0\.1:\d+/, "")).filter((u) => !without.has(u));
      const unexpected = added.filter((u) => !/^\/js\/status-live\.[0-9a-f]+\.js$/.test(u) && !/^\/v1\/public\/status$/.test(u));
      report(`requests the script adds: ${[...new Set(added)].join(", ")}`, unexpected.length ? `  unexpected: ${unexpected.join(", ")}` : "");
    }

    // ── 6. the visitor's zone: Hugo prints every time in UTC; the script prints each in the
    // visitor's zone, named, and each <time> keeps the datetime Hugo gave it ──
    if (opt.checks.includes(6)) {
      console.log("\n6. the visitor's zone: the board's times in the visitor's zone, named as the foot names it");
      // the foot's line, its time, the notice's time, and every <time>'s datetime and text
      const stamps = (p) => p.page.evaluate(() => {
        const b = document.querySelector(".board");
        return {
          foot: b.querySelector(":scope > .board-foot > .foot-when")?.textContent ?? null,
          footTime: b.querySelector(":scope > .board-foot > .foot-when > time")?.textContent ?? null,
          note: b.querySelector(":scope > .board-note > time")?.textContent ?? null,
          lastKnown: b.querySelectorAll(".missed > time").length,
          times: [...b.querySelectorAll("time")].map((t) => ({ at: t.getAttribute("datetime"), layout: t.dataset.layout, text: t.textContent })),
        };
      });
      const hugoStamps = async (dir, clock = C) => {
        const p = await open(dir, { clock, script: false });
        const s = await stamps(p);
        await p.close();
        return s;
      };
      // every <time> keeps the datetime Hugo built it with, in order
      const kept = (want, got) => {
        const a = want.times.map((t) => t.at).join(" "), b = got.times.map((t) => t.at).join(" ");
        return a === b ? "" : `  datetimes: ${b || "none"}\n  want       ${a || "none"}`;
      };
      // the zone a time is named in: its last word (lkDate joins it with a NO-BREAK SPACE)
      const zoneOf = (text) => text.split(/[ \u00a0]/).pop();
      // the notice and every "last known" time name the foot's zone, and the notice's time is the foot's
      const oneZone = (got, zone) => [
        got.note === null ? "  no time in the notice" : got.note === got.footTime ? "" : `  the notice's time "${got.note}" is not the foot's "${got.footTime}"`,
        got.lastKnown >= 2 ? "" : `  ${got.lastKnown} "last known" times`,
        ...got.times.filter((t) => zoneOf(t.text) !== zone).map((t) => `  "${t.text}" (${t.at}) is not named ${zone}`),
      ].filter(Boolean).join("\n");
      // the times with these datetimes and layouts read exactly so
      const exactly = (got, want) => want.map(([at, layout, text]) => {
        const t = got.times.find((x) => x.at === at && x.layout === layout);
        return !t ? `  no ${layout} time at ${at}` : t.text === text ? "" : `  the ${layout} time at ${at} reads ${JSON.stringify(t.text)} (want ${JSON.stringify(text)})`;
      }).filter(Boolean).join("\n");
      const problems = (...ps) => ps.filter(Boolean).join("\n");

      const pageDir = await site("page:all-up", F("all-up", T0));
      const newer = F("one-down", T1);
      const hugo = await hugoStamps(pageDir);
      const hugoNewer = await hugoStamps(await site("merged:all-up page, one-down applied", L.merged(F("all-up", T0), newer)));
      // a board built in the unknown state: the snapshot 13 h old at build time, a stale repository
      // and a service silent for days (a dated "last known")
      const builtOld = await site("page:stale-days@13 h", staleDays(T0), { clock: H13 });
      const hugoBuiltOld = await hugoStamps(builtOld, H13);
      // a fresh board that the visitor's clock puts in the unknown state: the script draws the notice
      // and every "last known" time (= Hugo's build at that clock, check 3)
      const hugoAt13 = await hugoStamps(await site("hugo:all-up@13 h", F("all-up", T0), { clock: H13 }), H13);

      // per zone: its name, the foot before and after the newer document, and the "last known"
      // times of a service probed at 14:15 UTC (lkTime) and of slug-mcp's, three days before at
      // 11:40 UTC (lkDate, its joiners and NO-BREAK SPACEs as status-words.html writes them)
      for (const [zone, name, at, later, lkTime, lkDate] of [
        ["America/Los_Angeles", "PST", "2026-12-02 06:15 PST", "2026-12-02 06:20 PST",
          "06:15 PST", "2026\u2060-\u206011\u2060-\u206029\u00a003:40\u00a0PST"],
        ["Asia/Kolkata", "GMT+5:30", "2026-12-02 19:45 GMT+5:30", "2026-12-02 19:50 GMT+5:30",
          "19:45 GMT+5:30", "2026\u2060-\u206011\u2060-\u206029\u00a017:10\u00a0GMT+5:30"],
      ]) {
        orf.answers.main = { code: 503 };
        const p = await open(pageDir, { zone });
        await p.settled(1);
        let got = await stamps(p);
        report(`${zone}, every fetch failing: "${got.foot}"`, problems(got.foot === `as of ${at}` ? "" : `  want "as of ${at}"`, kept(hugo, got)));
        orf.answers.main = { body: newer };
        await p.page.clock.fastForward(60_000);
        await p.settled(2);
        got = await stamps(p);
        report(`then a newer document: "${got.foot}"`, problems(got.foot === `as of ${later}` ? "" : `  want "as of ${later}"`, kept(hugoNewer, got)));
        await p.close();

        orf.answers.main = { code: 503 };
        const q = await open(builtOld, { zone, clock: H13 });
        await q.settled(1);
        got = await stamps(q);
        report(`built in the unknown state: the notice and ${got.lastKnown} "last known" times name ${name}; "${lkTime}" and "${lkDate}" exactly`,
          problems(oneZone(got, name), exactly(got, [["2026-12-02T14:15:00Z", "lkTime", lkTime], ["2026-11-29T11:40:00Z", "lkDate", lkDate]]), kept(hugoBuiltOld, got)));
        await q.close();

        const r = await open(pageDir, { zone, clock: H13 });
        await r.settled(1);
        got = await stamps(r);
        report(`put in the unknown state by the visitor's clock: the notice and ${got.lastKnown} "last known" times name ${name}; "${lkTime}" exactly`,
          problems(oneZone(got, name), exactly(got, [["2026-12-02T14:15:00Z", "lkTime", lkTime]]), kept(hugoAt13, got)));
        await r.close();
      }

      // a time is one more run of words, not a box of its own: at 375px the notice's words after its
      // time wrap back to the left edge of the words before it, and a "last known" time follows
      // its words on their line, or starts a line at their left edge
      {
        orf.answers.main = { code: 503 };
        // still: the projects open at once; and they are opened, then measured a moment later, as
        // WebKit lays an opened panel out after the step that opens it
        const p = await open(builtOld, { zone: "America/Los_Angeles", clock: H13, still: true });
        await p.settled(1);
        await p.page.setViewportSize({ width: 375, height: 900 });
        await p.page.evaluate(() => document.querySelectorAll(".board details").forEach((d) => { d.open = true; }));
        await p.page.waitForTimeout(300);
        const got = await p.page.evaluate(() => {
          const rects = (node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()]; };
          const note = document.querySelector(".board > .board-note > time");
          const missed = document.querySelector(".board .svc .missed > time");
          const words = rects(missed.previousSibling), at = rects(missed.firstChild)[0], last = words[words.length - 1];
          return {
            before: Math.min(...rects(note.previousSibling).map((x) => x.left)),
            after: Math.min(...rects(note.nextSibling).map((x) => x.left)),
            follows: Math.abs(at.top - last.top) <= 1 && Math.abs(at.left - last.right) <= 1,
            starts: at.top >= last.bottom - 1 && Math.abs(at.left - Math.min(...words.map((x) => x.left))) <= 0.5,
          };
        });
        await p.close();
        report(`at 375px the notice's words share a left edge either side of its time (${got.before.toFixed(1)}, ${got.after.toFixed(1)}), and a "last known" time ${got.follows ? "follows its words" : got.starts ? "starts a line at their edge" : "stands apart"}`,
          problems(Math.abs(got.before - got.after) <= 0.5 ? "" : "  the notice's words after the time stand in a column of their own",
            got.follows || got.starts ? "" : '  the "last known" time stands in a column of its own'));
      }

      // the zone's name is in English whatever the visitor's language: the board's words are English
      for (const [locale, zone, want] of [["ar-EG", "Asia/Kolkata", "as of 2026-12-02 19:45 GMT+5:30"], ["de-DE", "Europe/Berlin", "as of 2026-12-02 15:15 GMT+1"]]) {
        orf.answers.main = { code: 503 };
        const p = await open(pageDir, { zone, locale });
        await p.settled(1);
        const got = await stamps(p);
        report(`${zone} in ${locale}: "${got.foot}"`, problems(got.foot === want ? "" : `  want "${want}"`, kept(hugo, got)));
        await p.close();
      }

      // a <time> the script cannot read (a layout it does not know, a datetime that is not a time)
      // keeps Hugo's words; the times after it are still the visitor's, and the refresh still runs
      {
        const unreadable = (path, html) => html
          .replace(/(class=board-note>[^<]*<time datetime=)[^ >]+/, "$1not-a-time")
          .replace(/(class=missed>[^<]*<time datetime=[^ >]+ data-layout=)lkTime/, "$1lkSoon");
        orf.answers.main = { code: 503 };
        const p = await open(builtOld, { zone: "Asia/Kolkata", clock: H13, rewrite: unreadable });
        const started = await p.settled(1).then(() => true, () => false);
        const got = await stamps(p);
        await p.close();
        const bad = got.times.map((t, i) => [t, hugoBuiltOld.times[i]]).filter(([t]) => t.at === "not-a-time" || t.layout === "lkSoon");
        report(`unreadable times keep Hugo's words (${bad.map(([t]) => `"${t.text}"`).join(", ")}); the foot reads "${got.foot}"`, problems(
          bad.length === 2 ? "" : `  ${bad.length} unreadable times in the page (the rewrite did not take)`,
          ...bad.map(([t, h]) => (t.text === h.text ? "" : `  "${t.text}" (want Hugo's "${h.text}")`)),
          got.foot === "as of 2026-12-02 19:45 GMT+5:30" ? "" : "  want the foot in the visitor's zone",
          started ? "" : "  the refresh never started"));
      }

      // the guest row chaos.ts adds: its times are the visitor's as soon as it is in the page, not
      // at the next attempt. Its document's service is stale, last probed at 11:40 UTC, so the
      // fragment Hugo built has a "last known" time
      {
        const guestDir = await site("page:all-up, guest stale", F("all-up", T0), { guest: guestStale() });
        orf.answers.main = { code: 503 };
        orf.answers.guest = { body: guestStale() };
        const p = await open(guestDir, { zone: "Asia/Kolkata", skin: "belladonna" });
        const sel = ".board .rows > .guest .missed > time";
        await p.page.waitForSelector(sel, { state: "attached", timeout: 10_000 });
        const text = await p.page.evaluate((s) => document.querySelector(s).textContent, sel);
        await p.close();
        report(`the guest row, as soon as chaos.ts adds it: "last known ${text}"`, text === "17:10 GMT+5:30" ? "" : '  want "17:10 GMT+5:30"');
      }

      // a browser that cannot name the zone: Hugo's UTC words, before and after a newer document
      for (const intl of ["throws", "nameless"]) {
        orf.answers.main = { code: 503 };
        const p = await open(pageDir, { zone: "Asia/Kolkata", intl });
        await p.settled(1);
        let got = await stamps(p);
        const before = got.foot;
        orf.answers.main = { body: newer };
        await p.page.clock.fastForward(60_000);
        await p.settled(2);
        got = await stamps(p);
        report(`Asia/Kolkata, Intl.DateTimeFormat ${intl === "throws" ? "throws" : "gives no zone name"}: "${before}", then "${got.foot}" (= Hugo's)`,
          problems(before === hugo.foot ? "" : `  want "${hugo.foot}"`, got.foot === hugoNewer.foot ? "" : `  then want "${hugoNewer.foot}"`, kept(hugoNewer, got)));
        await p.close();
      }
    }

    // ── 7. builds: a guest document in every state builds. The guest fragment is built through
    // resources.ExecuteAsTemplate (chaos-params.html), and each document below takes a branch of
    // the templates it reaches (assets/status/guest.html) that the guest sample does not; the
    // fragment must say so in Hugo's own words ──
    if (opt.checks.includes(7)) {
      console.log("\n7. builds: a guest document in every state builds, and its row says so");
      // the form that failed: no template puts a partial's result straight into a `with`, in any
      // of the ways Hugo reads as a partial decorator (AGENTS.md says why). Every file under
      // layouts/ and every .html file under assets/ is read whole, so an action that runs over
      // several lines is found too; each is named by the line its {{ is on
      {
        const files = (dir) => fs.readdirSync(dir, { withFileTypes: true })
          .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
        const form = /\{\{-?\s*(?:else\s+)?with\b\s*(?:\$\w+\s*:?=\s*)?(?:\(\s*)*(?:partial|partialCached|partials\.\w+)\b/g;
        const found = [...files(path.join(L.REPO, "layouts")), ...files(path.join(L.REPO, "assets")).filter((f) => f.endsWith(".html"))]
          .flatMap((f) => {
            const text = fs.readFileSync(f, "utf8");
            return [...text.matchAll(form)].map((m) => `  ${path.relative(L.REPO, f)}:${text.slice(0, m.index).split("\n").length}`);
          });
        report("no template writes {{ with partial … }}", found.join("\n"));
      }
      const staleRepo = { checkedAt: "2026-12-02T06:00:00Z", stale: true, ci: "success", pushedAt: "2026-11-19T21:58:12Z",
        issues: 6, prs: 1, release: { tag: "v1.2.0", at: "2026-11-19T18:28:37Z" } };
      const ok = (n) => Array(n).fill("ok");
      // name, document, and what its row says: the row's and each service's status, each "last
      // known" line (where it is, its words, its <time>'s datetime and layout), each strip's
      // summary and label, each errors value, the endpoint cards and the drift buttons
      const shapes = [
        ["a stale service", guestStale(), {
          missed: ["service: orpheus did not probe · last known 11:40 UTC [2026-12-02T11:40:00Z lkTime]"] }],
        ["slow and down marks with a slowMs", guestWith((p, s) => Object.assign(s, { slowMs: 3000, history: [...ok(24), "slow", "down", "slow", "ok"] })), {
          sums: ["28 slots · 25 ok · 2 slow (p95 over 3\u00a0s) · 1 down"],
          labels: ["28 six-hour slots over the last 7 days: 25 ok, 2 slow (p95 over 3\u00a0s), 1 down. Latest slot, still filling: ok."] }],
        ["a noisy service", guestWith((p, s) => Object.assign(s, { errors: "noisy" })), { services: ["noisy"], errors: ["noisy"] }],
        ["a stale repository", guestWith((p) => Object.assign(p, { repo: staleRepo })), {
          missed: ["repository: facts last known 06:00 UTC [2026-12-02T06:00:00Z lkTime]"] }],
        ["no services, a stale repository", guestWith((p) => { delete p.services; Object.assign(p, { kind: "library", repo: staleRepo }); }), {
          row: "passing", services: [], missed: ["row: facts last known 06:00 UTC [2026-12-02T06:00:00Z lkTime]"] }],
        ["no services and no repository", guestWith((p) => { delete p.services; }), { row: "unknown", services: [], missed: [] }],
        ["everything unknown, the service silent for days", guestWith((p, s) => {
          p.status = "unknown";
          Object.assign(s, { status: "unknown", stale: true, latencyMs: null, history: [], checkedAt: "2026-11-29T11:40:00Z" });
        }), {
          row: "unknown", services: ["unknown"], sums: ["28 slots · 28 no probe"],
          missed: ["service: orpheus did not probe · last known 2026\u2060-\u206011\u2060-\u206029\u00a011:40\u00a0UTC [2026-11-29T11:40:00Z lkDate]"] }],
        ["endpoints, a repository, drift", { ...F("belladonna"), project: F("degraded").projects.find((p) => p.name === "grepthink2") }, {
          services: ["operational", "degraded"], cards: ["ep-grepthink2-frontend", "ep-grepthink2-backend"], drift: ["behind"], missed: [] }],
      ];
      // Runs in the page: what a guest fragment's row says, parsed as chaos.ts parses it
      const says = (html) => {
        const tpl = document.createElement("template");
        tpl.innerHTML = html.trim();
        const row = tpl.content.firstElementChild;
        const all = (sel, f) => [...row.querySelectorAll(sel)].map(f);
        const where = (el) => (el.closest(".svc.repo") ? "repository" : el.closest(".svc") ? "service" : "row");
        return {
          row: row.dataset.status,
          services: all(".svc:not(.repo)", (el) => el.dataset.status),
          missed: all(".missed", (el) => `${where(el)}: ${el.textContent} ${[...el.querySelectorAll("time")].map((t) => `[${t.getAttribute("datetime")} ${t.dataset.layout}]`).join(" ")}`),
          sums: all(".svc .sum", (el) => el.firstChild.textContent),
          labels: all(".svc .strip[role=img]", (el) => el.getAttribute("aria-label")),
          errors: all(".svc .err", (el) => el.dataset.errors),
          cards: all(".eps-card", (el) => el.id),
          drift: all(".svc.repo button.drift", (el) => el.dataset.drift),
        };
      };
      const page = await browser.newPage();
      for (const [name, doc, want] of shapes) {
        let dir;
        try {
          dir = await site(`guest:${name}`, F("all-up", T0), { guest: doc });
        } catch (e) {
          // Hugo's error is one long line: its start and its end name the page and the template
          const line = (e.message.match(/^ERROR .*$/m) || [e.message])[0];
          report(`${name}: the build fails`, `  ${line.length > 640 ? `${line.slice(0, 240)} … ${line.slice(-400)}` : line}`);
          continue;
        }
        const frag = fs.existsSync(path.join(dir, "status")) && fs.readdirSync(path.join(dir, "status")).find((f) => f.endsWith(".html"));
        if (!frag) {
          report(`${name}: builds, with a guest fragment`, "  no guest fragment was built");
          continue;
        }
        const got = await page.evaluate(says, fs.readFileSync(path.join(dir, "status", frag), "utf8"));
        const shown = Object.keys(want).map((k) => `${k} ${JSON.stringify(got[k])}`).join("; ");
        report(`${name}: builds; ${shown}`, Object.entries(want).filter(([k, v]) => JSON.stringify(got[k]) !== JSON.stringify(v))
          .map(([k, v]) => `  ${k}: ${JSON.stringify(got[k])}\n  want${" ".repeat(k.length - 2)}${JSON.stringify(v)}`).join("\n"));
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await orf.close();
  }
  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
