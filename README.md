![Krutez](banner.png)

# Krutez

A read-only Bitcoin tracker: large transfers, market dashboard, wallet checks and watchlist, transaction explorer and alert agents.

The site is `index.html`, with one server function in `api/agent.js`. There is nothing to build.

## Current limits

- Agents run only while the page is open.
- Pending transactions are sampled. Blocks are read in full when the data provider allows it.
- The AI agent builder and analyst stay hidden until the server settings below exist.
- Pro and Business plans are planned. Nothing is charged today.
- KRTZ is a draft proposal. No token has launched.

Not financial advice.

## AI agent settings

Set these in the hosting dashboard, never in this repository.

- `ANTHROPIC_API_KEY`: the AI key (required)
- `KV_REST_API_URL` and `KV_REST_API_TOKEN`: the Redis database that counts daily use (required)
- `DAILY_LIMIT`: AI tasks a day for the whole site, 100 if not set
- `VISITOR_LIMIT`: AI tasks a day for each visitor, 10 if not set
