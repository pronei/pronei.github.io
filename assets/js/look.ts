// The look kept for this tab, put on before the page is painted. Inlined in <head> on every page,
// after the site's own styles (layouts/_partials/head.html). chaos.ts keeps the record it reads
// (sessionStorage, "chaos3"): the skin's name, its stylesheet's address and its fonts, so the
// page's HTML carries nothing about the skins. Once chaos.ts is loaded it takes over the
// stylesheet (data-skin) and the fonts from here.
//
// The stylesheet's <link> goes through document.write, because only a stylesheet the parser
// inserts holds back both the first paint and the scripts after it in every browser, and tabs.ts
// measures the tabs right after the header. The element is built with the DOM and written as its
// outerHTML, so nothing from storage is written as raw markup.
//
// A page in a look that was reached from another page of this site also carries data-arrival on
// :root, from before its first paint, for the look to bring the page in by: "cut", or "dissolve"
// when the browser carries the change in a view transition (Chromium, where the look's stylesheet
// asks for one). It stays until the look changes (chaos.ts).

import type { SkinFont } from "@params";

const root = document.documentElement;

try {
  const kept = JSON.parse(sessionStorage.getItem("chaos3") || "null") as { skin: string; css?: string; fonts: SkinFont[] } | null;
  if (kept?.css) { // a record with the name alone is left to chaos.ts, which knows the rest
    root.classList.add(`skin-${kept.skin}`, "chaos-on");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = kept.css;
    link.dataset.skin = kept.skin;
    document.write(link.outerHTML);
    const visit = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (visit?.type === "navigate" && document.referrer.startsWith(`${location.origin}/`)) root.dataset.arrival = "cut";
    for (const f of kept.fonts) {
      const face = new FontFace(f.family, `url("${f.url}") format("woff2")`, { weight: f.weight, style: f.style, display: "swap" });
      document.fonts.add(face);
      face.load().catch(() => {}); // a failed font just leaves its fallback stack
    }
  }
} catch { /* unreadable: the default look */ }

addEventListener("pagereveal", (e) => {
  if (e.viewTransition) root.dataset.arrival = "dissolve";
});
