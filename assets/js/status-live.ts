// The status board in the browser: its refresh between builds, its times in the visitor's zone,
// and, through board-fold.ts, its fold. Loaded on the front page only (layouts/baseof.html), as a
// module, so it runs after the page is parsed; it imports nothing from chaos.ts.
//
// Hugo builds the board from Orpheus's snapshot (layouts/_partials/status-board.html), and the
// page is complete without this script. Once the page has loaded and is idle, it fetches the
// snapshot again, GET <base>/v1/public/status, then again at most once a minute while the tab is
// visible, never while it is hidden. A document is applied only when the answer is a 200 that
// parses, has schemaVersion 1 and a generatedAt newer than the one drawn (the build's, then the
// last applied); anything else, no answer within 20 s included, leaves the board as it is, and
// the next attempt still comes a minute later.
//
// What it writes, for the projects and services the page already has, matched by name (rows the
// document lacks keep the look they last had; ones the page lacks are ignored): each service's
// and endpoint's status, word, latency, history strip and summary, errors, stale marks and "last
// known" time; each traced route's request count and percentiles, matched by label, and the "last
// known" line over the routes; each project's status and roll-up word ("1 of 2 down"); then, from the rows as they
// now stand, the headline and the tally's bits, and the "as of" line's time. "Everything
// unknown" is judged against the visitor's clock on every attempt, for whichever document is
// drawn: one older than two slots puts the board in that state (as the build does by Hugo's
// clock), a newer one takes it out. The state takes in every row, those the document lacks too,
// and a row the next document still lacks gets back the look it had before the state.
// Never touched: which rows exist, repository facts and build chips (the tally's
// "N builds failing" counts the chips as built), drift, shipped, release, the percentiles of
// services and endpoints (a route's are its own figures, drawn with its count), the
// tally's counts, and whether a row is open (the visitor's:
// board-fold.ts, imported below, only holds a row open while it folds shut).
//
// Every word comes from Hugo (status-words.html, through @params). The rules that put them
// together are the templates', written once more here and checked against them by
// tests/status-live: status-board.html (headline, tally, notice, the foot's time),
// status-state.html (unknown), status-project.html (marks and the unknown state's overrides),
// status-rollup.html, status-strip.html, status-strip-sum.html, status-slow.html,
// status-latency.html, status-last-known.html, status-pct.html, status-requests.html, status-endpoints.html.
//
// Every time the board prints (the "as of" line, the notice, "last known") Hugo writes in UTC, in
// a <time> that holds the instant. The script prints each in the visitor's local time, named by
// the zone's short name in English, as soon as it runs, and writes every time it draws so too. A time it cannot read keeps Hugo's words, and where
// the browser names no zone every time stays in UTC.

import { live as P } from "@params";
import "./board-fold";

type Endpoint = { label?: unknown; status?: unknown; latencyMs?: unknown };
type Route = { label?: unknown; requests?: unknown; latency?: unknown };
type Traffic = { checkedAt?: unknown; stale?: unknown; routes?: unknown };
type Service = {
  name?: unknown; status?: unknown; stale?: unknown; checkedAt?: unknown; history?: unknown;
  latencyMs?: unknown; errors?: unknown; slowMs?: unknown; endpoints?: unknown; traffic?: unknown;
};
type Project = { name?: unknown; status?: unknown; services?: unknown };
type Doc = { schemaVersion?: unknown; generatedAt?: unknown; slotSeconds?: unknown; projects?: unknown };

const W = P.words;
const MINUTE = 60_000;
const DAY = 86_400_000;

// ── the words' two kinds of format ──
// "%d" and "%s", filled in order, as printf does in the templates
function fill(f: string, ...args: (string | number)[]): string {
  let i = 0;
  return f.replace(/%[ds]/g, () => String(args[i++]));
}

// the visitor's zone's short name at t ("PST", "GMT+5:30"), or "" when the browser cannot say.
// The zone is the visitor's; its name is in English, as every other word on the board is,
// whatever the browser's language (German would give "MEZ", Arabic a name in Arabic digits).
function zoneName(t: Date): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(t).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

