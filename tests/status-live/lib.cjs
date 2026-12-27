// Shared pieces of the status-live checks (run.cjs): the fixtures, a fake Orpheus, a static
// server for a built site, a Hugo build at a fixed clock, and the board's comparison.
// Nothing here installs anything; Playwright comes from NODE_PATH (see README.md).
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

const REPO = path.resolve(__dirname, "../..");
const FIXTURES = path.join(__dirname, "fixtures");
// HUGO: the hugo binary (0.166.0 extended); a path is taken from the current directory.
const HUGO = process.env.HUGO ? (process.env.HUGO.includes("/") ? path.resolve(process.env.HUGO) : process.env.HUGO) : "hugo";

// ── fixtures: Orpheus's samples, copied from the design folder's samples/ ──
function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, `${name}.json`), "utf8"));
}

// The same document with another top-level generatedAt (its key order kept).
function dated(doc, iso) {
  return { ...doc, generatedAt: iso };
}

// ISO time `minutes` after `iso` (negative: before), to the second, as Orpheus writes it.
function shift(iso, minutes) {
  return new Date(Date.parse(iso) + minutes * 60e3).toISOString().replace(/\.\d{3}Z$/, "Z");
}

// ── a fake Orpheus: the public route and the deployed copy, with Orpheus's headers ──
// Each route answers from `answers[route]`: null is a 404; { code: 503 } an empty 503 with
// Retry-After; { hang: true } nothing at all, until the client gives up or the server closes;
// { body } a 200 (an object is sent as JSON, a string as is). A request whose If-None-Match
// matches the body's ETag gets a 304, as the real endpoint does.
function fakeOrpheus() {
  const routes = { "/v1/public/status": "main", "/status.json": "deployed" };
  const answers = { main: null, deployed: null };
  const log = [];
  const hung = new Set();
  const server = http.createServer((req, res) => {
    const route = routes[req.url.split("?")[0]];
    const a = route ? answers[route] : null;
    log.push({ route: route || req.url, method: req.method, headers: req.headers });
    const cors = { "Access-Control-Allow-Origin": "*" };
    if (a && a.hang) {
      hung.add(res);
      res.on("close", () => hung.delete(res));
      return;
    }
    if (!a) {
      res.writeHead(404, { ...cors, "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 page not found\n");
      return;
    }
    if (a.code && a.code !== 200) {
      res.writeHead(a.code, { ...cors, "Retry-After": "30", "Content-Length": "0" });
      res.end();
      return;
    }
    const body = Buffer.from(typeof a.body === "string" ? a.body : JSON.stringify(a.body, null, 2));
    const etag = `"${crypto.createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
    const head = { ...cors, ETag: etag, "Cache-Control": "public, max-age=60" };
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, head);
      res.end();
      return;
    }
    res.writeHead(200, { ...head, "Content-Type": "application/json; charset=utf-8", "Content-Length": String(body.length) });
    res.end(body);
  });
  return listen(server).then((port) => ({
    port,
    base: `http://127.0.0.1:${port}`,
    answers,
    log,
    count: (route) => log.filter((r) => r.route === route).length,
    close: () => {
      for (const res of hung) res.destroy();
      return new Promise((r) => server.close(r));
    },
  }));
}

// ── a static server for one built site, at the root of its own origin ──
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".webmanifest": "application/manifest+json",
};

function serveDir(dir) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(dir, p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return listen(server).then((port) => ({ url: `http://127.0.0.1:${port}/`, close: () => new Promise((r) => server.close(r)) }));
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

// A port nothing listens on: bound once, then released.
async function deadPort() {
  const s = http.createServer();
  const port = await listen(s);
  await new Promise((r) => s.close(r));
  return port;
}

// ── a strict Hugo build of the repository at a fixed clock ──
// Hugo 0.166 refuses localhost URLs; the override that lets it reach the fake Orpheus is written
// to the scratch directory only, never to the repository.
function scratchDir() {
  const dir = fs.mkdtempSync(path.join(process.env.STATUS_LIVE_TMP || os.tmpdir(), "status-live-"));
  fs.writeFileSync(path.join(dir, "local.toml"), "[security.http]\n  urls = ['(?i)^https?://']\n");
  return dir;
}

let builds = 0;
function build(tmp, { clock, base, deployed }) {
  const n = ++builds;
  const out = path.join(tmp, `site-${n}`);
  const args = ["--config", `hugo.toml,${path.join(tmp, "local.toml")}`, "--minify", "--panicOnWarning",
    "--clock", clock, "-d", out, "--cacheDir", path.join(tmp, `cache-${n}`)];
  const env = { ...process.env, HUGO_PARAMS_ORPHEUS_BASE: base, HUGO_PARAMS_ORPHEUS_DEPLOYED: deployed };
  return new Promise((resolve, reject) => {
    execFile(HUGO, args, { cwd: REPO, env, maxBuffer: 1 << 24 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`hugo build failed (${clock}):\n${stdout}\n${stderr}`));
      else resolve(out);
    });
  });
}

