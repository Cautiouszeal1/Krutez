![Krutez](banner.png)

# Krutez

A read-only Bitcoin tracker: large transfers, market dashboard, wallet checks and watchlist, transaction explorer and alert agents.

The site is `index.html`, with two server functions: `api/agent.js` for AI agents and `api/account.js` for accounts. There is nothing to build.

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
- `DAILY_LIMIT` and `VISITOR_LIMIT`: AI tasks a day for the whole site (80) and for each visitor (8)
- `KV_REST_API_URL` and `KV_REST_API_TOKEN`: Redis database. Needed for accounts and the dashboard, and gives exact daily counts

For a paid service with web search, set `ANTHROPIC_API_KEY` and the Redis settings, and leave `GROQ_API_KEY` out.
