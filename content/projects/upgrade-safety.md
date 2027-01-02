---
title: global upgrade safety & MSS
weight: 5
summary: A static checker that says whether a set of API changes across many services can ship together, and if not, which of them can. It comes from watching teams at MakeMyTrip try to agree on API contracts.
stack: [Go, OpenAPI]
metrics:
  - checks the whole mesh at once, following fields through chains of services
  - finds the maximal safe subset in linear time, by reduction to MAX-TRUE Horn-SAT
  - names the fields and type mismatches that keep a change out
links:
  github: https://github.com/pronei/gus-mss-poc
---

At a company the size of MakeMyTrip, getting teams to agree on an API contract was always tedious.
This is my attempt at having a tool work out the answer.

You give it the mesh, an OpenAPI document for each version of each service, and the set of changes
you want to ship. In a rolling deployment old and new versions run side by side for a while, so it
checks the mixed pairs as well as the end state. Every call between two services gets four schemas:
what the caller sends, what the callee accepts, what the callee returns and what the caller expects
back. You also annotate how data flows through each endpoint, and the tool uses that to follow a
field from A through B to C.

If the changes can't all ship together, it works out the maximal safe subset: the largest set of
them that can, and the order to roll them out in. It also names the exact fields and types that
keep the others out.

It's a proof of concept, tried on a nine-service port of Google's Online Boutique. I haven't yet
tested it against Buf and Pact, the contract tools I'd compare it with.
