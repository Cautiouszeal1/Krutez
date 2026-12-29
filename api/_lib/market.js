'use strict';
// Bitcoin market data for krutez.com/markets: market stats, price candles, exchanges, company treasuries,
// derivatives and the Fear & Greed Index. Market data is provided by CoinGecko (attribution required by its
// free plan). The Fear & Greed Index is by Alternative.me (its terms require the credit next to the data).
// Every value is checked before it is passed on; anything that does not look right is dropped, never guessed.
// If a source fails, the last good answer is served with its age, so the page can say how old it is.

let fetcher = (...a) => fetch(...a);
const setFetch = f => { fetcher = f; };
class Problem extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

const CG = 'https://api.coingecko.com/api/v3';
const FNG = 'https://api.alternative.me/fng/';
const CREDIT = 'Data provided by CoinGecko';

const store = new Map();
// Fresh for ms; after that a new answer is fetched, and if that fails the old one is served for up to a day.
const cached = async (key, ms, make) => {
  const hit = store.get(key), now = Date.now();
  if (hit && now - hit.at < ms) return { value: hit.value, at: hit.at, stale: false };
  if (hit && hit.wait) { try { await hit.wait; } catch {} const h2 = store.get(key); if (h2 && Date.now() - h2.at < ms) return { value: h2.value, at: h2.at, stale: false }; }
  const wait = make();
  if (hit) hit.wait = wait; else store.set(key, { wait, at: 0 });
  try {
    const value = await wait; store.set(key, { value, at: Date.now() });
    if (store.size > 60) store.delete(store.keys().next().value);
    return { value, at: Date.now(), stale: false };
  } catch (e) {
    if (hit && hit.value !== undefined && now - hit.at < 86400000) { hit.wait = null; return { value: hit.value, at: hit.at, stale: true }; }
    store.delete(key); throw e;
  }
};

const pull = async (url, ms = 9000) => {
  const headers = { accept: 'application/json', 'user-agent': 'Krutez/1.0 (+https://krutez.com)' };
  if (url.startsWith(CG) && process.env.COINGECKO_API_KEY) headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
  let r;
  // The free plan allows only a few requests a minute; when it says "busy", wait a moment and try once more.
  for (let tries = 0; ; tries++) {
    try { r = await fetcher(url, { signal: AbortSignal.timeout(ms), headers }); }
    catch { throw new Problem(504, 'PROVIDER_TIMEOUT', 'The market data source did not answer in time.'); }
    if (r.status !== 429 || tries >= 1) break;
    await new Promise(ok => setTimeout(ok, pull.wait));
  }
  if (r.status === 429) throw new Problem(503, 'PROVIDER_BUSY', 'The market data source is busy. Try again in a minute.');
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'The market data source returned an error.');
  return r.json();
};

pull.wait = 2500;

const num = v => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
const pos = v => { const n = num(v); return n !== null && n > 0 ? n : null; };
const text = (v, max = 80) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '';
const iso = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const out = (r, source) => ({ data: r.value, source, cached: false, asOf: new Date(r.at).toISOString(), stale: r.stale });

// ---------- market panel ----------
const market = async () => {
  const r = await cached('market', 60000, async () => {
    const [c, g] = await Promise.allSettled([
      pull(CG + '/coins/bitcoin?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false'),
      pull(CG + '/global')
    ]);
    const m = c.status === 'fulfilled' && c.value && c.value.market_data;
    if (!m) throw new Problem(502, 'PROVIDER_ERROR', 'Bitcoin market data is not available right now.');
    const usd = o => o && typeof o === 'object' ? num(o.usd) : null;
    const price = pos(usd(m.current_price));
    if (!price) throw new Problem(502, 'PROVIDER_ERROR', 'Bitcoin market data is not available right now.');
    const ch = k => num(m[k + '_in_currency'] && m[k + '_in_currency'].usd) ?? num(m[k]);
    const gd = g.status === 'fulfilled' && g.value && g.value.data ? g.value.data : null;
    const supply = pos(m.circulating_supply), max = pos(m.max_supply) || 21000000;
    return {
      priceUsd: price, marketCapUsd: pos(usd(m.market_cap)), fullyDilutedUsd: pos(usd(m.fully_diluted_valuation)),
      volume24hUsd: pos(usd(m.total_volume)), high24hUsd: pos(usd(m.high_24h)), low24hUsd: pos(usd(m.low_24h)),
      change: { h1: ch('price_change_percentage_1h'), h24: ch('price_change_percentage_24h'), d7: ch('price_change_percentage_7d'), d14: ch('price_change_percentage_14d'), d30: ch('price_change_percentage_30d'), d200: ch('price_change_percentage_200d'), y1: ch('price_change_percentage_1y') },
      athUsd: pos(usd(m.ath)), athChangePercent: usd(m.ath_change_percentage), athDate: iso(m.ath_date && m.ath_date.usd),
      atlUsd: pos(usd(m.atl)), atlDate: iso(m.atl_date && m.atl_date.usd),
      circulatingSupply: supply, maxSupply: max, minedPercent: supply ? Math.round(supply / max * 10000) / 100 : null,
      marketCapRank: num(m.market_cap_rank) ?? num(c.value.market_cap_rank),
      lastUpdated: iso(m.last_updated),
      global: gd ? {
        dominancePercent: num(gd.market_cap_percentage && gd.market_cap_percentage.btc),
        ethDominancePercent: num(gd.market_cap_percentage && gd.market_cap_percentage.eth),
        totalMarketCapUsd: pos(gd.total_market_cap && gd.total_market_cap.usd), totalVolumeUsd: pos(gd.total_volume && gd.total_volume.usd),
        totalChange24hPercent: num(gd.market_cap_change_percentage_24h_usd), coins: num(gd.active_cryptocurrencies), markets: num(gd.markets)
      } : null
    };
  });
  return out(r, CREDIT);
};

