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
// The memory cache is limited by entry count and by size, so a run of lookups for very large transactions
// or blocks can't use up the server's memory. Sizes are measured for the kinds of answer that can be big.
const cache = new Map(), BIG = /^(hex|btxids|btx|raw|whales|pool):/, BUDGET = 48 * 1024 * 1024;
let bytes = 0;
const weigh = (key, v) => { if (!BIG.test(key)) return 2048; try { return JSON.stringify(v).length; } catch { return 2048; } };
const drop = k => { const e = cache.get(k); if (e) { bytes -= e.size; cache.delete(k); } };
const cached = (key, ms, make) => {
  const hit = cache.get(key), now = Date.now();
  if (hit && hit.until > now) return Promise.resolve(hit.value).then(v => ({ value: v, cached: true }));
  return Promise.resolve(make()).then(v => {
    const size = weigh(key, v);
    drop(key);
    if (size <= BUDGET / 4) { cache.set(key, { value: v, until: now + ms, size }); bytes += size; }
    for (const k of cache.keys()) { if (cache.size <= 800 && bytes <= BUDGET) break; drop(k); }
    return { value: v, cached: false };
  });
};
const cacheBytes = () => bytes;
let fetcher = (url, opts) => fetch(url, opts); // replaced by the tests
const setFetch = f => { fetcher = f; cache.clear(); bytes = 0; };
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
  const rbf = coinbase ? false : (t.vin || []).some(v => Number.isInteger(v.sequence) && v.sequence < 0xfffffffe);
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
    vsize, feeRate: fee !== null && vsize ? Number(fee) / vsize : null, rbf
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
      explorer: 'https://krutez.com/explorer#/address/' + addr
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
    const [h, f, d, m, h2] = await Promise.allSettled([get('/blocks/tip/height'), get('/v1/fees/recommended'), get('/v1/difficulty-adjustment'), get('/mempool'), grab(BACKUP + '/blocks/tip/height', 5000)]);
    const v = x => x.status === 'fulfilled' ? x.value.data : null;
    if (!v(h)) throw new Problem(502, 'PROVIDER_ERROR', 'Network status is not available right now.');
    const fee = v(f), diff = v(d), pool = v(m);
    return {
      height: Number(v(h)), fees: fee ? { fastest: fee.fastestFee, halfHour: fee.halfHourFee, hour: fee.hourFee, economy: fee.economyFee, unit: 'sat/vB' } : null,
      difficulty: diff ? { estimatedChangePercent: diff.difficultyChange, remainingBlocks: diff.remainingBlocks, estimatedRetargetDate: diff.estimatedRetargetDate ? new Date(diff.estimatedRetargetDate).toISOString() : null, previousChangePercent: diff.previousRetarget, nextRetargetHeight: int(diff.nextRetargetHeight), progressPercent: num(diff.progressPercent), averageBlockSeconds: num(diff.timeAvg) !== null ? Math.round(diff.timeAvg / 100) / 10 : null } : null,
      mempool: pool ? { count: pool.count, vsize: pool.vsize } : null,
      // The same height from a second, independent provider. Within one block means they agree.
      check: h2.status === 'fulfilled' && Number.isInteger(Number(h2.value)) ? { source: 'a second, independent provider', height: Number(h2.value), agrees: Math.abs(Number(h2.value) - Number(v(h))) <= 1 } : null
    };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

// Raw public data for the home page's own lookups, in the provider's original format. Only these read-only
// paths are allowed, and every address and transaction ID in them is checked first.
const raw = async path => {
  const p = typeof path === 'string' ? path.trim() : '';
  let m;
  if ((m = p.match(/^\/address\/([^/]+)(\/txs(\/chain(\/([0-9a-f]{64}))?)?)?$/))) { address(m[1]); }
  else if ((m = p.match(/^\/tx\/([0-9a-fA-F]{64})(\/outspends)?$/))) { txid(m[1]); }
  else throw new Problem(400, 'INVALID_PATH', 'That lookup is not allowed.');
  const clean = p.replace(/^\/address\/(bc1[0-9A-Za-z]+)/, (x, a) => '/address/' + a.toLowerCase()).replace(/^\/tx\/([0-9A-F]{64})/i, (x, t) => '/tx/' + t.toLowerCase());
  const r = await cached('raw:' + clean, 30000, async () => get(clean));
  return { data: r.value.data, source: r.value.source, cached: r.cached };
};

