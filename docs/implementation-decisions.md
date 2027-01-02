# Implementation decisions

No secrets, tokens or personal data are recorded here.

## 2026-12-24: One public data function instead of six

- **Decision:** all public Bitcoin endpoints live in `api/btc.js`, chosen with `?op=` (health, tx, address, address-txs, network, price, whales, token).
- **Reason:** Vercel's Hobby plan allows 12 functions per deployment. The kit's one-file-per-endpoint layout would use most of them. One function also shares one cache.
- **Alternatives:** separate files per the kit; a catch-all route.
- **Trade-off:** one `maxDuration` for all lookups (30 s).
- **Owner approval:** not needed (normal coding decision).

## 2026-12-24: Exact accounting in one shared module

- **Decision:** `api/_lib/btc.js` normalises every transaction to integer satoshis (BigInt), with txid and txid:vout identity, an idempotent `ingest`, and change split into "returned to sender" and "sent to others". Used by `api/btc.js` and `api/agent.js`.
- **Reason:** the kit's step 2, and the duplicate and change-counting problems found in the audit.
- **Trade-off:** change to a new address can't be detected without guessing, so "sent to others" is labelled an upper limit instead of a payment.

## 2026-12-24: Fix the home page feed in place

- **Decision:** amounts that were not looked up in full now show "Up to", and a second id set stops duplicates after the lookup table is trimmed. The feed still runs in the browser.
- **Reason:** keep the existing working feed and its agents, and fix only what was wrong.

## 2026-12-24: User data stays in the existing account record

- **Decision:** the dashboard uses the existing `/api/account` session and its one saved record (`kz:d:{name}`) for the watchlist, alert rules, alerts, preferences, and two new fields: `notes` (private address notes) and `chat` (the last AI conversation). No new write endpoint.
- **Reason:** the kit asks to reuse the verified session and never trust a user ID from the browser. The existing record already has atomic, revision-checked saves.
- **Alternatives:** the kit's separate keys per data type (`krutez:v1:user:{id}:watchlist` and so on). Not used: it would need a second session check and a migration of existing records.
- **Trade-off:** one record per user (up to 400 KB), saved as a whole.
- **Note:** Redis is not configured in production, so today everything is saved in the browser. With `KV_REST_API_URL` and `KV_REST_API_TOKEN` set, it syncs with no code change.
- **Owner approval:** not needed (no new provider, no migration).

## 2026-12-24: The AI fetches its own evidence

- **Decision:** new `evidence` mode in `api/agent.js`. The server finds up to 2 transaction IDs and 2 addresses in the question, fetches them, and gives the model only that evidence, with rules to split "Facts", "Possible explanations" and "Not known", cite each fact, and never name owners. The page shows which data was fetched.
- **Reason:** the kit's step 4C. The old `analyst` mode, where the browser sends the data, is kept for the home page.
- **Trade-off:** usage is counted before the lookup, so a question with nothing to look up still uses one AI task.

## 2026-12-24: Dashboard as its own page

- **Decision:** `dashboard.html`, `dashboard.css`, `dashboard.js`, reachable at /dashboard and linked from the home page. Same colours, font and preferences as the home page. Hash routing (`#whales`, `#utilities` …) so links and the back button work.
- **Reason:** the kit says not to replace the landing page.
- **Not built:** the JSON response viewer for admins. The kit asks for it only if the auth has roles, and Krutez has none.

## 2026-12-24: Honest "not connected" states

- **Decision:** Ethereum, Solana and token lookups return `PROVIDER_NOT_CONFIGURED` (HTTP 501). The token page has a working form that shows that answer.
- **Reason:** the kit forbids made-up prices, holders or liquidity.

## 2026-12-24: Data sources are named on the dashboard

- **Decision:** every lookup shows its source and time, as the kit requires.
- **Note:** this differs from an earlier wish not to name free data services on the site. The kit's rule is newer and more specific, so it was followed. The owner can ask for it to be changed.

## 2026-12-25: Everything works with no keys

