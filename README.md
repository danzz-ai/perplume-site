# Perplume — Vercel deploy package

Static export of the Perplume site (winter theme, live version as of
30 Nov 2026) plus a serverless proxy so the live markets table works
when deployed on Vercel.

## Contents

| Path | What it is |
| --- | --- |
| `index.html` | The built page (title "Perplume"). |
| `assets/index-*.js` | The built React bundle. |
| `assets/index-*.css` | The built stylesheet (winter theme). |
| `assets/perplume-orb-*.webp` | The Perplume orb logo (letter P). |
| `api/actions.js` | Vercel serverless function: Hyperliquid market-data proxy. |
| `vercel.json` | Rewrite: `POST /actions` → `/api/actions`. |

## How the live data works

The page's bundle polls its data action every 15 seconds by POSTing
`{ "action": "getMarkets", "args": {} }` to `/actions` on the same
origin. `vercel.json` rewrites that path to the serverless function in
`api/actions.js`, which fetches Hyperliquid's public info API
(`metaAndAssetCtxs` on the HIP-3 `xyz` dex) server-side and returns the
same `{ data: … }` envelope the bundle expects — oracle price, perp
mark, basis bps, funding APR, and open interest for the 16 equity
markets (TSLA, NVDA, AAPL, MSFT, GOOGL, AMZN, META, HOOD, COIN, PLTR,
AMD, MU, INTC, MSTR, CRCL, NFLX). Because the fetch happens
server-side, the table keeps working on phones/networks that block
direct browser calls to third-party APIs. No API key or environment
variables are needed.

**API endpoint:** `POST /actions` (rewritten to `/api/actions`)
Request: `{ "action": "getMarkets", "args": {} }`
Response: `{ "data": { "ok": true, "asOf": "…", "markets": […], "stats": {…} } }`

## Deploy

From this folder:

```sh
npm i -g vercel   # once
vercel            # preview deploy
vercel --prod     # production deploy
```

Or drag this folder into a new project at vercel.com/new. No build
command or framework preset is required — the site is pre-built static
output and `api/` is picked up automatically. Framework preset:
"Other"; leave build/output settings empty (root is the output).

Note: this is a snapshot. If the Perplume artifact changes, re-export
its static build into this folder (the `api/actions.js` proxy only
needs updating if the artifact's `getMarkets` action changes).
