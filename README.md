# pranay mundra

Personal portfolio. Hugo only — no npm, no node_modules, no frameworks, no analytics.
One binary in, static files out.

```
brew install hugo        # extended build; CI pins 0.166.0
hugo server              # dev at localhost:1313
hugo                     # production build into public/
```

CI gates every deploy on: a TypeScript 7 type-check (`tsc -p .` — Hugo's esbuild strips
types without checking them), a worker syntax check, a scan of the templates for
`with partial` ([scan-templates.cjs](tests/status-live/scan-templates.cjs)), a form Hugo
reads as a partial decorator, and a `--panicOnWarning` build, which
also fails if any background lacks a palette entry. A pull request to `main` runs the same
four gates with a read-only token and deploys nothing
([check.yml](.github/workflows/check.yml)). A separate non-gating Lighthouse job
([lighthouserc.json](lighthouserc.json)) holds pushes to mobile budgets — performance ≥ 90,
accessibility 100, LCP ≤ 3s, ≤ 600KB — and uploads reports as a workflow artifact.

The deploy workflow's token reads by default, and each job asks only for what its own steps
use. The actions are pinned to the commits of their releases. Once a week Dependabot
([.github/dependabot.yml](.github/dependabot.yml)) proposes newer actions, all in one pull
request, and newer packages for the worker, each release at least 7 days old. It does not
read the Hugo and TypeScript versions, which are pinned in the `env` of both workflows:
change them by hand, in both. Where to report a vulnerability: [SECURITY.md](SECURITY.md).

## The gimmicks (all load-bearing)

**Dynamic theme from the background image.** Drop any photo into `assets/backgrounds/`,
point `params.background` in [hugo.toml](hugo.toml) at it (or override per page with
`background:` front matter), run:

```
python3 scripts/palette.py    # numpy only; uses macOS sips for decoding
hugo
```

[scripts/palette.py](scripts/palette.py) implements the Material-You-style pipeline
(2026 reference): k-means quantization in Oklab, candidate scoring at
`0.35·population + 0.65·chroma` with a low-chroma gate (grayscale photos fall back to
the house teal *hue*, never a muddy gray), tone-mapped dark-scheme roles (accent ≈ tone
80, surface ≈ tone 6), WCAG-snapped contrast (≥3:1 accent-on-surface, ≥4.5:1 as text),
and a scrim that scales with image luminance — weighted toward the top of the image,
where the hero text lives, so bright skies don't wash the headline out. Results land in
[data/palettes.yaml](data/palettes.yaml), which [theme.html](layouts/_partials/theme.html)
turns into CSS custom properties — zero theming JS at runtime. It's the only palette
engine: a background without an entry (or a stale entry, or a typo in
`params.background`) fails the build, locally and in CI.

**The theme button.** "fail over" in the nav ([assets/js/chaos.ts](assets/js/chaos.ts),
loaded on demand) switches the whole site to another look. Each look is a **skin**: a whole
design system that takes the site over. There are four, and each press picks one by its
weight (`chance` in [data/chaos.yaml](data/chaos.yaml)), never the one already on:

- **belladonna**: the Mxx Belladonna design system from minerva. Bodoni display, Cinzel caps
  nav, Jost body, Martian Mono labels, one oxblood accent on warm near-black, a
  tungsten-graded photo in a 2.39:1 letterbox.
- **grepthink**: GrepThink 2.0 in Poppins and Fira Code, the one light look.
- **caltrip**: Caltrip's Railroad Earth, in Archivo and Overpass Mono.
- **manteion**: the faults-lab operator console, in Inter and JetBrains Mono.

✕ ("fail back to the default look") returns the site to its own theme. The choice is kept
per tab in `sessionStorage`, so a reload or another page keeps the skin: a few lines in the
page's head ([look.ts](assets/js/look.ts)) put it on before the first paint, and a page that
Back or Forward brings back is given the look the tab is in by then. A press lands with a short
title card drawn by the skin's stylesheet (belladonna's one line of film stock, a GrepThink
welcome, a Caltrip route sheet; manteion has none). A restore never shows one, and neither does
reduced motion. The button only changes the look: nothing on the board changes status.
A skin is one stylesheet scoped to `:root.skin-<name>` ([assets/css/skins/](assets/css/skins/))
plus its fonts ([assets/fonts/](assets/fonts/), all OFL), registered in `chaos.yaml`,
fingerprinted, and fetched the first time it is chosen. The list reaches the TypeScript at
build time through `js.Build`'s `@params`, so the page HTML carries none of it; a skin
missing a field or a file fails the build.

