// Public Bitcoin data for the Krutez dashboard. Read-only: nothing here can move coins or change an account.
// GET /api/btc?op=health|tx|address|address-txs|network|price|whales|token
//               |fx|coins|prices|coinsearch|coinchart|site
//               |blocks|block|block-txs|block-txids|tx-hex|outspends|mempool|search|world|land|news|history|raw
// Every answer has the same shape:
//   { ok: true, data, meta: { source, fetchedAt, cached } }
//   { ok: false, error: { code, message } }
const B = require('./_lib/btc.js');
const T = require('./_lib/tokens.js');
const Wd = require('./_lib/world.js');
const M = require('./_lib/market.js');
const X = require('./_lib/extra.js');
const D = require('./_lib/daily.js');
const { host, ip, accountsOpen } = require('./_lib/guard.js');

const env = process.env;
const hasDb = () => Boolean((env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL) && (env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN));
const hasAi = () => Boolean(env.GROQ_API_KEY || env.ANTHROPIC_API_KEY);

// Requests per visitor per minute. With the database they are counted across every server copy, so the limit holds
// however many copies are running. Without it, or if the database does not answer, each copy counts on its own.
// Token lookups ask outside public nodes several times each, so they have a lower limit of their own.
const crypto = require('crypto');
const hits = new Map();
const local = k => {
  const m = Math.floor(Date.now() / 60000), key = k + ':' + m, n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  if (hits.size > 5000) for (const x of hits.keys()) if (!x.endsWith(':' + m)) hits.delete(x);
  return n;
};
const shared = async k => {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  const key = 'kz:b:' + crypto.createHash('sha256').update(token + k).digest('hex').slice(0, 32) + ':' + Math.floor(Date.now() / 60000);
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify([['INCR', key], ['EXPIRE', key, 120, 'NX']]), signal: AbortSignal.timeout(3000) });
  const j = await r.json();
  if (!r.ok || !Array.isArray(j) || j[0].error) throw Error('database');
  return Number(j[0].result);
};
const LIMITS = { all: 90, token: 20, lnurlp: 12, reserves: 5, timemachine: 20, site: 8, coinsearch: 20, coinchart: 30, prices: 30 };
const tooMany = async (who, op) => {
  const checks = [['all', who]];
  if (['token', 'lnurlp', 'reserves', 'timemachine', 'site', 'coinsearch', 'coinchart', 'prices'].includes(op)) checks.push([op, who]);
  for (const [name, id] of checks) {
    const k = name + ':' + id;
    let n;
    if (hasDb()) { try { n = await shared(k); } catch { n = local(k); } } else n = local(k);
    if (n > LIMITS[name]) return true;
  }
  return false;
};

