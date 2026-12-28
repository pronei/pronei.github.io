// Counts a page view, and a click on a header tab, with the visits worker (workers/visits). It keeps
// nothing in the browser and sends no cookie: the page's path, where the visitor came from (a host
// name, or the name a link was tagged with, ?from=name or ?utm_source=name), and the tab's name.
// /#visits-off stops counting the browser that opens it, and /#visits-on starts again; that choice is
// the one thing stored, and only for whoever makes it.

import { endpoint } from "@params";

const OFF = "visits-off";

function choose(): boolean {
  const pick = location.hash.slice(1);
  try {
    if (pick === OFF) localStorage.setItem(OFF, "1");
    else if (pick === "visits-on") localStorage.removeItem(OFF);
    else return localStorage.getItem(OFF) === null;
  } catch { return true; } // a browser that blocks storage cannot be left out
  history.replaceState(history.state, "", location.pathname + location.search);
  alert(pick === OFF ? "This browser is no longer counted." : "This browser is counted again.");
  return false;
}

// undefined for a page reached from this site: it has no origin of its own
function from(): string | undefined {
  const q = new URLSearchParams(location.search);
  const tag = q.get("from") || q.get("utm_source");
  if (tag) return tag;
  if (!document.referrer) return "";
  const page = new URL(document.referrer);
  return page.origin === location.origin ? undefined : page.hostname;
}

const send = (hit: { kind: "view" | "tab"; what: string; from?: string }) => {
  navigator.sendBeacon(`${endpoint}/hit`, JSON.stringify(hit));
};

// a local build is not the site, unless its worker is local too
const local = (host: string) => /^(localhost|127\.0\.0\.1)$/.test(host);
const astray = local(location.hostname) && !local(new URL(endpoint).hostname);

if (choose() && !astray && !navigator.webdriver) {
  const visit = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (visit?.type !== "reload") send({ kind: "view", what: location.pathname, from: from() });
  document.querySelectorAll<HTMLAnchorElement>(".top nav a").forEach((a) => {
    a.addEventListener("click", () => send({ kind: "tab", what: a.textContent?.trim() ?? "" }));
  });
}