// a Go time layout (status-words.html) in the visitor's local time, its "UTC" replaced by the
// zone's name; in UTC, as Hugo prints it, when the zone has no name. The words use these five
// fields and "UTC" only.
function layout(f: string, ms: number): string {
  const t = new Date(ms);
  const zone = zoneName(t);
  const [y, mo, d, h, mi] = zone
    ? [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()]
    : [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes()];
  const two = (n: number) => String(n).padStart(2, "0");
  return f.replace(/2006|01|02|15|04|UTC/g, (k) =>
    k === "2006" ? String(y) : k === "01" ? two(mo) : k === "02" ? two(d) : k === "15" ? two(h) : k === "04" ? two(mi) : zone || k);
}

// The board's absolute times, as Hugo writes them: <time datetime="<the instant, RFC 3339 in
// UTC, to the second>" data-layout="<its layout's name>">, its text from layout.
const LAYOUTS = ["checkedAt", "lkTime", "lkDate"] as const;
type Layout = (typeof LAYOUTS)[number];
function stamp(el: HTMLTimeElement, k: Layout, ms: number): HTMLTimeElement {
  el.dateTime = new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  el.dataset.layout = k;
  el.textContent = layout(W[k], ms);
  return el;
}
const timeOf = (k: Layout, ms: number) => stamp(document.createElement("time"), k, ms);

// every time under root in the visitor's zone, from its datetime; one whose layout is not
// a time layout, or whose datetime is not a time, keeps Hugo's words
function localize(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLTimeElement>("time[data-layout]")) {
    const k = el.dataset.layout as Layout;
    const ms = Date.parse(el.dateTime);
    if (LAYOUTS.includes(k) && !Number.isNaN(ms)) el.textContent = layout(W[k], ms);
  }
}

// a word whose "%s" is an element: the words either side of it, as text
function fillWith(f: string, el: Node): (string | Node)[] {
  const i = f.indexOf("%s");
  return [f.slice(0, i), el, f.slice(i + 2)].filter((x) => x !== "");
}

const time = (v: unknown): number => (typeof v === "string" ? Date.parse(v) : NaN);
const text = (v: unknown): string => (v == null ? "" : String(v));
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const record = (v: unknown): v is Record<string, unknown> => v != null && typeof v === "object";
const labelled = <T extends { label?: unknown }>(items: T[], label: string): T | undefined =>
  items.find((x) => record(x) && x.label === label);
const named = <T extends { name?: unknown }>(items: T[], name: string): T | undefined =>
  items.find((x) => x != null && typeof x === "object" && x.name === name);

// ── a service, as the templates read it ──
// its history, or 28 slots with no probe (status-project.html)
function history(s: Service): string[] {
  const h = list<unknown>(s.history);
  return h.length ? h.map(text) : Array<string>(28).fill("none");
}

// its mark: operational with noisy errors is drawn "noisy" (status-project.html)
const markOf = (s: Service): string => (s.status === "operational" && s.errors === "noisy" ? "noisy" : text(s.status));

// "(p95 over 3 s)" from slowMs, or "" (status-slow.html)
function slowWord(v: unknown): string {
  const ms = typeof v === "number" ? Math.trunc(v) : 0;
  if (!(ms > 0)) return "";
  let t = fill(W.slow.ms, ms);
  if (ms >= 1000) {
    const tenths = Math.round(ms / 100);
    t = tenths % 10 ? fill(W.slow.tenths, Math.trunc(tenths / 10), tenths % 10) : fill(W.slow.s, tenths / 10);
  }
  return fill(W.slow.p95, t);
}

function tally(h: string[]) {
  const n = { ok: 0, slow: 0, down: 0, none: 0 };
  for (const x of h) {
    if (x === "ok") n.ok++;
    else if (x === "slow") n.slow++;
    else if (x === "down") n.down++;
    else n.none++;
  }
  return n;
}

