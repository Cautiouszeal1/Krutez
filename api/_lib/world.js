// World data for the Krutez globe and the Bitcoin news list. Read-only, public sources, cached.
//
// What each layer really measures (the page shows the same words):
// - companies: Bitcoin held by public companies, placed at the company's home country (CoinGecko public treasury list).
// - futures:   open interest in BTC on derivatives exchanges, placed at the country where the exchange is registered.
//              That is not where its customers live.
// - spot:      24-hour spot trading volume in BTC, placed at the exchange's registered country. Same caveat.
// - adoption:  Chainalysis Global Crypto Adoption Index 2026 (published 23 September 2026), a yearly ranking of
//              everyday crypto use. Only ranks Chainalysis published are listed; nothing is estimated.
const { Problem } = require('./btc.js');

// Approximate centre of each country (or the main island for small states), for placing dots on the globe.
const C = [
  ['US', 'United States', 39.8, -98.6, ['usa', 'united states of america', 'u.s.', 'us']], ['CA', 'Canada', 56.1, -106.3], ['MX', 'Mexico', 23.6, -102.6],
  ['BR', 'Brazil', -10.8, -52.9], ['AR', 'Argentina', -34.6, -64.0], ['CL', 'Chile', -33.4, -70.7], ['CO', 'Colombia', 4.6, -74.1], ['PE', 'Peru', -9.2, -75.0],
  ['VE', 'Venezuela', 7.1, -66.2], ['SV', 'El Salvador', 13.8, -88.9], ['PA', 'Panama', 8.5, -80.1], ['BS', 'Bahamas', 25.0, -77.4], ['KY', 'Cayman Islands', 19.3, -81.3],
  ['VG', 'British Virgin Islands', 18.4, -64.6, ['bvi', 'virgin islands, british']], ['VC', 'Saint Vincent and the Grenadines', 13.2, -61.2], ['BM', 'Bermuda', 32.3, -64.8],
  ['BZ', 'Belize', 17.2, -88.5], ['CR', 'Costa Rica', 9.9, -84.1], ['UY', 'Uruguay', -32.5, -55.8], ['PY', 'Paraguay', -23.4, -58.4], ['CW', 'Curaçao', 12.2, -69.0, ['curacao']],
  ['GB', 'United Kingdom', 54.0, -2.5, ['uk', 'great britain', 'england']], ['IE', 'Ireland', 53.4, -8.2], ['FR', 'France', 46.6, 2.4], ['DE', 'Germany', 51.2, 10.4],
  ['NL', 'Netherlands', 52.2, 5.3, ['the netherlands']], ['BE', 'Belgium', 50.6, 4.6], ['LU', 'Luxembourg', 49.8, 6.1], ['CH', 'Switzerland', 46.8, 8.2], ['AT', 'Austria', 47.6, 14.1],
  ['IT', 'Italy', 42.8, 12.6], ['ES', 'Spain', 40.4, -3.7], ['PT', 'Portugal', 39.6, -8.0], ['MT', 'Malta', 35.9, 14.4], ['GI', 'Gibraltar', 36.1, -5.35], ['CY', 'Cyprus', 35.1, 33.4],
  ['GR', 'Greece', 39.1, 22.0], ['SE', 'Sweden', 62.2, 17.6], ['NO', 'Norway', 61.4, 8.8], ['FI', 'Finland', 64.0, 26.0], ['DK', 'Denmark', 56.0, 9.5], ['IS', 'Iceland', 64.9, -18.6],
  ['PL', 'Poland', 52.1, 19.4], ['CZ', 'Czech Republic', 49.8, 15.5, ['czechia']], ['SK', 'Slovakia', 48.7, 19.7], ['HU', 'Hungary', 47.2, 19.5], ['RO', 'Romania', 45.9, 24.9],
  ['BG', 'Bulgaria', 42.7, 25.5], ['SI', 'Slovenia', 46.1, 14.8], ['HR', 'Croatia', 45.1, 15.2], ['RS', 'Serbia', 44.0, 20.9], ['ME', 'Montenegro', 42.7, 19.4],
  ['EE', 'Estonia', 58.6, 25.0], ['LV', 'Latvia', 56.9, 24.6], ['LT', 'Lithuania', 55.2, 23.9], ['UA', 'Ukraine', 49.0, 31.4], ['BY', 'Belarus', 53.7, 27.9],
  ['MD', 'Moldova', 47.4, 28.4], ['RU', 'Russia', 61.5, 99.0, ['russian federation']], ['GE', 'Georgia', 42.3, 43.4], ['AM', 'Armenia', 40.1, 45.0], ['TR', 'Türkiye', 39.0, 35.2, ['turkey']],
  ['IL', 'Israel', 31.0, 34.9], ['AE', 'United Arab Emirates', 23.4, 53.8, ['uae', 'dubai']], ['SA', 'Saudi Arabia', 23.9, 45.1], ['QA', 'Qatar', 25.3, 51.2], ['BH', 'Bahrain', 26.0, 50.6],
  ['KZ', 'Kazakhstan', 48.0, 66.9], ['IR', 'Iran', 32.4, 53.7], ['PK', 'Pakistan', 30.4, 69.3], ['IN', 'India', 21.0, 78.0], ['BD', 'Bangladesh', 23.7, 90.4],
  ['CN', 'China', 35.9, 104.2], ['HK', 'Hong Kong', 22.3, 114.2, ['hong kong sar']], ['TW', 'Taiwan', 23.7, 121.0], ['JP', 'Japan', 36.2, 138.3], ['KR', 'South Korea', 36.5, 127.9, ['korea', 'republic of korea', 'korea, republic of']],
  ['TH', 'Thailand', 15.9, 101.0], ['VN', 'Vietnam', 14.1, 108.3, ['viet nam']], ['MY', 'Malaysia', 4.2, 102.0], ['SG', 'Singapore', 1.35, 103.8], ['ID', 'Indonesia', -2.5, 118.0],
  ['PH', 'Philippines', 12.9, 121.8], ['AU', 'Australia', -25.3, 133.8], ['NZ', 'New Zealand', -41.0, 174.0], ['MN', 'Mongolia', 46.9, 103.8],
  ['NG', 'Nigeria', 9.1, 8.7], ['ZA', 'South Africa', -30.6, 22.9], ['KE', 'Kenya', 0.0, 37.9], ['GH', 'Ghana', 7.9, -1.0], ['EG', 'Egypt', 26.8, 30.8], ['MA', 'Morocco', 31.8, -7.1],
  ['ET', 'Ethiopia', 9.1, 40.5], ['TZ', 'Tanzania', -6.4, 34.9], ['UG', 'Uganda', 1.4, 32.3], ['SC', 'Seychelles', -4.7, 55.5], ['MU', 'Mauritius', -20.3, 57.6],
  ['CF', 'Central African Republic', 6.6, 20.9], ['RW', 'Rwanda', -1.9, 29.9], ['ZW', 'Zimbabwe', -19.0, 29.2], ['CM', 'Cameroon', 7.4, 12.4], ['SN', 'Senegal', 14.5, -14.5]
];
const byKey = new Map();
for (const [code, name, lat, lon, alt = []] of C) { const c = { code, name, lat, lon }; for (const k of [code, name, ...alt]) byKey.set(k.toLowerCase(), c); }
const place = s => typeof s === 'string' ? byKey.get(s.trim().toLowerCase()) || null : null;

