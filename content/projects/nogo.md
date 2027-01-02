---
title: nogo
weight: 6
summary: A rate limiter in Go where the limits are rules about who is asking and what for. It came out of the notification limits I built at MakeMyTrip.
stack: [Go, Redis]
metrics:
  - rules match on attributes such as a user's tier or a campaign's type, and each can carry several limits
  - sliding window, static window or token bucket, with the counts in Redis or in memory
  - limits can change while it runs
links:
  github: https://github.com/pronei/nogo
---

At MakeMyTrip, rate limits on notifications weren't part of the product policy. Campaigns and
promotions were the worst of it. Users had their own notification settings, and the product
managers in marketing and sales had their own idea of what needed to go out, so we needed one
engine that respected both. I built it for SMS, WhatsApp and email ([the CV](/cv/) has the
volume).

nogo is the open-source version. You write rules about an entity and its attributes, and each
request is checked against every rule that applies. If one limit is used up, the whole request is
refused.

Nothing in it is specific to notifications. The example in the repository limits tokens for an AI
model, the way Claude or Codex limits you by plan:

```
{
  "description": "free users get 1000 tokens/minute, 25000 tokens/day",
  "type": "user_tier",
  "value": "free",
  "rates": [
    { "duration": 60000000000, "limit": 1000 },
    { "duration": 86400000000000, "limit": 25000 }
  ]
}
```

Durations are in nanoseconds. A second rule in the same file caps an old model version at 250
requests a day, so a pro user calling a model that's being retired is held to both.
