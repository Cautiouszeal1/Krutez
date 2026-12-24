# Krutez implementation audit

Phase 0 of the MVP blueprint. Written 24 December 2026 from commit `7935dca` on `main`.

## What was actually opened

Read in full or in the parts that matter here: `README.md`, `vercel.json`, `.vercelignore`, `test/run.sh`, `.github/workflows/test.yml`, `index.html` (script tags and feed section), `app.js` (feed, block reading, transaction lookup, saved-data checks, settings), `api/account.js` (Redis client, sessions, cookies, key names), `api/agent.js` (AI provider selection).

Searched but not read line by line: `tools.js`, `api/shield.js`, `api/_lib/guard.js`, `api/_lib/verify.js`, `src/`. Nothing in this change touches them.

Not available to this audit: the Vercel dashboard (plan, cron support, which environment variables are set), live Redis data, and server logs.

## File tree

```
index.html            the whole site (one page, hash routes for the dashboard)
app.js                feed, dashboard, wallets, explorer, agents, accounts UI (368 lines, minified style)
tools.js              built from src/: wallet signatures, seed-phrase detection, Defence rules (do not edit by hand)
flow.js               NEW: Bitcoin change and transfer accounting, shared by the browser and tests
motion.js motion.css theme.js   animation and theme
api/agent.js          AI agents and analyst: Groq (default) or Anthropic, chosen by which key is set
api/account.js        accounts, sessions, encrypted vault sync, wallet login
api/shield.js         Krutez Defence: website and address checks against public warning lists
api/_lib/guard.js     host check, cookie and session helpers, body limits
api/_lib/verify.js    built from src/ (signature verification)
src/                  sources for tools.js and verify.js; src/build.js rebuilds them byte for byte
test/                 rules, signatures, limits, security (needs Redis on port 6399), and NEW flow.js
whitepaper.html tokenomics.html creators.html audit.html   documents
```

## Architecture and request flow

- **No build step.** Vercel serves the static files and three Node functions in `api/`.
- **Bitcoin data is fetched by the browser**, straight from mempool.space with Blockstream as a fallback (`get()` in `app.js`). The CSP in `vercel.json` allows exactly these hosts plus Coinbase (price) and Discord (webhooks).
- **Feed:** every new block is read in full through `/v1/block/{id}/summary` when possible. Pending transactions come from `/mempool/recent`. Each transaction is stored once by txid (`known` map). Anything of 100 BTC or more is fetched in full and its change is worked out.
- **Accounts:** without Redis, an account lives in the browser, encrypted (AES-GCM, PBKDF2 600,000 rounds). With Redis set, the encrypted vault syncs between devices.
- **Sessions:** with Redis, `api/account.js` issues an HttpOnly session cookie and keeps the session in Redis (`kz:s:`). The server can therefore verify who is logged in. This is what server-side watchlists and alerts in later phases will use.
- **Important for later phases:** the synced vault (`kz:d:`) is encrypted in the browser, so the server cannot read a user's watchlist or agents. Server-side alerts will need their own records, stored in plain form and keyed by the verified account name, and users should be told that.
- **AI:** `api/agent.js` sends requests to Groq (models from `AI_MODEL`, default `openai/gpt-oss-120b,openai/gpt-oss-20b`) or to Anthropic when `ANTHROPIC_API_KEY` is set. Keys never reach the browser.

## Redis key prefixes in use

`kz:u:` user, `kz:d:` encrypted vault, `kz:s:` session, `kz:n:` login nonce, `kz:r:` rate limits. New features should use a new prefix (the blueprint suggests `krutez:v1:`) so they can never collide with these.

## Environment variables (names only)

`GROQ_API_KEY`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), `SITE_HOSTS`, `DAILY_LIMIT`, `VISITOR_LIMIT`.

## Features to preserve

Live feed and chart, market dashboard, wallet status and watchlist (20 wallets), transaction explorer, Bitcoin agents (6 triggers, 30 agents, browser and Discord alerts), accounts with password or wallet login, backup and restore, settings (themes, currency, quiet hours), Krutez Defence (address, message, link and wallet-history checks), AI agent builder, seed-phrase removal on every input, the strict CSP (no inline scripts).

## The double-counting bug

**Source:** `moved()` in `app.js`. It treated an output as change only if it went to an address that also paid into the transaction. Most wallets send change to a fresh address, so the change was counted as a payment.

**Why it looked like the same coins five times:** in a peel chain a wallet pays someone, sends the rest to a new address of its own, then spends that in the next transaction, and so on. Each step had a different txid, so deduplication by txid (which was correct) did not help. Every step reported nearly the whole balance.

**Reproduced** with the real transactions seen on 18 December (block 980,701): `1b11105b…` showed 2,870.57 BTC but paid 30 BTC; `957745db…` showed 2,840.57 BTC but paid 80 BTC. `test/flow.js` keeps a copy of the old rule and asserts that it gives the wrong figures.

**A second, smaller problem:** transactions under 100 BTC are never fetched in full, so their figure is the total of all outputs. They were shown without "Up to". They are now labelled "Up to".

**Also found:** the repo has `robots.txt` and `sitemap.xml`, but on 18 December the live site returned 404 for both. The deployed version may be behind `main`, or a deploy failed. Worth checking in Vercel.

## Provider limits and known gaps

- mempool.space and Blockstream are free and keyless but rate-limited (HTTP 429). The feed already backs off for 30 s on 429.
- No provider gives reliable exchange or entity labels for free. Krutez shows none, which is correct.
- Agents and alerts run only while a page is open. Server-side alerts need a scheduled job; on Vercel's Hobby plan cron jobs can only run once a day (check the plan before Phase 4).
- No Ethereum, Solana or market-data provider is configured.

## Files changed in this phase

- `flow.js` (new), `test/flow.js` (new), `test/run.sh` (runs the new tests)
- `app.js` (uses `flow.js`, labels About / Up to, corrects earlier amounts in a peel chain)
- `index.html` (loads `flow.js`, feed explanation), `whitepaper.html` and `krutez-whitepaper.pdf` (section 6.1)
- `vercel.json` (only the production `.vercel.app` address redirects, so branch previews work)
- `docs/` (this file, `data-methodology.md`, `implementation-decisions.md`)

## Rollback

Everything is on the branch `phase-1-transfer-accounting`. To undo after merging, revert the merge commit and redeploy. No stored data changes shape: nothing new is written to Redis or to browsers' saved data.

## Next phases (from the blueprint)

2. App shell and dashboard. 3. Whale Tracker and Wallet Intelligence. 4. Alerts (needs a decision on scheduling, see above). 5. AI Analyst with evidence. 6. Token Intelligence foundation (needs a provider decision). 7. QA and release.
