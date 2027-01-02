---
title: chatcut 3.0
weight: 7
summary: A desktop video editor where you ask for a look in plain words and get a real FFmpeg filter chain you can adjust by hand. I built it to put simple filters on my cycling videos.
stack: [TypeScript, React, Tauri, Rust, FFmpeg, MCP, Claude API]
metrics:
  - a look is a recipe, a small graph of FFmpeg filters that the model adds to and you can tune number by number
  - each recipe is tried in FFmpeg before it is kept, and the error goes back to the model
  - the preview and the export are made from the same recipe
links:
  github: https://github.com/pronei/ChatCut-3.0/tree/refactor/v3-foundation
---

I ride with a GoPro, and I wanted an easy way to add simple filters to the videos. FFmpeg can
already do that, if you can write this:

```
curves=blue='0/0.06 0.5/0.45 1/0.92':red='0/0.02 0.5/0.55 1/1',
eq=saturation=1.25:contrast=1.1,colorbalance=bs=0.15:rh=0.12
```

That is ChatCut's "teal and orange". In the app I type the name of a look, or describe one, and
the model builds it as a recipe: a list of FFmpeg filters, their settings and the order they run
in. If I then say "add some grain", it adds a filter and leaves the earlier ones alone. It only
rewrites the whole thing when I ask it to start over or tone it down.

The model can ask for a filter that isn't there; stock FFmpeg has no `vibrance`, for one. So
ChatCut runs each new recipe through FFmpeg on a blank clip first. If FFmpeg refuses it, the model
gets the error and tries again. Once a recipe passes, a small preview renders with the look baked
in, and every number in the recipe shows up in a side panel where I can change it. Looks that
worked are saved, so the next search can find them.

ChatCut started as a team project in CSE 115C: a Premiere Pro plugin and a web editor sharing a
Python backend. 3.0 is my own continuation. It drops the plugin and the backend for one desktop
app, and it lives on the branch linked above.