// the counts both strip texts share: ok, slow (with what slow means), down, no probe
function counts(w: { ok: string; slow: string; down: string; none: string }, h: string[], slowMs: unknown): string[] {
  const n = tally(h);
  const parts: string[] = [];
  if (n.ok) parts.push(fill(w.ok, n.ok));
  if (n.slow) {
    const t = slowWord(slowMs);
    parts.push(t ? `${fill(w.slow, n.slow)} ${t}` : fill(w.slow, n.slow));
  }
  if (n.down) parts.push(fill(w.down, n.down));
  if (n.none) parts.push(fill(w.none, n.none));
  return parts;
}

// the sub-row strip's label (status-strip.html)
function stripLabel(h: string[], slowMs: unknown): string {
  const last = h[h.length - 1];
  return fill(W.strip.label, h.length, counts(W.strip, h, slowMs).join(W.strip.sep), last === "none" ? W.strip.yet : last);
}

// the summary line (status-strip-sum.html)
function summary(h: string[], slowMs: unknown): string {
  if (tally(h).ok === h.length) return fill(W.sum.all, h.length);
  return [fill(W.sum.slots, h.length), ...counts(W.sum, h, slowMs)].join(W.sum.sep);
}

// the time in "last known …": its time of day while under a day old, else its date too
// (status-last-known.html); null when there is none
function lastKnown(v: unknown, now: number): HTMLTimeElement | null {
  const t = time(v);
  return Number.isNaN(t) ? null : timeOf(now - t > DAY ? "lkDate" : "lkTime", t);
}

// ── elements ──
function span(cls: string, words: string): HTMLSpanElement {
  const el = document.createElement("span");
  if (cls) el.className = cls;
  el.textContent = words;
  return el;
}

const setStale = (el: Element, on: boolean) => (on ? el.setAttribute("data-stale", "true") : el.removeAttribute("data-stale"));

// a row's name: the first text in its name element (a service's may be a button whose
// endpoint count follows the name)
const nameOf = (el: Element | null): string => el?.firstChild?.textContent ?? "";

// a latency figure, or a dash and words for no response (status-latency.html)
function drawLatency(el: Element | null, v: unknown): void {
  if (!el) return;
  if (v) el.replaceChildren(String(v), span("u", W.lat.unit));
  else {
    const dash = span("", W.lat.dash);
    dash.setAttribute("aria-hidden", "true");
    el.replaceChildren(dash, span("vh", W.lat.none));
  }
}

// "4.2k requests" (status-requests.html)
function requestWords(v: unknown): string {
  const n = typeof v === "number" ? Math.trunc(v) : 0;
  if (n < 1000) return fill(n === 1 ? W.requests.one : W.requests.n, n);
  const m = n >= 1_000_000;
  const tenths = Math.round(n / (m ? 100_000 : 100));
  const whole = Math.trunc(tenths / 10), rest = tenths % 10;
  return rest ? fill(m ? W.requests.mTenths : W.requests.kTenths, whole, rest) : fill(m ? W.requests.m : W.requests.k, whole);
}

// a route's percentiles, or nothing when it has too few samples (status-pct.html)
function drawPct(sig: Element | null, v: unknown): void {
  if (!record(v)) {
    sig?.replaceChildren();
    return;
  }
  const pct = span("pct", "");
  pct.title = W.pct.title;
  for (const p of [50, 95, 99]) {
    const q = span("q", "");
    const name = document.createElement("i");
    name.textContent = fill(W.pct.q, p);
    q.append(name, text(v[`p${p}`]));
    pct.append(q);
  }
  pct.append(span("u", W.lat.unit));
  sig?.replaceChildren(pct);
}

