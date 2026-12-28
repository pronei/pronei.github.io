# AGENTS.md

Pranay Mundra's portfolio: a Hugo site with no npm, deployed to GitHub Pages. Its front page
carries a status board built from Orpheus, a separate service whose public snapshot Hugo fetches
when it builds. [README.md](README.md) explains each part at length, and
[docs/design.md](docs/design.md) holds the decisions and their history; this file is the rules.

## Commands

`hugo server` serves the site at localhost:1313 (`.claude/launch.json` starts the same). The
four gates, which CI runs before every deploy and on every pull request to `main`:

```sh
npx -y -p typescript@7.0.2 tsc -p .                  # Hugo's esbuild strips types unchecked
for f in workers/*/src/*.js; do node --check "$f" || exit 1; done   # the workers' syntax
node tests/status-live/scan-templates.cjs            # no `with partial` (the board's contract)
hugo --panicOnWarning --destination "$(mktemp -d)"   # any Hugo warning fails the build
```

CI pins Hugo 0.166.0 extended and TypeScript 7.0.2 in the `env` of both workflows
(`.github/workflows/hugo.yml`, `check.yml`); change them together. A local Hugo may be newer.
A failed fetch from Orpheus falls back and never fails a build. A push to `main` deploys the site.

## Where things live

- `hugo.toml`: the site's params; `[params.orpheus]` is Orpheus's address.
- `layouts/_partials/status-*.html`: the board, entered at `status-board.html`.
  `status-data.html` picks the snapshot: Orpheus, else the copy last published at
  `/status.json`, else `data/status.fallback.json`. `status-words.html` holds every word the
  board's script also writes. `status-live-params.html` and `chaos-params.html` are the data
  the scripts get at build time, through `js.Build`'s `@params`.
- `assets/css/main.css`: the ordered `@import` index of `components/`, one file per component;
  the order is the cascade. `components/board.css` is the board, its `--b-*` variables at the
  top. `assets/css/skins/` holds the four skins, each registered in `data/chaos.yaml`.
- `assets/js/status-live.ts` and `assets/js/board-fold.ts`: the board's two scripts, front page
  only. The first brings the board up to date and prints its times; it imports the second,
  which holds a project open while it folds. `chaos.ts` is the theme button, `palette.ts` the ⌘K
  palette and its chat.
- `assets/js/look.ts` and `assets/js/tabs.ts`: two small scripts inlined in every page, because
  both must run before its first paint. The first, in the head, puts on the skin the browser tab
  keeps. The second, after the header, says which header tab the visitor came from; its own header
  is the contract a look's move between tabs is built on.
  `tab-order.ts` is the tabs' order, for a page change that has a side to come from.
