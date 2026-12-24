// Bitcoin data for the Krutez server functions: fetching, caching and exact accounting.
//
// Accounting rules (docs/metrics.md explains every number shown on the site):
// - Amounts are integer satoshis, kept as BigInt here and sent as decimal strings. Never floating point.
// - A transaction is identified by its txid. An output is identified by txid:vout.
// - The outputs of a transaction are added up once. A transaction with ten outputs is one transaction, not ten payments.
// - "Returned to sender" is the part of the outputs that pays an address which also paid in (certain change).
// - "Sent to other addresses" is everything else. It is an upper limit: change sent to a fresh address can't be told apart.
// - The fee is known only when every input value is known. Otherwise it is null, never a guess.
const { wallet: checksum } = require('./verify.js');
const PRIMARY = 'https://mempool.space/api', BACKUP = 'https://blockstream.info/api';
const TXID = /^[0-9a-f]{64}$/;
const ADDRESS = /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/;

class Problem extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

// ---------- checks ----------
const txid = v => { const s = typeof v === 'string' ? v.trim().toLowerCase() : ''; if (!TXID.test(s)) throw new Problem(400, 'INVALID_TXID', 'A transaction ID is 64 letters and numbers (0-9, a-f).'); return s; };
// The format and the built-in checksum are both checked, so a typo is refused before any lookup.
const address = v => {
  const s = typeof v === 'string' ? v.trim() : '', t = /^bc1/i.test(s) ? s.toLowerCase() : s;
  if (!ADDRESS.test(t) || !checksum('btc', t)) throw new Problem(400, 'INVALID_ADDRESS', 'That is not a valid Bitcoin address. Check that it is copied in full.');
  return t;
};
const sats = v => { if (typeof v === 'bigint') return v; if (Number.isSafeInteger(v) && v >= 0) return BigInt(v); return null; };
const str = v => v === null || v === undefined ? null : v.toString();

// ---------- fetching ----------
const cache = new Map();
const cached = (key, ms, make) => {
  const hit = cache.get(key), now = Date.now();
  if (hit && hit.until > now) return Promise.resolve(hit.value).then(v => ({ value: v, cached: true }));
  return Promise.resolve(make()).then(v => { cache.set(key, { value: v, until: now + ms }); if (cache.size > 800) for (const k of cache.keys()) { cache.delete(k); if (cache.size < 600) break; } return { value: v, cached: false }; });
};
let fetcher = (url, opts) => fetch(url, opts); // replaced by the tests
const setFetch = f => { fetcher = f; cache.clear(); };
const grab = async (url, ms = 8000) => {
  let r;
  try { r = await fetcher(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } }); }
  catch (e) { throw new Problem(504, 'PROVIDER_TIMEOUT', 'The Bitcoin data provider did not answer in time.'); }
  if (r.status === 400 || r.status === 404) throw new Problem(404, 'NOT_FOUND', 'Nothing was found. Check that it is copied in full.');
  if (r.status === 429) throw new Problem(503, 'PROVIDER_BUSY', 'The Bitcoin data provider is busy. Try again in a minute.');
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'The Bitcoin data provider returned an error.');
  const ct = String(r.headers && r.headers.get ? r.headers.get('content-type') || '' : '');
  return ct.includes('json') || !ct ? r.json() : r.text();
};
// Paths under /v1 exist only on the first provider. Others fall back to the second one.
const get = async path => {
  try { return { data: await grab(PRIMARY + path), source: 'mempool.space' }; }
  catch (e) { if (e.code === 'NOT_FOUND' || path.startsWith('/v1')) throw e; return { data: await grab(BACKUP + path), source: 'blockstream.info' }; }
};