- **Decision:** token lookups read Ethereum (ERC-20) and Solana (SPL) token facts from free public nodes (publicnode.com, llamarpc.com, Solana's public endpoint), with the price from CoinGecko's free endpoint when the token is listed. When no AI key is set, the dashboard's analyst uses a built-in, rule-based analyst on the same real data, and says so in every answer.
- **Reason:** the owner asked for every part to work without connecting paid APIs, using real data only.
- **Trade-off:** public nodes and the free price endpoint have rate limits, so a busy moment can show "try again". Solana token names, holders and liquidity are not read. The home page's AI agent builder still needs an AI key, and stays hidden without one.
- **Owner approval:** requested by the owner.

## Bitcoin explorer (/explorer)
- One page, explorer.html/js/css, with hash routes: #/block/<height or hash>, #/tx/<txid>, #/address/<address>, #/mempool, #/tools.
- New /api/btc operations: blocks, block (with the 80-byte header), block-txs, block-txids, tx-hex, outspends, mempool, search. Same answer shape, limits and host pinning as before. Tests: test/explorer.js.
- Verify buttons run src/verify/verify.c, compiled to verify.wasm (6.5 kB, no libc) by src/verify/build.sh. It checks proof of work, txid/wtxid from raw bytes and the merkle root on the visitor's device. test/verify_vectors.py (Python, hashlib) writes the expected answers independently, including the real genesis block; test/verify.js compares.
- The security policy adds 'wasm-unsafe-eval', which lets WebAssembly compile. JavaScript eval stays blocked, and the security test checks both.
- "Follow the coins" uses outspends: each output shows unspent, or the transaction that spent it.
- Fee calculator sizes: 141 vB (P2WPKH 1-in 2-out), 154 (P2TR), 166 (P2SH-P2WPKH), 226 (P2PKH); custom = 10.5 + 68 per input + 31 per output. Shown as estimates.

## Globe and news (/explorer#/world, #/news)
- api/_lib/world.js, ops world, land, news. Tests: test/world.js.
- Layers and what they really measure: companies (CoinGecko public treasury, home country), futures open interest and spot volume (CoinGecko, exchange's registered country, not where traders live) adoption (Chainalysis 2026 index, published ranks only). There is no public live source for "individuals buying by country", so none is shown.
- A layer that fails is marked unavailable; the others still show. Values without a known country are reported, not dropped.
- Land: Natural Earth 1:110m via world-atlas on jsDelivr, turned into evenly spaced dots on the server and cached for a week.
- News: headlines, source and time only from CoinDesk, Cointelegraph, Bitcoin Magazine, Decrypt and The Block RSS. Links must be https on the publisher's own domain; titles are text only.
- A node layer was tried and removed: the btcnodes.io snapshot no longer includes country, so it could not be filled honestly.

## Home page live data through /api/btc
- The home page no longer reads mempool.space from each visitor's browser for the feed and figures. It uses /api/btc ops network, price, blocks, whales and mempool. Each is fetched once by the server, cached in memory and at Vercel's edge (stale-while-revalidate of 2 to 5 minutes), so visitors get an answer at once.
- Before: up to about 90 requests per visitor in a row (three full block lists of several MB, then each large transfer and its coin age one by one with pauses). After: five small requests in parallel.
- Large transfers: the amount is what left the sender (outputs minus change back to an address that paid in), for the 12 largest per refresh read in full; the rest show "Up to" their total output. Coin age is the age of the largest coin spent, from the block that created it.
- The block height is checked against blockstream.info on the server, and the price against two sources (mempool.space and Coinbase), with the spread shown.
- Wallet and transaction lookups typed by the visitor still go to the public providers directly.

## Provider names are not shown
- Visitors see neutral labels ("Bitcoin network", "Two independent price sources", "a second, independent provider", "Public-domain world map", "Independent industry research"), set in one place: label() in api/btc.js.
- Exceptions: CoinGecko is credited ("Data provided by CoinGecko") wherever its data appears, because its free keyless plan requires attribution; news headlines keep their publisher's name.
- Outside links that pointed to a provider's explorer now point to the Krutez explorer.
- Tests check that answers carry no provider names (test/explorer.js, test/world.js, test/btc.js).

## Everyday tools, trust pages, installable app (27 December 2026)
- Explorer tools: #/track (payment status, confirmation estimate from the next likely blocks, replace-by-fee and child-pays-for-parent advice), #/request and #/pay (BIP 21 link and QR code; qr.js, own encoder, checked by OpenCV in test/qr.py), #/check (before-you-send checks: network mix-ups, checksum, sanctions list, reuse, dust, fee share, large amounts), #/savings (regular buys at real past prices, whole satoshis), #/status (each data feed timed from the browser). Price chart on the overview.
- op=history: price history from the provider, one point per day where daily data exists, weekly before; dailyFrom says where daily prices begin. Euro and pound rates come with it and replace the browser's direct currency calls.
- op=raw: the home page's own lookups (address, address transactions, transaction, outspends) through the server, with an allow-list of read-only paths. The security header no longer lists any data provider.
- terms.html and privacy.html (at /terms and /privacy) describe what the code does. Every footer names OpenTech Limited, Marshall Islands, Reg. No. 123335. No street address is shown.
- manifest.webmanifest, sw.js (network first, cache only when offline, never /api/), pwa.js (Install button where allowed).
- /explorer/tx/<id>, /explorer/block/<id>, /explorer/address/<a> open the matching explorer page; explorer files use absolute paths for this.
- Currency choice is dollar, euro or pound only. The creator kit's Africa topic was replaced by a worldwide one.

## Home page refresh and richer explorer overview (27 December 2026)
- Home: news strip under the opening section (home.js, headlines only), a new "Explore Bitcoin and use everyday tools" section after "Bitcoin right now", an "Open the explorer" button, section labels, and the security audit moved next to the token. All earlier sections and text stay. home.css is a style layer on top of the original ash design, with phone rules.
- Explorer overview: news strip, tool shortcuts, a large-transfers chart and list (same exact accounting as the home page), and a small globe that opens #/world. These parts are kept between refreshes, and the globe restarts when you come back.

## Whitepaper 1.5 (27 December 2026)
- Whitepaper: explorer in full in 6.3 (on-device checks, globe, news, status, shareable links), new 6.10 everyday tools, 6.1 twelve largest read in full, section 13 before-you-send, section 14 server lookups, on-device checks, installed app, terms and privacy, 17.1 names OpenTech Limited (no address), roadmap 2026 and 2027, appendix B, glossary, change log. Supply, allocation and vesting unchanged.
- Home page roadmap, free plan, whitepaper summary (1.5), feed note and two FAQ answers updated to match. Tokenomics footer and creator kit feature list updated; kit and whitepaper PDF rebuilt.

## Whitepaper 1.6: 30% unlocked at launch (27 December 2026)
- At launch: liquidity 7% (all), ecosystem grants 16% (all, previously over 48 months) and 70,000,000 agent rewards (the other 270,000,000 over 48 months). Team, backers and treasury unchanged. Total 300,000,000 (30%); 33.4% at month 6, 39.3% at month 12, half by month 18, 61.2% at month 24, 83.1% at month 36, 100% at month 48.
- Generated with the whitepaper model (cum() now uses the launch share) in an isolated copy of build.py, then three-way merged into whitepaper.html and tokenomics.html so hand edits stayed. CSV and Excel regenerated; Excel's launch column is the share of each allocation, checked against the CSV for every month. app.js carries the same schedule for the home page.
- The change is shown beside the old 7% figure in section 9, on the tokenomics page and on the one-page PDF, as section 17.2 promises. The unlock risk in section 16 mentions the 30%.
- The private funding model and tokenomics comparison sheets (outside the website) were not changed.

## Ten everyday tools and whitepaper 1.7 (29 December 2026)
- explorer-tools.js (loaded before explorer.js, which passes its helpers in): #/tools/stuck, timing, lightning, health, message, backup, clock, watch, mining, convert. The Tools page groups all 15 tools.
- Stuck payments: replace-by-fee new fee = max(target rate × size, old fee + 1 sat/vB × size) (BIP 125 rules 3 and 4); child-pays-for-parent fee = target × (parent + child size) − parent fee, child size from the output's address type (one input, one SegWit output). Uses op=tx, op=mempool and op=outspends.
- Best time to send: op=feehist (block fee rates over 7 days, cached 30 min), grouped by day and hour in the visitor's time zone. The low-fee alert and the watchlist run while the page is open and use browser notifications if allowed; nothing is sent to the server. Alerts while the site is closed still need the database and notification keys.
- Wallet health: op=utxo (unspent coins of an address, largest 500). Input sizes: legacy 148, wrapped SegWit 91, SegWit 68, Taproot 58, SegWit script 105 vB.
- Mining: op=mining (hashrate, difficulty, height, subsidy and average fees of the last 144 blocks, cached 10 min). Earnings = hashrate × 86,400 × (subsidy + fees) ÷ (difficulty × 2^32).
- Halving clock uses the network's recent average block time (op=network now also gives nextRetargetHeight, progressPercent and averageBlockSeconds).
- btc-tools.js, built from src/btctools.js with @noble/curves and @noble/hashes (same build as tools.js), loads only on the Lightning and message pages. Message checks: legacy BIP 137 signatures and BIP 322 simple signatures (P2WPKH, P2TR, with or without the smp prefix). Multisig and full BIP 322 proofs are refused with a plain reason. Lightning: BOLT 11 reader rules (one p and one s field, fixed lengths, d or h, unknown even features, low-S when n is given; high-S accepted with recovery).
- Tests: test/btctools.js (177 checks) against the BIP 322 vectors, every BOLT 11 example (valid and invalid) and 24 legacy signatures made by test/legacy_sig_vectors.py, an independent Python secp256k1. The high-S BOLT 11 example recovers to 02d0139c… with its flag; the independent Python recovery agrees. A Bitcoin Core signmessage vector recalled from memory did not verify in either implementation, so it was not used.
- Whitepaper 1.7: section 6.10, section 1 and appendix B list the tools; 17.2 change log. The PDF footer printed "whitepaper 1.4" on every page since 1.4; pdf.py now reads the version from whitepaper.html.

## Coming in 2028: advanced paid tools; whitepaper 1.8 (29 December 2026)
- Twelve tools planned for the paid plans in 2028, listed once in features.py (ADV2028) and copied into the explorer (KXT.SOON), the home page pricing section, whitepaper section 7.1, appendix B and the creator kit. Every one is labelled "Coming soon" and none links to a working page. Prices stay as planned: Pro $19, Business $99 a month.
- Region-specific country words and local exchange brands were taken out of the scam-link rules. Global brands stay. The security audit 3.1 PDF now says "a third language" where it named a regional language; the edit was made to the PDF text and the line was reflowed to fit. Country names in the world globe's public datasets were kept.

## Login and sign-up closed until the paid plans open; whitepaper 1.9 (29 December 2026)
- One switch: the server setting KRUTEZ_ACCOUNTS. Unless it is "on", GET /api/account answers { open: false } and every POST is refused with 403 ACCOUNTS_CLOSED, without touching the database. The AI-task allowance gives visitors the whole free share (no half kept for accounts), and the status page says saved data stays in the browser.
- The home page asks /api/account at start. Only when it says open does it show the Log in button (#acct, hidden by default), add body.acct (which shows .aon text and hides .aoff text), restore a saved session and accept ?connect=login. While closed, wopen('login') does nothing; connecting a wallet to check it (scan) or to add an address (watch) still works.
- Accounts already saved in a browser are not opened and not deleted, so they come back when accounts open. The live server never had its account database switched on, so no account was ever stored on Krutez servers.
- The account code and its tests stay: run.sh runs limits, server and security tests with KRUTEZ_ACCOUNTS=on, and test/closed.js checks the closed state. /home/claude/t/acct.py checks both states in a browser.
- To open accounts with the paid plans: set KRUTEZ_ACCOUNTS=on (and the database keys) in Vercel, then update the privacy notice, terms, whitepaper 6.6 and appendix B, and move the accounts items in features.py back to the live list.

## Markets page and upgrades across the site; whitepaper 1.10 (29 December 2026)
- api/_lib/market.js: ops market, ohlc (1/7/30/90/365 days), exchanges, treasury, derivatives, sentiment. Every value is checked; failed sources serve the last good copy for up to a day, marked stale with its time. A "busy" answer is retried once after 2.5 s. COINGECKO_API_KEY (Demo) is used if set. Live price cache cut to 20 s (CDN 15 s).
- Exchanges are ranked by ±2% order depth; a market whose reported volume is more than 300 times its depth is flagged "unusual" and hidden by default (live data showed $1.7B volume on $5.5K depth).
- markets.html/js/css: market panel, chart (candles/line, linear/log, volume, crosshair, CSV), dominance, Fear & Greed (credited next to the index), exchanges, futures, treasuries, price alerts (localStorage), widgets. Lower boxes load when scrolled into view. widget.html/js: price, fees, market; vercel.json allows only /widget to be framed by other sites, and /markets to frame its own pages.
- Credits: CoinGecko and Alternative.me are named next to their data only, as their free plans require; the owner chose to keep them. The whitepaper does not name them in new text.
- Home: market cap, volume, dominance and Fear & Greed figures; halving date from the real recent block time; last-hour transfer summary; wallet check shows total sent, address type and links; Defence adds Lightning invoice and signed message checks (btc-tools.js, loaded when used); agents add three triggers (24-hour move, Fear & Greed down to / up to) with sentence parsing and two templates.
- Dashboard: market row on the overview, whale/watchlist/alerts CSV downloads, watchlist totals, explorer link from a wallet, tool links in Utilities.
- Explorer: market row on the overview, weekly fee chart on the mempool page, news search, publisher filters, time groups and 5-minute refresh, globe country search, show-all and CSV, Markets group in Tools, and six market feeds with freshness on Status.

## 2028 paid tools are now on-chain tools; whitepaper 1.11 (29 December 2026)
- The owner asked for paid tools that do what people do on the Bitcoin chain every day. In 2026 most daily transactions came from Runes, Ordinals, BRC-20 and timestamping, plus ordinary payments.
- The twelve tools from 1.8 were replaced by four, all on Pro, with bulk versions on Business: Runes and Ordinals desk, Smart send (batch payments, fee bump, merging small coins), Vaults and inheritance (multisig with a time-locked recovery path) and Proof and timestamp.
- Krutez stays non-custodial: it prepares each transaction and the user's own wallet signs it. No tool holds keys or coins.
- The list lives once in features.py (ADV2028) and is copied into explorer-tools.js (KXT.SOON), the home page pricing section and grid, whitepaper 7.1, appendix B and the creator kit. The markets page no longer promises ETF flows for 2028.

## KRTZ supply 500M and planned price $0.06; whitepaper 1.12 (30 December 2026)
- The developer asked for a total supply of 500,000,000 KRTZ and to keep the fully diluted value at or below $50M, with $20–40M acceptable. The owner chose $0.06 per KRTZ ($30M FDV) and asked for the price to be shown publicly.
- Shares and unlock schedules did not change. Amounts updated in (whitepaper 9, 10 and Appendix A, tokenomics page, home page, app.js allocation text, unlock CSV, Excel, one-page PDF, creator kit).
- The price is described as planned, not an offer to sell, and subject to change. No raise amount or funding round appears anywhere public.

- The owner asked that nothing public mention the earlier supply figure, so the change notes and the 1.12 change-log entry don't state it.

## Eight more free tools; whitepaper 1.13 (30 December 2026)
- New file explorer-more.js adds seven pages to the explorer tools (#/tools/qr, lnaddr, impact, time, reserves, bot, learn) and the globe gains a Nodes layer (#/world/nodes).
- QR check reads codes with the browser's BarcodeDetector where it exists, otherwise jsQR (Apache 2.0, /jsqr.js, loaded only on that page). Seed phrases and private keys are recognised, stopped with a warning and never shown back. The camera is allowed for Krutez's own pages only (Permissions-Policy camera=(self)).
- Lightning address check: api/_lib/extra.js asks the Lightning server for its LNURL-pay details. To stop the server being used to reach private networks, every resolved address is checked, the connection uses the checked address, redirects are refused, answers are capped at 64 KB and 6 seconds, and only https on port 443 is allowed. Limit 12 checks a minute per visitor.
- Price impact is an estimate from the ±2% order-book depth Krutez already collects, assuming the orders in that band are even; unusual markets are left out.
- Time machine uses the daily price history and the block at the end of the chosen day; supply and reward come from the height. Reserve checker: up to 20 addresses, 5 checks a minute.
- Node map: reachable nodes from a public crawler, counted by country; Tor nodes have no location and are reported apart. Labelled "Bitcoin network data".
- Community bot runs in the visitor's browser and posts to their own Discord webhook or Telegram bot; those secrets stay in the browser and go only to Discord or Telegram (CSP connect-src now includes api.telegram.org). Always-on bots wait for a server and database.
- Tests: test/extra.js (47 checks, including private-network blocking) and a browser test of every new page on a phone and a desktop.

## January 2027: 28-tool platform build (whitepaper 1.14)

- Kept the plain HTML/JS architecture and the Light ash design (owner's choice) instead of the navy and purple React redesign in the brief. New tools register in the existing `window.KXT` registry, one file per group.
- Portfolios, coin watchlists, price alerts, AI conversations and checklist progress are saved in the visitor's browser, because accounts stay closed until paid plans launch. The portfolio can be exported and imported as a JSON backup.
- Price alerts run once a minute on any open explorer page and say plainly that they stop when every Krutez page is closed. Always-on alerts need accounts and a scheduled job.
- The currency converter leaves out the naira (owner's decision) and shows the date of the daily reference rates; Bitcoin uses the live price.
- The AI tools go through `/api/agent`, so the key never reaches the browser. The research assistant labels answers as general knowledge and gives no sources unless the paid service actually searched the web. The AI tools show "not switched on" until `GROQ_API_KEY` or `ANTHROPIC_API_KEY` is set.
- PDFs are read in the browser with pdf.js; only the text needed for an answer is sent. Images become PDFs with pdf-lib in the browser. Office formats and scanned PDFs are not offered, because they cannot be handled reliably there.
- The scientific calculator uses its own parser (`daily-lib.js`), never `eval` or `Function`.
- Security Centre warnings come only from named, real sources: the OFAC sanctioned-address list, a public crypto phishing-site list, the website itself, public RDAP records and, with `SAFE_BROWSING_KEY`, Google Safe Browsing. No risk scores.
- Images are loaded as `data:` URLs, because the content security policy allows `data:` images but not `blob:` ones. This also fixed photo upload in the QR check tool.
