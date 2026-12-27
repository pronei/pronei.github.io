---
title: orpheus
weight: 10
summary: The service behind the status board on my front page — it probes each service every 5 minutes, reads each repository every 6 hours, and publishes what it finds as public JSON.
greek:
  glyph: Ὀ
  translit: orpheus
  gloss: the singer whose lyre charmed the underworld
stack: [TypeScript, Node.js, Hono, SQLite, Zod, Fly.io]
metrics:
  - a probe every 5 minutes per service, one mark per 6-hour slot, 28 marks for the last 7 days
  - 7 projects and 5 services on the board in December 2026, every probe sent from one region, sjc
  - repositories read every 6 hours for the build verdict, open issues and pull requests, latest release and drift
links:
  note: private repository
---

Orpheus is a service I wrote and run on Fly.io, and the status board on my
[front page](/) is built from it. Every 5 minutes it probes each service on the board; every
6 hours it reads each project's repository. It publishes what it finds as one JSON document,
which this site builds the board from and republishes unchanged as
[`/status.json`](/status.json). I keep the code private; the document is public and needs no
key.

**Cadence.** Every probe leaves from one Fly.io region, `sjc` (San Jose), so a figure says how
a service answers from the US west coast, not from everywhere. Orpheus folds the probes into
6-hour slots, one mark per slot: a strip of 28 marks is the last 7 days, and the newest mark is
the slot still filling. A mark is ok, slow, down or no probe. Slow means the slot's p95 was
over the service's threshold, which in December 2026 is 3 seconds for every service.

**What the board shows.** Each service has a status (operational, degraded, down or unknown),
its latest response time, its p50, p95 and p99 over the 7 days once it has enough probes, and
whether its errors are quiet or noisy. For a service that sends traces, Orpheus can also publish
a few named routes with the real requests they served over the 7 days: a rounded count for each and, from
200 samples on, its p50, p95 and p99. A noisy service is still up, so it is counted apart and
never as degraded. Each repository has its build verdict, open issues and pull requests, its
latest release and its last push. A deployed project also shows the commit it last shipped
and, where it has a staging branch, its drift: the commits there that the production branch
does not have yet.

**Last known.** A service Orpheus has stopped probing, or a repository it could not read, keeps
its last known state on the board, marked "last known" with the time. If the document itself
is more than two slots (12 hours) old, by the build's clock or later by the visitor's, the
whole board says "status unknown" and when Orpheus last reported, rather than show old news as
current.

**Read-only.** Orpheus reads with read-only tokens. Its document names endpoints and
routes by label, never by address, and carries no error text and no issue or pull-request title. This site
fetches it whenever it builds, every 6 hours and on each push to the site; between builds the
front page fetches it again, at most once a minute while the tab is visible. With JavaScript
off, the board is the HTML the build made.