// ---------- fetching ----------
const cache = new Map();
const cached = async (key, ms, make) => {
  const hit = cache.get(key), now = Date.now();
  if (hit && hit.until > now) return { value: hit.value, cached: true };
  try { const v = await make(); cache.set(key, { value: v, until: now + ms, stale: now + ms * 6 }); return { value: v, cached: false }; }
  catch (e) { if (hit && hit.stale > now) return { value: hit.value, cached: true, stale: true }; throw e; }
};
let fetcher = (url, opts) => fetch(url, opts);
const setFetch = f => { fetcher = f; cache.clear(); };
const pull = async (url, as = 'json', ms = 9000) => {
  let r;
  try { r = await fetcher(url, { signal: AbortSignal.timeout(ms), headers: { accept: as === 'json' ? 'application/json' : 'application/rss+xml, application/xml, text/xml', 'user-agent': 'Krutez/1.0 (+https://krutez.com)' } }); }
  catch { throw new Problem(504, 'PROVIDER_TIMEOUT', 'A data provider did not answer in time.'); }
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'A data provider returned an error.');
  return as === 'json' ? r.json() : r.text();
};
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const text = (v, max = 80) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '';

// Adds values up per country and keeps the largest contributors as detail.
const byCountry = rows => {
  const m = new Map(), unplaced = [];
  for (const r of rows) {
    if (!(r.value > 0)) continue;
    const p = place(r.country);
    if (!p) { unplaced.push(r); continue; }
    const e = m.get(p.code) || { country: p.name, code: p.code, lat: p.lat, lon: p.lon, value: 0, count: 0, top: [] };
    e.value += r.value; e.count++; if (r.name) e.top.push({ name: r.name, value: r.value });
    m.set(p.code, e);
  }
  const items = [...m.values()].map(e => ({ ...e, top: e.top.sort((a, b) => b.value - a.value).slice(0, 3) })).sort((a, b) => b.value - a.value);
  return { items, unplacedValue: unplaced.reduce((s, r) => s + r.value, 0), unplacedCount: unplaced.length };
};

