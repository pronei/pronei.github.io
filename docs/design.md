# Portfolio design — approved 2026-06-09

## Intent

A portfolio for a distributed-systems engineer whose stated design language is
"no-nonsense: simplicity, performance, ease of use", with a quirk that is actually his:
he injects faults into distributed systems for a living and names everything after Greek
mythology. The 2024–2026 portfolio meta-review consensus shaped the constraints: text-first
beats flashy for backend engineers; concrete metrics and architecture thinking signal
credibility; the cardinal sins are heavy unoptimized hero images, text-over-photo contrast
failures, scroll-jacking, and broken links.

## Decisions (user-approved)

| Axis | Decision | Why |
|---|---|---|
| Framework | **Hugo** (extended, single binary) | User choice; zero npm forever; `images.Colors` makes the theming pipeline dependency-free |
| Identity | **Chaos-engineering theme** | Homepage is a status page; visitors can fail the site over to another look and back (presentation-only); mythology naming surfaced on project plaques |
| Chatbot | **⌘K "ask an agent" via a Cloudflare Workers AI proxy** (`workers/oracle`, free tier) | v1 was BYO-Anthropic-key (removed 2026-06-09); a keyless free model was the ask — see `workers/oracle/README.md` for the research verdict. Grounded via build-generated /llms-full.txt (context stuffing — no RAG at ~15KB) |
| Backgrounds | **Generated placeholders** | Three procedural images (numpy, committed script) prove the palette pipeline; user swaps in photos whenever |

## Architecture

- **Theming**: `scripts/palette.py` (oklab k-means, Material-style scoring, WCAG-snapped
  tones) writes `data/palettes.yaml`; `theme.html` emits it as CSS custom properties
  inline *after* the stylesheet. The original `images.Colors` template heuristic was
  removed in Sept 2026 — a missing palette entry is now a build error.
  Per-page override via `background:` front matter, cached per image with `partialCached`.
- **Type**: Departure Mono (22KB woff2, OFL) for display/labels — the terminal-native
  voice; system sans for body; `ui-monospace` inline. No other downloads.
- **JS policy**: nothing loads until interaction, with one exception: the front page's status
  board script (`status-live.ts`, which imports `board-fold.ts`; ~12KB, 5KB gzipped), a module.
  As soon as the page is parsed it prints the board's times in the visitor's zone and listens
  for a project's fold; its refresh starts at idle. The board is whole without it. The theme
  button's switcher (`chaos.ts`, ~6.5KB, about half of it the skin list) and the palette/oracle
  (~4KB) are esbuild-bundled TS (`js.Build`, `format: esm`) behind dynamic imports. Two small
  scripts are inlined in every page, because they have to run before its first paint:
  `look.ts`, in the head, puts on the look the tab keeps, and `tabs.ts`, after the header, says
  which tab the visitor came from. The skins come from `data/chaos.yaml` via `@params` (typed
  in `assets/js/params.d.ts`), validated in `chaos-params.html`. Each skin is a whole design
  system: a stylesheet scoped to `:root.skin-<name>` built with `css.Build`, plus fonts
  registered through the FontFace API. Both are fingerprinted at build time and fetched the
  first time the skin is chosen.
- **Design system (Nov 2026)**: five primitives in `primitives.css` (`label`, `tile` + `tile-hover`,
  `chip` + `chip-accent`, `btn` + `btn-ghost`/`btn-solid`, `steps`) and three scales in `tokens.css`
  (radius sm/md/lg/xl, accent tint 1/2/3, dur-fast/dur/ease). Before this the same tile, label,
  chip and button were specified five times with 11 radii and 13 tint percentages between them.
  Component files add layout only; the belladonna skin restyles the primitives, not the copies.
- **CSS**: one file per component under `assets/css/components/`, bundled by `css.Build`
  (Hugo ≥ 0.158, esbuild) from the `@import` index in `main.css`. Import order is the
  cascade: preferences, responsive and print stay last.