const send = (res, status, body) => res.status(status).json(body);
// The source label visitors see. Provider names are not shown, except CoinGecko, whose free plan requires
// attribution wherever its data appears, and news publishers, whose headlines are theirs.
const LABEL = { fx: 'Daily reference exchange rates', coins: M.CREDIT, prices: M.CREDIT, coinsearch: M.CREDIT, coinchart: M.CREDIT, site: 'The website itself and public domain registration records', lnurlp: 'The Lightning server itself', timemachine: 'Bitcoin network and price history', reserves: 'Bitcoin network', market: M.CREDIT, ohlc: M.CREDIT, exchanges: M.CREDIT, treasury: M.CREDIT, derivatives: M.CREDIT, sentiment: 'Fear & Greed Index by Alternative.me', history: 'Bitcoin price history', price: 'Two independent price sources', world: 'Krutez world data. Market data provided by CoinGecko', land: 'Public-domain world map', health: 'Krutez' };
const label = (op, src) => op === 'news' ? src : op === 'token' ? (/coingecko/i.test(src || '') ? 'Public blockchain nodes. Price data provided by CoinGecko' : 'Public blockchain nodes') : LABEL[op] || 'Bitcoin network';
const good = (res, r, maxAge = 30, swr = maxAge, op = '') => {
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=${swr}`);
  return send(res, 200, { ok: true, data: r.data, meta: { source: label(op, r.source), fetchedAt: new Date().toISOString(), cached: Boolean(r.cached), ...(r.asOf ? { asOf: r.asOf, stale: Boolean(r.stale) } : {}) } });
};
const fail = (res, status, code, message) => { res.setHeader('Cache-Control', 'no-store'); return send(res, status, { ok: false, error: { code, message } }); };

const one = (q, k, max = 120) => { const v = q[k]; const s = Array.isArray(v) ? v[0] : v; return typeof s === 'string' ? s.slice(0, max) : ''; };

const ops = {
  async health() {
    let bitcoin = 'unavailable', height = null;
    try { height = await B.tipHeight(); bitcoin = 'online'; } catch {}
    return {
      data: {
        status: bitcoin === 'online' ? 'ok' : 'degraded', bitcoin, height,
        accountsStorage: hasDb() && accountsOpen() ? 'server' : 'browser', ai: hasAi() ? 'configured' : 'not configured',
        chains: { bitcoin: bitcoin === 'online' ? 'live' : 'unavailable', ethereum: 'tokens only', solana: 'tokens only' },
        tokenProvider: 'public nodes', builtInAnalyst: true
      }, source: 'Krutez', cached: false
    };
  },
  tx: q => B.tx(one(q, 'txid')),
  address: q => B.addressSummary(one(q, 'address')),
  'address-txs': q => B.addressTxs(one(q, 'address'), one(q, 'after')),
  network: () => B.network(),
  blocks: q => B.blocks(one(q, 'from', 8)),
  block: q => B.block(one(q, 'id', 64)),
  'block-txs': q => B.blockTxs(one(q, 'hash', 64), one(q, 'start', 7)),
  'block-txids': q => B.blockTxids(one(q, 'hash', 64)),
  'tx-hex': q => B.txHex(one(q, 'txid')),
  outspends: q => B.outspends(one(q, 'txid')),
  mempool: () => B.mempool(),
  search: q => B.search(one(q, 'q', 100)),
  world: () => Wd.world(),
  land: () => Wd.land(),
  news: () => Wd.news(),
  price: () => B.price(),
  history: () => B.history(),
  raw: q => B.raw(one(q, 'path', 120)),
  utxo: q => B.utxos(one(q, 'address')),
  market: () => M.market(),
  ohlc: q => M.candles(one(q, 'days', 4)),
  exchanges: () => M.tickers(),
  treasury: () => M.treasury(),
  derivatives: () => M.derivatives(),
  sentiment: () => M.sentiment(),
  feehist: () => B.feeHistory(),
  mining: () => B.mining(),
  lnurlp: q => X.lnurlp({ address: one(q, 'address', 330), url: one(q, 'url', 600) }),
  timemachine: q => X.timeMachine(one(q, 'date', 10)),
  reserves: q => X.reserves(one(q, 'list', 2000)),
  fx: () => D.fx(),
  coins: () => D.coins(),
  prices: q => D.coinPrices(one(q, 'ids', 2000)),
  coinsearch: q => D.coinSearch(one(q, 'q', 40)),
  coinchart: q => D.coinChart(one(q, 'id', 80), one(q, 'days', 4)),
  site: q => D.site(one(q, 'url', 400)),
  async whales(q) {
    const min = one(q, 'minBtc', 20) || '10', s = B.toSats(min);
    if (s === null || s < 100000000n || s > 2100000000000000n) throw new B.Problem(400, 'INVALID_THRESHOLD', 'Choose a minimum between 1 and 21,000,000 BTC.');
    const blocks = Number(one(q, 'blocks', 2) || 1);
    if (![1, 2, 3].includes(blocks)) throw new B.Problem(400, 'INVALID_RANGE', 'Choose 1, 2 or 3 blocks.');
    const limit = Number(one(q, 'limit', 4) || 60);
    if (!Number.isInteger(limit) || limit < 1 || limit > 300) throw new B.Problem(400, 'INVALID_LIMIT', 'Choose a limit from 1 to 300.');
    return B.whales({ minSats: s.toString(), blocks, limit });
  },
  // Token facts read from the Ethereum or Solana blockchain through free public nodes. No key needed.
  async token(q) {
    const network = one(q, 'network', 20).toLowerCase();
    if (network === 'bitcoin') throw new B.Problem(400, 'NOT_A_TOKEN_NETWORK', 'Bitcoin has no token contracts like Ethereum or Solana.');
    if (!['ethereum', 'solana'].includes(network)) throw new B.Problem(400, 'UNSUPPORTED_NETWORK', 'Choose Ethereum or Solana.');
    return T.token(network, one(q, 'address', 64));
  }
};

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return fail(res, 405, 'METHOD_NOT_ALLOWED', 'Only GET is allowed.');
    // Only the real website may use this, so it can't be used as a free relay by other sites.
    if (!host(req)) return fail(res, 403, 'WRONG_HOST', 'Open this from the Krutez website.');
    const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    const op = one(q, 'op', 20);
    if (!Object.prototype.hasOwnProperty.call(ops, op)) return fail(res, 400, 'UNKNOWN_OP', 'Unknown request.');
    const net = one(q, 'network', 20).toLowerCase();
    if (op !== 'token' && net && net !== 'bitcoin') return fail(res, 400, 'UNSUPPORTED_NETWORK', 'Only Bitcoin is live. Ethereum and Solana are not connected yet.');
    if (await tooMany(ip(req), op)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.');
    const r = await ops[op](q);
    const ages = { fx: 3600, coins: 60, prices: 60, coinsearch: 3600, coinchart: 600, site: 600, lnurlp: 60, timemachine: 3600, reserves: 60, market: 30, ohlc: 60, exchanges: 300, treasury: 1800, derivatives: 300, sentiment: 1800, feehist: 1800, mining: 600, utxo: 60, history: 3600, whales: 30, network: 30, price: 15, world: 900, land: 604800, news: 600, health: 15, tx: 60, mempool: 10, blocks: 15, 'tx-hex': 3600, 'block-txids': 3600, 'block-txs': 300 };
    // Live data may be served up to a few minutes old while a fresh copy is fetched in the background,
    // so visitors get an answer at once instead of waiting for the Bitcoin providers.
    const swr = { fx: 21600, coins: 300, prices: 120, coinsearch: 21600, coinchart: 1800, site: 600, lnurlp: 60, timemachine: 21600, reserves: 60, market: 120, ohlc: 600, exchanges: 900, treasury: 7200, derivatives: 900, sentiment: 7200, feehist: 7200, mining: 1800, history: 21600, whales: 300, network: 300, price: 60, blocks: 300, mempool: 120, news: 1800, world: 3600 };
    return good(res, r, ages[op] || 30, swr[op] || ages[op] || 30, op);
  } catch (e) {
    if (e instanceof B.Problem || e instanceof M.Problem || e instanceof D.Problem || (e && e.constructor && e.constructor.name === 'Problem' && e.status)) return fail(res, e.status, e.code, e.message);
    console.error('btc', e && e.message);
    return fail(res, 500, 'INTERNAL', 'Something went wrong. Try again.');
  }
};
