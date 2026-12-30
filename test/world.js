// Tests for the globe data and the news list. No network: every provider answer is a fixture.
process.env.SITE_HOSTS = 'krutez.com';
const W = require('../api/_lib/world.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); } };

// A world with one square continent from 0..40 E, 0..40 N, quantized like real TopoJSON.
const topo = { type: 'Topology', transform: { scale: [0.01, 0.01], translate: [0, 0] }, objects: { land: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] } }, arcs: [[[0, 0], [4000, 0], [0, 4000], [-4000, 0], [0, -4000]]] };
const rings = W.topoRings(topo);
t('topojson decodes deltas and transform', JSON.stringify(rings[0][0][2]) === '[40,40]', rings[0][0]);
const dots = W.landDots(rings);
let inBox = true; for (let i = 0; i < dots.length; i += 2) if (dots[i] < 0 || dots[i] > 40 || dots[i + 1] < 0 || dots[i + 1] > 40) inBox = false;
t('land dots only inside land', dots.length > 200 && inBox, dots.length);

t('place by name, alias and code', W.place('USA').code === 'US' && W.place('Turkey').name === 'Türkiye' && W.place('SG').name === 'Singapore' && W.place('Atlantis') === null);
const g = W.byCountry([{ country: 'United States', value: 10, name: 'A' }, { country: 'US', value: 5, name: 'B' }, { country: 'Japan', value: 7 }, { country: 'Nowhere', value: 3 }, { country: 'Japan', value: 0 }]);
t('values add up per country', g.items[0].code === 'US' && g.items[0].value === 15 && g.items[0].count === 2 && g.items[0].top[0].name === 'A', g);
t('unknown countries are counted, not dropped silently', g.unplacedValue === 3 && g.unplacedCount === 1);

const rss = `<?xml version="1.0"?><rss><channel>
<item><title><![CDATA[Bitcoin tops $50,000 &amp; holds]]></title><link>https://www.coindesk.com/markets/2026/12/27/btc?utm_source=rss</link><pubDate>Sun, 27 Dec 2026 07:00:00 +0000</pubDate></item>
<item><title>Ether falls 3%</title><link>https://www.coindesk.com/markets/eth</link><pubDate>Sun, 27 Dec 2026 06:00:00 +0000</pubDate></item>
<item><title><![CDATA[<img src=x onerror=alert(1)>Miners sell BTC]]></title><link>https://www.coindesk.com/x</link><pubDate>Sun, 27 Dec 2026 05:00:00 +0000</pubDate></item>
<item><title>Bitcoin phishing</title><link>https://evil.example/coindesk.com</link><pubDate>Sun, 27 Dec 2026 05:00:00 +0000</pubDate></item>
<item><title>Bitcoin plain http</title><link>http://www.coindesk.com/a</link><pubDate>Sun, 27 Dec 2026 05:00:00 +0000</pubDate></item>
<item><title>Bitcoin no date</title><link>https://www.coindesk.com/b</link></item>
<item><title>Altcoin with category</title><category><![CDATA[Bitcoin]]></category><link>https://www.coindesk.com/c</link><pubDate>Sun, 27 Dec 2026 04:00:00 +0000</pubDate></item>
</channel></rss>`;
const items = W.parseFeed(rss, ['CoinDesk', '', 'coindesk.com', true]);
t('feed keeps Bitcoin headlines only', items.length === 3 && !items.some(i => /Ether/.test(i.title)), items);
t('entities decoded and CDATA read', items[0].title === 'Bitcoin tops $50,000 & holds');
t('tracking removed from links', items[0].url === 'https://www.coindesk.com/markets/2026/12/27/btc');
t('html tags stripped from titles', items[1].title === 'Miners sell BTC', items[1]);
t('other hosts and plain http refused', !items.some(i => /evil|http:/.test(i.url)));
t('category can mark a Bitcoin story', items.some(i => i.title === 'Altcoin with category'));