- **Status board (Dec 2026)**: the front page's board replaced the "current workloads" card
  and `data/now.json` (written by `scripts/update_now.py` from the GitHub API and committed
  by the workflow; both removed). Hugo fetches Orpheus's public snapshot at build time
  (`status-data.html`), falling back to the copy the site last published (`/status.json`),
  then to the sample in `data/status.fallback.json`, drawn as "status unknown". A failed
  fetch never fails the build; a `schemaVersion` other than 1 does. The snapshot used is
  published unchanged at `/status.json` (never the sample), and feeds `/llms.txt` and
  `/llms-full.txt`.
  Between builds `status-live.ts` re-fetches the snapshot at idle and then at most once a
  minute while the tab is visible; it applies only a 200 that parses, with `schemaVersion`
  1 and a newer `generatedAt`, and updates only what the built board already has a place
  for (statuses, latencies, strips, roll-ups, the headline and the tally's status words,
  the time on the "as of" line, the unknown state by the visitor's clock). Every absolute
  time on the board is a `<time>` Hugo writes in UTC; the script prints each in the
  visitor's zone, named in English, and leaves one it cannot read as built. Its words come
  from Hugo through `@params` (`status-words.html`); `tests/status-live` checks it against
  Hugo's own builds. `board-fold.ts` holds a project open (`data-closing`) while it folds, so
  it folds in every engine; meanwhile `board.css` and each skin draw it as shut in everything
  that moves (`details[open]:not([data-closing])`). The board lays itself out by its own
  width (container queries): full width, a middle tier from 613 to 867px of content where
  the "fresh" column gives way to the signal, and the phone layout at 612px and under.
- **Grounding**: `/llms.txt` (index) and `/llms-full.txt` (full corpus) are Hugo output
  formats of the home page — regenerated every build from the same content the humans see.
- **Accessibility**: reduced-motion disables all animation including the glitch;
  reduced-transparency solidifies the glass; keyboard focus rings use the derived accent;
  the theme button's title cards are `aria-hidden` decoration.

- **Between tabs (Dec 2026)**: every tab is a page load, so a move between two tabs is made by
  the page that arrives, as a CSS animation on its real header, which starts with its first
  painted frame. `tabs.ts` only says which tab the visitor came from; each look draws its own
  move from that, on the current tab's `::after`. A view transition was ruled out for the mark:
  Safari and Firefox stop blurring `backdrop-filter` while any runs (WebKit bug 302256), and
  the site's cards are glass. Belladonna uses one for the page itself, but only in Chromium
  with a GPU: it keeps the blur, but without a GPU the screen went black for a third of a
  second in half of the changes. For the same reason nothing that holds a glass card is named,
  filtered or faded. Caltrip and Manteion have solid cards, so blur is no concern there, but
  they too use one only in Chromium: what it looks like in Safari could not be checked.

## Known trade-offs

- The default look is dark-only (photo background + frosted glass): the palette pipeline
  derives dark-scheme roles only. GrepThink, the one light look, is a skin with its own
  stylesheet; a light default would need its own surface derivation pass.
- The board's rows, repository facts and drift change only when the site rebuilds (every
  6 hours, on a dispatch, or on a push); the browser refresh updates statuses and numbers
  only.
- The cadence tooltip on "powered by orpheus" answers hover and keyboard focus only; a touch
  screen reads the cadence on the Orpheus page. Without JavaScript, WebKit shuts a project at
  once where Chromium still folds it by CSS.
- Palette extraction needs macOS (`sips`) — CI can't generate palettes, it can only
  refuse to build without them. Grayscale photos fall back to the default teal hue.
- The oracle depends on one external deployable (the Cloudflare Worker); if it's down the
  palette degrades to search-only with an error line rather than breaking.

## Verification performed

Hugo build clean (no warnings, ~110ms). Screenshots: home, projects, cv, mobile (375px).
Chaos (the June fault mode, replaced in Dec 2026, see below): engage → victim row down +
toast + title prefix + state change; rollback restores; state survives reload via
sessionStorage. Oracle: ⌘K ask-mode opens, streams from the Worker when deployed, shows a
graceful offline/404 line otherwise.
Theme swap: switching `background` to signal-dusk re-derived every accent to amber.

## Later changes

- 2026-06-10 — status board generated from real GitHub activity; chaos v3; ⌘K palette + Workers AI oracle.
- 2026-09-07 — board froze because GitHub auto-disables `schedule` after 60 idle days; workflow now commits the status data back (keepalive) and polls every 6h; `repository_dispatch` receiver added.
- 2026-12-04 — the nav button is relabelled "fail over" (✕: "fail back to the default look"). It no longer injects a fault: each press switches the site to one of four skins (belladonna, grepthink, caltrip, manteion), kept per tab in sessionStorage; nothing on the board goes down and there is no toast.
- 2026-12-04 — the "current workloads" card is replaced by the designed status board, built
  from Orpheus's snapshot at build time and brought up to date in the browser between
  builds (see Architecture). `data/now.json`, `data/ci.toml` and `scripts/update_now.py` are
  gone; the workflow keeps its 6-hourly schedule and keepalive commit.
- 2026-12-04 — the board's projects unfold and fold (WebKit shuts them at once), and an open
  one no longer drops 5px. Hover cards wait 0.3s, then rise and fade in, opaque and above the
  rows under them (they were painted under those rows).