const CG = 'https://api.coingecko.com/api/v3';
const layerCompanies = async () => {
  const j = await pull(CG + '/companies/public_treasury/bitcoin');
  const list = Array.isArray(j && j.companies) ? j.companies : null;
  if (!list) throw new Problem(502, 'PROVIDER_ERROR', 'The company list could not be read.');
  const rows = list.map(c => ({ name: text(c.name, 60), country: text(c.country, 60), value: num(c.total_holdings) || 0 }));
  const g = byCountry(rows);
  return { id: 'companies', title: 'Companies holding Bitcoin', unit: 'BTC', source: 'Data provided by CoinGecko', note: 'Bitcoin held by publicly listed companies, placed at each company’s home country. Funds (ETFs) and governments are not in this list.', total: rows.reduce((s, r) => s + r.value, 0), entities: rows.filter(r => r.value > 0).length, ...g };
};
const layerExchanges = async kind => {
  const fut = kind === 'futures';
  const j = await pull(CG + (fut ? '/derivatives/exchanges?order=open_interest_btc_desc&per_page=60' : '/exchanges?per_page=100'));
  if (!Array.isArray(j)) throw new Problem(502, 'PROVIDER_ERROR', 'The exchange list could not be read.');
  const rows = j.map(x => ({ name: text(x.name, 60), country: text(x.country, 60), value: num(fut ? x.open_interest_btc : x.trade_volume_24h_btc) || 0 }));
  const g = byCountry(rows);
  return fut
    ? { id: 'futures', title: 'Bitcoin futures open interest', unit: 'BTC', source: 'Data provided by CoinGecko', note: 'Open futures and perpetual positions on each exchange, in BTC, placed at the country where the exchange is registered, as the data provider lists it. That is not where its traders live. Covers all contracts on the exchange, measured in BTC.', total: rows.reduce((s, r) => s + r.value, 0), entities: rows.filter(r => r.value > 0).length, ...g }
    : { id: 'spot', title: 'Spot trading volume, 24 hours', unit: 'BTC', source: 'Data provided by CoinGecko', note: 'Spot buying and selling on each exchange in the last 24 hours, in BTC, placed at the country where the exchange is registered, as the data provider lists it. Every trade has a buyer and a seller, so this is trading, not net buying.', total: rows.reduce((s, r) => s + r.value, 0), entities: rows.filter(r => r.value > 0).length, ...g };
};
// Published ranks only. Source: Chainalysis 2026 Geography of Cryptocurrency Report, 23 September 2026.
const ADOPTION = [['Brazil', 1], ['United States', 2], ['Nigeria', 3], ['Japan', 4], ['South Korea', 5], ['India', 6], ['Ukraine', 7], ['Thailand', 8], ['South Africa', 9], ['Canada', 10], ['Mexico', 11], ['China', 12], ['Germany', 13], ['Türkiye', 20]];
const layerAdoption = () => {
  const items = ADOPTION.map(([n, rank]) => { const p = place(n); return { country: p.name, code: p.code, lat: p.lat, lon: p.lon, rank, value: 21 - rank, count: 1, top: [] }; });
  return { id: 'adoption', title: 'Everyday crypto use (yearly ranking)', unit: 'rank', source: 'Independent industry research, 2026 index', note: 'Where ordinary people use crypto most, July 2025 to June 2026, weighted by purchasing power. Published once a year on 23 September 2026. Ranks 14 to 19 are not listed here because they were not published in the sources checked.', asOf: '2026-09-23T00:00:00.000Z', total: null, entities: 117, items, unplacedValue: 0, unplacedCount: 0 };
};