const fx = {
  'https://api.coingecko.com/api/v3/companies/public_treasury/bitcoin': { total_holdings: 900000, companies: [{ name: 'Strategy', country: 'US', total_holdings: 671268 }, { name: 'Metaplanet', country: 'Japan', total_holdings: 35102 }, { name: 'MARA', country: 'United States', total_holdings: 53250 }, { name: 'Mystery', country: null, total_holdings: 10 }] },
  'https://api.coingecko.com/api/v3/derivatives/exchanges?order=open_interest_btc_desc&per_page=60': [{ name: 'Binance (Futures)', country: 'Cayman Islands', open_interest_btc: 280000 }, { name: 'CME', country: 'United States', open_interest_btc: '150000.5' }, { name: 'Bybit', country: 'British Virgin Islands', open_interest_btc: 90000 }],
  'https://api.coingecko.com/api/v3/exchanges?per_page=100': [{ name: 'Coinbase', country: 'United States', trade_volume_24h_btc: 20000 }, { name: 'Upbit', country: 'South Korea', trade_volume_24h_btc: 15000 }],
  'https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json': { ...topo, objects: { land: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] } }, arcs: [[[0, 0], [18000, 0], [0, 8000], [-18000, 0], [0, -8000]]] }
};
for (const [, url] of [['', 'https://www.coindesk.com/arc/outboundfeeds/rss/']]) fx[url] = rss;
let down = new Set();
W.setFetch(async url => {
  if (down.has(url) || !(url in fx)) return { ok: false, status: 500, json: async () => ({}), text: async () => '' };
  return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(fx[url])), text: async () => fx[url] };
});
require('../api/_lib/extra.js').setNodes(async () => ({ timestamp: 1798600000, nodes: { '1.2.3.4:8333': [0, '', 0, 0, 0], '5.6.7.8:8333': [0, '', 0, 0, 0], 'x.onion:8333': [0, '', 0, 0, 0] } }), async () => 'Top 10 countries <td>1</td><td>n/a</td><td>1 (33.33%)</td><td>2</td><td>United States</td><td>1 (33.33%)</td><td>3</td><td>Germany</td><td>1 (33.33%)</td> All (2)');
const api = require('../api/btc.js');
const call = query => new Promise(done => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(j) { done({ s: this.code, j, h: this.headers }); } };
  api({ method: 'GET', query, headers: { host: 'krutez.com', 'x-real-ip': '3.3.3.3' } }, res);
});

(async () => {
  let r = await call({ op: 'world' });
  t('world ok', r.s === 200 && r.j.ok && r.j.data.layers.length === 5, r.j);
  const L = Object.fromEntries(r.j.data.layers.map(l => [l.id, l]));
  t('companies per country', L.companies.items[0].code === 'US' && L.companies.items[0].value === 724518 && L.companies.items[0].top[0].name === 'Strategy', L.companies.items[0]);
  t('companies without a country are counted', L.companies.unplacedValue === 10);
  t('futures open interest by registered country', L.futures.items[0].country === 'Cayman Islands' && L.futures.items[1].value === 150000.5 && /registered/.test(L.futures.note));
  t('spot volume says trading, not net buying', L.spot.items[0].code === 'US' && /not net buying/.test(L.spot.note));
  t('nodes by country, Tor kept off the map', L.nodes.available && L.nodes.items.length === 2 && L.nodes.total === 3 && L.nodes.unplacedValue === 1 && /Tor/.test(L.nodes.note), L.nodes);
  t('adoption uses published ranks only', L.adoption.items[0].country === 'Brazil' && L.adoption.items[0].rank === 1 && L.adoption.items[2].country === 'Nigeria' && L.adoption.items.length === 14);
  t('world cached at the edge for 15 minutes', /s-maxage=900/.test(r.h['Cache-Control']));
  const shown = JSON.stringify(r.j);
  t('no provider names except the required CoinGecko credit', !/chainalysis|natural earth|world-atlas|btcnodes/i.test(shown) && /Data provided by CoinGecko/.test(shown), shown.match(/chainalysis|natural earth|world-atlas/i));
  r = await call({ op: 'land' });
  t('land dots', r.s === 200 && r.j.data.dots.length > 4000 && r.j.data.step === 1.6, r.j.data && r.j.data.dots && r.j.data.dots.length);
  r = await call({ op: 'news' });
  t('news ok', r.s === 200 && r.j.data.items.length === 3 && r.j.data.items[0].source === 'CoinDesk', r.j);
  t('news newest first', Date.parse(r.j.data.items[0].time) >= Date.parse(r.j.data.items[1].time));
  t('news reports which feeds worked', r.j.data.sources.find(s => s.name === 'CoinDesk').ok && !r.j.data.sources.find(s => s.name === 'Decrypt').ok);
  // One layer failing leaves the rest working.
  W.setFetch(async url => { if (url.includes('derivatives')) return { ok: false, status: 500, json: async () => ({}) }; return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(fx[url])), text: async () => fx[url] }; });
  r = await call({ op: 'world' });
  const L2 = Object.fromEntries(r.j.data.layers.map(l => [l.id, l]));
  t('a failed layer is marked, others still work', r.s === 200 && !L2.futures.available && L2.companies.available, r.j);
  W.setFetch(async () => { throw new Error('offline'); });
  r = await call({ op: 'news' });
  t('news down gives a clear error', r.s === 504 || r.s === 502, r);
  console.log(`world: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
