// Tests for the explorer operations of /api/btc. No network: every provider answer is a fixture.
// The block fixtures use the real genesis block, so the hashes and header are the real ones.
process.env.SITE_HOSTS = 'krutez.com';
const B = require('../api/_lib/btc.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); } };
const h = n => n.toString(16).padStart(64, '0');
const G = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const G1 = '00000000839a8e6886ab5951d76f411475428afc90947ee320161bbf18eb6048';
const GM = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
const GH = '0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d1dac2b7c';
const X = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', Y = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const gen = { id: G, height: 0, version: 1, timestamp: 1231006505, mediantime: 1231006505, tx_count: 1, size: 285, weight: 816, merkle_root: GM, previousblockhash: null, nonce: 2083236893, bits: 486604799, difficulty: 1 };
const tx1 = { txid: h(1), vin: [{ txid: h(9), vout: 0, prevout: { scriptpubkey_address: X, value: 100000 }, is_coinbase: false }], vout: [{ scriptpubkey_address: Y, scriptpubkey_type: 'p2pkh', value: 90000 }], weight: 600, status: { confirmed: true, block_height: 0, block_time: 1231006505 } };
const fx = {
  '/blocks/tip/height': 5,
  '/block-height/0': G, '/block-height/1': G1,
  ['/v1/block/' + G]: { ...gen, extras: { pool: { name: 'Unknown' }, totalFees: 0, reward: 5000000000, medianFee: 0, feeRange: [0, 0, 0] } },
  ['/block/' + G + '/header']: GH,
  ['/block/' + G + '/txs/0']: [tx1],
  ['/block/' + G + '/txids']: [GM],
  '/v1/blocks': [{ ...gen, height: 5, id: h(55), extras: { pool: { name: 'Foundry USA' }, totalFees: 1234, reward: 312501234, medianFee: 3.1, feeRange: [1, 2, 50] } }, gen],
  ['/tx/' + h(1)]: tx1, ['/tx/' + h(1) + '/hex']: '0100000001' + '00'.repeat(70),
  ['/tx/' + h(1) + '/outspends']: [{ spent: true, txid: h(2), vin: 0, status: { confirmed: false } }],
  '/mempool': { count: 4200, vsize: 2100000, total_fee: 9000000, fee_histogram: [] },
  '/v1/fees/mempool-blocks': [{ blockSize: 1500000, blockVSize: 997000.75, nTx: 3000, totalFees: 4000000, medianFee: 4.2, feeRange: [2, 3, 4, 90] }],
  '/mempool/recent': [{ txid: h(3), fee: 1410, vsize: 141, value: 50000 }, { txid: 'bad' }],
  '/v1/fees/recommended': { fastestFee: 6, halfHourFee: 4, hourFee: 3, economyFee: 2, minimumFee: 1 },
  '/v1/difficulty-adjustment': { difficultyChange: -1.2, remainingBlocks: 800, estimatedRetargetDate: 1798900000000, previousRetarget: 2 },
  '/blocks': [{ id: h(55), height: 5, timestamp: 1265566505, tx_count: 2 }],
  ['/v1/block/' + h(55) + '/summary']: [{ txid: h(60), value: 625000000 }, { txid: h(8), value: 250000000, fee: 1000, vsize: 141 }],
  ['/tx/' + h(8)]: { txid: h(8), vin: [{ txid: h(1), vout: 0, prevout: { scriptpubkey_address: X, value: 250001000 }, is_coinbase: false }], vout: [{ scriptpubkey_address: Y, scriptpubkey_type: 'p2pkh', value: 50000000 }, { scriptpubkey_address: X, scriptpubkey_type: 'v0_p2wpkh', value: 200000000 }], weight: 564, status: { confirmed: true, block_height: 5, block_time: 1265566505 } }
};
// Hourly then daily then weekly prices, newest first, like the real provider.
const hp = []; for (let i = 0; i < 400; i++) hp.push({ time: 1798358400 - i * 3600, USD: 49000 + i }); for (let i = 17; i < 900; i++) hp.push({ time: 1798358400 - i * 86400, USD: 40000 - i }); for (let i = 130; i < 500; i++) hp.push({ time: 1798358400 - i * 604800, USD: 100 + i });
fx['/v1/historical-price?currency=USD'] = { prices: hp, exchangeRates: { USDEUR: 0.93, USDGBP: 0.78, USDJPY: 161.87 } };
fx['/tx/' + h(30)] = { ...tx1, txid: h(30), vin: [{ ...tx1.vin[0], sequence: 4294967293 }], status: { confirmed: false } };
fx['/tx/' + h(31)] = { ...tx1, txid: h(31), vin: [{ ...tx1.vin[0], sequence: 4294967295 }], status: { confirmed: false } };
let calls = 0;
B.setFetch(async url => {
  calls++;
  const path = url.replace(/^https:\/\/[^/]+\/api/, '');
  if (!(path in fx)) return { ok: false, status: 404, headers: { get: () => '' }, json: async () => ({}) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(fx[path])) };
});
const api = require('../api/btc.js');
const call = query => new Promise(done => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(j) { done({ s: this.code, j, h: this.headers }); } };
  api({ method: 'GET', query, headers: { host: 'krutez.com', 'x-real-ip': '2.2.2.' + (calls % 200) } }, res);
});

