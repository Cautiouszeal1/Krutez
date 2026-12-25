// The /api/btc request limit. Two copies of the function share one count through the database, and fall back to
// their own count if the database does not answer. No network: the database and the data provider are fakes.
process.env.SITE_HOSTS = 'krutez.com';
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const store = new Map(); let dbDown = false;
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://db.test')) {
    if (dbDown) throw Error('down');
    const out = JSON.parse(opts.body).map(([cmd, k]) => { if (cmd === 'INCR') { store.set(k, (store.get(k) || 0) + 1); return { result: store.get(k) }; } return { result: 1 }; });
    return { ok: true, status: 200, json: async () => out };
  }
  throw Error('unexpected ' + url);
};
const copy = () => { for (const k of Object.keys(require.cache)) if (k.includes('/api/')) delete require.cache[k]; const f = require('../api/btc.js'); require('../api/_lib/btc.js').setFetch(async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => 870000 })); return f; };
const call = async (f, op, who = '203.0.113.7') => { const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { this.j = j; return this; } }; await f({ method: 'GET', headers: { host: 'krutez.com', 'x-real-ip': who }, query: { op, network: op === 'token' ? 'ethereum' : '', address: '0x0' } }, res); return res.s; };
(async () => {
  process.env.KV_REST_API_URL = 'https://db.test'; process.env.KV_REST_API_TOKEN = 'x';
  const a = copy(), b = copy();
  let codes = [];
  for (let i = 0; i < 90; i++) codes.push(await call(i % 2 ? a : b, 'health'));
  t('90 requests a minute work, spread over two copies', codes.every(c => c === 200), codes.filter(c => c !== 200).length);
  t('the 91st is refused by either copy', await call(a, 'health') === 429 && await call(b, 'health') === 429);
  t('another visitor is not affected', await call(a, 'health', '198.51.100.9') === 200);
  let tok = []; for (let i = 0; i < 21; i++) tok.push(await call(i % 2 ? a : b, 'token', '192.0.2.44'));
  t('token lookups stop after 20 a minute, across copies', tok.slice(0, 20).every(c => c === 400) && tok[20] === 429, tok);
  dbDown = true;
  t('if the database does not answer, each copy still counts on its own', await call(copy(), 'health', '192.0.2.99') === 200);
  delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  const c = copy(); codes = []; for (let i = 0; i < 91; i++) codes.push(await call(c, 'health', '192.0.2.100'));
  t('without a database one copy allows 90 and refuses the 91st', codes.slice(0, 90).every(x => x === 200) && codes[90] === 429);
  console.log('btc limits:', ok, 'passed,', bad, 'failed');
  process.exit(bad ? 1 : 0);
})();
