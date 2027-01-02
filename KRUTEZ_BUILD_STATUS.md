# Krutez build status

Last updated: 2 January 2027. Whitepaper version at this date: 1.13.

All 28 tools from the platform brief are live at **krutez.com/explorer#/tools**, each on its own page with its own code,
input checks, loading and error states, results, a "How to use this tool" section and automated tests.
Design decisions made with the owner for this build: keep the Light ash design (no navy and purple redesign), keep naira out of
the currency converter, and save portfolios, watchlists, alerts, chats and checklist progress **in the visitor's browser**
(accounts stay closed until paid plans launch).

Legend: ✓ done · — not needed for this tool · ⚙ works, needs a server setting for full use

| # | Tool | Route | Page / UI | Server | Data source | Logic | Validation | Errors | Tests | Docs | Status | Remaining |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Bitcoin transaction explorer | `#/tx/…`, `#/address/…`, `#/block/…` | ✓ | ✓ `tx`, `block`, `address` | Bitcoin network, second provider check | ✓ | ✓ | ✓ | ✓ xt.py, test/explorer.js | ✓ | Live | — |
| 2 | Bitcoin address checker | `#/address/…`, `#/tools/validate` | ✓ | ✓ `address`, `address-txs` | Bitcoin network | ✓ | ✓ checksum on device | ✓ | ✓ | ✓ | Live | — |
| 3 | Bitcoin fee estimator | `#/tools/feeest` | ✓ | ✓ `network` | Bitcoin network | ✓ BIP-141 sizes | ✓ | ✓ | ✓ t28.py | ✓ | Live | — |
| 4 | Bitcoin DCA calculator | `#/savings` | ✓ start and end dates, average price, profit/loss | ✓ `history`, `price` | Daily price history | ✓ | ✓ | ✓ | ✓ t28.py | ✓ | Live | — |
| 5 | Bitcoin network monitor | `#/tools/network` | ✓ refreshes every 30 s | ✓ `network`, `mining`, `blocks` | Bitcoin network | ✓ | — | ✓ | ✓ t28.py | ✓ | Live | — |
| 6 | Live crypto market tracker | `#/tools/crypto`, `#/tools/coin/<id>` | ✓ table, filter, sort, sparklines, charts | ✓ `coins`, `prices`, `coinchart` | CoinGecko (credited) | ✓ | ✓ | ✓ stale data labelled | ✓ test/daily.js, t28.py | ✓ | Live | Optional `COINGECKO_API_KEY` raises limits |
| 7 | Crypto portfolio manager | `#/tools/portfolio` | ✓ add, edit, delete, totals, P/L, allocation, backup file | ✓ `prices` | CoinGecko | ✓ | ✓ | ✓ | ✓ t28.py | ✓ | Live | Saved in the browser only; server sync when accounts open |
| 8 | Crypto watchlist | `#/tools/coinwatch` | ✓ search, add, remove, live prices | ✓ `coinsearch`, `prices` | CoinGecko | ✓ | ✓ | ✓ | ✓ t28.py | ✓ | Live | Saved in the browser only |
| 9 | Crypto price alerts | `#/tools/alerts` | ✓ above/below, on/off, history, notification and sound settings | ✓ `prices` | CoinGecko | ✓ | ✓ refuses targets already crossed | ✓ | ✓ t28.py | ✓ | Live | Checked while a Krutez explorer page is open (page says so). Always-on alerts need accounts + a scheduled job |
| 10 | Krutez AI assistant | `#/tools/assistant` | ✓ chat, history, new, delete, clear, copy | ✓ `/api/agent` mode `chat` | AI service | ✓ | ✓ | ✓ | ✓ test/aimodes.js, t28.py | ✓ | ⚙ | Set `GROQ_API_KEY` (or `ANTHROPIC_API_KEY`) in Vercel |
| 11 | AI PDF assistant | `#/tools/pdf` | ✓ upload, text extraction, summary, key facts, questions | ✓ mode `pdf` | pdf.js in the browser + AI service | ✓ picks relevant pages for long files | ✓ type, size (15 MB), pages (300), scanned PDFs | ✓ | ✓ | ✓ | ⚙ | Same AI key. Scanned PDFs (images only) are not read |
| 12 | AI research assistant | `#/tools/research` | ✓ | ✓ mode `research` | AI service; web search only with the paid service | ✓ | ✓ | ✓ | ✓ | ✓ | ⚙ | Same AI key. Without web search, answers are labelled general knowledge and list no sources |
| 13 | AI writing assistant | `#/tools/write` | ✓ 8 kinds, tone, length, copy, new version | ✓ mode `write` | AI service | ✓ | ✓ | ✓ | ✓ | ✓ | ⚙ | Same AI key |
| 14 | Currency converter | `#/tools/currency` | ✓ 22 currencies + BTC, rate date shown | ✓ `fx` | Daily reference rates; BTC live | ✓ | ✓ | ✓ never shows old rates as live | ✓ | ✓ | Live | Naira left out by owner's decision |
| 15 | QR code generator | `#/tools/qrmake` | ✓ text, link, contact, Wi-Fi, email; PNG and SVG | — | On device | ✓ ISO 18004 encoder (qr.js) | ✓ | ✓ | ✓ test/qr.py, t28.py | ✓ | Live | — |
| 16 | Password generator | `#/tools/password` | ✓ length, character sets, look-alikes, strength, copy | — | `crypto.getRandomValues`, unbiased | ✓ | ✓ | ✓ | ✓ uniformity test | ✓ | Live | Nothing stored |
| 17 | Percentage calculator | `#/tools/percent` | ✓ 7 calculations | — | On device | ✓ | ✓ | ✓ zero guards | ✓ | ✓ | Live | — |
| 18 | Unit converter | `#/tools/units` | ✓ 7 categories | — | On device, exact factors | ✓ | ✓ | ✓ | ✓ | ✓ | Live | — |
| 19 | File converter | `#/tools/files` | ✓ images ↔ PNG/JPEG/WebP, images → PDF, CSV ↔ JSON, JSON tidy | — | On device (canvas, pdf-lib) | ✓ | ✓ type, 25 MB | ✓ success only after real output | ✓ | ✓ | Live | Office formats not offered (cannot be done reliably in the browser) |
| 20 | Time zone converter | `#/tools/tz` | ✓ any IANA zone, next/previous day | — | Browser time zone data | ✓ DST-safe | ✓ | ✓ | ✓ | ✓ | Live | — |
| 21 | Basic calculator | `#/tools/calc` | ✓ keypad and keyboard | — | On device | ✓ | ✓ | ✓ divide by zero | ✓ | ✓ | Live | — |
| 22 | Scientific calculator | `#/tools/scical` | ✓ trig (deg/rad), logs, powers, roots, n!, nCr, constants, history | — | Own parser (daily-lib.js), never `eval` | ✓ | ✓ | ✓ | ✓ 30+ cases | ✓ | Live | — |
| 23 | Bitcoin address validation | `#/tools/validate` | ✓ explains typos, test-network, other coins | — | On device | ✓ Base58Check, Bech32/Bech32m | ✓ | ✓ | ✓ | ✓ | Live | — |
| 24 | Suspicious address warnings | `#/tools/risk` | ✓ status, source, list size, last updated, limitations | ✓ `/api/shield` | US Treasury OFAC sanctioned addresses | ✓ | ✓ | ✓ says "not checked" if the list is down | ✓ | ✓ | Live | No commercial threat feed; the page says so |
| 25 | Transaction risk information | `#/tools/txrisk` | ✓ indicators with explanations | ✓ `tx`, `network`, `/api/shield` | Bitcoin network + OFAC list | ✓ | ✓ | ✓ | ✓ | ✓ | Live | — |
| 26 | Website safety checker | `#/tools/site` | ✓ HTTPS, certificate, HSTS, redirects, domain age, registrar, phishing list, URL signs | ✓ `site`, `/api/shield` | The site itself, public RDAP, phishing list | ✓ | ✓ private networks refused | ✓ | ✓ | ✓ | Live ⚙ | Optional `SAFE_BROWSING_KEY` adds Google Safe Browsing |
| 27 | Crypto scam education | `#/tools/scams` | ✓ 10 scams, warning signs, prevention, what to do | — | Editorial (array in explorer-safe.js) | ✓ | — | — | ✓ | ✓ | Live | Review every 6 months |
| 28 | Wallet security checklist | `#/tools/checklist` | ✓ 29 items in 8 groups, progress saved | — | On device | ✓ | — | — | ✓ | ✓ | Live | — |