// Reachable Bitcoin nodes, counted by country. Nodes on Tor have no location and are listed apart.
const layerNodes = async () => {
  const X = require('./extra.js');
  const d = await X.nodes();
  const torPct = Math.round(d.tor / d.total * 100);
  if (d.byCountry.length) {
    const g = byCountry(d.byCountry.map(([country, n]) => ({ country, value: n })));
    const placed = g.items.reduce((a, b) => a + b.value, 0);
    return { id: 'nodes', title: 'Bitcoin nodes', unit: 'nodes', source: 'Bitcoin network data', note: 'Computers running Bitcoin that accept connections, in the countries with the most of them. ' + torPct + '% run over Tor, which hides their location. Nodes that refuse outside connections are not counted at all.', total: d.total, entities: null, items: g.items, unplacedValue: d.total - placed, unplacedCount: d.total - placed, snapshotAt: d.at };
  }
  if (!d.coords.length) throw new Problem(502, 'PROVIDER_ERROR', 'Node locations are not available right now.');
  // Each location is a town or city with at least one node, placed in the country whose border contains it.
  const rad = Math.PI / 180, dist = (a, b, c, e) => 6371 * Math.acos(Math.min(1, Math.sin(a * rad) * Math.sin(c * rad) + Math.cos(a * rad) * Math.cos(c * rad) * Math.cos((b - e) * rad)));
  const borders = require('./countries-110m.json'); // Natural Earth 1:110m countries, public domain
  const rows = []; let off = 0;
  for (const [la, lo] of d.coords) {
    // Small places missing from the simplified borders (Singapore, Hong Kong, Luxembourg…) are matched by their centre first.
    let where = null; for (const [code, , cla, clo] of C) if (dist(la, lo, cla, clo) <= 40) { where = code; break; }
    if (!where) { const hit = borders.find(([, , [x0, y0, x1, y1], rings]) => lo >= x0 && lo <= x1 && la >= y0 && la <= y1 && rings.some(r => inside(lo, la, r))); if (hit) where = hit[0]; }
    // A coastal city can fall just outside a simplified border: take the nearest border point within 150 km.
    if (!where) { let bd = 150; for (const [code, , [x0, y0, x1, y1], rings] of borders) { if (lo < x0 - 2 || lo > x1 + 2 || la < y0 - 2 || la > y1 + 2) continue; for (const r of rings) for (const [x, y] of r) { const k = dist(la, lo, y, x); if (k < bd) { bd = k; where = code; } } } }
    if (where && place(where)) rows.push({ country: where, value: 1 }); else off++;
  }
  const g = byCountry(rows);
  return { id: 'nodes', title: 'Places running Bitcoin nodes', unit: 'places', source: 'Bitcoin network data', note: 'Towns and cities with at least one Bitcoin node that accepts connections, counted by country from simplified borders, so a few places near a border or coast can land in a neighbour. ' + d.total.toLocaleString('en-US') + ' nodes in total; ' + torPct + '% run over Tor and have no location.', total: d.coords.length, entities: null, items: g.items, unplacedValue: off, unplacedCount: off, snapshotAt: d.at };
};

const world = async () => {
  const r = await cached('world', 15 * 60000, async () => {
    const tries = await Promise.allSettled([layerCompanies(), layerExchanges('futures'), layerExchanges('spot'), layerNodes()]);
    const layers = tries.map((t, i) => t.status === 'fulfilled' ? { ...t.value, available: true, fetchedAt: new Date().toISOString() } : { id: ['companies', 'futures', 'spot', 'nodes'][i], available: false, message: 'Not available right now. Try again later.' });
    layers.push({ ...layerAdoption(), available: true });
    if (!layers.slice(0, 4).some(l => l.available)) throw new Problem(502, 'PROVIDER_ERROR', 'World data is not available right now.');
    return { layers };
  });
  return { data: r.value, source: 'CoinGecko + Chainalysis', cached: r.cached };
};

// ---------- the globe's land ----------
// Natural Earth land outlines (1:110m, public domain), via the world-atlas package. Turned into dots on a grid
// that keeps an even spacing on the sphere, so the browser only draws dots and never clips shapes.
const topoRings = topo => {
  const t = topo.transform, arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return t ? [x * t.scale[0] + t.translate[0], y * t.scale[1] + t.translate[1]] : [x, y]; }); });
  const line = ids => { const out = []; for (const i of ids) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; out.push(...(out.length ? a.slice(1) : a)); } return out; };
  const polys = [];
  const add = g => { if (g.type === 'Polygon') polys.push(g.arcs.map(line)); else if (g.type === 'MultiPolygon') g.arcs.forEach(p => polys.push(p.map(line))); else if (g.type === 'GeometryCollection') g.geometries.forEach(add); };
  Object.values(topo.objects).forEach(add);
  return polys;
};
const inside = (lon, lat, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c; } return c; };
const landDots = (polys, step = 1.6) => {
  const boxes = polys.map(p => { let a = 180, b = -180, c = 90, d = -90; for (const [x, y] of p[0]) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } return [a, b, c, d]; });
  const dots = [];
  for (let lat = -84; lat <= 84; lat += step) {
    const n = Math.max(1, Math.round(360 * Math.cos(lat * Math.PI / 180) / step));
    for (let k = 0; k < n; k++) {
      const lon = -180 + (k + 0.5) * 360 / n;
      for (let i = 0; i < polys.length; i++) { const [a, b, c, d] = boxes[i]; if (lon < a || lon > b || lat < c || lat > d) continue; if (inside(lon, lat, polys[i][0]) && !polys[i].slice(1).some(h => inside(lon, lat, h))) { dots.push(Math.round(lat * 10) / 10, Math.round(lon * 10) / 10); break; } }
    }
  }
  return dots;
};
const land = async () => {
  const r = await cached('land', 7 * 86400000, async () => {
    const topo = await pull('https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json', 'json', 12000);
    if (!topo || topo.type !== 'Topology' || !Array.isArray(topo.arcs)) throw new Problem(502, 'PROVIDER_ERROR', 'The map could not be read.');
    const dots = landDots(topoRings(topo));
    if (dots.length < 2000) throw new Problem(502, 'PROVIDER_ERROR', 'The map looked incomplete.');
    return { dots, step: 1.6 };
  });
  return { data: r.value, source: 'Public-domain world map', cached: r.cached };
};

