// A project on the status board folds as it unfolds, in every engine. Imported by status-live.ts,
// so it runs on the front page only, once the page is parsed.
//
// The panel folds by CSS (board.css, "motion"): its grid row shrinks to 0fr. But a browser shuts
// a <details> at once, and WebKit then has nothing left on screen to fold. So a click that would
// shut an open project is held: the project stays open with data-closing, which board.css draws
// as shut in everything that moves, until the fold has ended (or the fold's length and 80ms more,
// whichever comes first). Then open and data-closing go together, after the fold's last frame is
// painted, which changes nothing on screen. A click during the fold lets go of data-closing, and
// the project unfolds from where it was.
// No engine sends transition events for the panel (::details-content), so the end of the plate's
// fade stands for the fold's: the plate fades with the panel, for the same length, on the same
// curve, from the same frame.
// Nothing is held with reduced motion (every state is still) or without ::details-content (the
// panel cannot move): there, as without this script, the browser shuts the project at once.
// One listener on the list, so the guest row chaos.ts adds to it later is held too.

const foldList = document.querySelector<HTMLElement>(".board .rows");
const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");
const panelMoves = CSS.supports("selector(::details-content)");
// each project folding now, and what lets go of it before its fold ends
const folding = new WeakMap<HTMLDetailsElement, () => void>();

// --b-fold in ms ("0.24s" or "240ms")
function foldMs(d: Element): number {
  const v = getComputedStyle(d).getPropertyValue("--b-fold").trim();
  return parseFloat(v) * (v.endsWith("ms") ? 1 : 1000);
}

function fold(d: HTMLDetailsElement): void {
  d.setAttribute("data-closing", "");
  // read after data-closing is set, so the style it forces puts the fold in place at once: an
  // unfold still running is cancelled, and its end is never taken for the fold's
  const ms = foldMs(d);
  let timer = 0;
  let frame = 0;
  const release = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    d.removeEventListener("transitionend", onEnd);
    folding.delete(d);
  };
  const shut = () => {
    release();
    d.removeAttribute("data-closing");
    d.open = false;
  };
  // the fold's last frame is painted with the project still open, and it shuts on the frame after,
  // so open goes between two frames that are the same
  const onEnd = (e: TransitionEvent) => {
    if (e.target !== d || e.propertyName !== "background-color") return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(shut); });
  };
  d.addEventListener("transitionend", onEnd);
  // the fold's transitions start on the next frame, which a busy page may paint late: its length
  // and 80ms more are counted from there
  frame = requestAnimationFrame(() => { timer = window.setTimeout(shut, ms + 80); });
  folding.set(d, release);
}

foldList?.addEventListener("click", (e) => {
  const d = (e.target as Element | null)?.closest?.("summary.row")?.parentElement;
  if (!(d instanceof HTMLDetailsElement)) return;
  const release = folding.get(d);
  if (release) {
    e.preventDefault();
    release();
    d.removeAttribute("data-closing");
  } else if (d.open && panelMoves && !stillMotion.matches) {
    e.preventDefault();
    fold(d);
  }
});
