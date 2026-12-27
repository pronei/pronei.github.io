# Checks for the status board's refresh in the browser

`assets/js/status-live.ts` brings the front page's status board up to date from Orpheus between
builds, and prints the board's times in the visitor's zone. These checks build the site with
Hugo against a fake Orpheus, serve each build from its own local origin, and drive it with
Playwright. Nothing is installed into the repository, and every build goes to a scratch
directory (`$STATUS_LIVE_TMP`, else the system's temp directory).

They check what the script draws, and when and how it fetches, and that a project in
each state builds. They do not check the fold (`board-fold.ts`, which the same module loads),
how an endpoint card opens and where it stands, or how the board lays itself out at each width.
Look at those in each engine and each look, by hand or with a one-off script on `lib.cjs` kept
outside the repository.

## Running them

You need Hugo extended (CI pins 0.166.0; 0.170.1 runs them too), Node 20 or later, and
Playwright's client (`playwright-core`) with its browsers. Each Playwright version drives the
browser builds it was released with, so install the client outside the repository at a version
whose builds are the ones installed on your machine, and point `NODE_PATH` at it. To see the
builds a version wants, run
`npx -y playwright-core@<version> install --dry-run`: for each browser it prints the folder it
looks in, named after the build (`chromium-<build>`, `firefox-<build>`, `webkit-<build>`); the
browsers whose folders exist are installed for that version. With none that match, install the
ones a version wants with `npx -y playwright-core@<version> install chromium firefox webkit`.
One version may serve all three browsers, or each browser its own.

For example, where these checks were written the installed Chromium matched 1.65.2 and the
installed Firefox and WebKit matched 1.64.1:

```sh
npm install --prefix ~/.cache/pw165 playwright-core@1.65.2
npm install --prefix ~/.cache/pw164 playwright-core@1.64.1

HUGO=/path/to/hugo-0.166.0 NODE_PATH=~/.cache/pw165/node_modules node tests/status-live/run.cjs
HUGO=/path/to/hugo-0.166.0 NODE_PATH=~/.cache/pw164/node_modules node tests/status-live/run.cjs --browser firefox
HUGO=/path/to/hugo-0.166.0 NODE_PATH=~/.cache/pw164/node_modules node tests/status-live/run.cjs --browser webkit --checks 1,2
```

`--browser` is `chromium` (the default), `firefox` or `webkit`; `--checks` picks among 1 to 7.
A run takes about 20 seconds. It prints one line per check and exits with 1 if any fails.

Hugo 0.166 refuses to fetch from localhost. Each run writes a one-line override that allows it
(`[security.http] urls`) to its scratch directory and passes it with `--config`; the
repository's own configuration never allows it.

## What they check

All builds and pages run at the same fixed clock (`hugo --clock`, Playwright's `page.clock`),
half an hour after the samples' `generatedAt`, and every page in UTC and `en-US` (check 6 sets
other zones), so the times the script prints read as Hugo's. The fixtures are Orpheus's
samples, copied from the design folder's `samples/`. A board is compared as its DOM, one line
per node, attributes sorted, the `<details>` `open` attribute left out (the visitor's, never the
script's), and any difference is printed.

1. **Equivalence.** A page built from one sample, after the script applies another sample
   dated five minutes later, against two builds of Hugo's: (a) the applied sample itself, in
   every part the script owns (`lib.cjs`'s `NOT_OWNED` lists the parts left out: percentiles
   other than a traced route's, an endpoint card's probe count, "shipped", drift, repository facts, build chips); (b) the
   page's own document with the script's fields taken from the applied one (`lib.cjs`'s
   `merged` and `OWNED`), the whole board, which also shows that nothing the script does not
   own has moved. Cases: each of the six samples, a silent service days old, a page built
   from the repository's sample (the "everything unknown" state) taken out by a fresh
   document, traced routes (stale and fresh again, percentiles come and gone, a route or all of
   `traffic` gone from the document, a service with routes and no endpoint), and a document that lacks a project and a service the page has and has others
   the page lacks.
2. **Byte for byte.** A 503 with Retry-After, a 404, a dead port, an older document, an equal
   `generatedAt`, `schemaVersion: 2`, a body that does not parse, and a document with no
   projects on a board with rows: after the script's first attempt the board's `outerHTML`
   equals the one parsed before it ran. Two attempts that fail other than by their answer, an
   answer that never comes (the script gives up after 20 s) and a throw in the script after
   its answer is read, leave it so too, and the next attempt, a minute later, still applies a
   document. Without `AbortSignal.timeout` (Safari before 16) a document still applies. On an
   empty board, a document with projects changes nothing, and a newer empty one moves the
   "as of" line only, as Hugo would draw it.
3. **The visitor's clock.** A fresh build viewed 13 and 30 hours later with every fetch
   failing equals Hugo's build at that clock ("everything unknown", its notice, "last known"
   times with their date after a day); then a newer document that is still old is drawn in that
   state, and a fresh one takes the board out of it. After a document that lacks a project and
   a service the page has, 13 hours on with every fetch failing, those rows read unknown with
   the rest (= Hugo's build of check 1's merged document at that clock), and a fresh document
   that still lacks them gives them back the look they had before, here the build's. A stale route's "last
   known" time takes its date once it is a day old. Relative
   times ("shipped 3d ago") are the page's build's, so these compare the parts the script owns.
4. **JavaScript off, cadence.** Without JavaScript the board is complete and equals
   Hugo's. Attempts: one at idle after load, none again before 60 s, none while the tab is
   hidden, one at once when it shows again after 60 s or more, a 20 s timeout asked for each,
   and no header of the script's own: no Referer, and no Cookie although the jar has one for
   Orpheus's host (a request with credentials, the control, carries it).
5. **Skins.** In the default look and the four skins, the board the script drew and Hugo's
   build of the same document are pixel for pixel the same (screenshots with reduced motion,
   which stops the board's animations), and the only requests the script adds are the script
   itself and Orpheus's document: no font.
6. **The visitor's zone.** With every fetch failing, in `America/Los_Angeles` the foot reads
   `as of 2026-12-02 06:15 PST` and in `Asia/Kolkata` `as of 2026-12-02 19:45 GMT+5:30`, and
   every `<time>` keeps the `datetime` Hugo gave it; a newer document moves the foot to its own
   time in the same zone. On a board built in the "everything unknown" state, and on one the
   visitor's clock puts there (the script draws its notice and "last known" times), the notice
   carries the foot's time, every "last known" time names the foot's zone, and one of each
   layout reads exactly (`19:45 GMT+5:30`, and a dated one three days before). At 375px the
   notice's words before and after its time share a left edge, and a "last known" time follows
   its words on their line: a time is a run of words, not a column of its own. The zone's name
   stays English in an Arabic (`ar-EG`, Kolkata) and a German (`de-DE`, Berlin) browser. A
   `<time>` the script cannot read (an unknown layout, a datetime that is not a time) keeps
   Hugo's words while the rest is drawn and the refresh still runs. Where `Intl.DateTimeFormat` throws, or names no zone, the
   foot is Hugo's UTC words, before and after a newer document.
7. **Builds.** No file under `layouts/`, and no `.html` file under `assets/`, puts a partial's
   result straight into `with` (`partial`, `partialCached` or `partials.*`, in parentheses or
   after `:=`, on one line or several; `AGENTS.md` says why). The scan is `scan-templates.cjs`,
   which CI also runs on its own as a gate, with no browser; run directly, it prints each find
   and exits with 1 if there is one. Snapshots with one project more than `all-up`, each taking
   branches of the row templates that `all-up` does not, each build, and the project's row says
   so in Hugo's words: a stale service
   ("orpheus did not probe · last known" and its `<time>`), slow and down marks with a `slowMs`
   (the strip's summary and label, "2 slow (p95 over 3 s)"), a noisy service, a stale repository
   ("facts last known" and its `<time>`), a project with no services and a stale repository, one
   with neither, everything unknown with the service silent for days (a dated "last known", 28
   slots with no probe), endpoints with a repository and drift, and traced routes: beside endpoints, stale, with no
   endpoint (the button counts routes, the head says "7 days"), and each form of a request count.

The files: `run.cjs` (the checks), `lib.cjs` (the fake Orpheus, the static server, the Hugo
build, the comparison), `scan-templates.cjs` (check 7's scan of the templates, which needs
only Node) and `fixtures/` (the samples).
