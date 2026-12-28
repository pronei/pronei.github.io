// visits: counts the site's visitors, and shows the counts to whoever has the key.
// POST /hit             a page view or a tab click, from assets/js/visits.ts
// GET  /?days=7|30|90   the page, or the form that asks for the key
// POST /login, /logout
//
// A visitor is a hash of their address and browser with a random salt that lasts one UTC day and is
// then deleted. So nothing is kept in their browser, an address is never stored, and someone who
// comes back on another day counts again.

import { login, page, unset } from "./page.js";

const KEEP_DAYS = 90;
const MIN_KEY = 16;
const SESSION_S = 30 * 86400;
const MAX_TRIES = 10;              // wrong keys from one address in a quarter of an hour
const TRY_WINDOW_MS = 15 * 60_000;
const MAX_HITS = 300;              // rows from one visitor in a day
const COOKIE = "__Host-visits";
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|monitor/i;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function hmac(key, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}
// both are hashes of one length; the time taken does not depend on where they differ
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const daysAgo = (n) => dayOf(Date.now() - n * 86400_000);

let salt = { day: "", value: "" };
async function saltOf(db, day) {
  if (salt.day === day) return salt.value;
  const [, , row] = await db.batch([
    db.prepare("DELETE FROM salts WHERE day < ?").bind(day),
    db.prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)").bind(day, hex(crypto.getRandomValues(new Uint8Array(32)))),
    db.prepare("SELECT salt FROM salts WHERE day = ?").bind(day),
  ]);
  salt = { day, value: row.results[0].salt };
  return salt.value;
}
async function hashOf(request, db, day, withBrowser) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  const browser = withBrowser ? request.headers.get("user-agent") || "" : "";
  return (await hmac(await saltOf(db, day), `${ip}\n${browser}`)).slice(0, 24);
}

// best effort, per isolate: one address sending far more than a reader would
const recent = new Map();
function burst(ip) {
  const now = Date.now();
  const at = (recent.get(ip) || []).filter((t) => now - t < 60_000);
  at.push(now);
  if (recent.size > 5000) recent.clear();
  recent.set(ip, at);
  return at.length > 60;
}

// the names one place goes by
const ALIAS = [
  [/(^|\.)linkedin\.|^lnkd\.in$|^linkedin$/, "linkedin"],
  [/(^|\.)google\.[a-z.]+$|^com\.google\./, "google"],
  [/^t\.co$|^(x|twitter)\.com$|^com\.twitter\./, "x"],
  [/(^|\.)github\.com$/, "github"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)reddit\.com$|^com\.reddit\./, "reddit"],
];
function sourceOf(from) {
  const s = String(from).toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9._ -]/g, "").slice(0, 60);
  return ALIAS.find(([re]) => re.test(s))?.[1] ?? (s || "direct");
}

async function hit(request, env) {
  const no = new Response(null, { status: 204 });
  if (request.headers.get("origin") !== env.SITE) return new Response("not from the site", { status: 403 });
  if (BOT.test(request.headers.get("user-agent") || "bot")) return no;
  if (burst(request.headers.get("cf-connecting-ip") || "")) return no;
  const text = await request.text();
  let b;
  try { b = text.length < 1000 ? JSON.parse(text) : null; } catch { b = null; }
  const view = b?.kind === "view" && typeof b.what === "string" && /^\/[\w./-]{0,99}$/.test(b.what);
  const tab = b?.kind === "tab" && typeof b.what === "string" && /^[\w -]{1,20}$/.test(b.what);
  if (!view && !tab) return new Response("bad hit", { status: 400 });

  const day = dayOf(Date.now());
  const visitor = await hashOf(request, env.DB, day, true);
  const country = /^[A-Z][A-Z0-9]$/.test(request.cf?.country ?? "") ? request.cf.country : "";
  const state = country === "US" ? String(request.cf?.region ?? "").slice(0, 40) : "";
  const source = view && typeof b.from === "string" ? sourceOf(b.from) : null;
  await env.DB.prepare(
    `INSERT INTO hits (day, kind, visitor, what, source, country, state)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
     WHERE (SELECT count(*) FROM hits WHERE day = ?1 AND visitor = ?3) < ${MAX_HITS}`,
  ).bind(day, b.kind, visitor, b.what, source, country, state).run();
  return no;
}

