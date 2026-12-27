// Shape of the build-time data Hugo's js.Build injects as "@params" into status-live.ts
// (built in layouts/_partials/status-live-params.html). chaos.ts gets its own "@params" from
// another js.Build call (params.d.ts); tsc merges the two declarations into one module, so each
// script imports only its own name: chaos.ts `skins`, status-live.ts `live`.
declare module "@params" {
  // status-words.html: "%d"/"%s" are filled in order; checkedAt, lkTime and lkDate are Go time
  // layouts (2006 01 02 15 04) ending in "UTC"
  export type LiveWords = {
    state: { ok: string; down: string; degraded: string; unknown: string };
    tally: { down: string; degraded: string; up: string; noisy: string; failing: string; build: string; builds: string; known: string; sep: string };
    since: string; asOf: string; checkedAt: string; rollup: string;
    lastKnown: string; missed: string; missedAt: string; lkTime: string; lkDate: string; errors: string;
    pct: { title: string; q: string };
    requests: { one: string; n: string; k: string; kTenths: string; m: string; mTenths: string };
    lat: { unit: string; dash: string; none: string };
    strip: { label: string; sep: string; ok: string; slow: string; down: string; none: string; yet: string };
    sum: { all: string; slots: string; sep: string; ok: string; slow: string; down: string; none: string };
    slow: { p95: string; ms: string; s: string; tenths: string };
  };
  export const live: {
    url: string; // "" when Orpheus has no address: nothing is fetched
    at: string; // the built snapshot's generatedAt
    slot: number; slotDefault: number; // seconds
    failing: string; // a failing build chip's data-status
    words: LiveWords;
  };
}
