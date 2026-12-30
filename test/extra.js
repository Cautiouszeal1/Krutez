// The newer tools' server code (api/_lib/extra.js) with pretend answers: Lightning address check, private-network
// blocking, time machine, reserve checker and node counts.
const B = require('../api/_lib/btc.js');
const X = require('../api/_lib/extra.js');
let ok = 0, bad = 0; const t = (k, c, x) => { c ? ok++ : (bad++, console.log('FAIL', k, x === undefined ? '' : JSON.stringify(x).slice(0, 400))); };
const fails = async (f, code) => { try { await f(); return false; } catch (e) { return e.code === code || e; } };

(async () => {
  // ---- private networks are never contacted ----
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) t('private ' + ip, X.isPrivate(ip));
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111', '172.32.0.1']) t('public ' + ip, !X.isPrivate(ip));

  // ---- Lightning address ----
  let asked = [];
  X.setRequester(async url => {
    asked.push(url);
    if (url.includes('/lnurlp/alice')) return { tag: 'payRequest', callback: 'https://pay.example.com/cb/alice', minSendable: 1000, maxSendable: 100000000000, metadata: JSON.stringify([['text/plain', 'Pay <b>Alice</b>'], ['text/identifier', 'alice@example.com']]), commentAllowed: 140 };
    if (url.includes('/lnurlp/bob')) return { tag: 'payRequest', callback: 'https://other-host.net/cb', minSendable: 5000, maxSendable: 2000, metadata: '[]' };
    if (url.includes('/lnurlp/err')) return { status: 'ERROR', reason: 'User not found' };
    if (url.includes('/lnurlp/withdraw')) return { tag: 'withdrawRequest' };
    throw Object.assign(new B.Problem(404, 'NOT_FOUND', 'nope'));
  });
  const a = (await X.lnurlp({ address: 'Alice@Example.com' })).data;
  t('ln url built', asked[0] === 'https://example.com/.well-known/lnurlp/alice', asked);
  t('ln limits in sats', a.minSats === 1 && a.maxSats === 100000000, a);
  t('ln description cleaned', a.description === 'Pay bAlice/b' || !/[<>]/.test(a.description), a.description);
  t('ln same site callback', a.callbackSameSite === true && a.callbackHost === 'pay.example.com', a);
  t('ln comments', a.commentChars === 140 && a.identifier === 'alice@example.com', a);
  const b = (await X.lnurlp({ address: 'bob@example.com' })).data;
  t('ln other site flagged', b.callbackSameSite === false && b.callbackHost === 'other-host.net', b);
  t('ln remote error', (await fails(() => X.lnurlp({ address: 'err@example.com' }), 'REMOTE_SAYS_ERROR')) === true);
  t('ln not a pay request', (await fails(() => X.lnurlp({ address: 'withdraw@example.com' }), 'NOT_PAY_REQUEST')) === true);
  t('ln bad address', (await fails(() => X.lnurlp({ address: 'not an address' }), 'INVALID_LN_ADDRESS')) === true);
  t('ln ip host refused', (await fails(() => X.lnurlp({ address: 'a@127.0.0.1' }), 'INVALID_LN_ADDRESS')) === true);
  t('lnurl http refused', (await fails(() => X.lnurlp({ url: 'http://example.com/x' }), 'BAD_URL')) === true);
  t('lnurl with password refused', (await fails(() => X.lnurlp({ url: 'https://u:p@example.com/x' }), 'BAD_URL')) === true);
  const before = asked.length; await X.lnurlp({ address: 'alice@example.com' }); t('ln cached for a minute', asked.length === before);

  // ---- supply maths ----
  t('supply at genesis', X.supplyAt(0) === 5000000000);
  t('supply at first halving', X.supplyAt(209999) === 209999 * 5000000000 + 5000000000);
  t('supply never above 21m', X.supplyAt(10000000) <= 2100000000000000 && X.supplyAt(10000000) > 2099999990000000);

  // ---- time machine (pretend provider) ----
  const day = d => Date.parse(d + 'T00:00:00Z') / 1000;
  const prices = []; for (let x = day('2010-07-18'); x <= day('2026-12-29'); x += 86400 * (x < day('2015-01-01') ? 7 : 1)) prices.push({ time: x, USD: x < day('2017-12-18') ? 1000 : 50000 });
  B.setFetch(async u => {
    const R = (b, ct = 'application/json') => ({ ok: true, status: 200, headers: { get: () => ct }, json: async () => b, text: async () => String(b) });
    if (u.includes('/v1/historical-price')) return R({ prices, exchangeRates: { USDEUR: 0.9 } });
    if (u.includes('/v1/mining/blocks/timestamp/')) return R({ height: 500000, hash: 'a'.repeat(64), timestamp: '2017-12-18T00:00:00.000Z' });
    if (u.includes('/block-height/500000')) return R('a'.repeat(64), 'text/plain');
    if (u.includes('/v1/block/')) return R({ id: 'a'.repeat(64), height: 500000, timestamp: 1513555000, tx_count: 2701, size: 1048000, weight: 3990000, extras: { pool: { name: 'Example Pool' }, medianFee: 300, totalFees: 300000000, reward: 1550000000 } });
    if (u.includes('/header')) return R('0'.repeat(160), 'text/plain');
    if (u.includes('/blocks/tip/height')) return R(982249);
    if (u.includes('/address/') && u.endsWith('/txs')) return R([{ status: { block_time: 1798000000 }, vin: [{ prevout: { scriptpubkey_address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' } }] }]);
    if (u.includes('/address/')) return R({ chain_stats: { funded_txo_sum: 500000000, spent_txo_sum: 100000000, tx_count: 3 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0, tx_count: 0 } });
    return { ok: false, status: 404, headers: { get: () => '' } };
  });
  const tm = (await X.timeMachine('2017-12-17')).data;
  t('tm price', tm.price === 1000, tm);
  t('tm block', tm.block && tm.block.height === 500000 && tm.block.txCount === 2701 && tm.block.miner === 'Example Pool', tm.block);
  t('tm era', tm.era.halvings === 2 && tm.era.rewardSats === 1250000000, tm.era);
  t('tm now price', tm.priceNow === 50000, tm.priceNow);
  const early = (await X.timeMachine('2009-06-01')).data;
  t('tm no price before markets', early.price === null, early);
  t('tm future refused', (await fails(() => X.timeMachine('2999-01-01'), 'INVALID_DATE')) === true);
  t('tm junk refused', (await fails(() => X.timeMachine('yesterday'), 'INVALID_DATE')) === true);
  t('tm before genesis refused', (await fails(() => X.timeMachine('2008-12-31'), 'INVALID_DATE')) === true);

  // ---- reserves ----
  const r = (await X.reserves('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh\nnot-an-address, bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh')).data;
  t('reserves dedupe and count', r.items.length === 2 && r.checked === 1 && r.failed === 1, r);
  t('reserves total', r.totalSats === '400000000', r.totalSats);
  t('reserves last active', r.items[0].lastActive === 1798000000 && r.items[0].lastSpentRecent === 1798000000, r.items[0]);
  t('reserves limit', (await fails(() => X.reserves(Array.from({ length: 21 }, (_, i) => 'a' + i).join(' ')), 'TOO_MANY')) === true);
  t('reserves empty', (await fails(() => X.reserves('  '), 'NO_ADDRESSES')) === true);

  // ---- nodes ----
  const page = '<h3>Top 10 countries with their respective number of reachable nodes.</h3><table><tr><td>1</td><td>n/a</td><td>3 (60.00%)</td></tr><tr><td>2</td><td><a>United States</a></td><td>2 (20.00%)</td></tr><tr><td>3</td><td>Germany</td><td>1 (10.00%)</td></tr></table><a>All (2)</a>';
  X.setNodes(async () => ({ timestamp: 1798600000, latest_height: 982249, nodes: { '1.2.3.4:8333': [70016, '/Satoshi:30.2.0/', 0, 9, 982249], '5.6.7.8:8333': [0, '', 0, 0, 0], 'a.onion:8333': [0, '', 0, 0, 0], 'b.onion:8333': [0, '', 0, 0, 0], 'c.onion:8333': [0, '', 0, 0, 0] } }), async () => page);
  const nd = await X.nodes();
  t('nodes counted', nd.total === 5 && nd.tor === 3, nd);
  t('nodes top countries', JSON.stringify(nd.byCountry) === JSON.stringify([['United States', 2], ['Germany', 1]]), nd.byCountry);
  t('nodes page without table', X.topCountries('<p>nothing</p>').length === 0);

  console.log(`extra: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
