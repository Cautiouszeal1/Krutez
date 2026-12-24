// Public Bitcoin data for the Krutez dashboard. Read-only: nothing here can move coins or change an account.
// GET /api/btc?op=health|tx|address|address-txs|network|price|whales|token
// Every answer has the same shape:
//   { ok: true, data, meta: { source, fetchedAt, cached } }
//   { ok: false, error: { code, message } }
const B = require('./_lib/btc.js');
const { host, ip } = require('./_lib/guard.js');

const env = process.env;
const hasDb = () => Boolean((env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL) && (env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN));
const hasAi = () => Boolean(env.GROQ_API_KEY || env.ANTHROPIC_API_KEY);

// Requests per visitor per minute, counted on each server copy. Lookups are cached, so normal use stays far below this.
const hits = new Map();
const tooMany = (who, max = 90) => {
  const now = Date.now(), m = Math.floor(now / 60000), k = who + ':' + m, n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  if (hits.size > 5000) for (const key of hits.keys()) if (!key.endsWith(':' + m)) hits.delete(key);
  return n > max;
};

const send = (res, status, body) => res.status(status).json(body);
const good = (res, r, maxAge = 30) => {
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=${maxAge}`);
  return send(res, 200, { ok: true, data: r.data, meta: { source: r.source, fetchedAt: new Date().toISOString(), cached: Boolean(r.cached) } });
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
        accountsStorage: hasDb() ? 'server' : 'browser', ai: hasAi() ? 'configured' : 'not configured',
        chains: { bitcoin: bitcoin === 'online' ? 'live' : 'unavailable', ethereum: 'not configured', solana: 'not configured' },
        tokenProvider: 'not configured'
      }, source: 'Krutez', cached: false
    };
  },
  tx: q => B.tx(one(q, 'txid')),
  address: q => B.addressSummary(one(q, 'address')),
  'address-txs': q => B.addressTxs(one(q, 'address'), one(q, 'after')),
  network: () => B.network(),
  price: () => B.price(),
  async whales(q) {
    const min = one(q, 'minBtc', 20) || '10', s = B.toSats(min);
    if (s === null || s < 100000000n || s > 2100000000000000n) throw new B.Problem(400, 'INVALID_THRESHOLD', 'Choose a minimum between 1 and 21,000,000 BTC.');
    const blocks = Number(one(q, 'blocks', 2) || 1);
    if (![1, 2, 3].includes(blocks)) throw new B.Problem(400, 'INVALID_RANGE', 'Choose 1, 2 or 3 blocks.');
    return B.whales({ minSats: s.toString(), blocks });
  },
  // No token data provider is connected. This says so instead of showing made-up numbers.
  async token(q) {
    const network = one(q, 'network', 20).toLowerCase();
    if (network === 'bitcoin') throw new B.Problem(400, 'NOT_A_TOKEN_NETWORK', 'Bitcoin has no token contracts like Ethereum or Solana.');
    if (!['ethereum', 'solana'].includes(network)) throw new B.Problem(400, 'UNSUPPORTED_NETWORK', 'Choose Ethereum or Solana.');
    throw new B.Problem(501, 'PROVIDER_NOT_CONFIGURED', `No ${network === 'ethereum' ? 'Ethereum' : 'Solana'} token data provider is connected yet.`);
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
    if (tooMany(ip(req))) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.');
    const r = await ops[op](q);
    return good(res, r, op === 'health' ? 15 : op === 'tx' ? 60 : 30);
  } catch (e) {
    if (e instanceof B.Problem) return fail(res, e.status, e.code, e.message);
    console.error('btc', e && e.message);
    return fail(res, 500, 'INTERNAL', 'Something went wrong. Try again.');
  }
};
