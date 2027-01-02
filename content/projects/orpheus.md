---
title: orpheus
weight: 10
summary: The service behind the status board on my front page. I wrote it because my projects run in different places and aren't all the same kind of thing.
greek:
  glyph: Ὀ
  translit: orpheus
  gloss: the singer whose lyre charmed the underworld
stack: [TypeScript, Node.js, Hono, SQLite, Zod, Fly.io]
metrics:
  - a probe every 5 minutes per service, one mark per 6-hour slot, 28 marks for the last 7 days
  - 7 projects and 6 services on the board in January 2027, every probe sent from one region, sjc
  - repositories read every 6 hours for the build verdict, open issues and pull requests, latest release and drift
links:
  note: private repository
---

The status board on my [front page](/) is built from Orpheus. I wrote it instead of using an uptime
service because my projects don't have much in common. Some run on Vercel, some on Cloudflare, some
on Fly.io. Some are websites, some are services, and some are SDKs that don't run anywhere, where
the useful question is whether the build passes and when it was last released. I wanted all of them
on one board.

The other reason is that I like this problem. Observability is the part of distributed systems I
keep coming back to.

Every 5 minutes Orpheus probes each service, all from one Fly.io region, `sjc` in San Jose, so the
times are what you'd see from the US west coast. Every 6 hours it reads each project's repository
for its build, open issues and pull requests, latest release and last push. Each mark on the board
covers 6 hours and 28 of them make a week. A mark is slow when its p95 is over the service's
threshold, which in January 2027 is 3 seconds for every service.

A service that is up but throwing errors is shown as noisy, not as down. When Orpheus can't reach
something, the board keeps the last known state and says how old it is. If Orpheus itself goes
quiet for 12 hours, the whole board says "status unknown".

Everything it finds goes into one public document, [`/status.json`](/status.json). The code is
private.