**From tab to tab.** Every tab is a page load, so the motion between two tabs is made by the
page that arrives. A few lines after the header ([tabs.ts](assets/js/tabs.ts)) say which tab
the visitor came from, and each look draws its own move in CSS, on the page's real header: the
default look's underline slides to the new tab, belladonna's accent box travels there,
grepthink's white pill settles in from 8px towards the tab left, caltrip's wash opens like
doors as the old one shuts, and manteion's row and bar light up in place. In belladonna the
page moves too, as the Mxx Belladonna site's did in August 2026: it glides in the tabs' order,
and the names of the tabs passed sweep across like stations past a train window. In Chromium
both pages glide, in a view transition. Safari and Firefox stop blurring glass while one runs,
and Chromium without a GPU cannot keep up with one, so there only the new page glides in. The
other skins change pages in their own way: in grepthink the page's blocks fade up one after
another, each wait half the last; in caltrip the page left departs upwards and the new one
arrives from below; in manteion the new page slides in from the right, like the console's side
panel. The default look keeps the site's own entrance. Reduced motion stops all of it.

**⌘K palette + the oracle.** One soft dialog ([assets/js/palette.ts](assets/js/palette.ts)):
fuzzy keyword search over the build-time [/searchindex.json](layouts/home.searchindex.json)
("rate limiter" → nogo), plus **ask an agent** — a tty-style chat that streams from a free
Cloudflare Workers AI proxy ([workers/oracle](workers/oracle)), grounded in
`/llms-full.txt` (which includes the depth notes from
[data/llm_extra.yaml](data/llm_extra.yaml)). Deploy the worker once:

```
cd workers/oracle
npm ci                     # wrangler is pinned in package-lock.json
npx wrangler login         # once; tokens expire — re-run if deploy/dev says "could not be authenticated"
npm run deploy             # prints https://oracle.pranayrs.workers.dev
```

then set `oracleEndpoint = "https://oracle.pranayrs.workers.dev"` in
[hugo.toml](hugo.toml) and rebuild. Until then the chat shows a polite offline notice.
Deploy notes, limits, and the research behind the choice (why duck.ai is a dead end): [workers/oracle/README.md](workers/oracle/README.md).

**Visitor counts.** [assets/js/visits.ts](assets/js/visits.ts) tells a second Cloudflare Worker
([workers/visits](workers/visits)) of each page view and header tab click. The worker keeps the
counts for 90 days and shows them, behind a key, at its own address, which `/visits/` forwards
to. It sets no cookie on the site
and stores no address. Empty `visitsEndpoint` in [hugo.toml](hugo.toml) and nobody is counted.