// The endpoint card's traced routes (status-endpoints.html): the figures of the rows it has,
// matched by label, and the "last known" line over them. With no traffic (the build's document,
// or one that has none for the service) the rows stay as they are, and only the line's time is
// written again, as it takes a date once it is a day old.
function drawTraffic(card: Element | null, t: Traffic | null, now: number): void {
  const first = card?.querySelector(":scope > .eps > .route");
  if (!card || !first) return;
  let line = card.querySelector(":scope > .eps > .ep-known");
  if (t) {
    const routes = list<Route>(t.routes);
    for (const li of card.querySelectorAll(":scope > .eps > .route")) {
      const r = labelled(routes, nameOf(li.querySelector(":scope > .ident > .name")));
      if (!r) continue;
      drawPct(li.querySelector(":scope > .sig"), r.latency);
      li.querySelector(":scope > .req")?.replaceChildren(requestWords(r.requests));
    }
    if (!t.stale) {
      line?.remove();
      return;
    }
    if (!line) {
      line = document.createElement("li");
      line.className = "ep-known";
      line.append(span("missed", ""));
      first.before(line);
    }
  }
  const at = lastKnown(t ? t.checkedAt : line?.querySelector("time")?.dateTime, now);
  line?.querySelector(":scope > .missed")?.replaceChildren(...(at ? [`${W.lastKnown} `, at] : [W.lastKnown]));
}

// one <i class="t …"> per slot, oldest first; existing marks keep their element
function drawMarks(strip: Element | null, h: string[]): void {
  if (!strip) return;
  const marks = strip.children;
  while (marks.length > h.length) marks[marks.length - 1].remove();
  while (marks.length < h.length) strip.append(document.createElement("i"));
  h.forEach((x, i) => { marks[i].className = `t ${x}`; });
}

// a status cell: its word, then "last known" when stale
function drawStatus(cell: Element | null, word: string, stale: boolean): Element | null {
  if (!cell) return null;
  const w = cell.querySelector(":scope > .word");
  if (w) w.textContent = word;
  const lk = cell.querySelector(":scope > .last-known");
  if (!stale) lk?.remove();
  else if (!lk) cell.append(span("last-known", W.lastKnown));
  return w;
}

// A row's look: its status, and a service's stale mark. While the clock has the board in the
// unknown state, each row's look before it is kept here, from the last document that named the
// row (the build's included): when the board leaves the state with a document that does not name
// the row, it gets that look back.
type Look = { status: string; stale: boolean };
const looks = new WeakMap<HTMLElement, Look>();

// the look el takes out of the unknown state: the document's (doc), else the one kept, else the
// one it has; kept while unknown, forgotten after
function lookOf(el: HTMLElement, doc: Look | null, unknown: boolean): Look {
  const look = doc ?? looks.get(el) ?? { status: el.dataset.status ?? "", stale: el.hasAttribute("data-stale") };
  if (unknown) looks.set(el, look);
  else looks.delete(el);
  return look;
}

