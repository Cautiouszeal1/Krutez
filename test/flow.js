// Accounting tests for flow.js. No network and no Redis: every transaction here is a fixture.
// The first two are real (block 980,701). The old feed showed the first as 2,870.57 BTC and the second as 2,840.57 BTC,
// although they paid 30 and 80 BTC: the rest was change, sent on to a new address and spent again in the next transaction.
'use strict';
const assert = require('node:assert/strict');
const KF = require('../flow.js');

const out = (value, address, type) => ({ value, scriptpubkey_address: address, scriptpubkey_type: type });
const inp = (txid, vout, value, address, type) => ({ txid, vout, prevout: { value, scriptpubkey_address: address, scriptpubkey_type: type } });
const tx = (txid, vin, vout, confirmed = true) => ({ txid, vin, vout, status: { confirmed } });
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name) };

const A = tx('1b11105b77f5e1e8050e332296b324c33df44636cd16f0bc8fd318dcee9e018f',
  [inp('fb972fe213eb0edbc84d83fb4033574353fb911213ae393f65be7853d969964a', 1, 287056738425, '1PxQMKGCQimgQLEtUh8XMHBnyKvx7ni9Za', 'p2pkh')],
  [out(3000000000, 'bc1qlzmantxyfxtyx5aq5l8aqkpssq5xgm4u6kq98p', 'v0_p2wpkh'), out(284056737914, '1Csf5fwfxYgEtgb8wfDBTh7YEtxLWmbirL', 'p2pkh')]);
const B = tx('957745dbcb26011be979f6e641be076b0c450e1f6c3de44d8ed67bef29d26709',
  [inp(A.txid, 1, 284056737914, '1Csf5fwfxYgEtgb8wfDBTh7YEtxLWmbirL', 'p2pkh')],
  [out(276056737403, '1AsjYpvXYkaeGon1ceWZM4gi7Eqn59HVuY', 'p2pkh'), out(8000000000, 'bc1q2m8pl0rpq3tw8wjrs0cn5ag9wspt502v7fa5zs', 'v0_p2wpkh')]);

t('the old rule reproduces the bug: it counted 2,870.57 BTC', () => {
  // copy of moved() as it was in app.js: only outputs back to a paying address were change
  const old = t => { const own = new Set(t.vin.map(v => v.prevout?.scriptpubkey_address)); let all = 0, back = 0; t.vout.forEach(o => { all += o.value; if (own.has(o.scriptpubkey_address)) back += o.value }); return all - back };
  assert.equal(old(A), 287056737914);
  assert.equal(old(B), 284056737403);
});

t('real peel-chain step: 30 BTC sent, not 2,870.57', () => {
  const a = KF.analyse(A);
  assert.equal(a.total, 287056737914);
  assert.equal(a.sent, 3000000000);
  assert.equal(a.method, 'estimate');
  assert.equal(a.fee, 511);
  assert.ok(a.change.has(1));
});

t('next step of the same chain: 80 BTC sent, and the coins are not counted again', () => {
  const a = KF.analyse(A), b = KF.analyse(B);
  assert.equal(b.sent, 8000000000);
  assert.equal(b.spends[0], A.txid + ':1'); // spends A's change
  assert.ok(a.sent + b.sent < 11000000001);
});

t('1 input, 1 output: change unknown, total is only an upper bound', () => {
  const a = KF.analyse(tx('a1', [inp('p', 0, 100000, 'X', 'p2wpkh')], [out(99000, 'Y', 'p2wpkh')]));
  assert.equal(a.method, 'none');
  assert.equal(a.sent, 99000);
  assert.equal(a.fee, 1000);
});

t('payment plus change back to the paying address', () => {
  const a = KF.analyse(tx('a2', [inp('p', 0, 500000000, 'X', 'p2wpkh')], [out(100000000, 'Y', 'p2wpkh'), out(399990000, 'X', 'p2wpkh')]));
  assert.equal(a.method, 'address');
  assert.equal(a.sent, 100000000);
});

t('many inputs, many outputs (a batch): only reused addresses count as change', () => {
  const a = KF.analyse(tx('a3', [inp('p', 0, 3e8, 'X', 'p2wpkh'), inp('q', 1, 2e8, 'Z', 'p2wpkh')],
    [out(1e8, 'Y1', 'p2wpkh'), out(1.5e8, 'Y2', 'p2pkh'), out(0.5e8, 'Y3', 'p2tr'), out(1.9999e8, 'Z', 'p2wpkh')]));
  assert.equal(a.method, 'address');
  assert.equal(a.sent, 3e8);
  assert.equal(a.total, 4.9999e8);
  assert.equal(a.fee, 1e4);
});

t('several large outputs are summed once, never once per output', () => {
  const a = KF.analyse(tx('a4', [inp('p', 0, 1000e8, 'X', 'p2wpkh')], [out(300e8, 'Y1', 'p2wpkh'), out(300e8, 'Y2', 'p2wpkh'), out(399.9999e8, 'Y3', 'p2wpkh')]));
  assert.equal(a.total, 999.9999e8);
  assert.equal(a.sent, a.total);
});

