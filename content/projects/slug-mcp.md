---
title: slug-mcp
weight: 3
summary: An MCP server with live data for UC Santa Cruz and the coast around it. I built it to find a BCycle home before everyone else did.
stack: [Rust, rmcp, Moka cache]
metrics:
  - 55 read-only tools on the public connector, no login
  - campus has dining menus, gym headcounts, study rooms, class search with enrollment, buses and bikes
  - the county has surf, tides, buoys, beach water quality, Highway 17 traffic, air quality and wildfires
links:
  github: https://github.com/pronei/slug-mcp
connector: https://slug-mcp.fly.dev/mcp
---

When classes ended, everyone on campus wanted a BCycle home at the same time. I wanted to
find one before they did.

Then I used it for enrollment. After the first day of class I'd ask for courses that matched my
interests and still had room, or a waitlist I was likely to get off.

And I used it to pick surf spots as a beginner. It compared the forecast, the buoys and the tide across the breaks
in Santa Cruz and told me which ones to skip: bad weather, waves the wrong height for me, or
locals known for being rude to beginners. It was right for the most part.

That last reason isn't in any feed. slug-mcp supplies what is true right now, such as wave height,
open seats and bikes at a dock. The model adds what it knows or can look up about the place, and
what I've told it about me. Having both in one answer is what made it useful.

It's written in Rust, with a cache in front of every source so it doesn't hammer public APIs.
It's live, so you can add it to your own client:

```
https://slug-mcp.fly.dev/mcp
```