// A service's mark in a project's row (.pip) or its sub-row (.svc). With s, everything is drawn
// from it; with none (the build's document, or one that does not name the service), only its
// look: the unknown state's overrides, from the row itself, or out of that state the look it had
// before. In that state every service reads "unknown" and stale (status-project.html).
function drawService(el: HTMLElement, s: Service | null, unknown: boolean, now: number): void {
  const pip = el.classList.contains("pip");
  const sig = pip ? el : el.querySelector(":scope > .sig > .trace");
  const facts = pip ? null : el.querySelector(":scope > .sig > .facts");
  if (s) {
    const h = history(s);
    el.dataset.last = h[h.length - 1];
    const strip = sig?.querySelector(":scope > .strip") ?? null;
    drawMarks(strip, h);
    if (!pip) strip?.setAttribute("aria-label", stripLabel(h, s.slowMs));
    drawLatency(sig?.querySelector(":scope > .lat") ?? null, s.latencyMs);
    if (facts) {
      const sum = facts.querySelector(":scope > .sum")?.firstChild;
      if (sum?.nodeType === Node.TEXT_NODE) sum.textContent = summary(h, s.slowMs);
      // errors: after the percentiles, before the probe rate and the missed line
      let err = facts.querySelector(":scope > .err");
      if (!s.errors) err?.remove();
      else {
        if (!err) facts.insertBefore((err = span("err", "")), facts.querySelector(":scope > .rate, :scope > .missed"));
        err.setAttribute("data-errors", String(s.errors));
        err.replaceChildren(span("vh", W.errors), String(s.errors));
      }
      if (s.checkedAt) el.dataset.checked = String(s.checkedAt);
      else delete el.dataset.checked;
    }
    // the endpoint card's rows, matched by label (status-endpoints.html)
    const eps = list<Endpoint>(s.endpoints);
    for (const li of el.querySelectorAll<HTMLElement>(":scope > .ident > .ep-trig > .eps-card .ep:not(.route)")) {
      const e = labelled(eps, nameOf(li.querySelector(":scope > .ident > .name")));
      if (!e) continue;
      const st = text(e.status) || "unknown";
      li.dataset.status = st;
      drawLatency(li.querySelector(":scope > .sig > .lat"), e.latencyMs);
      drawStatus(li.querySelector(":scope > .status"), st, false);
    }
  }
  if (facts) drawTraffic(el.querySelector(":scope > .ident > .ep-trig > .eps-card"), record(s?.traffic) ? s.traffic : null, now);
  const look = lookOf(el, s && { status: markOf(s), stale: !!s.stale }, unknown);
  const k = unknown ? "unknown" : look.status;
  const stale = unknown || look.stale;
  el.dataset.status = k;
  setStale(el, stale);
  if (pip) {
    const vh = el.querySelector(":scope > .pip-name > .vh");
    if (vh) vh.textContent = ` ${k}`;
    return;
  }
  drawStatus(el.querySelector(":scope > .status"), k, stale);
  if (!facts) return;
  // "orpheus did not probe · last known <time>", last in the facts
  let missed = facts.querySelector(":scope > .missed");
  if (!stale) missed?.remove();
  else {
    if (!missed) facts.append((missed = span("missed", "")));
    const t = lastKnown(s ? s.checkedAt : el.dataset.checked, now);
    missed.replaceChildren(...(t ? fillWith(W.missed + W.missedAt, t) : [W.missed]));
  }
}

// A project's row: its status, then its roll-up from its sub-rows as they now stand
// (status-rollup.html): "K of N down" or "degraded", the state alone with one service, or the
// project's status when none is down or degraded or the project is unknown. With no p, its
// status is its look, as a service's (its stale mark is always its sub-rows').
function drawProject(li: HTMLElement, p: Project | null, unknown: boolean): void {
  const look = lookOf(li, p && { status: text(p.status), stale: false }, unknown);
  const status = (li.dataset.status = unknown ? "unknown" : look.status);
  const svcs = [...li.querySelectorAll<HTMLElement>(":scope > details > .svcs > .svc:not(.repo)")];
  const down = svcs.filter((s) => s.dataset.status === "down").length;
  const deg = svcs.filter((s) => s.dataset.status === "degraded").length;
  const stale = svcs.some((s) => s.hasAttribute("data-stale"));
  let word = status;
  if (status !== "unknown" && (down || deg)) {
    const [count, state] = down ? [down, "down"] : [deg, "degraded"];
    word = svcs.length > 1 ? fill(W.rollup, count, svcs.length, state) : state;
  }
  setStale(li, stale);
  drawStatus(li.querySelector(":scope > details > summary > .status"), word, stale)?.toggleAttribute("data-count", /^\d/.test(word));
}