**Live status board.** The homepage board is built from Orpheus's public snapshot, which
Hugo fetches at build time ([status-data.html](layouts/_partials/status-data.html); the
address is `[params.orpheus]` in [hugo.toml](hugo.toml), no token). Orpheus probes each
service every 5 minutes and reads each repository every 6 hours. When it gives nothing
usable, the build uses the copy the site last published (`/status.json`), then the sample
in [data/status.fallback.json](data/status.fallback.json), drawn as "status unknown"; a
failed fetch never fails the build, but a `schemaVersion` other than 1 does. A snapshot
from Orpheus or the deployed copy is published unchanged at `/status.json`; the sample
never is. A snapshot older than two of its slots (12 hours at Orpheus's 6-hour slots) is
drawn as "status unknown" too. The same snapshot writes the status lines in `/llms.txt`
and `/llms-full.txt`, with absolute dates; "3d ago" on the board is rendered at build time
([rel-time.html](layouts/_partials/rel-time.html)).

Between builds the front page brings the board's numbers up to date itself
([assets/js/status-live.ts](assets/js/status-live.ts), about 13 KB with the fold script
below, 5 KB gzipped, loaded on the front page only). Once the page is idle it fetches the
snapshot again, then at most once a minute while the tab is visible and never while it is
hidden. It applies a document only if the answer is a 200 that parses, has `schemaVersion` 1
and a newer `generatedAt`; anything else (an error, no answer within 20 s, an older
document) leaves the board as it is. It sends no cookie and no referrer. It updates what already has a place on the
board, matched by name: statuses and their words, latencies, the history strips and their
summaries, "last known" times, traced routes' request counts and
percentiles, each project's roll-up, the headline and the tally's status words (the counts before them and "N builds failing" stay as built), the
time on the "as of" line, and the "status unknown" state, judged by the visitor's clock.
Which projects, services, endpoints and routes exist, repository facts, drift, releases, the
percentiles of services and endpoints, and the files for AI agents wait for the next
build. Its words come from Hugo
([status-words.html](layouts/_partials/status-words.html), handed over through `@params`).
Its checks, against Hugo's own builds in Chromium, Firefox and WebKit, are in
[tests/status-live](tests/status-live/README.md) (Node and Playwright, installed outside
the repository).

The foot says "as of" and when the snapshot drawn was made. Every absolute time on the board
(that one, the "has not reported since" notice, each "last known") is a `<time>` that Hugo
writes in UTC, and the script prints it again in the visitor's own zone, named in English
("PST", "GMT+5:30"), so no state shows two zones at once. With JavaScript off, or where the
browser names no zone, the times stay in UTC; one the script cannot read is left as built.
"powered by orpheus" links Orpheus's page ([content/projects/orpheus.md](content/projects/orpheus.md)),
and the board's usual cadence ("probed every 5 min · one mark per 6 h · 7 days") is a tooltip
on that link, shown on hover or keyboard focus, after the 0.3 s wait. A touch screen has no
hover: it reads the cadence on the Orpheus page.

A project unfolds into its sub-rows and folds back. A browser shuts a `<details>` at once, so
a small script, [board-fold.ts](assets/js/board-fold.ts) (imported by `status-live.ts`), holds
a project open while it folds, and it folds in every engine. Without the script Chromium still
folds it by CSS and WebKit shuts it at once; with reduced motion it opens and shuts at once.

A service with endpoints has a name that is a button, its endpoint count beside it. The card
it opens lists each endpoint with its status, its latest latency and, once there are enough
probes, its percentiles. Under them it lists the service's traced routes, when Orpheus sends
any (`traffic`: real requests over the last 7 days, read from traces, not probes): each route's
label, its request count ("4.2k requests") and, from 200 samples on, its percentiles. A route
is neither up nor down, so it has no mark and no status word, and it is never counted as an
endpoint; stale figures stand under a "last known" line with their time. A service with routes
and no endpoint has the button and the card too, and its button counts the routes. The card
shows on hover over the name, after the same wait, and a click, a
tap, Enter or Space opens it in the top layer against the name, flipped above it or to its
other side near the window's edges. A browser without CSS anchor positioning opens it as a
sheet in the middle of the window, which names its service; on a phone-width board it is a
sheet across the board.

The board lays itself out by its own width. From 868 px of content it has every column; at
612 px and under it is the phone layout, one signal per row. Between the two a row's signal
would spill over the "fresh" column (shipped, pushed, drift), so that column gives way. A
project row drops it, as the phone layout does: a site's facts stay in its sub-rows, and a
library's "pushed" goes. A sub-row folds it under its signal. Under 704 px the name's column
narrows and the strips show their latest 14 marks.

How the built page stays fresh:

| trigger | when |
|---|---|
| `schedule` | every 6h — rebuilds from Orpheus's latest snapshot, redeploys |
| `repository_dispatch` | at once, if a project repo installs [docs/notify-portfolio.yml](docs/notify-portfolio.yml) (needs one fine-grained PAT); the push itself shows once Orpheus has read the repo |
| `push` / `workflow_dispatch` | you |

The gotcha that froze the board in Aug 2026: **GitHub auto-disables `schedule` triggers
after 60 days with no commits to the repo.** The workflow adds an empty keepalive commit
after 45 idle days, so the schedule can't lapse. That bot commit is expected — `git pull`
before you edit. If it ever shows `disabled_inactivity` again: `gh workflow enable deploy`.

**Share cards.** Every page gets its own 1200×630 `og:image`, rendered at build time by
[og-card.html](layouts/_partials/og-card.html) from pure Hugo image filters — the page's
background blurred and darkened, the portrait masked to a circle, name + `~/path` + summary
in Departure Mono. The home page also carries JSON-LD `Person` data
([schema.html](layouts/_partials/schema.html)) derived from `cv.yaml`.

**Portrait slots (replaceable).** Drop `assets/img/portrait.jpg` (circular, blends into
the hero with soft shadows) and/or `assets/img/portrait-full.jpg` (contact page) — both
optional, both picked up automatically at build.

## Editing content

| What | Where |
|---|---|
| status board rows | Orpheus's config, not this repo; the fallback sample is [data/status.fallback.json](data/status.fallback.json) (Orpheus's own all-up sample, not hand-edited) |
| status board words | the ones the browser script writes too are in [status-words.html](layouts/_partials/status-words.html), which the templates and `status-live.ts` both read; the rest are in the `status-*.html` partials beside it |
| Orpheus's cadence in words | the board's tooltip reads it from the snapshot; [content/projects/orpheus.md](content/projects/orpheus.md), and anything about Orpheus in [data/llm_extra.yaml](data/llm_extra.yaml), state it by hand, so change them when Orpheus's changes |
| CV (page + corpus) | [data/cv.yaml](data/cv.yaml) — keep `static/cv/pranay-mundra-cv.pdf` in sync |
| projects | one markdown file each in [content/projects/](content/projects/); front matter takes `stack`, `metrics`, `links.github` / `links.live` / `links.note`, `connector`, and `status` (shown as a chip, e.g. `in progress`); `mark: {svg}` puts a logo from `assets/` in the page header (it spins on hover) |
| about / contact | [content/about.md](content/about.md), [content/contact.md](content/contact.md) |
| tagline, links, default background | [hugo.toml](hugo.toml) |
| AI-agent depth notes (llms-full.txt) | [data/llm_extra.yaml](data/llm_extra.yaml) |
| agent profile — the bullets in /llms.txt | [data/profile.yaml](data/profile.yaml) |
| theme-button skins (weight, stylesheet, fonts, title card) | [data/chaos.yaml](data/chaos.yaml); skin styles in [assets/css/skins/](assets/css/skins/) |
| styles | one file per component in [assets/css/components/](assets/css/components/); [assets/css/main.css](assets/css/main.css) is the ordered `@import` index. New UI starts from the five primitives in [primitives.css](assets/css/components/primitives.css) (`label`, `tile`, `chip`, `btn`, `steps`) and the scales in `tokens.css` (`--radius-*`, `--tint-*`, `--dur*`); the status board adds its own `--b-*` variables at the top of [board.css](assets/css/components/board.css), which the skins re-point |
| the Hugo and TypeScript versions CI uses | the `env` of [hugo.yml](.github/workflows/hugo.yml) and [check.yml](.github/workflows/check.yml), changed together |
| a step list in a writeup | the `{{</* steps "title" */>}}` shortcode ([layouts/_shortcodes/steps.html](layouts/_shortcodes/steps.html)): a markdown list per lane, bold term first |

