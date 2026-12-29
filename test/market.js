// Market data (api/_lib/market.js) with pretend CoinGecko and Fear & Greed answers: values are checked,
// bad rows dropped, ranges limited, and the last good answer is served (marked stale) when a source fails.
const M = require('../api/_lib/market.js');
let ok = 0, bad = 0; const t = (k, c, x) => { c ? ok++ : (bad++, console.log('FAIL', k, x === undefined ? '' : JSON.stringify(x).slice(0, 400))); };
let down = false, calls = [], busy = 0;
const R = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
const coin = { market_cap_rank: 1, market_data: {
  current_price: { usd: 48490 }, market_cap: { usd: 965000000000 }, fully_diluted_valuation: { usd: 1018000000000 }, total_volume: { usd: 31000000000 },
  high_24h: { usd: 49100 }, low_24h: { usd: 47646 }, price_change_percentage_1h_in_currency: { usd: 0.2 }, price_change_percentage_24h_in_currency: { usd: 1.1 },
  price_change_percentage_7d_in_currency: { usd: 3.5 }, price_change_percentage_30d_in_currency: { usd: -9.8 }, price_change_percentage_1y_in_currency: { usd: -45.1 },
  ath: { usd: 126080 }, ath_change_percentage: { usd: -61.5 }, ath_date: { usd: '2025-10-06T18:57:42.558Z' }, atl: { usd: 67.81 }, atl_date: { usd: '2013-07-06T00:00:00.000Z' },
  circulating_supply: 19975000, max_supply: 21000000, last_updated: '2026-12-29T08:40:00.000Z' } };