- `data/`: `chaos.yaml` (the skins), `palettes.yaml` (written by `scripts/palette.py`),
  `status.fallback.json` (Orpheus's sample), `llm_extra.yaml` (notes for `/llms-full.txt`).
- `content/projects/orpheus.md`: Orpheus's page, which states its cadence in words.
- `tests/status-live/`: the board script's checks against Hugo's own builds, and the template scan.
- `workers/oracle/`: the Cloudflare Worker behind the chat, the repository's one npm package.
- `workers/visits/`: the Cloudflare Worker that counts visitors and shows the counts behind a key;
  it is run with the oracle's wrangler. `assets/js/visits.ts` is the site's side, and
  `layouts/forward.html` sends `/visits/` to its page. No visitor data, key or `.env` file goes in
  the repository, and nothing that could name a visitor is stored.
- `.github/`: `workflows/hugo.yml` (deploy), `workflows/check.yml` (pull requests), `dependabot.yml`.

## The board's contract

- Hugo builds the whole board, and it is complete with JavaScript off: rows open with
  `<details>`, a card is a native popover, every time is in UTC.
- The scripts only enhance what Hugo built. `status-live.ts` fetches the snapshot again and
  updates the rows the page has, never which rows exist, and prints each `<time>` in the
  visitor's zone. `board-fold.ts` only holds a project open (`data-closing`) while it folds.
- The script has no words of its own: each comes from `status-words.html`, through `@params`.
- Some template rules are written a second time in `status-live.ts`; its header lists them. A
  change to one changes the template, the script and `tests/status-live` together: what the
  script draws must equal Hugo's build of the same document in Chromium, Firefox and WebKit.
- The board's classes and nesting are read by the skins, by `status-live.ts` and by
  `tests/status-live`. Search all three before renaming or moving one.
- Assign a partial's result, then `with` the variable: never `with partial`, `partialCached` or
  `partials.*` directly, in parentheses or after `:=`. Since 0.154 Hugo turns that form into a
  partial decorator, which fails in a template run by `resources.ExecuteAsTemplate` (a gate
  enforces it).

## Styling

- New UI starts from the five primitives in `primitives.css` (`label`, `tile`, `chip`, `btn`,
  `steps`); a component file adds layout only. Colours, radii, tints and durations come from
  the scales in `tokens.css` or the board's own `--b-*` variables, not from new literals.
- A skin is one stylesheet scoped to `:root.skin-<name>` inside `@media screen`. It re-points
  the tokens and `--b-*` and restyles what is there. It adds no markup.
- There are five looks: the default, belladonna, grepthink (the one light look), caltrip and
  manteion. A change to the board must look right in all five, at the phone layout (612px of
  board content and under), the middle tier (613 to 867px) and full width, and on paper. A
  container query takes no variables, so these widths are written out; the comment above
  board.css's middle tier names every place each one is.
- The current header tab's mark is its `::after`, and each look draws the mark's move from tab to
  tab in CSS, from what `tabs.ts` sets. A move ends in the element's plain style, so that reduced
  motion is right at once.
- In a look with glass cards (the default, belladonna) nothing that holds a card takes `opacity`,
  `filter` or a `view-transition-name`: each stops a card from blurring the photograph. The other
  skins' cards are solid. Only Chromium is offered a view transition.
- A folding project is drawn as shut in everything that moves: a rule for an open project
  leaves it out (`details[open]:not([data-closing])`), in `board.css` and in the skins.
- Reduced motion stops every animation and transition (`preferences.css`, and the board's own
  block). The 0.3s hover wait stays: it is not motion.

## Checks

`tests/status-live` builds the site with Hugo against a fake Orpheus and drives each build with
Playwright. Its client (`playwright-core`) is installed outside the repository, at a version
that matches the installed browsers; `tests/status-live/README.md` says how to find one, and
what each check covers. Builds go to `$STATUS_LIVE_TMP`, else the system's temp directory.

```sh
HUGO=$(which hugo) NODE_PATH=<client>/node_modules node tests/status-live/run.cjs   # Chromium
```

Add `--browser firefox` or `--browser webkit` for the other engines (`--checks 1,2` picks some),
and run all three after a change to the board's templates, styles or scripts. They check what
the script draws and the times it prints. They do not check the fold, how a card opens and
where it stands, or the layout at each width: look at those in each engine and look. Measuring
scripts reuse `tests/status-live/lib.cjs` and stay outside the repository.

## Voice

- Comments and commit messages are plain declarative sentences that say what is true and why:
  no marketing words, no filler. A comment describes the code as it is, not how it got there.
- A commit subject is `area: what changed`, in lower case: `status board: …`, `docs: …`,
  `deploy: …`, `deps: …`, `tests/status-live: …`, `projects: …`, `site: …`. The body says why.

## Never in the repository

- Anything from Orpheus's repository, which is private: no account names, config, list of
  sites, tokens or token handling. Nothing beyond what the public snapshot (`/status.json`) and
  this repository already show.
- Status data. The board reads Orpheus when the site builds, and nothing commits a snapshot;
  `data/status.fallback.json` is Orpheus's own sample, not edited by hand.
- npm for the site: no `package.json`, no `node_modules`, no new dependency.
- Build output and reports: `public/`, `resources/_gen/`, `.lighthouseci/`.

## The keepalive commit

GitHub turns a workflow's schedule off after 60 days without a commit, so the deploy workflow
pushes an empty keepalive commit to `main` after 45 idle days. Run `git pull` before you edit,
and again before you push.
