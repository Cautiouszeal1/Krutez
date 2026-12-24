/* Krutez flow: works out how much a Bitcoin transaction really sent.
   Loaded by index.html before app.js, and by test/flow.js in Node. docs/data-methodology.md explains every rule.
   All amounts are whole satoshis. Bitcoin's supply (2.1e15 sats) is far below Number.MAX_SAFE_INTEGER, so plain integers are exact. */
(function () {
  'use strict';
  const ROUND = 1e6; // 0.01 BTC: payments are often whole amounts like this, change almost never is

  const sats = v => {
    if (!Number.isSafeInteger(v) || v < 0) throw new TypeError('Invalid satoshi amount');
    return v;
  };

  /* Two spendable outputs and no reused address: guess the change from two signals.
     It is only a guess when both signals that fire point to the same output and none disagrees. */
  const guessChange = (vin, outs) => {
    const inTypes = new Set(vin.map(v => v.prevout && v.prevout.scriptpubkey_type).filter(Boolean));
    const votes = [];
    if (inTypes.size === 1) {
      const [type] = inTypes, same = outs.filter(o => o.type === type);
      if (same.length === 1) votes.push({ i: same[0].i, why: 'same address type as the inputs' });
    }
    const round = outs.filter(o => o.v % ROUND === 0);
    if (round.length === 1) votes.push({ i: outs.find(o => o !== round[0]).i, why: 'the other output is a round amount' });
    if (!votes.length || votes.some(x => x.i !== votes[0].i)) return null;
    return { i: votes[0].i, why: votes.map(x => x.why).join(' and ') };
  };

  /* One transaction in mempool.space / Blockstream format → what moved.
     method: 'address' (change went back to a paying address), 'estimate' (change guessed),
     'self' (everything went back), 'none' (change unknown, so sent is only an upper bound), 'coinbase'. */
  const analyse = t => {
    if (!t || !Array.isArray(t.vin) || !Array.isArray(t.vout) || !t.vin.length) throw new TypeError('Malformed transaction');
    const outs = t.vout.map((o, i) => ({ i, v: sats(o.value), a: o.scriptpubkey_address || null, type: o.scriptpubkey_type || '' }));
    const total = outs.reduce((s, o) => s + o.v, 0);
    const base = { txid: t.txid, total, outs, confirmed: !!(t.status && t.status.confirmed) };
    if (t.vin[0].is_coinbase) return { ...base, coinbase: true, inputs: null, fee: null, change: new Map(), sent: total, method: 'coinbase', spends: [] };

    const known = t.vin.every(v => v.prevout && Number.isSafeInteger(v.prevout.value) && v.prevout.value >= 0);
    const inputs = known ? t.vin.reduce((s, v) => s + v.prevout.value, 0) : null;
    const fee = known && inputs >= total ? inputs - total : null; // never guessed

    const own = new Set(t.vin.map(v => v.prevout && v.prevout.scriptpubkey_address).filter(Boolean));
    const change = new Map();
    outs.forEach(o => { if (o.a && own.has(o.a)) change.set(o.i, 'sent back to a paying address') });
    let method = change.size ? 'address' : 'none';
    if (!change.size) {
      const spendable = outs.filter(o => o.a && o.v > 0);
      if (spendable.length === 2) {
        const g = guessChange(t.vin, spendable);
        if (g) { change.set(g.i, g.why); method = 'estimate' }
      }
    }
    const back = [...change.keys()].reduce((s, i) => s + outs[i].v, 0);
    if (back === total && total > 0) method = 'self';
    return { ...base, coinbase: false, inputs, fee, change, sent: total - back, method, spends: t.vin.map(v => v.txid + ':' + v.vout) };
  };

  const recount = a => { a.sent = a.total - [...a.change.keys()].reduce((s, i) => s + a.outs[i].v, 0) };

  /* Peel chains: a wallet pays someone, then spends its own change minutes later, again and again.
     If a new transaction spends an output of a recent one whose change was unknown, that output was very likely the change.
     flows: Map txid → analysis (recent transactions). Returns the txids whose sent amount changed. */
  const link = (flows, a) => {
    const touched = [];
    const mark = (parent, vout) => {
      if (!parent || parent.method !== 'none' || parent.coinbase) return;
      const spendable = parent.outs.filter(o => o.a && o.v > 0);
      if (spendable.length !== 2 || !spendable.some(o => o.i === vout)) return;
      parent.change.set(vout, 'spent again soon after, like change');
      parent.method = 'estimate';
      recount(parent);
      touched.push(parent.txid);
    };
    a.spends.forEach(s => { const [id, v] = s.split(':'); mark(flows.get(id), +v) });
    for (const other of flows.values()) other.spends && other.spends.forEach(s => { const [id, v] = s.split(':'); if (id === a.txid) mark(a, +v) });
    flows.set(a.txid, a);
    return touched;
  };

  const KF = { analyse, link, sats, ROUND };
  if (typeof module !== 'undefined' && module.exports) module.exports = KF; else self.KF = KF;
})();
