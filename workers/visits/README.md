# visits: who comes to pronei.github.io

A Cloudflare Worker with a D1 database. The site's `assets/js/visits.ts` sends it page views and
header tab clicks; its own page, behind a key, shows them over 7, 30 and 90 days.

https://pronei.github.io/visits/ forwards to it (`content/visits.md`, `layouts/forward.html`).

It is live at https://visits.proneidev.workers.dev, in the `proneidev` Cloudflare account. The oracle
is in another account, `pranayrs`: `npx wrangler whoami` says which one a deploy goes to.

It is run with the oracle's pinned wrangler, so every command is an npm script there:

```
cd workers/oracle && npm ci
npm run visits:key      # sets or changes the key: asks for it, and Cloudflare keeps it as a secret
npm run visits:deploy
npm run visits:dev      # locally; copy workers/visits/.env.example to .env and put a key in it
```

- The key has at least 16 characters. Without one the page answers 503 and nobody gets in. A new
  key signs every browser out.
- A changed table is a new file in `migrations/`, applied with
  `npx wrangler d1 migrations apply visits --remote -c ../visits/wrangler.toml` before the deploy.

## What it keeps

A row has the UTC day, the page or tab, where the visitor came from, the country, the US state, and
a hash of the address and browser made with a random salt. The salt is deleted when its day is over,
so a hash cannot be tied to an address, or to the same person on another day. Addresses are not
stored and request logs are off. Rows go after 90 days.

## What the numbers mean

- A visitor counts once a day. Over 30 days, someone who came on three days is three.
- Two people with one address and the same browser are one visitor.
- A place is Cloudflare's guess from the address, and a VPN moves it.
- Browsers that block the request, and known bots, are not counted.
- "direct" is any visit with no referrer, which is what many apps send. Tag links to know better:
  `https://pronei.github.io/?from=resume`.
- `https://pronei.github.io/#visits-off` stops counting the browser that opens it, and
  `#visits-on` starts again.