// Bitcoin's price history in US dollars, one point per day (weekly before daily data exists), oldest first.
// Also the provider's exchange rates for euro and pound, used to show prices in those currencies.
const history = async () => {
  const r = await cached('history', 6 * 3600000, async () => {
    const j = await grab(PRIMARY + '/v1/historical-price?currency=USD', 15000);
    const list = j && Array.isArray(j.prices) ? j.prices : null;
    if (!list || list.length < 1000) throw new Problem(502, 'PROVIDER_ERROR', 'Price history is not available right now.');
    const day = new Map();
    for (const p of list) { const t = Number(p.time), v = Number(p.USD); if (!Number.isSafeInteger(t) || !(v > 0)) continue; const d = Math.floor(t / 86400); const had = day.get(d); if (!had || t < had[0]) day.set(d, [t, v]); }
    const points = [...day.values()].sort((a, b) => a[0] - b[0]).map(([t, v]) => [Math.floor(t / 86400) * 86400, Math.round(v * 100) / 100]);
    const x = j.exchangeRates || {}, fx = {};
    for (const c of ['EUR', 'GBP']) { const k = Number(x['USD' + c] ?? x[c]); if (k > 0 && k < 10) fx[c] = k; }
    // From this day on there is a price for every day; before it, prices are further apart (weekly).
    let dailyFrom = points[points.length - 1][0];
    for (let i = points.length - 1; i > 0 && points[i][0] - points[i - 1][0] <= 86400; i--) dailyFrom = points[i - 1][0];
    return { points, fx, from: points[0][0], to: points[points.length - 1][0], dailyFrom };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

// BTC price from two independent sources. Shown with both values, so a disagreement is visible.
const price = async () => {
  const r = await cached('price', 20000, async () => {
    const [a, b] = await Promise.allSettled([grab(PRIMARY + '/v1/prices', 6000), grab('https://api.coinbase.com/v2/prices/BTC-USD/spot', 6000)]);
    const one = a.status === 'fulfilled' ? Number(a.value.USD) : 0, two = b.status === 'fulfilled' ? Number(b.value && b.value.data && b.value.data.amount) : 0;
    const list = [one > 0 && { source: 'Source 1', usd: one }, two > 0 && { source: 'Source 2', usd: two }].filter(Boolean);
    if (!list.length) throw new Problem(502, 'PRICE_UNAVAILABLE', 'The BTC price is not available right now.');
    const usd = list.reduce((s, x) => s + x.usd, 0) / list.length;
    return { usd: Math.round(usd * 100) / 100, sources: list, spreadPercent: list.length === 2 ? Math.abs(one - two) / usd * 100 : null, fetchedAt: new Date().toISOString() };
  });
  let fx = null; try { fx = (await history()).data.fx; } catch {}
  return { data: { ...r.value, fx }, source: r.value.sources.map(s => s.source).join(' + '), cached: r.cached };
};

// Large transactions in the newest blocks. The block list gives each transaction's total output once.
// The largest ones are then read in full, to show the largest single output and the change that went back.
const whales = async ({ minSats, blocks = 1, detail = 12, limit = 60 }) => {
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
  const top = big.slice(0, Math.max(1, Math.min(300, limit | 0)));
  const tip = await tipHeight().catch(() => 0);
  const details = await Promise.all(top.slice(0, detail).map(t => tx(t.txid).then(x => x.data).catch(() => null)));
  // How long the largest coin spent was asleep: from the block that created it to this transaction's block.
  const ages = await Promise.all(details.map(d => {
    if (!d || d.coinbase || !d.blockTime) return null;
    const big = d.inputs.filter(i => i.txid && i.valueSats !== null).sort((a, b) => (BigInt(b.valueSats) > BigInt(a.valueSats) ? 1 : -1))[0];
    return big ? tx(big.txid).then(p => p.data.blockTime ? Math.max(0, d.blockTime - p.data.blockTime) : null).catch(() => null) : null;
  }));
  const items = top.map((t, i) => {
    const d = details[i];
    return d ? {
      txid: t.txid, confirmed: true, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: tip && t.blockHeight ? tip - t.blockHeight + 1 : null,
      totalOutSats: d.totalOutSats, largestOutputSats: d.largestOutputSats, returnedToSenderSats: d.returnedToSenderSats, sentToOthersSats: d.sentToOthersSats,
      feeSats: d.feeSats, inputCount: d.inputCount, outputCount: d.outputCount, largestInputAgeSec: ages[i], detailed: true
    } : { txid: t.txid, confirmed: true, blockHeight: t.blockHeight, blockTime: t.blockTime, confirmations: tip && t.blockHeight ? tip - t.blockHeight + 1 : null, totalOutSats: t.totalOutSats, feeSats: t.feeSats, detailed: false };
  });
  return { data: { items, matched: big.length, blocks: r.value.blocks, complete: r.value.full }, source: 'mempool.space', cached: r.cached };
};


// ---------- explorer ----------
const HASH = TXID;
const height = v => { const s = String(v ?? '').trim(); if (!/^\d{1,7}$/.test(s)) throw new Problem(400, 'INVALID_HEIGHT', 'A block height is a whole number, like 900000.'); return Number(s); };
const blockHash = v => { const s = typeof v === 'string' ? v.trim().toLowerCase() : ''; if (!HASH.test(s)) throw new Problem(400, 'INVALID_BLOCK', 'A block hash is 64 letters and numbers (0-9, a-f).'); return s; };
const hex = v => typeof v === 'string' && /^[0-9a-f]+$/i.test(v.trim()) ? v.trim().toLowerCase() : null;
const num = v => Number.isFinite(v) ? v : null;
const int = v => Number.isSafeInteger(v) ? v : null;

// One block, the same shape from either provider. Extras (miner, fees) come from mempool.space only, so they may be null.
const normBlock = (b, tip = 0) => {
  if (!b || !HASH.test(String(b.id || '')) || !Number.isInteger(b.height)) throw new Problem(502, 'PROVIDER_ERROR', 'The provider sent a block Krutez could not read.');
  const x = b.extras || {};
  return {
    hash: b.id, height: b.height, time: int(b.timestamp), medianTime: int(b.mediantime), txCount: int(b.tx_count),
    size: int(b.size), weight: int(b.weight), fullnessPercent: int(b.weight) ? Math.round(b.weight / 4000000 * 1000) / 10 : null,
    version: int(b.version), bits: int(b.bits), nonce: int(b.nonce), difficulty: num(b.difficulty), merkleRoot: hex(b.merkle_root),
    previousHash: hex(b.previousblockhash), confirmations: tip >= b.height ? tip - b.height + 1 : null,
    miner: x.pool && typeof x.pool.name === 'string' ? x.pool.name.slice(0, 60) : null,
    totalFeesSats: int(x.totalFees) !== null ? String(x.totalFees) : null, rewardSats: int(x.reward) !== null ? String(x.reward) : null,
    medianFeeRate: num(x.medianFee), feeRange: Array.isArray(x.feeRange) && x.feeRange.every(Number.isFinite) ? [x.feeRange[0], x.feeRange[x.feeRange.length - 1]] : null
  };
};

const hashAt = async h => (await cached('hat:' + h, 600000, async () => { const r = await get('/block-height/' + h); const s = hex(String(r.data)); if (!s || s.length !== 64) throw new Problem(404, 'NOT_FOUND', 'No block at that height yet.'); return s; })).value;

// Newest blocks, or ten ending at a height.
const blocks = async from => {
  const h = from === undefined || from === '' ? null : height(from);
  const r = await cached('blocks:' + (h ?? 'tip'), h === null ? 20000 : 300000, async () => {
    let list, source = 'mempool.space';
    try { list = (await grab(PRIMARY + '/v1/blocks' + (h === null ? '' : '/' + h))); } catch (e) { if (e.code === 'NOT_FOUND') throw e; const g = await get('/blocks' + (h === null ? '' : '/' + h)); list = g.data; source = g.source; }
    if (!Array.isArray(list)) throw new Problem(502, 'PROVIDER_ERROR', 'Blocks are not available right now.');
    return { list: list.slice(0, 15), source };
  });
  const tip = await tipHeight().catch(() => 0);
  return { data: { items: r.value.list.map(b => normBlock(b, tip)), tip }, source: r.value.source, cached: r.cached };
};

// One block by hash or height, with its 80-byte header so the browser can check the proof of work itself.
const block = async id => {
  const s = String(id ?? '').trim();
  const hsh = /^\d{1,7}$/.test(s) ? await hashAt(height(s)) : blockHash(s);
  const r = await cached('block:' + hsh, 60000, async () => {
    let b, source = 'mempool.space';
    try { b = await grab(PRIMARY + '/v1/block/' + hsh); } catch (e) { if (e.code === 'NOT_FOUND') throw e; const g = await get('/block/' + hsh); b = g.data; source = g.source; }
    const head = hex(String((await get('/block/' + hsh + '/header')).data));
    if (!head || head.length !== 160) throw new Problem(502, 'PROVIDER_ERROR', 'The block header could not be read.');
    return { b, head, source };
  });
  const tip = await tipHeight().catch(() => 0);
  let next = null;
  if (tip > r.value.b.height) next = await hashAt(r.value.b.height + 1).catch(() => null);
  return { data: { ...normBlock(r.value.b, tip), headerHex: r.value.head, nextHash: next }, source: r.value.source, cached: r.cached };
};

// Transactions of a block, 25 at a time, with the same exact accounting as single transactions.
const blockTxs = async (id, start) => {
  const hsh = blockHash(id), st = Number(start || 0);
  if (!Number.isSafeInteger(st) || st < 0 || st % 25 || st > 100000) throw new Problem(400, 'INVALID_START', 'Pages start at 0, 25, 50 and so on.');
  const r = await cached('btx:' + hsh + ':' + st, 300000, async () => get('/block/' + hsh + '/txs/' + st));
  const tip = await tipHeight().catch(() => 0);
  const items = (r.value.data || []).map(t => normTx(t, tip)).map(t => ({ txid: t.txid, coinbase: t.coinbase, inputCount: t.inputCount, outputCount: t.outputCount, totalOutSats: t.totalOutSats, feeSats: t.feeSats, feeRate: t.feeRate, vsize: t.vsize }));
  return { data: { hash: hsh, start: st, items }, source: r.value.source, cached: r.cached };
};

// Every txid in a block, in order, so the browser can rebuild the merkle root.
const blockTxids = async id => {
  const hsh = blockHash(id);
  const r = await cached('btxids:' + hsh, 600000, async () => get('/block/' + hsh + '/txids'));
  const list = r.value.data;
  if (!Array.isArray(list) || !list.length || !list.every(t => TXID.test(String(t)))) throw new Problem(502, 'PROVIDER_ERROR', 'The transaction list could not be read.');
  return { data: { hash: hsh, txids: list }, source: r.value.source, cached: r.cached };
};

// The raw transaction, so the browser can work out its txid itself.
const txHex = async id => {
  const t = txid(id);
  const r = await cached('hex:' + t, 600000, async () => get('/tx/' + t + '/hex'));
  const h = hex(String(r.value.data));
  if (!h || h.length < 120 || h.length > 8000000) throw new Problem(502, 'PROVIDER_ERROR', 'The raw transaction could not be read.');
  return { data: { txid: t, hex: h }, source: r.value.source, cached: r.cached };
};

// Where each output went: unspent, or spent by which transaction.
const outspends = async id => {
  const t = txid(id);
  const r = await cached('outs:' + t, 30000, async () => get('/tx/' + t + '/outspends'));
  const list = r.value.data;
  if (!Array.isArray(list)) throw new Problem(502, 'PROVIDER_ERROR', 'Output status is not available right now.');
  return { data: { txid: t, items: list.map((o, n) => ({ n, spent: Boolean(o && o.spent), byTxid: o && o.spent && TXID.test(String(o.txid || '')) ? o.txid : null, byInput: o && o.spent && Number.isInteger(o.vin) ? o.vin : null, confirmed: Boolean(o && o.status && o.status.confirmed) })) }, source: r.value.source, cached: r.cached };
};

// Waiting transactions: totals, the next blocks miners are likely to build, and the newest arrivals.
const mempool = async () => {
  const r = await cached('pool', 15000, async () => {
    const [m, p, n, f] = await Promise.allSettled([get('/mempool'), grab(PRIMARY + '/v1/fees/mempool-blocks'), get('/mempool/recent'), grab(PRIMARY + '/v1/fees/recommended')]);
    const v = x => x.status === 'fulfilled' ? (x.value && x.value.data !== undefined && x.value.source ? x.value.data : x.value) : null;
    const pool = v(m);
    if (!pool) throw new Problem(502, 'PROVIDER_ERROR', 'The mempool is not available right now.');
    const next = Array.isArray(v(p)) ? v(p).slice(0, 8).map(b => ({ txCount: int(b.nTx), vsize: num(b.blockVSize) !== null ? Math.round(b.blockVSize) : null, totalFeesSats: int(b.totalFees) !== null ? String(b.totalFees) : null, medianFeeRate: num(b.medianFee), feeRange: Array.isArray(b.feeRange) && b.feeRange.length ? [b.feeRange[0], b.feeRange[b.feeRange.length - 1]] : null })) : null;
    const recent = Array.isArray(v(n)) ? v(n).filter(t => TXID.test(String(t.txid || ''))).slice(0, 12).map(t => ({ txid: t.txid, valueSats: int(t.value) !== null ? String(t.value) : null, feeSats: int(t.fee) !== null ? String(t.fee) : null, vsize: num(t.vsize), feeRate: int(t.fee) !== null && t.vsize ? t.fee / t.vsize : null })) : null;
    const fee = v(f);
    return {
      count: int(pool.count), vsize: int(pool.vsize), totalFeesSats: int(pool.total_fee) !== null ? String(pool.total_fee) : null,
      fees: fee ? { fastest: fee.fastestFee, halfHour: fee.halfHourFee, hour: fee.hourFee, economy: fee.economyFee, minimum: fee.minimumFee, unit: 'sat/vB' } : null,
      nextBlocks: next, recent
    };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

// What a search box entry is. A 64-character id can be a transaction or a block, so the transaction is tried first.
const search = async q => {
  const s = typeof q === 'string' ? q.trim() : '';
  if (!s) throw new Problem(400, 'EMPTY', 'Type a transaction ID, block, height or address.');
  if (/^\d{1,7}$/.test(s)) { const h = height(s); await hashAt(h); return { data: { type: 'block', id: String(h) }, source: 'mempool.space', cached: false }; }
  if (/^[0-9a-fA-F]{64}$/.test(s)) {
    const id = s.toLowerCase();
    try { await tx(id); return { data: { type: 'tx', id }, source: 'mempool.space', cached: false }; } catch (e) { if (e.code !== 'NOT_FOUND') throw e; }
    await block(id); return { data: { type: 'block', id }, source: 'mempool.space', cached: false };
  }
  try { return { data: { type: 'address', id: address(s) }, source: 'Krutez', cached: false }; }
  catch { throw new Problem(400, 'UNRECOGNISED', 'That is not a transaction ID, block, height or Bitcoin address.'); }
};

// Unspent coins of one address, largest first. Used by the wallet health check to spot dust and work out
// what combining coins would cost. Capped, so a very busy address can't make the answer huge.
const utxos = async a => {
  const addr = address(a);
  const r = await cached('utxo:' + addr, 60000, async () => get('/address/' + addr + '/utxo'));
  const list = Array.isArray(r.value.data) ? r.value.data : [];
  const items = list.filter(u => TXID.test(String(u.txid || '')) && Number.isInteger(u.vout) && Number.isSafeInteger(u.value))
    .map(u => ({ txid: u.txid, vout: u.vout, valueSats: String(u.value), confirmed: Boolean(u.status && u.status.confirmed), blockHeight: u.status && Number.isInteger(u.status.block_height) ? u.status.block_height : null }))
    .sort((x, y) => Number(BigInt(y.valueSats) - BigInt(x.valueSats)));
  return { data: { address: addr, count: items.length, items: items.slice(0, 500), truncated: items.length > 500 }, source: r.value.source, cached: r.cached };
};

// Fee rates paid in blocks over the last week: the median and the cheaper end, one point per group of blocks.
const feeHistory = async () => {
  const r = await cached('feehist', 3600000, async () => {
    const list = await grab(PRIMARY + '/v1/mining/blocks/fee-rates/1w', 15000);
    if (!Array.isArray(list) || list.length < 50) throw new Problem(502, 'PROVIDER_ERROR', 'Fee history is not available right now.');
    const points = list.filter(p => Number.isSafeInteger(p.timestamp) && Number.isFinite(p.avgFee_50))
      .map(p => [p.timestamp, num(p.avgFee_10), num(p.avgFee_50), num(p.avgFee_90), int(p.avgHeight)]).sort((a, b) => a[0] - b[0]);
    return { points, fields: ['time', 'cheap', 'median', 'high', 'height'], unit: 'sat/vB' };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

// The last block found at or before a moment (unix seconds), for the time machine.
const blockAtTime = async ts => {
  const t = Number(ts); if (!Number.isSafeInteger(t) || t < 1231006505) throw new Problem(400, 'INVALID_TIME', 'That moment is before Bitcoin started.');
  const r = await cached('bat:' + t, 3600000, async () => grab(PRIMARY + '/v1/mining/blocks/timestamp/' + t, 10000));
  const d = r.value; if (!d || !Number.isInteger(d.height)) throw new Problem(502, 'PROVIDER_ERROR', 'The block for that moment could not be found.');
  return { data: { height: d.height, hash: hex(String(d.hash || '')), time: int(Date.parse(d.timestamp) / 1000 | 0) }, source: 'mempool.space', cached: r.cached };
};

// What mining earns: network hashrate and difficulty, and the fees in the last 144 blocks (about a day).
const mining = async () => {
  const r = await cached('mining', 600000, async () => {
    const [h, w, t] = await Promise.allSettled([grab(PRIMARY + '/v1/mining/hashrate/3d', 10000), grab(PRIMARY + '/v1/mining/reward-stats/144', 10000), get('/blocks/tip/height')]);
    const v = x => x.status === 'fulfilled' ? x.value : null;
    const hr = v(h), rw = v(w), tip = v(t) ? Number(v(t).data) : null;
    if (!hr || !Number.isFinite(hr.currentDifficulty)) throw new Problem(502, 'PROVIDER_ERROR', 'Mining data is not available right now.');
    const blocks = rw ? Number(rw.endBlock) - Number(rw.startBlock) + 1 : null;
    const subsidy = tip === null ? null : Math.floor(5000000000 / 2 ** Math.floor(tip / 210000));
    return {
      difficulty: hr.currentDifficulty, hashrateEhs: Number.isFinite(hr.currentHashrate) ? Math.round(hr.currentHashrate / 1e16) / 100 : null,
      height: tip, subsidySats: subsidy,
      feesPerBlockSats: rw && blocks > 0 && /^\d+$/.test(String(rw.totalFee)) ? Math.round(Number(rw.totalFee) / blocks) : null,
      feeBlocks: blocks
    };
  });
  return { data: r.value, source: 'mempool.space', cached: r.cached };
};

module.exports = { blockAtTime, utxos, feeHistory, mining, cacheBytes, raw, history, blocks, block, blockTxs, blockTxids, txHex, outspends, mempool, search, normBlock, height, blockHash, Problem, txid, address, normTx, effect, ingest, btc, toSats, tx, addressSummary, addressTxs, network, price, whales, tipHeight, setFetch, TXID, ADDRESS };