const glob = { data: { market_cap_percentage: { btc: 58.4, eth: 9.1 }, total_market_cap: { usd: 1650000000000 }, total_volume: { usd: 80000000000 }, market_cap_change_percentage_24h_usd: 0.9, active_cryptocurrencies: 17000, markets: 1300 } };
global.fetch = undefined;
M.setFetch(async u => {
  calls.push(u); if (down) return R({}, 500); if (busy > 0) { busy--; return R({}, 429); }
  if (u.includes('/coins/bitcoin?')) return R(coin);
  if (u.endsWith('/global')) return R(glob);
  if (u.includes('/ohlc')) return R([[1798500000000, 48000, 48500, 47900, 48400], [1798501800000, 48400, 48300, 48200, 48250], [1798503600000, 48250, 48600, 48100, 48550], [1798505400000, 48550, 48700, 48500, 48600], [1798507200000, 48600, 48650, 48400, 48490], [1798509000000, 48490, 48800, 48450, 48700]]);
  if (u.includes('/market_chart')) return R({ prices: [[1798500000000, 48000], [1798503600000, 48550]], total_volumes: [[1798500000000, 3e10], [1798503600000, 3.1e10]], market_caps: [[1798500000000, 9.6e11]] });
  if (u.includes('/tickers')) return R({ tickers: [
    { base: 'BTC', target: 'USDT', market: { name: 'Exchange A' }, converted_last: { usd: 48500 }, converted_volume: { usd: 2e9 }, bid_ask_spread_percentage: 0.01, cost_to_move_up_usd: 9e6, cost_to_move_down_usd: 8e6, trust_score: 'green', last_traded_at: '2026-12-29T08:39:00Z' },
    { base: 'BTC', target: 'USD', market: { name: 'Exchange B' }, converted_last: { usd: 48480 }, converted_volume: { usd: 1e9 }, bid_ask_spread_percentage: 0.02, trust_score: 'green' },
    { base: 'BTC', target: 'EUR', market: { name: 'Exchange C<script>' }, converted_last: { usd: 48470 }, converted_volume: { usd: 5e8 }, trust_score: 'yellow' },
    { base: 'BTC', target: 'USDT', market: { name: 'Odd' }, converted_last: { usd: 99999 }, converted_volume: { usd: 1e9 }, is_anomaly: true },
    { base: 'BTC', target: 'USDT', market: { name: 'Old' }, converted_last: { usd: 48000 }, converted_volume: { usd: 1e9 }, is_stale: true },
    { base: 'WBTC', target: 'USDT', market: { name: 'Wrapped' }, converted_last: { usd: 48000 }, converted_volume: { usd: 1e9 } }] });
  if (u.includes('/public_treasury/')) return R({ total_holdings: 1100000, total_value_usd: 5.3e10, market_cap_dominance: 5.2, companies: [{ name: 'Company Two', symbol: 'TWO', country: 'US', total_holdings: 50000, total_current_value_usd: 2.4e9 }, { name: 'Company One', symbol: 'ONE', country: 'US', total_holdings: 600000, total_current_value_usd: 2.9e10, percentage_of_total_supply: 2.86 }, { name: '', total_holdings: 5 }] });
  if (u.includes('/derivatives/exchanges')) return R([{ name: 'Futures A', open_interest_btc: 300000, trade_volume_24h_btc: 900000, number_of_perpetual_pairs: 400 }, { name: 'Futures B', open_interest_btc: 120000, trade_volume_24h_btc: 200000 }]);
  if (u.endsWith('/derivatives')) return R([
    { market: 'Futures A', symbol: 'BTCUSDT', index_id: 'BTC', contract_type: 'perpetual', price: '48500', funding_rate: 0.01, open_interest: 2e10, volume_24h: 4e10, basis: 0.02 },
    { market: 'Futures B', symbol: 'BTC-USD', index_id: 'BTC', contract_type: 'perpetual', price: '48480', funding_rate: -0.005, open_interest: 1e10, volume_24h: 1e10 },
    { market: 'Futures C', symbol: 'ETHUSDT', index_id: 'ETH', contract_type: 'perpetual', funding_rate: 0.01, open_interest: 5e9 },
    { market: 'Futures D', symbol: 'BTCUSDT', index_id: 'BTC', contract_type: 'futures', funding_rate: 0, open_interest: 5e9 },
    { market: 'Futures E', symbol: 'BTCUSDT', index_id: 'BTC', contract_type: 'perpetual', funding_rate: 80, open_interest: 5e9 }]);
  if (u.includes('alternative.me')) return R({ data: [{ value: '25', value_classification: 'Extreme Fear', timestamp: '1798934400' }, { value: '31', value_classification: 'Fear', timestamp: '1798848000' }, { value: '140', value_classification: 'Bad', timestamp: '1798761600' }] });
  return R({}, 404);
});
(async () => {
  let r = await M.market(); const d = r.data;
  t('market price and cap', d.priceUsd === 48490 && d.marketCapUsd === 965e9 && d.marketCapRank === 1, d);
  t('changes', d.change.h24 === 1.1 && d.change.y1 === -45.1 && d.change.d14 === null, d.change);
  t('all-time high', d.athUsd === 126080 && d.athChangePercent === -61.5 && d.athDate.startsWith('2025-10-06'));
  t('supply mined', d.minedPercent === 95.12 && d.maxSupply === 21000000, d.minedPercent);
  t('dominance', d.global.dominancePercent === 58.4 && d.global.totalMarketCapUsd === 1.65e12);
  t('credit', r.source === 'Data provided by CoinGecko' && r.stale === false && r.asOf);
  r = await M.candles('1'); t('candles checked', r.data.ohlc.length === 5 && r.data.ohlc[0][0] === 1798500000, r.data.ohlc.length);
  t('volumes', r.data.volumes.length === 2 && r.data.prices.length === 2);
  let e = null; try { await M.candles('2'); } catch (x) { e = x; } t('only set ranges', e && e.status === 400);
  r = await M.tickers(); const n = r.data.items.map(x => x.exchange);
  t('exchanges: odd, old and wrapped rows dropped', n.length === 3 && !n.includes('Odd') && !n.includes('Old') && !n.includes('Wrapped'), n);
  t('exchange names cleaned', !n.join().includes('<'), n);
  t('depth kept', r.data.items[0].depthUp2Usd === 9e6 && r.data.items[0].spreadPercent === 0.01 && r.data.items[0].depth2Usd === 17e6);
  t('volume without depth is flagged', r.data.items[0].unusual === false && r.data.items[1].unusual === true, r.data.items.map(x => x.unusual));
  r = await M.treasury(); t('companies sorted, empty dropped', r.data.items.length === 2 && r.data.items[0].name === 'Company One' && r.data.totalBtc === 1100000, r.data);
  r = await M.derivatives(); const p = r.data.perpetuals.map(x => x.exchange);
  t('perpetuals: BTC only, perpetual only, sane funding', p.join() === 'Futures A,Futures B', p);
  t('weighted funding', Math.abs(r.data.weightedFundingPercent - (0.01 * 2 + -0.005 * 1) / 3) < 1e-6, r.data.weightedFundingPercent);
  t('open interest total', r.data.totalOpenInterestBtc === 420000);
  r = await M.sentiment(); t('fear and greed: bad value dropped, latest first', r.data.now.value === 25 && r.data.now.label === 'Extreme Fear' && r.data.history.length === 2 && r.data.yesterday.value === 31, r.data);
  t('fear and greed credit', r.source === 'Fear & Greed Index by Alternative.me');
  // Busy once: waits and tries again. Busy twice: a clear 'busy' error.
  M.pull.wait = 5; M._store.clear(); busy = 1; r = await M.treasury(); t('busy once, then answered', r.data.count === 2 && busy === 0);
  M._store.clear(); busy = 2; e = null; try { await M.treasury(); } catch (x) { e = x; } t('busy twice: says busy', e && e.status === 503 && e.code === 'PROVIDER_BUSY', e && e.code); busy = 0;
  await M.market();
  // A source that fails: the last good answer is served, marked stale, with its time.
  M._store.forEach(v => { v.at -= 3600000; }); down = true;
  r = await M.market(); t('stale copy served when the source fails', r.stale === true && r.data.priceUsd === 48490, r);
  M._store.clear(); e = null; try { await M.market(); } catch (x) { e = x; } t('no copy: a clear error', e && e.status === 502);
  console.log('market:', ok, 'passed,', bad, 'failed'); if (bad) process.exit(1);
})();