## Where the code is

- Tool registry: `explorer-tools.js` (`window.KXT.pages`, `LIST`); each file adds its own pages.
- `explorer-money.js`: tools 3, 5–9 and the shared helpers (`window.KD`: formatting, charts, coin picker, browser storage).
- `explorer-ai.js`: tools 10–13. `explorer-daily.js`: tools 14–22. `explorer-safe.js`: tools 23–28.
- `daily-lib.js`: calculator parser, percentages, units, passwords, time zones, CSV/JSON (shared with tests).
- `api/_lib/daily.js`: exchange rates, coin markets, website check. `api/agent.js`: AI modes.
- Vendored libraries, unchanged: `vendor/pdfjs/` (pdf.js 6.2.108, Apache-2.0), `vendor/pdf-lib/` (pdf-lib 1.17.1, MIT).

## Tests (2 January 2027)

| Suite | Result |
|---|---|
| `sh test/run.sh` (all server suites, incl. new `test/daily.js` 91 and `test/aimodes.js` 25) | All passed |
| Browser: all 28 tools on phone (390 px) and desktop (1280 px), no page errors, no sideways scrolling | 227 passed |
| Browser: explorer 128, tools 68, more tools 56, home 38, security headers 41 | All passed |

## Not done in this build (and why)

- Navy and purple redesign: owner chose to keep the Light ash design.
- Server-side accounts for portfolios, watchlists and chats: accounts stay closed until paid plans launch; data stays in the browser.
- Always-on price alerts: need accounts and a scheduled job. Alerts work while a Krutez page is open, and the page says so.
- Office document conversion and OCR for scanned PDFs: not reliable in the browser.
