// The theme switcher behind the nav's "fail over" button (#chaos-breaker). Each press puts the
// whole site in one of the design systems registered in data/chaos.yaml (a skin), never the one
// already on; ✕ ("fail back to the default look") returns it to the portfolio's own look. Per
// tab: the choice is kept in sessionStorage.
//
// A skin is one stylesheet scoped to :root.skin-<name> plus its webfonts, fetched the first
// time it rolls. It re-points the site's variables and adds no markup. Two optional extras:
// - title / slate: a short arrival card the skin's stylesheet draws (skipped for reduced motion)
// - guest: an HTML fragment Hugo builds (assets/status/guest.html) that is appended to the
//   status board while the skin is on: the Belladonna entry.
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

// ── the guest entry: fetched with the skin, appended last, removed on the way out ──
const guestHtml = new Map<string, Promise<string | null>>();

function fetchGuest(skin: Skin): Promise<string | null> {
  if (!skin.guest) return Promise.resolve(null);
  let p = guestHtml.get(skin.name);
  if (!p) {
    p = fetch(skin.guest).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    guestHtml.set(skin.name, p);
  }
  return p;
}

function tallyHead(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".board .tally-head");
}

function setTally(projects: number, services: number): void {
  const head = tallyHead();
  if (head) head.textContent = `${projects} projects · ${services} services`;
}

function addGuest(html: string, arriving: boolean): void {
  const rows = document.querySelector(".board .rows");
  if (!rows || rows.querySelector(":scope > .guest")) return;
  const tpl = document.createElement("template");
  tpl.innerHTML = html.trim();
  const li = tpl.content.firstElementChild as HTMLElement | null;
  if (!li) return;
  if (arriving) li.classList.add("arriving"); // the skin's stylesheet times the entrance after its title card
  rows.append(li);
  const head = tallyHead();
  if (head) {
    const n = li.querySelectorAll(".svc:not(.repo)").length;
    setTally(Number(head.dataset.projects) + 1, Number(head.dataset.services) + n);
  }
}

function removeGuest(): void {
  document.querySelectorAll(".board .rows > .guest").forEach((el) => el.remove());
  const head = tallyHead();
  if (head) setTally(Number(head.dataset.projects), Number(head.dataset.services));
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
  removeGuest();
  for (const s of SKINS) root().classList.toggle(skinClass(s), s === skin);
  root().classList.add("chaos-on");
  document.getElementById("chaos-breaker")?.setAttribute("aria-pressed", "true");
  sessionStorage.setItem(STORE, JSON.stringify({ skin: skin.name }));

  const [ok, guest] = await Promise.all([loadSkin(skin), fetchGuest(skin)]);
  if (mine !== turn || currentSkin() !== skin) return;
  const card = announce && ok && !!skin.title && !reducedMotion();
  if (card) titleCard(skin);
  if (guest) addGuest(guest, card);
}

// ✕ (#chaos-off): fail back to the default look, the portfolio's own.
function rollback(): void {
  turn++;
  for (const s of SKINS) root().classList.remove(skinClass(s));
  root().classList.remove("chaos-on");
  document.querySelector(".skin-titlecard")?.remove();
  removeGuest();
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