## Deploy

GitHub Pages: push to `main` on a repo with Pages → "GitHub Actions" enabled —
[.github/workflows/hugo.yml](.github/workflows/hugo.yml) does the rest. For the
`pronei.github.io` root site the configured `baseURL` is already correct; for a custom
domain, change `baseURL` and add a `static/CNAME`.

Cloudflare Pages: framework preset "Hugo", build command `hugo --minify`, output
directory `public`, env var `HUGO_VERSION=0.166.0`.

## Performance posture

Mobile Lighthouse: 100 performance / 100 accessibility on every main page, LCP 1.2–1.9s,
~320–410KB per page (Dec 2026, with the status board). Beyond a few inline lines (the kept
look, the tab the visitor came from, the loaders that gate the dynamic imports) no JS runs until
a visitor presses "fail over" or opens the palette, except the front page's board script above,
a module that prints the board's times in the visitor's zone and listens for a fold as soon as
the page is parsed, and starts its refresh at idle.
One stylesheet (18 component files bundled and minified by Hugo's built-in `css.Build`, no
npm; chaos skins fetch their own CSS and fonts only when rolled), one self-hosted display
font (Departure Mono, 22KB woff2, OFL). The background is webp at 1280/1920w, q60, and is
deliberately **not** preloaded and fetched at `fetchpriority=low`: Chrome excludes
full-viewport images from LCP, so a high-priority background only starves the CSS and font
the headline needs — that mistake cost a 7.8s mobile LCP until Sept 2026.
