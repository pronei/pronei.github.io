// Which tab of the header the visitor came from, so that a look can move its mark from there to the
// tab they picked. Every tab is a page load, so the move is made on the page that arrives, on its
// own header, by a CSS animation that starts with its first painted frame. Nothing holds the click
// back. This script draws nothing: each look draws its own move, the default one in header.css.
//
// It is inlined right after the header (layouts/baseof.html), so it runs once the tabs are parsed
// and before the first paint. A file would let the browser paint the header while it loads: the
// mark would stand on the new tab, then jump back to set off.
//
// The contract with the looks:
// - The mark a look moves is the current tab's ::after. At rest it is plain CSS, so it is there
//   without JavaScript. header.css gives every tab position: relative.
// - A page reached by a link from another page of this site, when the tab left is not the tab here,
//   carries these from before its first paint, for one second:
//     on .top nav       data-move="slide", from one tab to another
//                       data-move="in", to a tab from a page with none, such as Home
//                       data-move="out", from a tab to a page with none
//                       for a slide, --tab-dx and --tab-dy (how far the tab left stands from the
//                       current tab) and --tab-w (its width), in px
//     on the tab left   data-from
//   A reload, Back, Forward, a page opened directly or from another site, and a change within one
//   tab (a project to /projects/) carry nothing.
// - A move ends in the element's plain style, so with animation: none (reduced motion) everything
//   is right at once. The mark drawn for "out" cannot be seen without its animation.
// - A look with no rule for these moves nothing: the new tab is marked at once.
// - :root carries data-dir, "fwd" or "back", when the page left has another place in the tabs' order
//   (tab-order.ts), for a look that brings the page in from that side. It stays. When the browser
//   carries the change in a view transition it is set for Back and Forward too.

import { trip } from "./tab-order";

// the path of the page of this site whose link led here, or "" when none did
function pathLeft(): string {
  const visit = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (visit?.type !== "navigate" || !document.referrer) return "";
  const page = new URL(document.referrer);
  return page.origin === location.origin ? page.pathname : "";
}

function announce(nav: HTMLElement, path: string): void {
  const tabs = [...nav.querySelectorAll("a")];
  const here = tabs.find((a) => a.getAttribute("aria-current") === "page");
  // a project's page belongs to the projects tab, as in nav.html: its path begins with the tab's
  const left = tabs.find((a) => path.startsWith(a.pathname));
  if (left === here) return;
  let frame = 0;
  if (left && here) {
    const measure = () => {
      const a = left.getBoundingClientRect();
      const b = here.getBoundingClientRect();
      nav.style.cssText = `--tab-dx:${a.left - b.left}px;--tab-dy:${a.top - b.top}px;--tab-w:${a.width}px`;
    };
    measure();
    // and once more as the first frame is drawn: a webfont that came in since has moved the tabs
    frame = requestAnimationFrame(measure);
  }
  left?.setAttribute("data-from", "");
  nav.setAttribute("data-move", left && here ? "slide" : here ? "in" : "out");
  // longer than any look's move; a look put on after that has nothing left to play
  setTimeout(() => {
    cancelAnimationFrame(frame);
    left?.removeAttribute("data-from");
    nav.removeAttribute("data-move");
    nav.removeAttribute("style");
  }, 1000);
}

// Hugo writes the theme button unpressed; it is pressed when a look is on. This comes before the
// tabs are measured: measuring settles the button's style, and it would then fade to pressed.
const on = document.documentElement.classList.contains("chaos-on");
document.getElementById("chaos-breaker")?.setAttribute("aria-pressed", String(on));

const nav = document.querySelector<HTMLElement>(".top nav");
const path = pathLeft();
if (nav && path) announce(nav, path);

function face(from: string): void {
  const dir = trip(from, location.pathname)?.dir;
  if (dir) document.documentElement.dataset.dir = dir;
  else delete document.documentElement.dataset.dir;
}
if (path) face(path);
addEventListener("pagereveal", (e) => {
  if (!e.viewTransition) return;
  const from = window.navigation?.activation?.from?.url;
  face(from ? new URL(from).pathname : path);
});