// ---------- candles and volume for a time range ----------
const RANGES = { '1': 60000, '7': 300000, '30': 300000, '90': 900000, '365': 1800000 };
const candles = async days => {
  const d = String(days);
  if (!RANGES[d]) throw new Problem(400, 'BAD_RANGE', 'Choose 1, 7, 30, 90 or 365 days.');
  const r = await cached('ohlc:' + d, RANGES[d], async () => {
    const [o, c] = await Promise.allSettled([pull(CG + '/coins/bitcoin/ohlc?vs_currency=usd&days=' + d), pull(CG + '/coins/bitcoin/market_chart?vs_currency=usd&days=' + d)]);
    const ohlc = o.status === 'fulfilled' && Array.isArray(o.value) ? o.value.filter(k => Array.isArray(k) && k.length >= 5 && k.slice(0, 5).every(x => num(x) !== null) && k[2] >= k[3] && k[2] >= Math.max(k[1], k[4]) && k[3] <= Math.min(k[1], k[4]) && k[3] > 0)
      .map(k => [Math.round(k[0] / 1000), k[1], k[2], k[3], k[4]]) : [];
    const mc = c.status === 'fulfilled' && c.value ? c.value : {};
    const pair = a => Array.isArray(a) ? a.filter(p => Array.isArray(p) && num(p[0]) !== null && pos(p[1]) !== null).map(p => [Math.round(p[0] / 1000), p[1]]) : [];
    const prices = pair(mc.prices), volumes = pair(mc.total_volumes), caps = pair(mc.market_caps);
    if (ohlc.length < 5 && prices.length < 5) throw new Problem(502, 'PROVIDER_ERROR', 'Price candles are not available right now.');
    return { days: Number(d), ohlc, prices, volumes, caps };
  });
  return out(r, CREDIT);
};

// ---------- where Bitcoin trades ----------
const tickers = async () => {
  const r = await cached('tickers', 300000, async () => {
    const j = await pull(CG + '/coins/bitcoin/tickers?order=volume_desc&depth=true&include_exchange_logo=false', 15000);
    const list = Array.isArray(j && j.tickers) ? j.tickers : null;
    if (!list) throw new Problem(502, 'PROVIDER_ERROR', 'The exchange list is not available right now.');
    const rows = list.filter(t => t && t.base === 'BTC' && !t.is_anomaly && !t.is_stale && pos(t.converted_last && t.converted_last.usd) && pos(t.converted_volume && t.converted_volume.usd))
      .map(t => ({
        exchange: text(t.market && t.market.name, 50), pair: text(t.base, 10) + '/' + text(t.target, 12),
        priceUsd: t.converted_last.usd, volume24hUsd: t.converted_volume.usd,
        spreadPercent: num(t.bid_ask_spread_percentage), depthUp2Usd: pos(t.cost_to_move_up_usd), depthDown2Usd: pos(t.cost_to_move_down_usd),
        trust: ['green', 'yellow', 'red'].includes(t.trust_score) ? t.trust_score : null, lastTraded: iso(t.last_traded_at)
      })).filter(t => t.exchange)
      // A market that reports huge volume but has almost no orders near the price is flagged: such volume is often not real.
      .map(t => { const depth = (t.depthUp2Usd || 0) + (t.depthDown2Usd || 0); return { ...t, depth2Usd: depth || null, unusual: !depth || t.volume24hUsd / depth > 300 }; })
      .slice(0, 80);
    if (rows.length < 3) throw new Problem(502, 'PROVIDER_ERROR', 'The exchange list is not available right now.');
    return { items: rows };
  });
  return out(r, CREDIT);
};

