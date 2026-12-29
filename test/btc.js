// Tests for Bitcoin accounting and the /api/btc function. No network: every provider answer is a fixture.
process.env.SITE_HOSTS = 'krutez.com';
const B = require('../api/_lib/btc.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const h = n => n.toString(16).padStart(64, '0');

// Real mainnet addresses with valid checksums, used only as labels.
const X = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', Y = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', Z = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', W = 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297';
const vin = (addr, value, n = 0) => ({ txid: h(900 + n), vout: n, prevout: value === null ? null : { scriptpubkey_address: addr, value }, is_coinbase: false });
const vout = (addr, value) => ({ scriptpubkey_address: addr, scriptpubkey_type: 'v0_p2wpkh', value });

// 1. Two inputs from X, a payment to Y and change back to X.
const pay = { txid: h(1), vin: [vin(X, 300000000, 0), vin(X, 200000000, 1)], vout: [vout(Y, 400000000), vout(X, 99990000)], weight: 1000, status: { confirmed: true, block_height: 100, block_time: 1700000000 } };
const a = B.normTx(pay, 105);
t('total out is summed once', a.totalOutSats === '499990000', a);
t('total in', a.totalInSats === '500000000');
t('fee = in - out', a.feeSats === '10000');
t('change back to the payer', a.returnedToSenderSats === '99990000');
t('sent to others excludes change', a.sentToOthersSats === '400000000');
t('largest output', a.largestOutputSats === '400000000');
t('output ids are txid:vout', a.outputs[1].id === h(1) + ':1');
t('confirmations', a.confirmations === 6);
t('fee rate', a.feeRate === 40);

// 2. Many outputs: one transaction, not many payments of the full amount.
const fan = { txid: h(2), vin: [vin(Z, 1000000000)], vout: Array.from({ length: 10 }, () => vout(Y, 99900000)), status: { confirmed: false } };
const f = B.normTx(fan);
t('ten outputs add up once', f.totalOutSats === '999000000', f.totalOutSats);
t('ten outputs keep ten ids', new Set(f.outputs.map(o => o.id)).size === 10);
t('unconfirmed has no confirmations', f.confirmations === 0 && f.blockHeight === null);

// 3. Change to a fresh address can't be detected, so "sent to others" is an upper limit.
const fresh = { txid: h(3), vin: [vin(X, 100000000)], vout: [vout(Y, 30000000), vout(W, 69990000)], status: { confirmed: true, block_height: 5 } };
const c = B.normTx(fresh, 5);
t('fresh change is not called change', c.returnedToSenderSats === '0' && c.sentToOthersSats === '99990000');

// 4. An input value is missing: no fee and no total in, never a guess.
const gap = { txid: h(4), vin: [vin(X, 100000000, 0), vin(null, null, 1)], vout: [vout(Y, 150000000)], status: { confirmed: false } };
const g = B.normTx(gap);
t('missing input value leaves fee unknown', g.feeSats === null && g.totalInSats === null, g);
t('missing input value is null, not zero', g.inputs[1].valueSats === null);

// 5. The miner's reward has no fee.
const cb = { txid: h(5), vin: [{ is_coinbase: true }], vout: [vout(Y, 312500000)], fee: 0, status: { confirmed: true, block_height: 9 } };
const k = B.normTx(cb, 9);
t('coinbase has no fee', k.coinbase && k.feeSats === null && k.totalInSats === null);

// 6. Polling the same data again adds nothing. Confirmation updates the stored copy.
const store = new Map();
const first = B.ingest(store, [f, a]);
const again = B.ingest(store, [f, a, f]);
t('first poll adds two', first.added === 2);
t('repeated poll adds nothing', again.added === 0 && again.updated === 0 && store.size === 2, again);
const conf = B.normTx({ ...fan, status: { confirmed: true, block_height: 200, block_time: 1700001000 } }, 201);
const up = B.ingest(store, [conf]);
t('unconfirmed to confirmed updates once', up.updated === 1 && store.get(h(2)).confirmed && store.get(h(2)).confirmations === 2, up);
t('confirmed is never undone', B.ingest(store, [f]).updated === 0 && store.get(h(2)).confirmed);
t('bad ids are skipped', B.ingest(store, [{ txid: 'x' }, null]).added === 0);

// 7. What one transaction did to one address.
const e1 = B.effect(a, X), e2 = B.effect(a, Y), e3 = B.effect(g, X);
t('payer net change', e1.netSats === '-400010000' && e1.spentSats === '500000000' && e1.receivedSats === '99990000', e1);
t('receiver net change', e2.netSats === '400000000');
t('unknown spend gives unknown net', e3.spentSats === '100000000' && e3.netSats === '-100000000');
const own = B.normTx({ txid: h(8), vin: [{ txid: h(901), vout: 0, prevout: { scriptpubkey_address: X, value: null } }], vout: [vout(Y, 5)], status: {} });
t('unknown own input gives unknown net', B.effect(own, X).netSats === null && B.effect(own, X).spentSats === null);

// 8. Exact conversion.
t('0.1 + 0.2 BTC is exactly 0.3', B.toSats('0.1') + B.toSats('0.2') === B.toSats('0.3'));
t('sats to btc text', B.btc('2100000000000000') === '21000000' && B.btc('1') === '0.00000001' && B.btc('-150000000') === '-1.5');
t('more than 8 decimals refused', B.toSats('0.000000001') === null && B.toSats('-1') === null && B.toSats('1e3') === null);

// 9. Validation.
const throws = (f, code) => { try { f(); return false; } catch (e) { return e.code === code; } };
t('txid must be 64 hex', throws(() => B.txid('abc'), 'INVALID_TXID') && B.txid(h(7).toUpperCase()) === h(7));
t('address checksum is checked', throws(() => B.address('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx'), 'INVALID_ADDRESS') && B.address(X) === X);
t('upper-case bech32 is accepted', B.address(X.toUpperCase()) === X);
t('script tags refused', throws(() => B.address('<script>'), 'INVALID_ADDRESS'));

// ---------- the API function, with a fake provider ----------
const fx = {
  '/blocks/tip/height': 105,
  ['/tx/' + h(1)]: pay,
  ['/address/' + X]: { chain_stats: { funded_txo_sum: 600000000, spent_txo_sum: 500000000, tx_count: 3 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0, tx_count: 0 } },
  ['/address/' + X + '/txs']: [pay, pay, gap],
  '/blocks': [{ id: h(50), height: 105, timestamp: 1700000600, tx_count: 4 }],
  ['/v1/block/' + h(50) + '/summary']: [{ txid: h(60), value: 312500000, fee: 0 }, { txid: h(1), value: 499990000, fee: 10000 }, { txid: h(2), value: 999000000, fee: 1000 }, { txid: h(1), value: 499990000, fee: 10000 }],
  ['/tx/' + h(2)]: { ...fan, status: { confirmed: true, block_height: 105 } },
  '/v1/prices': { USD: 46000 },
  '/v1/fees/recommended': { fastestFee: 3, halfHourFee: 2, hourFee: 1, economyFee: 1 },
  '/v1/difficulty-adjustment': { difficultyChange: -5.2, remainingBlocks: 400, estimatedRetargetDate: 1798337315680, previousRetarget: -7.18 },
  '/mempool': { count: 100000, vsize: 50000000 },
  ['/address/' + X + '/utxo']: [{ txid: h(1), vout: 0, value: 500, status: { confirmed: true, block_height: 100 } }, { txid: h(2), vout: 1, value: 250000, status: { confirmed: false } }, { txid: 'bad', vout: 0, value: 9 }],
  '/v1/mining/blocks/fee-rates/1w': Array.from({ length: 60 }, (_, i) => ({ avgHeight: 1000 - i, timestamp: 1798000000 - i * 600, avgFee_10: 1, avgFee_50: 2 + (i % 3), avgFee_90: 9 })),
  '/v1/mining/hashrate/3d': { currentHashrate: 9.0158e20, currentDifficulty: 126670117964737.3 },
  '/v1/mining/reward-stats/144': { startBlock: 981855, endBlock: 981998, totalReward: '45167299810', totalFee: '167299810', totalTx: '860116' }
};
let calls = 0, down = false;
B.setFetch(async url => {
  calls++;
  if (down) throw new Error('offline');
  if (url.startsWith('https://api.coinbase.com')) return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ data: { amount: '46200' } }) };
  const path = url.replace(/^https:\/\/[^/]+\/api/, '');
  if (!(path in fx)) return { ok: false, status: 404, headers: { get: () => '' }, json: async () => ({}) };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(fx[path])) };
});
const api = require('../api/btc.js');
const call = (query, { method = 'GET', host = 'krutez.com', ip = '1.1.1.1' } = {}) => new Promise(done => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(j) { done({ s: this.code, j, h: this.headers }); } };
  api({ method, query, headers: { host, 'x-real-ip': ip } }, res);
});

