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
- **JS policy**: nothing loads until interaction. The theme button's switcher (`chaos.ts`,
  ~6.5KB, about half of it the skin list) and the palette/oracle (~4KB) are esbuild-bundled
  TS (`js.Build`, `format: esm`) behind dynamic imports. The skins come from
  `data/chaos.yaml` via `@params` (typed in `assets/js/params.d.ts`), validated in
  `chaos-params.html`. Each skin is a whole design system: a stylesheet scoped to
  `:root.skin-<name>` built with `css.Build`, plus fonts registered through the FontFace
  API. Both are fingerprinted at build time and fetched the first time the skin is chosen.
- **Design system (Nov 2026)**: five primitives in `primitives.css` (`label`, `tile` + `tile-hover`,
  `chip` + `chip-accent`, `btn` + `btn-ghost`/`btn-solid`, `steps`) and three scales in `tokens.css`
  (radius sm/md/lg/xl, accent tint 1/2/3, dur-fast/dur/ease). Before this the same tile, label,
  chip and button were specified five times with 11 radii and 13 tint percentages between them.
  Component files add layout only; the belladonna skin restyles the primitives, not the copies.
- **CSS**: one file per component under `assets/css/components/`, bundled by `css.Build`
  (Hugo ≥ 0.158, esbuild) from the `@import` index in `main.css`. Import order is the
  cascade: preferences, responsive and print stay last.
- **Grounding**: `/llms.txt` (index) and `/llms-full.txt` (full corpus) are Hugo output
  formats of the home page — regenerated every build from the same content the humans see.
- **Accessibility**: reduced-motion disables all animation including the glitch;
  reduced-transparency solidifies the glass; keyboard focus rings use the derived accent;
  the theme button's title cards are `aria-hidden` decoration, and the guest row it adds
  to the board is plain DOM text.

## Known trade-offs

- Dark-only by design (photo background + frosted glass); a light scheme would need its
  own surface derivation pass.
- Palette extraction needs macOS (`sips`) — CI can't generate palettes, it can only
  refuse to build without them. Grayscale photos fall back to the default teal hue.
- The oracle depends on one external deployable (the Cloudflare Worker); if it's down the
  palette degrades to search-only with an error line rather than breaking.

## Verification performed

Hugo build clean (no warnings, ~110ms). Screenshots: home, projects, cv, mobile (375px).
Chaos (the June fault mode, replaced in Dec 2026, see below): engage → victim row down +
toast + title prefix + state change; rollback restores; state survives reload via sessionStorage. Oracle: ⌘K ask-mode opens, streams from the Worker when deployed, shows a graceful
offline/404 line otherwise.
Theme swap: switching `background` to signal-dusk re-derived every accent to amber.

## Later changes

- 2026-06-10 — status board generated from real GitHub activity; chaos v3; ⌘K palette + Workers AI oracle.
- 2026-09-07 — board froze because GitHub auto-disables `schedule` after 60 idle days; workflow now commits the status data back (keepalive) and polls every 6h; `repository_dispatch` receiver added.
- 2026-12-04 — the nav button is relabelled "fail over" (✕: "fail back to the default look"). It no longer injects a fault: each press switches the site to one of four skins (belladonna, grepthink, caltrip, manteion), kept per tab in sessionStorage; nothing on the board goes down and there is no toast.