// ---------- public companies holding Bitcoin ----------
const treasury = async () => {
  const r = await cached('treasury', 1800000, async () => {
    const j = await pull(CG + '/companies/public_treasury/bitcoin');
    const list = Array.isArray(j && j.companies) ? j.companies : null;
    if (!list) throw new Problem(502, 'PROVIDER_ERROR', 'The company list is not available right now.');
    const items = list.map(c => ({ name: text(c.name, 70), symbol: text(c.symbol, 24), country: text(c.country, 40), btc: pos(c.total_holdings), entryUsd: pos(c.total_entry_value_usd), valueUsd: pos(c.total_current_value_usd), supplyPercent: num(c.percentage_of_total_supply) }))
      .filter(c => c.name && c.btc).sort((a, b) => b.btc - a.btc);
    return { totalBtc: pos(j.total_holdings) || items.reduce((s, c) => s + c.btc, 0), totalValueUsd: pos(j.total_value_usd), supplyPercent: num(j.market_cap_dominance), count: items.length, items: items.slice(0, 100) };
  });
  return out(r, CREDIT);
};

// ---------- futures: open interest by exchange, and funding on Bitcoin perpetuals ----------
const derivatives = async () => {
  const r = await cached('derivs', 300000, async () => {
    const [ex, ct] = await Promise.allSettled([pull(CG + '/derivatives/exchanges?order=open_interest_btc_desc&per_page=30'), pull(CG + '/derivatives', 15000)]);
    const exchanges = ex.status === 'fulfilled' && Array.isArray(ex.value) ? ex.value.map(x => ({ name: text(x.name, 50), openInterestBtc: pos(x.open_interest_btc), volume24hBtc: pos(x.trade_volume_24h_btc), perpetuals: num(x.number_of_perpetual_pairs), futures: num(x.number_of_futures_pairs) })).filter(x => x.name && x.openInterestBtc) : [];
    const contracts = ct.status === 'fulfilled' && Array.isArray(ct.value) ? ct.value : [];
    // Perpetual contracts on Bitcoin itself, against dollars or dollar stablecoins.
    const perps = contracts.filter(c => c && c.index_id === 'BTC' && c.contract_type === 'perpetual' && /^(BTC|XBT)[-_/]?(USDT|USD|USDC|PERP)?/i.test(String(c.symbol || '')) && num(c.funding_rate) !== null && pos(c.open_interest) && Math.abs(num(c.funding_rate)) < 5)
      .map(c => ({ exchange: text(c.market, 50), symbol: text(c.symbol, 30), fundingPercent: num(c.funding_rate), openInterestUsd: pos(c.open_interest), volume24hUsd: pos(c.volume_24h), price: pos(c.price), basisPercent: num(c.basis) }))
      .sort((a, b) => b.openInterestUsd - a.openInterestUsd).slice(0, 25);
    if (!exchanges.length && !perps.length) throw new Problem(502, 'PROVIDER_ERROR', 'Futures data is not available right now.');
    const w = perps.reduce((s, p) => s + p.openInterestUsd, 0);
    return {
      exchanges: exchanges.slice(0, 20), totalOpenInterestBtc: exchanges.reduce((s, x) => s + x.openInterestBtc, 0) || null,
      perpetuals: perps, weightedFundingPercent: w ? Math.round(perps.reduce((s, p) => s + p.fundingPercent * p.openInterestUsd, 0) / w * 10000) / 10000 : null
    };
  });
  return out(r, CREDIT);
};

// ---------- Fear & Greed Index ----------
const sentiment = async () => {
  const r = await cached('fng', 1800000, async () => {
    const j = await pull(FNG + '?limit=366&format=json');
    const list = Array.isArray(j && j.data) ? j.data : null;
    const pts = (list || []).map(p => [num(p.timestamp), num(p.value), text(p.value_classification, 20)]).filter(p => p[0] && p[1] !== null && p[1] >= 0 && p[1] <= 100).sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) throw new Problem(502, 'PROVIDER_ERROR', 'The Fear & Greed Index is not available right now.');
    const last = pts[pts.length - 1], ago = n => { const p = pts[pts.length - 1 - n]; return p ? { value: p[1], label: p[2] } : null; };
    return { now: { value: last[1], label: last[2], time: last[0] }, yesterday: ago(1), weekAgo: ago(7), monthAgo: ago(30), history: pts.map(p => [p[0], p[1]]) };
  });
  return out(r, 'Fear & Greed Index by Alternative.me');
};

module.exports = { pull, market, candles, tickers, treasury, derivatives, sentiment, setFetch, Problem, CREDIT, RANGES, _store: store };