t('agreeing signals give a guess, conflicting signals give none', () => {
  // address type and round amount both say output 0 is change
  const a = KF.analyse(tx('a5', [inp('p', 0, 10e8, 'X', 'p2pkh')], [out(123456789, 'Y', 'p2pkh'), out(8e8, 'Z', 'v0_p2wpkh')]));
  assert.equal(a.method, 'estimate');
  assert.equal(a.sent, 8e8);
  // address type says output 0 is change, round amount says output 1 is change
  const b = KF.analyse(tx('a6', [inp('p', 0, 10e8, 'X', 'p2pkh')], [out(8e8, 'Y', 'p2pkh'), out(123456789, 'Z', 'v0_p2wpkh')]));
  assert.equal(b.method, 'none');
  assert.equal(b.sent, b.total);
});

t('everything sent back is a self-transfer of 0', () => {
  const a = KF.analyse(tx('a7', [inp('p', 0, 5e8, 'X', 'p2wpkh')], [out(4.9999e8, 'X', 'p2wpkh')]));
  assert.equal(a.method, 'self');
  assert.equal(a.sent, 0);
});

t('missing input values: fee unknown, not guessed', () => {
  const a = KF.analyse(tx('a8', [{ txid: 'p', vout: 0 }], [out(5e8, 'Y', 'p2wpkh')]));
  assert.equal(a.fee, null);
  assert.equal(a.inputs, null);
  assert.equal(a.method, 'none');
});

t('outputs above inputs (bad data): fee unknown, not negative', () => {
  assert.equal(KF.analyse(tx('a9', [inp('p', 0, 1e8, 'X', 'p2wpkh')], [out(2e8, 'Y', 'p2wpkh')])).fee, null);
});

t('malformed or impossible values are refused', () => {
  assert.throws(() => KF.analyse({}), TypeError);
  assert.throws(() => KF.analyse(tx('b1', [inp('p', 0, 1e8, 'X', 'p2wpkh')], [out(0.5, 'Y', 'p2wpkh')])), TypeError);
  assert.throws(() => KF.analyse(tx('b2', [inp('p', 0, 1e8, 'X', 'p2wpkh')], [out(-1, 'Y', 'p2wpkh')])), TypeError);
  assert.throws(() => KF.sats(2 ** 53), TypeError);
});

t('coinbase: new coins, no fee', () => {
  const a = KF.analyse({ txid: 'cb', vin: [{ is_coinbase: true }], vout: [out(3.125e8, 'M', 'p2wpkh')] });
  assert.equal(a.method, 'coinbase');
  assert.equal(a.fee, null);
});

t('OP_RETURN outputs are ignored when guessing change', () => {
  const a = KF.analyse(tx('c1', [inp('p', 0, 10e8, 'X', 'p2pkh')], [out(2e8, 'Y', 'v0_p2wpkh'), out(0, null, 'op_return'), out(7.9e8, 'Z', 'p2pkh')]));
  assert.equal(a.method, 'estimate');
  assert.equal(a.sent, 2e8);
});

t('peel chain with no other signal: the respent output becomes change, in either order', () => {
  const p = tx('d1', [inp('x', 0, 1000.5e8, 'X', 'p2wpkh')], [out(12.34567e8, 'Y', 'p2wpkh'), out(988.15e8 - 1234, 'Z', 'p2wpkh')]);
  const c = tx('d2', [inp('d1', 1, 988.15e8 - 1234, 'Z', 'p2wpkh')], [out(20.5e8 + 7, 'Y2', 'p2wpkh'), out(967.6e8, 'Z2', 'p2wpkh')]);
  for (const order of [[p, c], [c, p]]) {
    const flows = new Map(), got = order.map(x => KF.analyse(x));
    assert.equal(got.find(g => g.txid === 'd1').method, 'none');
    const changed = got.flatMap(g => KF.link(flows, g));
    assert.deepEqual(changed, ['d1']);
    assert.equal(flows.get('d1').sent, 12.34567e8);
    assert.equal(flows.get('d1').method, 'estimate');
  }
});

t('a respent payment does not undo a change already found', () => {
  const flows = new Map(), a = KF.analyse(A);
  KF.link(flows, a);
  // the recipient of A's 30 BTC spends it: A stays at 30 BTC sent
  KF.link(flows, KF.analyse(tx('e1', [inp(A.txid, 0, 3000000000, 'bc1qlzmantxyfxtyx5aq5l8aqkpssq5xgm4u6kq98p', 'v0_p2wpkh')], [out(2999990000, 'Q', 'p2tr')])));
  assert.equal(flows.get(A.txid).sent, 3000000000);
});

t('the same transaction seen twice gives the same result', () => {
  const flows = new Map();
  KF.link(flows, KF.analyse(A));
  assert.deepEqual(KF.link(flows, KF.analyse(A)), []);
  assert.equal(flows.size, 1);
  assert.equal(flows.get(A.txid).sent, 3000000000);
});

console.log(n + ' flow tests passed');
