---
title: caltrip
weight: 4
status: in progress
summary: An unofficial, HTML-first rethink of caltrain.com, with a live map of the Bay's trains — Caltrain, BART, VTA light rail and Muni Metro, on a line diagram or over the Bay itself. Static pages, one Go service, and a design system that lives in code.
stack: [Astro 7, Preact, TypeScript, Go, MapLibre, GTFS-Realtime, Cloudflare Pages, Fly.io]
metrics:
  - a live map of where the trains are now, as a schematic of the lines or over a map of the Bay with road traffic
  - one Go service reads the 511, BART and TomTom feeds, streams departures over SSE per station and per train, and sends departure reminders as Web Push
  - script is held to 45 KB gzip a page and 90 KB on the map; a page over its limit fails the build
  - every time says where it came from — the published schedule or the live feed
links:
  live: https://caltrip.pages.dev/map/
  github: https://github.com/pronei/caltrip
---

Caltrain's own site is built for the agency; a rider wants one thing, now, on a phone with a
weak signal on the platform. Caltrip is the rider's version: the next departures from your
station, a planner, the timetable, every station of six systems by line, and a live map, all as
static HTML that loads fast and keeps working when the network doesn't. It isn't affiliated
with Caltrain or the Peninsula Corridor Joint Powers Board and uses none of their marks.

**The map.** [The live map](https://caltrip.pages.dev/map/) shows where Caltrain, BART, VTA light
rail and Muni Metro trains are now, with ferries and regional rail a switch away. It has two
views of the same trains: *Lines*, a schematic with no basemap, and *Bay*, the same lines laid over
the Bay itself, with an optional layer for slow roads. Before any script runs the page already
holds the lines and the lists, so if the map can't load, what it shows is still there to read.

**Data honesty is the design rule.** Times come from the published GTFS schedule or a real-time
feed and say which; anything illustrative is labelled and kept out of production by the build.
Nothing is guessed for a system whose feed goes silent. A Caltrain position that contradicts 511's
own stop times isn't shown as a fix, and a vehicle too far from its line is counted, not drawn.
Facts beyond the timetable live in one file with a source each.

**Live service.** A single Go binary polls 511's GTFS-Realtime feeds within their hourly quota,
and BART's own feed beside them. It serves `text/event-stream` per station and per train, resuming
with `Last-Event-ID` from a ring buffer. It also records how each Caltrain train ran, and sends a
reminder before yours leaves, with the site closed. It runs on one Fly.io machine in San Jose.

**Budget.** Pages are static Astro with islands that hydrate on view. Rendering those islands
with Preact instead of React took the planner from 81.5 to 21.9 KB of gzipped script in November
2026. The limit is now 45 KB for a page and 90 KB for the map, with the map library itself loaded
after the page is readable. The design system is a package in the same repo: `tokens.json`
generates the CSS, and the components ship with guidelines and previews so the design canvas and
the app share one source.