// ── the board's comparison ──
// The fields of a snapshot the script draws (assets/js/status-live.ts); everything else in the
// board comes from the build and stays as built.
const OWNED = {
  board: ["generatedAt", "slotSeconds"],
  project: ["status"],
  service: ["status", "stale", "checkedAt", "history", "latencyMs", "errors", "slowMs"],
  endpoint: ["status", "latencyMs"],
  traffic: ["checkedAt", "stale"],
  route: ["requests", "latency"],
};

// The parts of the board drawn from fields the script does not own: percentiles (.pct), a traced
// route's apart, and the probe count in an endpoint card's head (.pop-win), both from `latency`; "shipped", drift and
// "pushed" (.fresh); the repository sub-row (.svc.repo); a library's repository facts
// (.proj > .row > .sig); the build chips (R3: as built).
const NOT_OWNED = ".pct:not(.route .pct), .pop-win, .fresh, .svc.repo, .proj > .row > .sig, .chip.build";

// The document the script's board stands for, when a page built from `page` applies `doc`: the
// page's document, with each owned field of each project, service, endpoint and traced route that `doc`
// also has (by name or label) taken from it. Rows `doc` lacks stay as built; its others are ignored.
function merged(page, doc) {
  const take = (to, from, keys) => { for (const k of keys) { if (k in from) to[k] = from[k]; else delete to[k]; } };
  const out = structuredClone(page);
  take(out, doc, OWNED.board);
  for (const p of out.projects) {
    const q = doc.projects.find((x) => x && x.name === p.name && Array.isArray(x.services) && x.services.length);
    if (!q || !Array.isArray(p.services) || !p.services.length) continue;
    take(p, q, OWNED.project);
    for (const s of p.services) {
      const t = q.services.find((x) => x && x.name === s.name);
      if (!t) continue;
      take(s, t, OWNED.service);
      for (const e of s.endpoints || []) {
        const f = (t.endpoints || []).find((x) => x && x.label === e.label);
        if (f) take(e, f, OWNED.endpoint);
      }
      if (!s.traffic || !t.traffic) continue;
      take(s.traffic, t.traffic, OWNED.traffic);
      for (const r of s.traffic.routes) {
        const q = t.traffic.routes.find((x) => x && x.label === r.label);
        if (q) take(r, q, OWNED.route);
      }
    }
  }
  return out;
}

// Runs in the page: an element's DOM as one line per node, every attribute sorted, the `open`
// attribute of <details> left out (the visitor's, R2), and the elements matching `skip` removed.
// Called with { sel } for an element of the page (the board).
function serializeInPage({ sel, skip = "" }) {
  const root = document.querySelector(sel);
  if (!root) return null;
  const out = [];
  const walk = (node, depth) => {
    const pad = "  ".repeat(depth);
    if (node.nodeType === 3) {
      if (node.data !== "") out.push(`${pad}${JSON.stringify(node.data)}`);
      return;
    }
    if (node.nodeType !== 1 || (skip && node.matches(skip))) return;
    const attrs = [...node.attributes]
      .filter((a) => !(a.name === "open" && node.localName === "details"))
      .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
      .sort();
    out.push(`${pad}<${node.localName}${attrs.length ? " " + attrs.join(" ") : ""}>`);
    // adjacent text nodes read as one, as in the HTML
    let text = null;
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { text = (text ?? "") + c.data; continue; }
      if (text !== null) { walk(document.createTextNode(text), depth + 1); text = null; }
      walk(c, depth + 1);
    }
    if (text !== null) walk(document.createTextNode(text), depth + 1);
  };
  walk(root, 0);
  return out.join("\n");
}

// The lines that differ between two serializations, as a short report ("" when equal).
function difference(want, got, max = 12) {
  if (want === got) return "";
  if (want === null || got === null) return `  one side has no element (want ${want === null ? "none" : "one"}, got ${got === null ? "none" : "one"})`;
  const a = want.split("\n"), b = got.split("\n");
  // longest common subsequence, enough for boards of a few thousand lines
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const lines = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; continue; }
    if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) lines.push(`  + got  ${b[j++].trim()}`);
    else lines.push(`  - want ${a[i++].trim()}`);
  }
  const more = lines.length > max ? `\n  … ${lines.length - max} more` : "";
  return lines.slice(0, max).join("\n") + more;
}

module.exports = {
  REPO, HUGO, OWNED, NOT_OWNED, fixture, dated, shift, merged, fakeOrpheus, serveDir, deadPort, scratchDir, build,
  serializeInPage, difference,
};
