---
title: caltrip
weight: 4
status: in progress
summary: An unofficial rebuild of caltrain.com, with a live map of the trains around the Bay. I started it after seeing AI company ads all over Caltrain and wondering why its own website was so old.
stack: [Astro 7, Preact, TypeScript, Go, MapLibre, GTFS-Realtime, Cloudflare Pages, Fly.io]
metrics:
  - live positions for Caltrain, BART, VTA light rail and Muni Metro, on a line diagram or over a map of the Bay
  - one Go service reads the 511, BART and TomTom feeds and streams departures to the page
  - a page may load 45 KB of script and the map 90 KB, gzipped; going over fails the build
links:
  live: https://caltrip.pages.dev/map/
  github: https://github.com/pronei/caltrip
---

Caltrain is covered in ads for AI companies. Seeing them made me wonder why caltrain.com
itself was so old. Caltrip is my version: the next trains from your station, a trip
planner, the timetable and [a live map](https://caltrip.pages.dev/map/). It isn't affiliated with
Caltrain and uses none of its marks.

The map was the hard part. I wanted every trip on it to be visible and to tell you something, and
I also wanted it to make sense to someone who doesn't know the Bay's transit systems, or
California's. So there are two views. *Lines* is a diagram of
the systems with nothing else on it. *Bay* puts the same lines on a real map, where you can zoom
down to one station, and you can switch on road traffic.

I also didn't want to sleep through my stop. The page for the train you're on can remind you two
stops out, as long as you keep it open. The reminder to leave for a train is a push notification,
so that one works with the site closed.

Every time on the site says whether it came from the timetable or a live feed. If a system's feed
goes quiet, its trains disappear from the map; Caltrip doesn't guess where they are. The pages are
static HTML, so the timetable is still there when the signal on the platform isn't.
