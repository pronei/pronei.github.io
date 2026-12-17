// The theme switcher behind the nav's "fail over" button (#chaos-breaker). Each press puts the
// whole site in one of the design systems registered in data/chaos.yaml (a skin), never the one
// already on; ✕ ("fail back to the default look") returns it to the portfolio's own look. Per
// tab: the choice is kept in sessionStorage.
//
// A skin is one stylesheet scoped to :root.skin-<name> plus its webfonts, fetched the first
// time it rolls. It re-points the site's variables and adds no markup. One optional extra:
// title / slate, a short arrival card the skin's stylesheet draws (skipped for reduced motion).
//
// It no longer touches the board's statuses: no service is taken down and there is no toast.

import { skins as SKINS, type Skin } from "@params";

const STORE = "chaos3";
const root = () => document.documentElement;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const skinClass = (s: Skin): string => `skin-${s.name}`;

// ── loading: the stylesheet and fonts, once per skin; settles when both are in (fonts get 1.5s) ──
const skinReady = new Map<string, Promise<boolean>>();

function loadSkin(skin: Skin): Promise<boolean> {
  const cached = skinReady.get(skin.name);
  if (cached) return cached;
  const css = new Promise<boolean>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = skin.css;
    link.onload = () => resolve(true);
    link.onerror = () => resolve(false);
    document.head.append(link);
  });
  const fonts = skin.fonts.map((f) => {
    const face = new FontFace(f.family, `url("${f.url}") format("woff2")`, { weight: f.weight, style: f.style, display: "swap" });
    document.fonts.add(face);
    return face.load().catch(() => face); // a failed font just leaves its fallback stack
  });
  const ready = Promise.all([css, Promise.race([Promise.all(fonts), new Promise((r) => setTimeout(r, 1500))])])
    .then(([ok]) => ok);
  skinReady.set(skin.name, ready);
  return ready;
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

async function apply(skin: Skin, announce: boolean): Promise<void> {
  const mine = ++turn;
  document.querySelector(".skin-titlecard")?.remove();
  for (const s of SKINS) root().classList.toggle(skinClass(s), s === skin);
  root().classList.add("chaos-on");
  document.getElementById("chaos-breaker")?.setAttribute("aria-pressed", "true");
  sessionStorage.setItem(STORE, JSON.stringify({ skin: skin.name }));

  const ok = await loadSkin(skin);
  if (mine !== turn || currentSkin() !== skin) return;
  if (announce && ok && (skin.title || skin.slate) && !reducedMotion()) titleCard(skin);
}

// ✕ (#chaos-off): fail back to the default look, the portfolio's own.
function rollback(): void {
  turn++;
  for (const s of SKINS) root().classList.remove(skinClass(s));
  root().classList.remove("chaos-on");
  document.querySelector(".skin-titlecard")?.remove();
  document.getElementById("chaos-breaker")?.setAttribute("aria-pressed", "false");
  sessionStorage.removeItem(STORE);
}

export function toggle(): void {
  const skin = rollSkin(currentSkin());
  if (skin) void apply(skin, true);
}

export function off(): void {
  rollback();
}

export function restore(): void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) || "null") as { skin?: string } | null;
    const skin = SKINS.find((s) => s.name === saved?.skin);
    if (skin) void apply(skin, false);
    else sessionStorage.removeItem(STORE); // a state from the old fault mode, or none
  } catch { /* unreadable state: stay on the portfolio look */ }
}

document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest?.("#chaos-off")) rollback();
});
