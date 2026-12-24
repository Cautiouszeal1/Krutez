# Krutez repository audit (24 December 2026)

Written before merging the MVP implementation kit. It records what the repository really contains, so the merge keeps what works.

## What the project is

- A static site with no build step and no package.json: `index.html` with `app.js`, `tools.js`, `motion.js`, `theme.js`, plus document pages (`whitepaper.html`, `tokenomics.html`, `creators.html`, `audit.html`).
- Vercel serverless functions in CommonJS: `api/account.js`, `api/agent.js`, `api/shield.js`. Shared code in `api/_lib/` (not deployed as functions).
- Hosting: Vercel, auto-deployed from the `main` branch of `Cautiouszeal1/Krutez`. Domain krutez.com. `*.vercel.app` redirects to krutez.com.
- Strict content security policy in `vercel.json`: `script-src 'self'`, so no inline scripts or `on…=` attributes. Inline style attributes are allowed.

## Data and storage

- Bitcoin data is fetched **in the browser** by `app.js` from mempool.space, with blockstream.info as a fallback, and Coinbase for a second price.
- Redis: Upstash REST (`KV_REST_API_URL` / `KV_REST_API_TOKEN`, or the `UPSTASH_` names), called with `fetch` on `/pipeline`. No SDK. **Not configured in production today**, so `/api/account` answers `ready: false`.
- Key conventions: `kz:u:{name}` user, `kz:d:{name}` saved data (one JSON record per account, with a revision number), `kz:s:{sha256(token)}` sessions, `kz:r:…` rate limits, `kz:n:…` wallet login challenges, `krutez:…` AI usage counters.
- Without Redis, accounts live in the browser, encrypted with AES-GCM (key from the password or a wallet signature).

## Authentication

- `api/account.js`: username and password (scrypt), or wallet login with a one-time signed message (EIP-4361 format) for Bitcoin, Ethereum and Solana.
- Session: `__Host-krutez` HttpOnly cookie. Only its SHA-256 hash is stored. User identity is always taken from the session on the server (`whoami`), never from the request body.
- Saving uses an atomic Lua script that checks the session version and the record revision, so two devices can't overwrite each other.
- Every POST must come from the same site (`Origin` check). Functions answer only on hosts in `SITE_HOSTS` (default krutez.com and www.krutez.com).
- There are no roles (no admin or developer role).

## AI

- `api/agent.js`: Groq (`GROQ_API_KEY`, free) or Anthropic (`ANTHROPIC_API_KEY`, needs Redis). Keys stay on the server.
- Modes: `create` (design an agent), `run` (run one), `analyst` (answers from data the **browser** sends).
- Usage limits per visitor, per account and per day. **Not configured in production today**, so the AI is hidden.

## Bitcoin accounting problems found

1. **Total output shown as an amount moved.** For transactions under 100 BTC, the live feed showed the total of all outputs (the value from `/mempool/recent` and the block summary) as an exact transfer size. The total includes change, so a 1 BTC payment with 9 BTC change was shown as 10 BTC moved.
2. **Possible duplicates.** The feed removed transactions from a "known" lookup table when it grew past 60,000 entries, but kept them in the displayed list. A transaction seen again after the trim could be added a second time.
3. The block fallback (`/block/{id}/txs`) also added every output together.
4. Amounts were JavaScript floating-point BTC. Fine for display, not for sums.

The larger transactions (100 BTC and up) were already looked up in full, with outputs going back to a paying address taken away.

## Tests that existed

- `sh test/run.sh`: syntax checks, a check that no page has inline code, then `rules.js`, `signatures.js`, `limits.js` and the attack suite `security.js` against a local server with real Redis on port 6399. GitHub Actions runs the same on every push.

## Gaps against the kit

- No server API for Bitcoin data, no shared normalisation, no dashboard with the nine sections, no utilities page, no server-side evidence for the AI, no token page.
- Ethereum, Solana and token data have no provider.
- Alerts run only while the home page is open (no scheduled job).
