// The order of the header's tabs, for a look that brings a page in from the side it lies on
// (tabs.ts sets the side, chaos.ts names the tabs passed on the way). Home has no tab and comes
// first. A project's page counts as the projects tab.

export type Trip = { dir: "fwd" | "back"; passed: string[] };

// from one page of the site to another; null within one tab, or for a page with no place in the order
export function trip(from: string, to: string): Trip | null {
  const tabs = [...document.querySelectorAll<HTMLAnchorElement>(".top nav a")];
  const place = (path: string) => (path === "/" ? 0 : tabs.findIndex((a) => path.startsWith(a.pathname)) + 1 || -1);
  const a = place(from), b = place(to);
  if (a < 0 || b < 0 || a === b) return null;
  // the tabs strictly between, in the order they are passed
  const passed = tabs.slice(Math.min(a, b), Math.max(a, b) - 1).map((t) => t.textContent ?? "");
  return a < b ? { dir: "fwd", passed } : { dir: "back", passed: passed.reverse() };
}
