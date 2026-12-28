// The theme switcher behind the nav's "fail over" button (#chaos-breaker). Each press puts the
// whole site in one of the design systems registered in data/chaos.yaml (a skin), never the one
// already on; ✕ ("fail back to the default look") returns it to the portfolio's own look. Per
// tab: the choice is kept in sessionStorage, with the skin's stylesheet address and fonts, so that
// look.ts can put the next page in it before that page is painted.
//
// A skin is one stylesheet scoped to :root.skin-<name> plus its webfonts, fetched the first
// time it rolls. It re-points the site's variables and adds no markup. One optional extra:
// title / slate, a short arrival card the skin's stylesheet draws (skipped for reduced motion).
//
// A look lands whole: the one that is on stays until the new one's stylesheet is in, and then they
// change in one step. The button answers at once.
//
// It no longer touches the board's statuses: no service is taken down and there is no toast.

import { skins as SKINS, type Skin } from "@params";
import { trip } from "./tab-order";

const STORE = "chaos3";
// kept for this browser tab, or forgotten; where storage is blocked or full, a look lasts for its page
function keep(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* nothing is kept */ }
}
const root = () => document.documentElement;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const skinClass = (s: Skin): string => `skin-${s.name}`;

// ── loading: the stylesheet and the fonts, once per skin (the fonts get 1.5s) ──
type Load = { css: Promise<boolean>; fonts: Promise<unknown> };
const loads = new Map<string, Load>();

// the skin's stylesheet in this page, if it came: one that is gone (a 404) has no rules
function sheetOf(skin: Skin): HTMLLinkElement | undefined {
  const links = document.querySelectorAll<HTMLLinkElement>(`link[data-skin="${skin.name}"]`);
  return [...links].find((l) => l.sheet?.cssRules.length);
}

// What look.ts put in the page is used, not fetched again. Its stylesheet may be an older one,
// still in the cache after a deploy: it gives way to the skin's own once that is in.
function loadSkin(skin: Skin): Load {
  const begun = loads.get(skin.name);
  if (begun) return begun;
  const old = sheetOf(skin);
  const css = new Promise<boolean>((resolve) => {
    if (old?.getAttribute("href") === skin.css) return resolve(true);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = skin.css;
    link.dataset.skin = skin.name;
    link.onload = () => { old?.remove(); enforce(); resolve(true); };
    link.onerror = () => { link.remove(); loads.delete(skin.name); resolve(false); }; // the next press tries again
    document.head.append(link);
  });
  const faces = skin.fonts.map((f) => {
    const face = new FontFace(f.family, `url("${f.url}") format("woff2")`, { weight: f.weight, style: f.style, display: "swap" });
    const add = () => { document.fonts.add(face); return face.load().catch(() => face); }; // a failed font just leaves its fallback stack
    const same = [...document.fonts].find((x) => x.family === face.family && x.weight === face.weight && x.style === face.style);
    return same ? same.load().catch(add) : add();
  });
  const load = { css, fonts: Promise.race([Promise.all(faces), new Promise((r) => setTimeout(r, 1500))]) };
  loads.set(skin.name, load);
  return load;
}

// ── the title card, styled by the skin's own stylesheet, shown once when it lands ──
function titleCard(skin: Skin): void {
  document.querySelector(".skin-titlecard")?.remove();
  const card = document.createElement("div");
  card.className = "skin-titlecard";
  card.setAttribute("aria-hidden", "true");
  for (const [cls, text] of [["t", skin.title], ["s", skin.slate]]) {
    if (!text) continue;
    const span = document.createElement("span");
    span.className = cls;
    span.textContent = text;
    card.append(span);
  }
  document.body.append(card);
  setTimeout(() => card.remove(), 2700);
}

// ── choosing: each skin by its share, never the one already on ──
function currentSkin(): Skin | null {
  return SKINS.find((s) => root().classList.contains(skinClass(s))) ?? null;
}

function rollSkin(current: Skin | null): Skin | null {
  const pool = SKINS.filter((s) => s !== current);
  const total = pool.reduce((sum, s) => sum + s.chance, 0);
  let r = Math.random() * total;
  for (const s of pool) {
    if (r < s.chance) return s;
    r -= s.chance;
  }
  return pool[pool.length - 1] ?? null;
}

let turn = 0; // a newer press cancels the effects of an older one still loading
let asked: Skin | null = null; // the skin last asked for: on, or still loading

// what a press changes at once, before the look it asks for is in
function ask(skin: Skin | null): void {
  asked = skin;
  root().classList.toggle("chaos-on", !!skin);
  document.getElementById("chaos-breaker")?.setAttribute("aria-pressed", String(!!skin));
  document.querySelector(".skin-titlecard")?.remove();
  document.querySelector(".skin-stations")?.remove();
  keep(STORE, skin && JSON.stringify({ skin: skin.name, css: skin.css, fonts: skin.fonts }));
}

// A skin's stylesheet counts only while the skin is on. Its rules wait for its class, but an
// @view-transition has none: left in force, it would carry the other looks' page changes too.
function enforce(): void {
  for (const l of document.querySelectorAll<HTMLLinkElement>("link[data-skin]")) {
    if (l.sheet) l.sheet.disabled = !root().classList.contains(`skin-${l.dataset.skin}`);
  }
}