// Rows with services (a library's build is its status, and is left alone). ps: the document's
// projects; null for the build's document, whose rows only take the unknown state's overrides.
// A project or service the document does not name (a project it names with no services
// included) is drawn only into the unknown state, which takes in every row, and back out of it
// to the look it had; otherwise it is left as it is.
function drawRows(rows: Iterable<HTMLElement>, ps: Project[] | null, unknown: boolean, now: number): void {
  const leave = (el: HTMLElement) => ps !== null && !unknown && !looks.has(el);
  for (const li of rows) {
    const summary = li.querySelector(":scope > details > summary");
    if (!summary) continue;
    const q = ps ? named(ps, nameOf(summary.querySelector(":scope > .ident > .name"))) : undefined;
    const p = q && list(q.services).length ? q : undefined;
    if (!p && leave(li)) continue;
    const svcs = list<Service>(p?.services);
    for (const el of li.querySelectorAll<HTMLElement>(":scope > details > summary > .sig > .pip, :scope > details > .svcs > .svc:not(.repo)")) {
      const s = p ? named(svcs, nameOf(el.querySelector(el.classList.contains("pip") ? ":scope > .pip-name" : ":scope > .ident > .name, :scope > .ident > .ep-trig > .name"))) : undefined;
      if (!s && leave(el)) continue;
      drawService(el, s ?? null, unknown, now);
    }
    drawProject(li, p ?? null, unknown);
  }
}

// ── the board ──
const board = document.querySelector<HTMLElement>(".board");
const rows = board?.querySelector<HTMLElement>(":scope > .rows") ?? null;
const mainRows = () => (rows ? [...rows.querySelectorAll<HTMLElement>(":scope > .proj")] : []);

let at = time(P.at); // generatedAt of the document drawn: the build's, then the last applied
let doc: Project[] | null = null; // its projects; null while the build's document is drawn
let slot = P.slot;
let unknown = board?.dataset.state === "unknown";

// "everything unknown" for the document drawn, by the visitor's clock (status-state.html): no
// service has a status, or it is older than two slots. A board with no projects never is; the
// build's document stays in it once in, whichever way it got there (the sample included).
function isUnknown(now: number): boolean {
  if (!rows) return false;
  const old = now - at > 2 * slot * 1000;
  if (!doc) return unknown || old;
  const svcs = doc.flatMap((p) => list<Service>(p?.services));
  return (svcs.length > 0 && svcs.every((s) => s?.status === "unknown")) || old;
}

// The header and foot (status-board.html), from the rows as they now stand.
function drawBoard(unknown: boolean): void {
  if (!board) return;
  if (unknown) board.dataset.state = "unknown";
  else delete board.dataset.state;
  const foot = board.querySelector<HTMLTimeElement>(":scope > .board-foot > .foot-when > time");
  if (foot) stamp(foot, "checkedAt", at);
  if (!rows) return; // an empty board: its notice and nothing else stay as built

  const svcs = [...rows.querySelectorAll<HTMLElement>(":scope > .proj .svc[data-status]")];
  const n = (k: string) => svcs.filter((s) => s.dataset.status === k).length;
  const down = n("down"), deg = n("degraded"), noisy = n("noisy");
  const failing = mainRows().filter((li) => li.querySelector(`.chip.build[data-status="${P.failing}"]`)).length;

  const cls = unknown ? "unknown" : down ? "down" : deg ? "degraded" : "ok";
  const head = board.querySelector(":scope > .board-head .state");
  if (head) {
    head.className = `state ${cls}`;
    const word = head.lastChild;
    if (word?.nodeType === Node.TEXT_NODE) word.textContent = W.state[cls];
    else head.append(W.state[cls]);
  }

  // the tally's bits after its counts (.tally-head, which stays as built)
  const tallyHead = board.querySelector(":scope > .board-head .tally > .tally-head");
  const t = W.tally;
  if (tallyHead?.parentElement) {
    const p = tallyHead.parentElement;
    while (tallyHead.nextSibling) tallyHead.nextSibling.remove();
    const bits: (string | Node)[] = [];
    const bit = (k: string, words: string) => {
      const el = span("", words);
      el.dataset.status = k;
      bits.push(el);
    };
    if (unknown) bits.push(t.known);
    else {
      if (down) bit("down", fill(t.down, down));
      if (deg) bit("degraded", fill(t.degraded, deg));
      if (!bits.length) bits.push(t.up);
      if (noisy) bit("noisy", fill(t.noisy, noisy));
      if (failing) bit(P.failing, fill(t.failing, failing, failing === 1 ? t.build : t.builds));
    }
    bits.forEach((b) => p.append(t.sep, b));
    p.normalize();
  }

  // the notice of the unknown state, between the header and the rows
  let note = board.querySelector(":scope > .board-note");
  if (!unknown) note?.remove();
  else {
    if (!note) {
      note = document.createElement("p");
      note.className = "board-note";
      board.querySelector(":scope > .board-head")?.after(note);
    }
    note.replaceChildren(...fillWith(W.since, timeOf("checkedAt", at)));
  }
}

