![Krutez](banner.png)

# Krutez

A read-only Bitcoin tracker: large transfers, market dashboard, wallet checks and watchlist, transaction explorer and alert agents.

The site is `index.html` with `app.js`, `tools.js` and `motion.js`, the dashboard (`dashboard.html`, `dashboard.css`, `dashboard.js`, at /dashboard), and four server functions: `api/btc.js` (public Bitcoin data), `api/agent.js`, `api/account.js` and `api/shield.js`. There is nothing to build when you deploy.

`docs/` explains the design: `krutez-audit.md`, `metrics.md` (what every number means), `data-model.md` and `implementation-decisions.md`.

## Documents

- `whitepaper.html` and `krutez-whitepaper.pdf`: the full whitepaper
- `tokenomics.html`, `KRTZ-Tokenomics.xlsx` and `KRTZ-Unlock-Schedule.csv`: the proposed token schedule

## Current limits

- Agents run only while the page is open.
- Pending transactions are sampled. Blocks are read in full when the data provider allows it.
- The AI agent builder and analyst stay hidden until the server settings below exist.
- Pro and Business plans are planned. Nothing is charged today.
- KRTZ is a draft proposal. No token has launched.

Not financial advice.

## AI agent settings

Set these in the hosting dashboard, never in this repository. Redeploy after a change.

- `GROQ_API_KEY`: key for the free AI service. This is the only setting the builder needs.
- `DAILY_LIMIT` and `VISITOR_LIMIT`: AI tasks a day for the whole site (80) and for each visitor or account (8). With a database, half of the day's tasks are kept for people with an account. Other visitors share the rest, a quarter of it in any one hour
- `KV_REST_API_URL` and `KV_REST_API_TOKEN`: Redis database. Needed for accounts and the dashboard, and gives exact daily counts

For a paid service with web search, set `ANTHROPIC_API_KEY` and the Redis settings, and leave `GROQ_API_KEY` out.

## Accounts, wallets and Krutez Defence

- `tools.js` and `api/_lib/verify.js` are built from `src/`. `src/build.js` says how, and the result is the same every time, so anyone can check it. They include @noble/hashes 2.5.0 (commit c8d739c) and @noble/curves 2.5.0 (commit 1c5358e), both MIT.
- Without a database, accounts are kept in the visitor's browser: AES-GCM, with a key made from the password or from a signature that only the visitor's wallet can make (PBKDF2, 600,000 rounds). With `KV_REST_API_URL` and `KV_REST_API_TOKEN` set, accounts sync to every device.
- `api/account.js` proves wallet ownership with a login message that works once for five minutes (Bitcoin, Ethereum, Solana).
- `api/shield.js` compares website names and addresses with public warning lists. Nothing that is checked is stored. A list that suddenly shrinks, grows a lot or names a well-known website is refused, and the server log says why.
- `src/rules.js` holds the names that scammers copy and the real website of each one. A company that moves to a new address must be updated there, or Krutez will call its real website a fake. `src/more.txt` holds the first four letters of the official Czech, French, Italian, Portuguese and Spanish seed words.

## Security

- `vercel.json` sends a strict content security policy: only scripts from this site run. Never add inline scripts or `onclick` attributes, because browsers will refuse them.
- The server functions answer only on `krutez.com` and `www.krutez.com`. To use another domain, set `SITE_HOSTS` to a comma-separated list.
- `sh test/run.sh` runs the tests. The wallets in `test/test-wallets.js` are public test keys. Never send coins to them.
- Found a weakness? Do not open a public issue. Contact the team privately first.
