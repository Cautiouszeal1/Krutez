# Krutez API

Four serverless functions in `api/`. They answer only on the hosts in `SITE_HOSTS` (default `krutez.com`, `www.krutez.com`),
so other sites cannot use Krutez as a free relay. No route needs an account: login is switched off until paid plans launch.
Nothing here can move coins, place trades or read private keys.

## 1. `GET /api/btc?op=…` — public data

Every answer has the same shape:

```json
{ "ok": true,  "data": { }, "meta": { "source": "Bitcoin network", "fetchedAt": "ISO time", "cached": false, "asOf": "ISO time", "stale": false } }
{ "ok": false, "error": { "code": "INVALID_TXID", "message": "Plain-language message" } }
```

`meta.asOf` and `meta.stale` appear when the value came from a cache; `stale: true` means the source failed and the last good answer
(up to a day old) is shown. `meta.source` never names a provider except the CoinGecko credit its free plan requires.

**Rate limits** (per visitor per minute; shared across servers when Redis is set): 90 requests in total; `token` 20, `lnurlp` 12,
`reserves` 5, `timemachine` 20, `site` 8, `coinsearch` 20, `coinchart` 30, `prices` 30. Over the limit: HTTP 429, code `RATE_LIMITED`.

**Errors:** 400 bad input (`INVALID_*`, `BAD_URL`, `BLOCKED_HOST`…), 403 `WRONG_HOST`, 404 `NOT_FOUND`, 405 `METHOD_NOT_ALLOWED`,
429 `RATE_LIMITED`, 502 `PROVIDER_ERROR` / `BAD_DATA`, 503 `PROVIDER_BUSY`, 504 `PROVIDER_TIMEOUT`, 500 `INTERNAL`.

### Bitcoin

| op | Parameters | Returns |
|---|---|---|
| `health` | — | Service status, block height, whether AI is configured |
| `tx` | `txid` (64 hex) | Status, confirmations, block, fee and fee rate, size, inputs and outputs (amounts in satoshis as strings), change marked, RBF |
| `address` | `address` | Balance, total received and sent, transaction counts, pending amounts |
| `address-txs` | `address`, `after` (txid, optional) | 25 transactions with the change to this address |
| `utxo` | `address` | Unspent outputs |
| `block` | `id` (hash or height) | Block details and the 80-byte header |
| `blocks` | `from` (height, optional) | 15 latest blocks (`items`: height, time, txCount, size, miner…) |
| `block-txs`, `block-txids` | `hash`, `start` | Transactions in a block |
| `tx-hex`, `outspends` | `txid` | Raw transaction; which outputs were spent |
| `network` | — | Height (checked against a second provider), fee estimates, difficulty adjustment, mempool count and size |
| `mempool` | — | Fees, projected next blocks, newest arrivals |
| `mining` | — | Difficulty, 3-day hashrate (EH/s), block subsidy, average fees per block |
| `feehist` | — | Median fee by hour over 7 days |
| `whales` | `minBtc`, `blocks` (1–3), `limit` | Large transactions in the newest blocks |
| `search` | `q` | What a search string is (tx, block, address) |
| `price`, `history` | — | BTC/USD from two sources; daily price history |
| `timemachine` | `date` (YYYY-MM-DD) | Price, last block and network on that day |
| `reserves` | `list` (up to 20 addresses) | Balance and last activity of each |
| `lnurlp` | `address` (name@domain) or `url` | Lightning address check (private networks blocked) |
| `token` | `network` (ethereum, solana), `address` | Token facts from public nodes |
| `world`, `land`, `news` | — | Globe layers, map outline, headlines |
| `market`, `ohlc`, `exchanges`, `treasury`, `derivatives`, `sentiment` | `days` for `ohlc` | Bitcoin market data |

### Crypto markets and everyday tools (added January 2027)

| op | Parameters | Returns | Cache |
|---|---|---|---|
| `coins` | — | Top 100 coins: `id, symbol, name, image, price, change24h, change7d, marketCap, rank, volume24h, high24h, low24h, ath, athDate, supply, maxSupply, spark[]` | 60 s |
| `prices` | `ids` (1–50 coin IDs, comma-separated, `[a-z0-9-]`) | Same fields, for those coins | 60 s |
| `coinsearch` | `q` (2–40 characters) | Up to 15 `{ id, symbol, name, rank }` | 1 h |
| `coinchart` | `id`, `days` (1, 7, 30, 90, 365; default 30) | `{ id, days, points: [[unixSeconds, priceUsd], …] }`, at most ~240 points | 5–30 min |
| `fx` | — | `{ base: "USD", date: "YYYY-MM-DD", rates: { USD: 1, EUR: …, GBP: …, … } }`: 22 major currencies, daily reference rates | 1 h |
| `site` | `url` (http/https, or a bare domain) | `{ host, domain, probe: { https, status, redirect, hsts, cert: { valid, reason, matchesName, issuer, from, to } }, registration: { registered, expires, registrar }, safeBrowsing, threatListConfigured, signs: [[level, text], …] }` | 10 min per host |

`site` connects to the site itself on port 443 with a DNS check that refuses private and reserved addresses (no redirects followed),
reads public RDAP registration data, and, if `SAFE_BROWSING_KEY` is set, asks Google Safe Browsing. `signs` levels: `bad`, `warn`, `note`.

## 2. `/api/agent` — AI

`GET` → `{ ready, web, max }`: whether an AI key is set, whether web search is available, and the largest input in characters.

`POST` with JSON. Only from the Krutez website (same-origin check). Daily limits per visitor and for the site; over the limit: 429.
Answer: `{ parts: [{ type: "text", text }], left, cut }` where `left` is tasks left today for this visitor. Errors: `{ error }` with 400, 403, 429 or 503.

| mode | Body | Notes |
|---|---|---|
| `chat` | `messages: [{ role: "user"|"assistant", content }]` (last 12 used, last must be `user`, ≤ 4,000 characters each) | Krutez AI assistant. Told never to state live prices or give financial advice |
| `pdf` | `name`, `question` (≤ 800), `document` (≤ `max` characters, text with `[Page n]` markers) | The browser extracts the text; the file is never uploaded |
| `research` | `topic` (≤ 400), `depth` (`brief`, `deep`), `web` (bool) | Without web search, answers are labelled as general knowledge and give no sources |
| `write` | `kind` (`article, blog, social, x, project, technical, email, docs`), `tone`, `length`, `brief` (≤ 3,000), `variant` | Keeps to the person's facts; marks gaps as `[add: …]` |
| `create`, `run`, `analyst`, `evidence` | see `api/agent.js` | Agent builder and Bitcoin analyst |

## 3. `POST /api/shield` — warning lists

Body: `{ hosts: [..up to 10], addresses: [..up to 10] }`. Answer:
`{ sites: { size, read, bad: [...] } | null, addresses: { size, read, bad: [...] } | null }`.
`addresses` is the US Treasury OFAC list of sanctioned crypto addresses; `sites` is a public list of crypto phishing websites.
`read` is when Krutez last downloaded the list (refreshed every 6 hours). Nothing checked is stored. 60 checks a minute per visitor.

## 4. `/api/account` — accounts

Closed until `KRUTEZ_ACCOUNTS=on`. While closed, `GET` returns `{ ready: false, open: false, user: null }` and every `POST` returns 403 with code `ACCOUNTS_CLOSED`. See `docs/data-model.md`.