- 2026-12-04 — a polish of the board, and of the repository around it. The foot reads "as of"
  the snapshot's time, and every absolute time on the board is printed in the visitor's zone
  once the script runs (UTC without it). The cadence line became a tooltip on "powered by
  orpheus", which now links an Orpheus page (`content/projects/orpheus.md`) that states the
  cadence in words. A project folds as it unfolds in every engine (`board-fold.ts`), its caret
  turns over in place, and the rows rise once on load. The endpoint card is a small card on
  the service's name. Between the phone layout and full width, where the signal used to spill
  over the "fresh" column, a middle tier makes that column give way. Nav links no longer shake
  under a skin. The deploy's token reads by default and each job asks for what it uses; its
  actions are pinned to commits, Dependabot proposes updates weekly, a pull request runs the
  gates (`.github/workflows/check.yml`), and `SECURITY.md` says where to report. `AGENTS.md`
  is for coding agents. A guest document with a stale service, slow marks or a stale
  repository failed the whole build with Hugo 0.170.1, and by Hugo's source with CI's 0.166.0
  too (that version was not run), because from 0.154 Hugo makes a `with` on a partial call a
  partial decorator, which fails in the guest fragment's partials; the templates now assign a
  partial's result first, the rule `AGENTS.md` states and a scan in CI enforces.
- 2026-12-16 — the Belladonna skin no longer shows "Atropa belladonna" on its title card,
  which keeps its slate line, or adds a guest row for mxxbelladonna.com to the board. Only
  that skin had a guest row, so its fragment, its fetches at build time and in the browser,
  and its checks are gone too. The site no longer reads Orpheus's
  `/v1/public/status/belladonna`.
- 2026-12-26 — going from one header tab to another is animated, each look in its own way,
  from its own design system: the default look's underline slides, Belladonna's accent box
  travels, GrepThink's pill settles in with a small slide, Caltrip's wash opens like doors,
  Manteion's row lights up in place. In Belladonna the page glides in the tabs' order while
  the names of the tabs passed sweep by. That is the page change its site had in August 2026,
  chosen over the camera grammar of the design system's later versions. GrepThink's page
  comes in by a halving stagger, Caltrip's departs and arrives, and Manteion's slides in like
  its side panel. A skin is now on before a page is first painted: once GitHub Pages'
  ten-minute cache had run out, 6 to 13 frames of every page change showed the default look.
  A look put on by a press lands whole, when its stylesheet is in, and Back and Forward come
  back in the look the tab is in. The photograph is decoded with the paint, so a page change
  no longer shows a few dark frames without it.
- 2026-12-26 — the endpoint card lists a service's traced routes (`traffic` in Orpheus's
  document: real requests over 7 days, not probes) under its endpoints. A route has a request
  count and percentiles, and no mark or status word: it has no up or down, and an empty mark
  would read as "unknown". The count stands in the status column, so the percentiles line up
  with the endpoints'. The head and the button still count endpoints and probes alone; a
  service with routes and no endpoint gets a button that counts routes ("3 routes") and a head
  that says "7 days", since no row in that card is a probe's. Stale figures take a "last known"
  line over the routes, not on each. A card with routes may be 600px wide, not 440px, which cut
  every label short. The browser refresh writes a route's percentiles, though not a service's or
  an endpoint's: a count and percentiles from two different reads would not describe the same
  requests. Without `traffic` the board is byte for byte what it was.
- 2026-12-27 — a phone's header is two rows: the name with the buttons at its right, then the
  tabs. Tabs and buttons shared one wrapping row, so "search" stood among the tabs and "fail
  over" alone on a third row, or not, by the width and the look. Search is an icon there, and its
  ⌘K hint is gone. The keyboard still goes through the tabs before the buttons, as it does on a
  wide screen.
- 2026-12-27 — the site counts its visitors (`workers/visits`): views, where from, country and US
  state, and header tab clicks, over 7, 30 and 90 days, on a page behind a key. The page is the
  worker's, since GitHub Pages can keep nothing private. Cloudflare's own Web Analytics has no US
  states and no click events, and Analytics Engine keeps three months at most, so the rows are in
  D1. A visitor is a hash with a salt that is deleted each day: no consent banner and no id in
  the browser, at the price that someone who returns on another day counts again. The contact
  page no longer says there is "nothing to track you".
- 2026-12-28 — `/visits/` forwards to that page, so there is an address on the site to remember. A
  page here that fetched the counts itself would keep the address, but some browsers block the
  worker's cookie on another site, and the session would lie where any script here can read it.