// ---------- news ----------
// Headlines and links only: Krutez shows the title, the source and the time, and the link opens the publisher.
const FEEDS = [
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/', 'coindesk.com', true],
  ['Cointelegraph', 'https://cointelegraph.com/rss/tag/bitcoin', 'cointelegraph.com', false],
  ['Bitcoin Magazine', 'https://bitcoinmagazine.com/.rss/full/', 'bitcoinmagazine.com', false],
  ['Decrypt', 'https://decrypt.co/feed', 'decrypt.co', true],
  ['The Block', 'https://www.theblock.co/rss.xml', 'theblock.co', true]
];
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unent = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? (() => { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ''; })() : ENT[e.toLowerCase()] ?? m);
const tag = (xml, name) => { const m = xml.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i')); if (!m) return ''; return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim(); };
const BTC = /\b(bitcoin|btc|satoshi|sats|lightning network|halving|spot etf|bitcoin etf|microstrategy|strategy inc|saylor|miners?|mining)\b/i;
const parseFeed = (xml, [source, , host, filter]) => {
  if (typeof xml !== 'string') return [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const out = [];
  for (const it of items.slice(0, 40)) {
    const title = text(unent(tag(it, 'title').replace(/<[^>]+>/g, '')), 200);
    let link = unent(tag(it, 'link')).trim();
    if (!link) { const m = it.match(/<link[^>]+href="([^"]+)"/i); link = m ? unent(m[1]) : ''; }
    let u; try { u = new URL(link); } catch { continue; }
    if (u.protocol !== 'https:' || !(u.hostname === host || u.hostname.endsWith('.' + host))) continue;
    const cats = (it.match(/<category[^>]*>([\s\S]*?)<\/category>/gi) || []).map(c => unent(c.replace(/<\/?category[^>]*>|<!\[CDATA\[|\]\]>/g, ''))).join(' ');
    if (!title || (filter && !BTC.test(title + ' ' + cats))) continue;
    const t = Date.parse(tag(it, 'pubDate') || tag(it, 'dc:date') || tag(it, 'published'));
    if (!Number.isFinite(t)) continue;
    u.search = ''; u.hash = '';
    out.push({ title, url: u.toString(), source, time: new Date(t).toISOString() });
  }
  return out;
};
const news = async () => {
  const r = await cached('news', 10 * 60000, async () => {
    const got = await Promise.allSettled(FEEDS.map(f => pull(f[1], 'text', 8000).then(x => parseFeed(x, f))));
    const seen = new Set(), items = [];
    for (const g of got) if (g.status === 'fulfilled') for (const it of g.value) { const k = it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70); if (seen.has(k) || seen.has(it.url)) continue; seen.add(k); seen.add(it.url); items.push(it); }
    if (!items.length) throw new Problem(502, 'PROVIDER_ERROR', 'News is not available right now.');
    const now = Date.now();
    items.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
    return { items: items.filter(i => Date.parse(i.time) <= now + 3600000).slice(0, 40), sources: FEEDS.map((f, i) => ({ name: f[0], ok: got[i].status === 'fulfilled' && got[i].value.length > 0 })) };
  });
  return { data: r.value, source: r.value.sources.filter(s => s.ok).map(s => s.name).join(', '), cached: r.cached };
};

module.exports = { world, land, news, setFetch, place, parseFeed, byCountry, topoRings, landDots, ADOPTION };
