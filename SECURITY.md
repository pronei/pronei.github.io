# Security

## Scope

This policy covers what this repository builds and deploys:

- the static site Hugo builds from it, served by GitHub Pages at https://pronei.github.io/
- the Cloudflare Worker in [workers/oracle](workers/oracle), which answers the site's
  "ask an agent" chat

Neither has releases: the only version of each is the one running now, the site as `main`
last deployed it, and the Worker as it was last deployed by hand from
[workers/oracle](workers/oracle/README.md).

The status board's data comes from Orpheus, a separate service, and the board's rows describe
other projects; neither is covered here. Problems in GitHub Pages or Cloudflare Workers themselves
belong with GitHub and Cloudflare.

## Reporting a vulnerability

Write to pranay.mundra@outlook.com, the address on the site's contact page. Say what is
affected and how to reproduce it. Please do not open a public issue for it.

This is a personal site, and there is no set time for a reply or a fix.