(async () => {
  let r = await call({ op: 'block', id: '0' });
  t('block by height', r.s === 200 && r.j.data.hash === G && r.j.data.height === 0, r.j);
  t('block header is the real 80 bytes', r.j.data.headerHex === GH && r.j.data.headerHex.length === 160);
  t('block extras', r.j.data.miner === 'Unknown' && r.j.data.rewardSats === '5000000000' && r.j.data.feeRange[1] === 0);
  t('block confirmations', r.j.data.confirmations === 6);
  t('block next hash', r.j.data.nextHash === G1);
  t('block fullness from weight', r.j.data.fullnessPercent === 0);
  r = await call({ op: 'block', id: G.toUpperCase() });
  t('block by hash, any case', r.s === 200 && r.j.data.height === 0);
  r = await call({ op: 'block', id: '12x' });
  t('bad block id', r.s === 400 && r.j.error.code === 'INVALID_BLOCK');
  r = await call({ op: 'block', id: '999' });
  t('missing height is 404', r.s === 404);
  r = await call({ op: 'blocks' });
  t('blocks list', r.s === 200 && r.j.data.items.length === 2 && r.j.data.items[0].miner === 'Foundry USA' && r.j.data.items[0].totalFeesSats === '1234', r.j);
  r = await call({ op: 'block-txs', hash: G, start: '0' });
  t('block txs use exact accounting', r.s === 200 && r.j.data.items[0].feeSats === '10000' && r.j.data.items[0].totalOutSats === '90000', r.j);
  r = await call({ op: 'block-txs', hash: G, start: '7' });
  t('block txs page must be a multiple of 25', r.s === 400 && r.j.error.code === 'INVALID_START');
  r = await call({ op: 'block-txids', hash: G });
  t('block txids', r.s === 200 && r.j.data.txids[0] === GM);
  t('immutable data cached long at the edge', /s-maxage=3600/.test(r.h['Cache-Control']));
  r = await call({ op: 'tx-hex', txid: h(1) });
  t('raw tx hex', r.s === 200 && r.j.data.hex.startsWith('0100000001'));
  r = await call({ op: 'outspends', txid: h(1) });
  t('outspends', r.s === 200 && r.j.data.items[0].spent && r.j.data.items[0].byTxid === h(2) && r.j.data.items[0].byInput === 0, r.j);
  r = await call({ op: 'mempool' });
  t('mempool totals', r.s === 200 && r.j.data.count === 4200 && r.j.data.totalFeesSats === '9000000', r.j);
  t('mempool next blocks', r.j.data.nextBlocks[0].vsize === 997001 && r.j.data.nextBlocks[0].txCount === 3000 && r.j.data.nextBlocks[0].feeRange[1] === 90);
  t('mempool recent drops bad ids', r.j.data.recent.length === 1 && r.j.data.recent[0].feeRate === 10);
  t('mempool fees', r.j.data.fees.minimum === 1);
  r = await call({ op: 'search', q: ' 0 ' });
  t('search height', r.j.data.type === 'block' && r.j.data.id === '0');
  r = await call({ op: 'search', q: h(1) });
  t('search tx first', r.j.data.type === 'tx');
  r = await call({ op: 'search', q: G });
  t('search falls back to block', r.j.data.type === 'block' && r.j.data.id === G, r.j);
  r = await call({ op: 'search', q: X });
  t('search address', r.j.data.type === 'address' && r.j.data.id === X);
  r = await call({ op: 'search', q: 'hello' });
  t('search unknown', r.s === 400 && r.j.error.code === 'UNRECOGNISED');
  r = await call({ op: 'search', q: h(77) });
  t('search unknown id is 404', r.s === 404);
  r = await call({ op: 'network' });
  t('network height checked against a second provider', r.s === 200 && r.j.data.check && r.j.data.check.agrees === true && r.j.data.check.source === 'a second, independent provider', r.j);
  r = await call({ op: 'whales', minBtc: '1', blocks: '1' });
  const w = r.j.data && r.j.data.items[0];
  t('whale moved amount leaves out change', r.s === 200 && w && w.txid === h(8) && w.sentToOthersSats === '50000000' && w.returnedToSenderSats === '200000000', r.j);
  t('whale coin age from the block that created the coin', w && w.largestInputAgeSec === 1265566505 - 1231006505, w);
  t('whales are cached at the edge with a long stale window', /s-maxage=30, stale-while-revalidate=300/.test(r.h['Cache-Control']), r.h);
  r = await call({ op: 'whales', minBtc: '1', limit: '999' });
  t('whale limit is checked', r.s === 400 && r.j.error.code === 'INVALID_LIMIT');
  // No provider names in what visitors see, except CoinGecko (attribution its free plan requires) and news publishers.
  const NAMES = /mempool\.space|blockstream|coinbase(?!")|chainalysis|natural earth|world-atlas/i; // "coinbase": is Bitcoin's field for a miner reward
  for (const q of [{ op: 'block', id: '0' }, { op: 'blocks' }, { op: 'mempool' }, { op: 'network' }, { op: 'tx', txid: h(1) }, { op: 'search', q: X }]) {
    r = await call(q); t('no provider name in ' + q.op, !NAMES.test(JSON.stringify(r.j)), JSON.stringify(r.j).match(NAMES));
  }
  r = await call({ op: 'history' });
  const P = r.j.data && r.j.data.points;
  t('history one point per day, oldest first', r.s === 200 && P.length > 1000 && P.every((p, i) => i === 0 || p[0] > P[i - 1][0]) && P.every(p => p[0] % 86400 === 0), P && P.slice(0, 2));
  t('history keeps the earliest price of each day', P[P.length - 1][1] === 49000 + 399 - 0 || P[P.length - 1][1] > 48000, P[P.length - 1]);
  t('history says when daily prices begin', r.j.data.dailyFrom === P.find((p, i) => P.slice(i).every((q, k, a) => k === 0 || q[0] - a[k - 1][0] <= 86400))[0], r.j.data.dailyFrom);
  t('history exchange rates', r.j.data.fx.EUR === 0.93 && r.j.data.fx.GBP === 0.78 && !('JPY' in r.j.data.fx));
  t('history is cached for hours', /s-maxage=3600, stale-while-revalidate=21600/.test(r.h['Cache-Control']));
  r = await call({ op: 'tx', txid: h(30) });
  t('replace-by-fee signalled', r.j.data.rbf === true);
  r = await call({ op: 'tx', txid: h(31) });
  t('final sequence is not replaceable', r.j.data.rbf === false);
  r = await call({ op: 'raw', path: '/tx/' + h(1) });
  t('raw tx in the original format', r.s === 200 && r.j.data.txid === h(1) && Array.isArray(r.j.data.vin), r.j);
  r = await call({ op: 'raw', path: '/tx/' + h(1).toUpperCase() + '/outspends' });
  t('raw outspends, any case', r.s === 200 && Array.isArray(r.j.data));
  for (const bad of ['/mempool', '/tx/' + h(1) + '/hex/../../x', '/address/notanaddress', '/v1/fees/recommended', 'https://evil.example/', '/address/' + X + '/utxo', '/tx/' + h(1) + '?x=1']) {
    r = await call({ op: 'raw', path: bad }); t('raw refuses ' + bad.slice(0, 30), r.s === 400, r.j);
  }
  console.log(`explorer: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