// ---------- normalising ----------
// One transaction, with every amount in satoshis. tip is the current block height, for confirmations.
const normTx = (t, tip = 0) => {
  if (!t || !TXID.test(String(t.txid || ''))) throw new Problem(502, 'PROVIDER_ERROR', 'The provider sent a transaction Krutez could not read.');
  const inputs = (t.vin || []).map(v => ({
    txid: v.is_coinbase ? null : v.txid || null, vout: v.is_coinbase ? null : (Number.isInteger(v.vout) ? v.vout : null),
    address: (v.prevout && v.prevout.scriptpubkey_address) || null,
    valueSats: v.prevout ? sats(v.prevout.value) : null, coinbase: Boolean(v.is_coinbase)
  }));
  const payers = new Set(inputs.map(i => i.address).filter(Boolean));
  const outputs = (t.vout || []).map((o, n) => ({
    id: t.txid + ':' + n, n, address: o.scriptpubkey_address || null, type: o.scriptpubkey_type || null,
    valueSats: sats(o.value) ?? 0n, toPayer: Boolean(o.scriptpubkey_address && payers.has(o.scriptpubkey_address))
  }));
  const coinbase = inputs.some(i => i.coinbase);
  const totalOut = outputs.reduce((s, o) => s + o.valueSats, 0n);
  const known = !coinbase && inputs.length > 0 && inputs.every(i => i.valueSats !== null);
  const totalIn = known ? inputs.reduce((s, i) => s + i.valueSats, 0n) : null;
  const fee = totalIn !== null && totalIn >= totalOut ? totalIn - totalOut : (Number.isSafeInteger(t.fee) && !coinbase ? BigInt(t.fee) : null);
  const back = outputs.filter(o => o.toPayer).reduce((s, o) => s + o.valueSats, 0n);
  const largest = outputs.reduce((m, o) => o.valueSats > m ? o.valueSats : m, 0n);
  const st = t.status || {}, confirmed = Boolean(st.confirmed), height = confirmed && Number.isInteger(st.block_height) ? st.block_height : null;
  const vsize = Number.isFinite(t.weight) ? Math.ceil(t.weight / 4) : null;
  return {
    txid: t.txid, confirmed, blockHeight: height, blockTime: confirmed && st.block_time ? st.block_time : null,
    confirmations: confirmed && height !== null && tip >= height ? tip - height + 1 : 0,
    coinbase, inputCount: inputs.length, outputCount: outputs.length,
    inputs: inputs.map(i => ({ ...i, valueSats: str(i.valueSats) })),
    outputs: outputs.map(o => ({ ...o, valueSats: str(o.valueSats) })),
    totalInSats: str(totalIn), totalOutSats: str(totalOut), feeSats: str(fee),
    returnedToSenderSats: str(back), sentToOthersSats: str(totalOut - back), largestOutputSats: str(largest),
    vsize, feeRate: fee !== null && vsize ? Number(fee) / vsize : null
  };
};

// What one transaction did to one address: received, spent and the net change, in satoshis.
const effect = (t, addr) => {
  let got = 0n, gave = 0n, unknown = false;
  for (const i of t.inputs) if (i.address === addr) { if (i.valueSats === null) unknown = true; else gave += BigInt(i.valueSats); }
  for (const o of t.outputs) if (o.address === addr) got += BigInt(o.valueSats);
  return { receivedSats: str(got), spentSats: unknown ? null : str(gave), netSats: unknown ? null : str(got - gave) };
};

// Adds transactions to a store keyed by txid. Running it twice with the same data changes nothing.
// A transaction seen again only gets its confirmation status updated.
const ingest = (store, list) => {
  let added = 0, updated = 0;
  for (const t of list) {
    if (!t || !TXID.test(String(t.txid || ''))) continue;
    const had = store.get(t.txid);
    if (!had) { store.set(t.txid, t); added++; continue; }
    if (t.confirmed && !had.confirmed) { store.set(t.txid, { ...had, confirmed: true, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: t.confirmations }); updated++; }
  }
  return { added, updated, size: store.size };
};