// Draw the document drawn at the visitor's clock: always after a new one is applied (fresh),
// else only when the clock moves it into the unknown state.
function draw(fresh: boolean): void {
  const now = Date.now();
  const u = isUnknown(now);
  if (!board || (!fresh && u === unknown)) return;
  unknown = u;
  if (doc || u) drawRows(mainRows(), doc, u, now);
  drawBoard(u);
}

// ── fetching ──
// It sends nothing but the request: no credentials, no Referer, no headers of its own. A simple
// cross-origin GET, which the browser may revalidate with the ETag (a 304 reads as the cached
// 200). No answer within 20 s counts as none; a browser without AbortSignal.timeout (Safari
// before 16) waits as long as it does.
const TIMEOUT = 20_000;
async function get(url: string): Promise<Doc | null> {
  try {
    const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(TIMEOUT) : undefined;
    const r = await fetch(url, { cache: "no-cache", credentials: "omit", referrerPolicy: "no-referrer", signal });
    if (r.status !== 200) return null;
    const d = (await r.json()) as Doc | null;
    return d && typeof d === "object" && d.schemaVersion === 1 ? d : null;
  } catch {
    return null;
  }
}

async function refresh(): Promise<void> {
  if (!P.url || !board) return;
  const d = await get(P.url);
  const t = time(d?.generatedAt);
  if (!d || !Array.isArray(d.projects) || !(t > at)) return;
  // projects where the page has none, or none where it has rows: left for the next build
  if ((d.projects.length > 0) !== !!rows) return;
  const s = typeof d.slotSeconds === "number" ? Math.trunc(d.slotSeconds) : 0;
  doc = d.projects as Project[];
  at = t;
  slot = s > 0 ? s : P.slotDefault;
  draw(true);
}

// ── when: at idle after load, then at most once a minute, only while the tab is visible ──
let last = -Infinity; // when the last attempt started
let timer = 0;
let busy = false;
const visible = () => document.visibilityState === "visible";

// However an attempt fails, the refresh goes on: the next attempt is set before the clock's
// redraw, so that neither a throw in the attempt nor one in the redraw ends it for the page's
// life. A failure before anything is drawn (no answer, a timeout, an answer it cannot read)
// leaves the board as it was.
async function tick(): Promise<void> {
  clearTimeout(timer);
  timer = 0;
  if (busy || !visible()) return;
  busy = true;
  last = Date.now();
  try {
    await refresh();
  } catch (e) {
    console.error("status board refresh failed", e);
  } finally {
    busy = false;
    if (visible() && !timer) timer = window.setTimeout(tick, MINUTE);
    draw(false);
  }
}

function onVisibility(): void {
  clearTimeout(timer);
  timer = 0;
  if (!visible() || busy) return;
  const wait = last + MINUTE - Date.now();
  if (wait <= 0) void tick();
  else {
    timer = window.setTimeout(tick, wait);
    draw(false);
  }
}

function start(): void {
  if (!board) return;
  document.addEventListener("visibilitychange", onVisibility);
  void tick();
}

// the board's times in the visitor's zone at once; the refresh waits for idle
if (board) localize(board);
const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 1));
if (document.readyState === "complete") idle();
else addEventListener("load", idle, { once: true });