async function counts(db, days) {
  const since = daysAgo(days - 1);
  const q = (sql) => db.prepare(sql).bind(since);
  const [total, byDay, from, countries, states, tabs, pages] = (await db.batch([
    q("SELECT count(DISTINCT visitor) visitors, count(*) views FROM hits WHERE day >= ? AND kind = 'view'"),
    q("SELECT day name, count(DISTINCT visitor) n FROM hits WHERE day >= ? AND kind = 'view' GROUP BY day"),
    q("SELECT source name, count(DISTINCT visitor) n FROM hits WHERE day >= ? AND source IS NOT NULL GROUP BY source ORDER BY n DESC, name LIMIT 12"),
    q("SELECT country name, count(DISTINCT visitor) n FROM hits WHERE day >= ? AND kind = 'view' GROUP BY country ORDER BY n DESC, name LIMIT 12"),
    q("SELECT state name, count(DISTINCT visitor) n FROM hits WHERE day >= ? AND kind = 'view' AND country = 'US' GROUP BY state ORDER BY n DESC, name LIMIT 60"),
    q("SELECT what name, count(*) n FROM hits WHERE day >= ? AND kind = 'tab' GROUP BY what ORDER BY n DESC, name LIMIT 12"),
    q("SELECT what name, count(*) n FROM hits WHERE day >= ? AND kind = 'view' GROUP BY what ORDER BY n DESC, name LIMIT 12"),
  ])).map((r) => r.results);
  const n = new Map(byDay.map((r) => [r.name, r.n]));
  const series = Array.from({ length: days }, (_, i) => daysAgo(days - 1 - i)).map((day) => ({ day, n: n.get(day) ?? 0 }));
  return { days, ...total[0], series, from, countries, states, tabs, pages };
}

const sign = (env, until) => hmac(env.VISITS_KEY, `session ${until}`);
async function signedIn(request, env) {
  const v = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? "";
  const [until, mac = ""] = v.split(".");
  return Number(until) > Date.now() && same(mac, await sign(env, until));
}
// Lax, not Strict: a browser holds a Strict cookie back when the site's /visits/ sends it here. What a
// link can open only reads, and every POST checks its origin.
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;

function html(body, status = 200, nonce = "") {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",   // no-referrer would send the form with the origin "null"
      "content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
}
const home = (setCookie) => new Response(null, { status: 303, headers: { location: "/", "set-cookie": setCookie, "cache-control": "no-store" } });

async function signIn(request, env, nonce) {
  const db = env.DB;
  const who = await hashOf(request, db, dayOf(Date.now()), false);
  // the try is written down before the key is looked at, so that many at once all count
  const [, , row] = await db.batch([
    db.prepare("DELETE FROM tries WHERE at < ?").bind(Date.now() - TRY_WINDOW_MS),
    db.prepare("INSERT INTO tries (who, at) VALUES (?, ?)").bind(who, Date.now()),
    db.prepare("SELECT count(*) n FROM tries WHERE who = ?").bind(who),
  ]);
  if (row.results[0].n > MAX_TRIES) return html(login(nonce, "Too many tries. Wait a quarter of an hour."), 429, nonce);
  const given = String((await request.formData()).get("key") ?? "");
  if (!same(await hmac("compare", given), await hmac("compare", env.VISITS_KEY)))
    return html(login(nonce, "That is not the key."), 401, nonce);
  await db.prepare("DELETE FROM tries WHERE who = ?").bind(who).run();
  const until = Date.now() + SESSION_S * 1000;
  return home(cookie(`${until}.${await sign(env, until)}`, SESSION_S));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    if (route === "POST /hit") return hit(request, env);

    const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
    // with no key set, or a short one, nobody gets in
    if ((env.VISITS_KEY ?? "").length < MIN_KEY) return html(unset(nonce, MIN_KEY), 503, nonce);
    if (request.method === "POST" && request.headers.get("origin") !== url.origin) return new Response("wrong origin", { status: 403 });
    if (route === "POST /login") return signIn(request, env, nonce);
    if (route === "POST /logout") return home(cookie("", 0));
    if (route !== "GET /") return new Response("not found", { status: 404 });
    if (!(await signedIn(request, env))) return html(login(nonce), 401, nonce);
    const days = [7, 30, 90].find((d) => String(d) === url.searchParams.get("days")) ?? 7;
    return html(page(nonce, await counts(env.DB, days), env.SITE), 200, nonce);
  },

  async scheduled(_event, env) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM salts WHERE day < ?").bind(daysAgo(0)),
      env.DB.prepare("DELETE FROM hits WHERE day < ?").bind(daysAgo(KEEP_DAYS - 1)),
      env.DB.prepare("DELETE FROM tries WHERE at < ?").bind(Date.now() - TRY_WINDOW_MS),
    ]);
  },
};
