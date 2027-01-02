![Krutez](banner.png)

# Krutez

A read-only Bitcoin and crypto utility platform: a Bitcoin explorer, live markets, a portfolio manager, AI assistants, everyday tools and a Security Centre. 28 main tools, all free, no sign-up.

## Architecture

Plain HTML, CSS and JavaScript with no framework and nothing to build when you deploy. Vercel serves the files and runs four serverless functions.

- Pages: `index.html` (home), `explorer.html` (explorer and every tool, hash routes such as `#/tools/portfolio`), `markets.html`, `dashboard.html`, whitepaper and tokenomics pages.
- Tool registry: `explorer-tools.js` creates `window.KXT` (`pages` and `LIST`). Each tool file adds its own pages: `explorer-tools.js`, `explorer-more.js`, `explorer-money.js` (markets, portfolio, watchlist, alerts, fee estimator, network monitor), `explorer-ai.js`, `explorer-daily.js` (everyday tools) and `explorer-safe.js` (Security Centre). `explorer.js` routes and draws the Tools home.
- `daily-lib.js`: the maths for the everyday tools (calculator parser, units, percentages, passwords, time zones, CSV/JSON). The same file runs in the browser and in the tests.
- Server: `api/btc.js` (public data, one function with many `op`s), `api/agent.js` (AI), `api/shield.js` (warning lists), `api/account.js` (closed until paid plans). Helpers in `api/_lib/`.
- Storage: visitors' portfolios, watchlists, alerts, chats and checklist progress are kept in their own browser (`localStorage`, keys starting `krutez-`). Redis (optional) holds rate-limit and AI usage counters, and accounts once they open.
- `vendor/`: pdf.js (Apache-2.0) to read PDFs and pdf-lib (MIT) to make them, both in the visitor's browser, unchanged.

Full details: `API_DOCUMENTATION.md` (every route), `KRUTEZ_BUILD_STATUS.md` (all 28 tools), `.env.example` (settings).

## Local development

```sh
npx vercel dev            # serves the site and the /api functions on http://localhost:3000
# or, for the pages only:
python3 -m http.server 8000
```

Copy `.env.example` to `.env.local` for `vercel dev` and fill in only what you need. Never commit it.

## Deploying

Pushing to `main` on GitHub deploys to Vercel automatically. Settings go in Vercel > Project > Settings > Environment Variables; redeploy after changing one. Check `https://krutez.com/api/btc?op=health` afterwards.

## Data sources

Bitcoin network data (two independent providers, cross-checked), crypto market data (CoinGecko, credited on every page that shows it, as its free plan requires), daily reference exchange rates, the Fear & Greed Index (credited), the US Treasury OFAC list of sanctioned crypto addresses, a public crypto phishing-site list, public RDAP domain records and, with `SAFE_BROWSING_KEY`, Google Safe Browsing. Provider names are not shown on the site except where a free plan requires a credit.

`docs/` explains the design: `krutez-audit.md`, `metrics.md` (what every number means), `data-model.md` and `implementation-decisions.md`.

## Documents

- `whitepaper.html` and `krutez-whitepaper.pdf`: the full whitepaper
- `tokenomics.html`, `KRTZ-Tokenomics.xlsx` and `KRTZ-Unlock-Schedule.csv`: the proposed token schedule

## Current limits

- Agents and crypto price alerts run only while a Krutez page is open.
- The AI tools need `GROQ_API_KEY` (or `ANTHROPIC_API_KEY`) in Vercel. Until then they show that AI is not switched on.
- Pending transactions are sampled. Blocks are read in full when the data provider allows it.
- The AI agent builder and analyst stay hidden until the server settings below exist.
- Pro and Business plans are planned. Nothing is charged today.
- KRTZ is a draft proposal. No token has launched.

Not financial advice.

## AI agent settings

Set these in the hosting dashboard, never in this repository. Redeploy after a change.

- `GROQ_API_KEY`: key for the free AI service. This is the only setting the AI tools need (assistant, PDF, research, writing, agent builder, analyst).
- `DAILY_LIMIT` and `VISITOR_LIMIT`: AI tasks a day for the whole site (80) and for each visitor or account (8). With a database, half of the day's tasks are kept for people with an account. Other visitors share the rest, a quarter of it in any one hour
- `KV_REST_API_URL` and `KV_REST_API_TOKEN`: Redis database. Needed for accounts and the dashboard, and gives exact daily counts

For a paid service with web search, set `ANTHROPIC_API_KEY` and the Redis settings, and leave `GROQ_API_KEY` out.

## Accounts, wallets and Krutez Defence

- `tools.js` and `api/_lib/verify.js` are built from `src/`. `src/build.js` says how, and the result is the same every time, so anyone can check it. They include @noble/hashes 2.5.0 (commit c8d739c) and @noble/curves 2.5.0 (commit 1c5358e), both MIT.
- Without a database, accounts are kept in the visitor's browser: AES-GCM, with a key made from the password or from a signature that only the visitor's wallet can make (PBKDF2, 600,000 rounds). With `KV_REST_API_URL` and `KV_REST_API_TOKEN` set, accounts sync to every device.
- `api/account.js` proves wallet ownership with a login message that works once for five minutes (Bitcoin, Ethereum, Solana).
- `api/shield.js` compares website names and addresses with public warning lists. Nothing that is checked is stored. A list that suddenly shrinks, grows a lot or names a well-known website is refused, and the server log says why.
- `src/rules.js` holds the names that scammers copy and the real website of each one. A company that moves to a new address must be updated there, or Krutez will call its real website a fake. `src/more.txt` holds the first four letters of the official Czech, French, Italian, Portuguese and Spanish seed words.

## Other settings

- `COINGECKO_API_KEY` (optional): a free demo key raises the market data limit.
- `SAFE_BROWSING_KEY` (optional): adds Google Safe Browsing to the website safety checker.

## Security

- `vercel.json` sends a strict content security policy: only scripts from this site run. Never add inline scripts or `onclick` attributes, because browsers will refuse them.
- The server functions answer only on `krutez.com` and `www.krutez.com`. To use another domain, set `SITE_HOSTS` to a comma-separated list.
- `sh test/run.sh` runs the server tests (Node 20+, Redis on port 6399). Browser tests use Playwright. The wallets in `test/test-wallets.js` are public test keys. Never send coins to them.
- Found a weakness? Do not open a public issue. Contact the team privately first.