// Exact BTC text from satoshis, without floating point.
const btc = s => { if (s === null || s === undefined) return null; const v = BigInt(s), neg = v < 0n, a = neg ? -v : v; const w = a / 100000000n, f = (a % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return (neg ? '-' : '') + w.toString() + (f ? '.' + f : ''); };
// Satoshis from BTC text, exactly. Refuses more than 8 decimals.
const toSats = v => { const s = String(v).trim(); if (!/^\d{1,8}(\.\d{1,8})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return BigInt(w) * 100000000n + BigInt(f.padEnd(8, '0')); };

// ---------- lookups ----------
const tipHeight = async () => (await cached('tip', 30000, async () => Number((await get('/blocks/tip/height')).data))).value;

const tx = async id => {
  const t = txid(id);
  const r = await cached('tx:' + t, 60000, async () => { const { data, source } = await get('/tx/' + t); return { raw: data, source }; });
  const tip = await tipHeight().catch(() => 0);
  return { data: normTx(r.value.raw, tip), source: r.value.source, cached: r.cached };
};

const addressSummary = async a => {
  const addr = address(a);
  const r = await cached('addr:' + addr, 60000, async () => get('/address/' + addr));
  const d = r.value.data, c = d.chain_stats || {}, m = d.mempool_stats || {};
  const cf = sats(c.funded_txo_sum) ?? 0n, cs = sats(c.spent_txo_sum) ?? 0n, mf = sats(m.funded_txo_sum) ?? 0n, ms = sats(m.spent_txo_sum) ?? 0n;
  return {
    data: {
      address: addr, confirmedBalanceSats: str(cf - cs), pendingChangeSats: str(mf - ms), balanceSats: str(cf - cs + mf - ms),
      totalReceivedSats: str(cf), totalSentSats: str(cs), confirmedTxCount: c.tx_count || 0, pendingTxCount: m.tx_count || 0,
      explorer: 'https://mempool.space/address/' + addr
    }, source: r.value.source, cached: r.cached
  };
};

// Newest transactions of an address, 25 at a time. after = the last txid of the previous page.
const addressTxs = async (a, after) => {
  const addr = address(a), last = after ? txid(after) : '';
  const r = await cached('addrtx:' + addr + ':' + last, 60000, async () => get('/address/' + addr + '/txs' + (last ? '/chain/' + last : '')));
  const tip = await tipHeight().catch(() => 0);
  const store = new Map(); ingest(store, (r.value.data || []).map(t => normTx(t, tip)));
  const items = [...store.values()].map(t => ({ txid: t.txid, confirmed: t.confirmed, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: t.confirmations, feeSats: t.feeSats, totalOutSats: t.totalOutSats, ...effect(t, addr) }));
  const lastConfirmed = [...items].reverse().find(t => t.confirmed);
  return { data: { address: addr, items, next: items.length >= 25 && lastConfirmed ? lastConfirmed.txid : null }, source: r.value.source, cached: r.cached };
};

const network = async () => {
  const r = await cached('network', 30000, async () => {
    const [h, f, d, m] = await Promise.allSettled([get('/blocks/tip/height'), get('/v1/fees/recommended'), get('/v1/difficulty-adjustment'), get('/mempool')]);
    const v = x => x.status === 'fulfilled' ? x.value.data : null;
    if (!v(h)) throw new Problem(502, 'PROVIDER_ERROR', 'Network status is not available right now.');
    const fee = v(f), diff = v(d), pool = v(m);
    return {
      height: Number(v(h)), fees: fee ? { fastest: fee.fastestFee, halfHour: fee.halfHourFee, hour: fee.hourFee, economy: fee.economyFee, unit: 'sat/vB' } : null,
      difficulty: diff ? { estimatedChangePercent: diff.difficultyChange, remainingBlocks: diff.remainingBlocks, estimatedRetargetDate: diff.estimatedRetargetDate ? new Date(diff.estimatedRetargetDate).toISOString() : null, previousChangePercent: diff.previousRetarget } : null,
      mempool: pool ? { count: pool.count, vsize: pool.vsize } : null
    };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

// BTC price from two independent sources. Shown with both values, so a disagreement is visible.
const price = async () => {
  const r = await cached('price', 60000, async () => {
    const [a, b] = await Promise.allSettled([grab(PRIMARY + '/v1/prices', 6000), grab('https://api.coinbase.com/v2/prices/BTC-USD/spot', 6000)]);
    const one = a.status === 'fulfilled' ? Number(a.value.USD) : 0, two = b.status === 'fulfilled' ? Number(b.value && b.value.data && b.value.data.amount) : 0;
    const list = [one > 0 && { source: 'mempool.space', usd: one }, two > 0 && { source: 'Coinbase', usd: two }].filter(Boolean);
    if (!list.length) throw new Problem(502, 'PRICE_UNAVAILABLE', 'The BTC price is not available right now.');
    const usd = list.reduce((s, x) => s + x.usd, 0) / list.length;
    return { usd: Math.round(usd * 100) / 100, sources: list, spreadPercent: list.length === 2 ? Math.abs(one - two) / usd * 100 : null, fetchedAt: new Date().toISOString() };
  });
  return { data: r.value, source: r.value.sources.map(s => s.source).join(' + '), cached: r.cached };
};

// Large transactions in the newest blocks. The block list gives each transaction's total output once.
// The largest ones are then read in full, to show the largest single output and the change that went back.
const whales = async ({ minSats, blocks = 1, detail = 12 }) => {
  const n = Math.max(1, Math.min(3, blocks | 0));
  const r = await cached('whales:' + n, 90000, async () => {
    const list = (await get('/blocks')).data.slice(0, n), store = new Map();
    let full = true;
    for (const b of list) {
      let rows;
      try { rows = (await get('/v1/block/' + b.id + '/summary')).data; } catch { rows = null; }
      if (!Array.isArray(rows)) { full = false; continue; }
      if (rows.length < b.tx_count) full = false;
      // The first transaction of a block is the miner's reward, not a transfer.
      ingest(store, rows.slice(1).filter(t => TXID.test(String(t.txid || '')) && Number.isSafeInteger(t.value)).map(t => ({ txid: t.txid, totalOutSats: String(t.value), feeSats: Number.isSafeInteger(t.fee) ? String(t.fee) : null, vsize: t.vsize || null, confirmed: true, blockHeight: b.height, blockTime: b.timestamp })));
    }
    return { rows: [...store.values()], full, blocks: list.map(b => ({ height: b.height, time: b.timestamp, txCount: b.tx_count })) };
  });
  const min = BigInt(minSats);
  const big = r.value.rows.filter(t => BigInt(t.totalOutSats) >= min).sort((a, b) => (BigInt(b.totalOutSats) > BigInt(a.totalOutSats) ? 1 : -1));
  const top = big.slice(0, 60);
  const tip = await tipHeight().catch(() => 0);
  const details = await Promise.all(top.slice(0, detail).map(t => tx(t.txid).then(x => x.data).catch(() => null)));
  const items = top.map((t, i) => {
    const d = details[i];
    return d ? {
      txid: t.txid, confirmed: true, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: tip && t.blockHeight ? tip - t.blockHeight + 1 : null,
      totalOutSats: d.totalOutSats, largestOutputSats: d.largestOutputSats, returnedToSenderSats: d.returnedToSenderSats, sentToOthersSats: d.sentToOthersSats,
      feeSats: d.feeSats, inputCount: d.inputCount, outputCount: d.outputCount, detailed: true
    } : { txid: t.txid, confirmed: true, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: tip && t.blockHeight ? tip - t.blockHeight + 1 : null, totalOutSats: t.totalOutSats, feeSats: t.feeSats, detailed: false };
  });
  return { data: { items, matched: big.length, blocks: r.value.blocks, complete: r.value.full }, source: 'mempool.space', cached: r.cached };
};

module.exports = { Problem, txid, address, normTx, effect, ingest, btc, toSats, tx, addressSummary, addressTxs, network, price, whales, tipHeight, setFetch, TXID, ADDRESS };