// The change itself, in one step: this skin's class on :root, or none.
function wear(skin: Skin | null): void {
  const on = root().classList;
  const old = [...on].filter((c) => c.startsWith("skin-")); // one this build no longer has goes too
  if (old.join() === (skin ? skinClass(skin) : "")) return;

  // The page may have only just come in, by moves of the old look. The new look must not play them
  // again, so they end here: a view transition, data-arrival (look.ts), data-move and data-from (tabs.ts).
  const change = document.activeViewTransition;
  change?.ready.catch(() => {}); // skipping rejects it, and nothing else listens
  change?.skipTransition();
  const running = new Set(document.getAnimations());
  delete root().dataset.arrival;
  document.querySelector(".top nav")?.removeAttribute("data-move");
  document.querySelector(".top nav [data-from]")?.removeAttribute("data-from");

  on.remove(...old);
  if (skin) on.add(skinClass(skin));
  enforce();

  // One step: what would fade from the old look to the new is ended. So is an entrance that
  // data-arrival held still, which has its length back and would go on from where it would be by
  // now. An animation that begins with the new look has no start time yet, and plays.
  for (const a of document.getAnimations()) {
    if (running.has(a) || a.effect?.getComputedTiming().endTime === Infinity) continue; // one without end cannot be ended
    if (a instanceof CSSTransition || a.startTime !== null) a.finish();
  }
}

async function apply(skin: Skin, announce: boolean): Promise<void> {
  const mine = ++turn;
  ask(skin);
  const load = loadSkin(skin);
  const came = await load.css;
  if (mine !== turn) return;
  if (!came) return ask(currentSkin()); // no stylesheet: the look that is on stays
  wear(skin);
  await load.fonts;
  if (mine === turn && announce && (skin.title || skin.slate) && !reducedMotion()) titleCard(skin);
}

export function toggle(): void {
  const skin = rollSkin(asked);
  if (skin) void apply(skin, true);
}

// ✕ (#chaos-off): fail back to the default look, the portfolio's own.
export function off(): void {
  turn++;
  wear(null);
  ask(null);
}

// The page put in the look the tab keeps, whatever it has on: that look already (look.ts), none, or
// another (a page the back/forward cache brought back as it was left).
export function restore(): void {
  let name: string | undefined;
  try {
    name = (JSON.parse(sessionStorage.getItem(STORE) || "null") as { skin?: string } | null)?.skin;
  } catch { /* unreadable: the default look */ }
  const on = currentSkin();
  if (on && !sheetOf(on)) wear(null); // look.ts put its class on, but the stylesheet is gone
  const skin = SKINS.find((s) => s.name === name);
  if (skin) void apply(skin, false);
  else off(); // none kept, or one this build does not have
  // by the first frame it is known whether a view transition carries the change
  if (!arrived) requestAnimationFrame(() => {
    if (root().dataset.arrival === "cut") stations(currentSkin(), new URL(document.referrer).pathname, location.pathname);
  });
  arrived = true;
}

// ── the page change, for a look that asks for a view transition ──
// Chromium without a GPU (a virtual machine, a remote desktop) cannot keep up with one over a look's
// glass and grain: the screen goes black for a third of a second. It gets the change Safari and Firefox
// get. The answer is kept for the browser tab, since asking takes a few milliseconds.
function hasGpu(): boolean {
  let answer: string | null = null;
  try { answer = sessionStorage.getItem("gpu"); } catch { /* asked again */ }
  if (!answer) {
    answer = document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true }) ? "yes" : "no";
    keep("gpu", answer);
  }
  return answer === "yes";
}

// The names of the tabs a page change passes, as a train passes stations. In a view transition they
// belong to the page being left, whose picture carries them; elsewhere the page that arrives shows them.
let arrived = false;
function stations(skin: Skin | null, from: string, to: string): void {
  const passed = trip(from, to)?.passed ?? [];
  if (!skin?.stations || !passed.length || reducedMotion()) return;
  const strip = document.createElement("div");
  strip.className = "skin-stations";
  strip.setAttribute("aria-hidden", "true");
  strip.append(...passed.map((name) => Object.assign(document.createElement("span"), { textContent: name })));
  strip.addEventListener("animationend", () => strip.remove());
  document.body.append(strip);
}

addEventListener("pageswap", (e) => {
  if (!e.viewTransition) return;
  if (hasGpu()) {
    root().dataset.leaving = ""; // for a look that moves the page left and the new one apart
    const to = e.activation?.entry?.url;
    if (to) stations(currentSkin(), location.pathname, new URL(to).pathname);
    return;
  }
  e.viewTransition.ready.catch(() => {}); // skipping rejects it, and nothing else listens
  e.viewTransition.skipTransition();
});
// the picture is taken by now, and Back must find the page as it was
addEventListener("pagehide", () => {
  delete root().dataset.leaving;
  document.querySelector(".skin-stations")?.remove();
});