(async () => {
  let r = await call({ op: 'tx', txid: h(1) });
  t('tx ok', r.s === 200 && r.j.ok && r.j.data.feeSats === '10000' && r.j.meta.source === 'Bitcoin network' && r.j.meta.fetchedAt, r.j);
  r = await call({ op: 'tx', txid: 'nope' });
  t('tx invalid is 400 with code', r.s === 400 && r.j.ok === false && r.j.error.code === 'INVALID_TXID');
  r = await call({ op: 'tx', txid: h(99) });
  t('unknown tx is 404', r.s === 404 && r.j.error.code === 'NOT_FOUND');
  r = await call({ op: 'address', address: X });
  t('address summary', r.s === 200 && r.j.data.balanceSats === '100000000' && r.j.data.confirmedTxCount === 3, r.j);
  r = await call({ op: 'address-txs', address: X });
  t('address history deduplicates by txid', r.s === 200 && r.j.data.items.length === 2, r.j.data && r.j.data.items.length);
  t('address history net change', r.j.data.items[0].netSats === '-400010000');
  r = await call({ op: 'whales', minBtc: '4' });
  t('whales ok', r.s === 200 && r.j.ok, r.j);
  const ids = r.j.data.items.map(x => x.txid);
  t('whales skip the miner reward and duplicates', ids.length === 2 && new Set(ids).size === 2 && !ids.includes(h(60)), ids);
  t('whales sorted largest first', ids[0] === h(2));
  t('whale detail separates change', r.j.data.items[1].returnedToSenderSats === '99990000' && r.j.data.items[1].sentToOthersSats === '400000000', r.j.data.items[1]);
  r = await call({ op: 'whales', minBtc: '0.5' });
  t('whale minimum below 1 BTC refused', r.s === 400 && r.j.error.code === 'INVALID_THRESHOLD');
  r = await call({ op: 'whales', minBtc: '10', blocks: '9' });
  t('whale range limited', r.s === 400 && r.j.error.code === 'INVALID_RANGE');
  r = await call({ op: 'price' });
  t('price from two sources', r.s === 200 && r.j.data.usd === 46100 && r.j.data.sources.length === 2 && r.j.meta.source === 'Two independent price sources' && !/coinbase|mempool/i.test(JSON.stringify(r.j)), r.j);
  r = await call({ op: 'network' });
  t('network status', r.s === 200 && r.j.data.height === 105 && r.j.data.fees.fastest === 3 && r.j.data.difficulty.remainingBlocks === 400, r.j);
  r = await call({ op: 'utxo', address: X });
  t('unspent coins, largest first, bad rows dropped', r.s === 200 && r.j.data.count === 2 && r.j.data.items[0].valueSats === '250000' && r.j.data.items[1].confirmed === true && r.j.meta.source === 'Bitcoin network', r.j);
  r = await call({ op: 'utxo', address: 'nope' });
  t('unspent coins: bad address refused', r.s === 400);
  r = await call({ op: 'feehist' });
  t('fee history oldest first', r.s === 200 && r.j.data.points.length === 60 && r.j.data.points[0][0] < r.j.data.points[59][0] && r.j.data.fields[2] === 'median' && !/mempool/i.test(JSON.stringify(r.j)), r.j.meta);
  r = await call({ op: 'mining' });
  t('mining: fees per block and subsidy', r.s === 200 && r.j.data.feesPerBlockSats === Math.round(167299810 / 144) && r.j.data.subsidySats === 5000000000 && r.j.data.hashrateEhs === 901.58, r.j.data);
  r = await call({ op: 'health' });
  t('health', r.s === 200 && r.j.data.bitcoin === 'online' && r.j.data.tokenProvider === 'public nodes');
  r = await call({ op: 'token', network: 'ethereum', address: '0x12' });
  t('bad token address refused', r.s === 400 && r.j.error.code === 'INVALID_ADDRESS');
  r = await call({ op: 'token', network: 'bitcoin' });
  t('bitcoin is not a token network', r.s === 400 && r.j.error.code === 'NOT_A_TOKEN_NETWORK');
  r = await call({ op: 'address', address: X, network: 'ethereum' });
  t('other networks refused', r.s === 400 && r.j.error.code === 'UNSUPPORTED_NETWORK');
  r = await call({ op: 'tx', txid: h(1) }, { host: 'evil.example' });
  t('other hosts refused', r.s === 403 && r.j.error.code === 'WRONG_HOST');
  r = await call({ op: 'tx', txid: h(1) }, { method: 'POST' });
  t('POST refused', r.s === 405);
  r = await call({ op: 'drop' });
  t('unknown op', r.s === 400 && r.j.error.code === 'UNKNOWN_OP');
  r = await call({ op: 'tx', txid: [h(1), h(2)] });
  t('repeated query value uses the first', r.s === 200 && r.j.data.txid === h(1));
  const before = calls; await call({ op: 'tx', txid: h(1) });
  t('repeat lookups are cached', calls === before);
  down = true; B.setFetch(async () => { throw new Error('offline'); });
  r = await call({ op: 'price' });
  t('provider down gives a clear error', r.s === 502 && r.j.error.code === 'PRICE_UNAVAILABLE', r.j);
  r = await call({ op: 'health' });
  t('health shows degraded', r.s === 200 && r.j.data.status === 'degraded');
  let last;
  for (let i = 0; i < 95; i++) last = await call({ op: 'unknown-op-for-limit' }, { ip: '7.7.7.7' });
  for (let i = 0; i < 95; i++) last = await call({ op: 'health' }, { ip: '8.8.8.8' });
  t('rate limit', last.s === 429 && last.j.error.code === 'RATE_LIMITED');
  console.log(`btc: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
