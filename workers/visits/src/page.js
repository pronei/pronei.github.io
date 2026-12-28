// The worker's three pages, as strings. There is no script in them, and no inline style attribute:
// the content security policy allows the one stylesheet and nothing else.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString("en-US");
const count = (n, one) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;
const date = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const regions = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code) {
  if (code === "T1") return "Tor";
  try { return (code && code !== "XX" && regions.of(code)) || "unknown"; } catch { return "unknown"; }
}

const CSS = `
:root { color-scheme: dark; --ground: #0d0f11; --card: #141619; --line: #2a2e33; --ink: #eceef0; --mute: #a3a9b0; --bar: #3987e5; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 960px; padding: 24px 16px 48px; background: var(--ground); color: var(--ink); font: 14px/1.5 ui-monospace, Menlo, Consolas, monospace; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin-bottom: 20px; }
h1 { font-size: 18px; margin: 0; } h2 { font-size: 13px; font-weight: 600; margin: 0 0 10px; color: var(--mute); }
nav { display: flex; gap: 4px; margin-right: auto; }
a { color: var(--ink); } nav a { padding: 6px 12px; border-radius: 6px; text-decoration: none; color: var(--mute); }
nav a:hover { color: var(--ink); } nav a[aria-current] { background: var(--line); color: var(--ink); }
button, input { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 6px; padding: 7px 12px; }
button { cursor: pointer; } button:hover { background: var(--line); }
:focus-visible { outline: 2px solid var(--bar); outline-offset: 2px; }
section { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; min-width: 0; }
.totals { display: flex; flex-wrap: wrap; gap: 4px 32px; margin: 0 0 14px; } .totals b { color: var(--ink); font: 600 30px/1.2 system-ui, sans-serif; } .totals span { color: var(--mute); }
.lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 14px; margin-top: 14px; }
svg { display: block; width: 100%; } .chart { height: 160px; } .chart rect { fill: var(--bar); } .chart .hit { fill: transparent; }
.chart g:hover .hit { fill: #ffffff14; } .axis { display: flex; justify-content: space-between; color: var(--mute); font-size: 12px; margin-top: 6px; }
table { width: 100%; border-collapse: collapse; } th { text-align: left; color: var(--mute); font-weight: 400; } td { padding: 3px 0; overflow-wrap: anywhere; }
td:last-child, th:last-child { text-align: right; padding-left: 12px; font-variant-numeric: tabular-nums; }
.sub td:first-child { padding-left: 20px; color: var(--mute); }
details { margin-top: 12px; } summary { cursor: pointer; color: var(--mute); } .note, .empty { color: var(--mute); } .note { font-size: 12px; margin-top: 20px; }
.key { max-width: 360px; margin: 18vh auto 0; } .key form { display: flex; gap: 8px; margin-top: 12px; } .key input { flex: 1; min-width: 0; } .bad { color: #ff9a8f; }
`;
const shell = (nonce, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>visits</title><style nonce="${nonce}">${CSS}</style></head><body>${body}</body></html>`;

export const login = (nonce, error = "") => shell(nonce, `<main class="key"><h1>visits</h1>
<form method="post" action="/login"><input type="password" name="key" aria-label="key" placeholder="key" autocomplete="current-password" required autofocus><button>open</button></form>
${error && `<p class="bad" role="alert">${esc(error)}</p>`}</main>`);

export const unset = (nonce, min) => shell(nonce, `<main class="key"><h1>visits</h1><p>No key is set, or it is shorter than ${min} characters, so this page stays shut. workers/visits/README.md says how to set one.</p></main>`);

function chart(series) {
  const top = Math.max(1, ...series.map((d) => d.n));
  const step = 960 / series.length;
  const w = Math.min(step - 2, 48);
  const bars = series.map(({ day, n }, i) => {
    const h = (n / top) * 148;
    const x = i * step;
    return `<g><title>${date(day)}: ${count(n, "visitor")}</title><rect class="hit" x="${x}" y="0" width="${step}" height="150"/>${n ? `<rect x="${x + (step - w) / 2}" y="${150 - h}" width="${w}" height="${h}"/>` : ""}</g>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 960 150" preserveAspectRatio="none" role="img" aria-label="visitors a day, at most ${top}">${bars}</svg>
<div class="axis"><span>${date(series[0].day)}</span><span>busiest day: ${num(top === 1 && !series.some((d) => d.n) ? 0 : top)}</span><span>${date(series.at(-1).day)}</span></div>
<details><summary>as a table</summary><table><tr><th>day (UTC)</th><th>visitors</th></tr>${series.map((d) => `<tr><td>${date(d.day)}</td><td>${num(d.n)}</td></tr>`).reverse().join("")}</table></details>`;
}

const row = (name, n, cls = "") => `<tr${cls && ` class="${cls}"`}><td>${esc(name)}</td><td>${num(n)}</td></tr>`;
const list = (title, unit, rows) => `<section><h2>${title}</h2>${rows ? `<table><tr><th></th><th>${unit}</th></tr>${rows}</table>` : `<p class="empty">nothing yet</p>`}</section>`;
const plain = (rows) => rows.map((r) => row(r.name, r.n)).join("");

export function page(nonce, c, site) {
  const where = c.countries.map((r) => row(countryName(r.name), r.n)
    + (r.name === "US" ? c.states.map((s) => row(s.name || "state unknown", s.n, "sub")).join("") : "")).join("");
  return shell(nonce, `<header><h1>visits</h1>
<nav aria-label="range">${[7, 30, 90].map((d) => `<a href="/?days=${d}"${d === c.days ? ' aria-current="page"' : ""}>${d} days</a>`).join("")}</nav>
<form method="post" action="/logout"><button>sign out</button></form></header>
<main><section><p class="totals"><span><b>${num(c.visitors)}</b> visitor${c.visitors === 1 ? "" : "s"}</span><span><b>${num(c.views)}</b> page view${c.views === 1 ? "" : "s"}</span></p>${chart(c.series)}</section>
<div class="lists">${list("from", "visitors", plain(c.from))}${list("where", "visitors", where)}${list("tabs clicked", "clicks", plain(c.tabs))}${list("pages", "views", plain(c.pages))}</div>
<p class="note">Days are UTC. A visitor counts once a day, so someone who returns on another day counts again. A place is a guess from the address. Links tagged <code>?from=name</code> show up under that name.<br>
This browser: <a href="${esc(site)}/#visits-off">stop counting it</a> or <a href="${esc(site)}/#visits-on">count it again</a>.</p></main>`);
}
