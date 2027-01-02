'use strict';
// Server data for the everyday tools, market tools and Security Centre:
//  - fx: daily reference exchange rates (no key needed), cached for an hour.
//  - coins / coinSearch / coinChart: crypto market data (CoinGecko, attribution required by its free plan).
//  - site: a website safety check. Krutez connects to the site itself over HTTPS (private networks blocked),
//    reads the certificate and security headers, and looks up the domain's registration date in public RDAP
//    (the registry for each domain ending comes from the IANA RDAP directory).
//    If SAFE_BROWSING_KEY is set, the address is also checked against Google Safe Browsing.
// Provider names are not shown to visitors, except the CoinGecko credit its free plan requires.
const https = require('https');
const tls = require('tls');
const M = require('./market.js');
const X = require('./extra.js');

class Problem extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
let fetcher = (...a) => fetch(...a);
const setFetch = f => { fetcher = f; };

const store = new Map();
const cached = async (key, ms, make) => {
  const hit = store.get(key), now = Date.now();
  if (hit && now - hit.at < ms) return { value: hit.value, at: hit.at, cached: true, stale: false };
  try {
    const value = await make(); store.set(key, { value, at: Date.now() });
    if (store.size > 400) store.delete(store.keys().next().value);
    return { value, at: Date.now(), cached: false, stale: false };
  } catch (e) {
    if (hit && now - hit.at < 86400000) return { value: hit.value, at: hit.at, cached: true, stale: true }; // a day-old answer beats none
    throw e;
  }
};
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v, max = 80) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '');
const out = (r, source) => ({ data: r.value, source, cached: r.cached, asOf: new Date(r.at).toISOString(), stale: r.stale });

// ---------- exchange rates ----------
// Major currencies only. Rates are published once each working day, so "date" is the day they apply to.
const FX_CODES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'SGD', 'HKD', 'NZD', 'SEK', 'NOK', 'DKK', 'KRW', 'MXN', 'BRL', 'ZAR', 'PLN', 'TRY', 'AED'];
const FX_URL = 'https://api.frankfurter.app/latest?base=USD';
const fx = async () => {
  const r = await cached('fx', 3600000, async () => {
    let res;
    try { res = await fetcher(FX_URL, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } }); }
    catch { throw new Problem(504, 'PROVIDER_TIMEOUT', 'Exchange rates did not arrive in time.'); }
    if (!res.ok) throw new Problem(502, 'PROVIDER_ERROR', 'Exchange rates are not available right now.');
    const j = await res.json();
    if (!j || j.base !== 'USD' || typeof j.rates !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(j.date || '')) throw new Problem(502, 'BAD_DATA', 'Exchange rates came back in an unexpected form.');
    const rates = { USD: 1 };
    for (const c of FX_CODES) if (c !== 'USD') { const v = num(j.rates[c]); if (v && v > 0) rates[c] = v; }
    if (Object.keys(rates).length < 6) throw new Problem(502, 'BAD_DATA', 'Too few exchange rates came back.');
    return { base: 'USD', date: j.date, rates };
  });
  return out(r, 'Daily reference exchange rates');
};

// ---------- crypto markets ----------
const CG = 'https://api.coingecko.com/api/v3';
const ID = /^[a-z0-9-]{1,80}$/;
const coinRow = c => ({
  id: typeof c.id === 'string' && ID.test(c.id) ? c.id : '', symbol: text(c.symbol, 15).toUpperCase(), name: text(c.name, 60), image: /^https:\/\/(coin-images|assets)\.coingecko\.com\//.test(c.image || '') ? c.image : null,
  price: num(c.current_price), change24h: num(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h), change7d: num(c.price_change_percentage_7d_in_currency),
  marketCap: num(c.market_cap), rank: num(c.market_cap_rank), volume24h: num(c.total_volume), high24h: num(c.high_24h), low24h: num(c.low_24h),
  ath: num(c.ath), athDate: text(c.ath_date, 30) || null, supply: num(c.circulating_supply), maxSupply: num(c.max_supply),
  spark: c.sparkline_in_7d && Array.isArray(c.sparkline_in_7d.price) ? c.sparkline_in_7d.price.filter(x => num(x) !== null).filter((_, i, a) => i % 4 === 0 || i === a.length - 1).map(x => +x.toPrecision(6)) : []
});
// Top 100 by market value. One request serves every visitor for a minute.
const coins = async () => {
  const r = await cached('coins', 60000, async () => {
    const j = await M.pull(CG + '/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h,7d');
    if (!Array.isArray(j) || j.length < 10) throw new Problem(502, 'BAD_DATA', 'Market data came back in an unexpected form.');
    return { items: j.map(coinRow).filter(c => ID.test(c.id) && c.price !== null) };
  });
  return out(r, M.CREDIT);
};
// Specific coins (for a watchlist or portfolio that holds coins outside the top 100). Up to 50 IDs.
const coinPrices = async ids => {
  const list = [...new Set(String(ids || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean))];
  if (!list.length || list.length > 50 || !list.every(i => ID.test(i))) throw new Problem(400, 'INVALID_IDS', 'Give between 1 and 50 coin IDs.');
  list.sort();
  const r = await cached('prices:' + list.join(','), 60000, async () => {
    const j = await M.pull(CG + '/coins/markets?vs_currency=usd&ids=' + encodeURIComponent(list.join(',')) + '&sparkline=false&price_change_percentage=24h,7d');
    if (!Array.isArray(j)) throw new Problem(502, 'BAD_DATA', 'Market data came back in an unexpected form.');
    return { items: j.map(coinRow).filter(c => ID.test(c.id)) };
  });
  return out(r, M.CREDIT);
};
const coinSearch = async q => {
  const s = text(q, 40).toLowerCase();
  if (s.length < 2) throw new Problem(400, 'SHORT_QUERY', 'Type at least 2 letters.');
  const r = await cached('search:' + s, 3600000, async () => {
    const j = await M.pull(CG + '/search?query=' + encodeURIComponent(s));
    if (!j || !Array.isArray(j.coins)) throw new Problem(502, 'BAD_DATA', 'Search came back in an unexpected form.');
    return { items: j.coins.slice(0, 15).filter(c => typeof c.id === 'string' && ID.test(c.id)).map(c => ({ id: c.id, symbol: text(c.symbol, 15).toUpperCase(), name: text(c.name, 60), rank: num(c.market_cap_rank) })).filter(c => ID.test(c.id)) };
  });
  return out(r, M.CREDIT);
};
const DAYS = ['1', '7', '30', '90', '365'];
const coinChart = async (id, days) => {
  if (!ID.test(id || '')) throw new Problem(400, 'INVALID_ID', 'That coin ID is not valid.');
  const d = DAYS.includes(String(days)) ? String(days) : '30';
  const r = await cached('chart:' + id + ':' + d, d === '1' ? 300000 : 1800000, async () => {
    const j = await M.pull(CG + '/coins/' + id + '/market_chart?vs_currency=usd&days=' + d);
    if (!j || !Array.isArray(j.prices) || j.prices.length < 2) throw new Problem(404, 'NO_CHART', 'No price history for that coin.');
    const pts = j.prices.filter(p => Array.isArray(p) && num(p[0]) && num(p[1]) !== null), step = Math.max(1, Math.floor(pts.length / 240));
    return { id, days: Number(d), points: pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(p => [Math.round(p[0] / 1000), +p[1].toPrecision(8)]) };
  });
  return out(r, M.CREDIT);
};

// ---------- website safety check ----------
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'cutt.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'lnkd.in', 'buff.ly'];
let probe = host => new Promise(ok => {
  const res = { https: false, status: null, redirect: null, hsts: false, cert: null, error: null };
  const req = https.request({ host, port: 443, method: 'HEAD', path: '/', servername: host, lookup: X.safeLookup, timeout: 6000, rejectUnauthorized: false, headers: { 'user-agent': 'Krutez site check (+https://krutez.com)' } }, r => {
    const sock = r.socket, c = sock.getPeerCertificate ? sock.getPeerCertificate() : null;
    res.https = true; res.status = r.statusCode;
    const loc = r.headers.location; if (loc) { try { res.redirect = new URL(loc, 'https://' + host + '/').href.slice(0, 300); } catch {} }
    res.hsts = Boolean(r.headers['strict-transport-security']);
    if (c && c.valid_to) {
      const names = String(c.subjectaltname || '').split(',').map(s => s.trim().replace(/^DNS:/, '').toLowerCase()).filter(Boolean);
      let matches = false; try { matches = tls.checkServerIdentity(host, c) === undefined; } catch { matches = false; }
      res.cert = { valid: sock.authorized === true, reason: sock.authorized ? null : String(sock.authorizationError || '').slice(0, 80), matchesName: matches,
        issuer: text((c.issuer && (c.issuer.O || c.issuer.CN)) || '', 80), from: new Date(c.valid_from).toISOString(), to: new Date(c.valid_to).toISOString(), names: names.slice(0, 8) };
    }
    r.resume(); ok(res);
  });
  req.on('timeout', () => { req.destroy(); res.error = 'The site did not answer on HTTPS within 6 seconds.'; ok(res); });
  req.on('error', e => { res.error = e.code === 'EBLOCKED' ? 'This address points to a private network, so Krutez will not contact it.' : e.code === 'ENOTFOUND' ? 'This domain does not exist in DNS.' : e.code === 'ECONNREFUSED' ? 'The site refuses HTTPS connections.' : 'The site could not be reached over HTTPS.'; res.notFound = e.code === 'ENOTFOUND'; ok(res); });
  req.end();
});
// Public registration data (RDAP). The IANA directory says which registry answers for each domain ending;
// Krutez asks that registry directly. The directory is kept for a day.
let rdapDir = null;
const rdapBase = async tld => {
  if (!rdapDir || Date.now() - rdapDir.at > 864e5) {
    const r = await fetcher('https://data.iana.org/rdap/dns.json', { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('rdap directory');
    const j = await r.json(), map = new Map();
    for (const [tlds, urls] of (Array.isArray(j.services) ? j.services : [])) { const u = (urls || []).find(x => /^https:\/\//.test(x)); if (u) for (const t of tlds || []) map.set(String(t).toLowerCase(), u.endsWith('/') ? u : u + '/'); }
    rdapDir = { map, at: Date.now() };
  }
  return rdapDir.map.get(tld) || null;
};
let rdap = async domain => {
  try {
    const base = await rdapBase(domain.split('.').pop()); if (!base) return null;
    const r = await fetcher(base + 'domain/' + encodeURIComponent(domain), { signal: AbortSignal.timeout(7000), headers: { accept: 'application/rdap+json, application/json' }, redirect: 'follow' });
    if (!r.ok) return null;
    const j = await r.json(), ev = Array.isArray(j.events) ? j.events : [];
    const at = k => { const e = ev.find(x => x && x.eventAction === k); const t = e && Date.parse(e.eventDate); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
    const ent = (Array.isArray(j.entities) ? j.entities : []).find(e => Array.isArray(e.roles) && e.roles.includes('registrar'));
    let registrar = ''; try { registrar = text(ent.vcardArray[1].find(v => v[0] === 'fn')[3], 80); } catch {}
    return { registered: at('registration'), expires: at('expiration'), updated: at('last changed'), registrar: registrar || null };
  } catch { return null; }
};
let safeBrowsing = async url => {
  const key = process.env.SAFE_BROWSING_KEY; if (!key) return null;
  try {
    const r = await fetcher('https://safebrowsing.googleapis.com/v4/threatMatches:find?key=' + encodeURIComponent(key), {
      method: 'POST', signal: AbortSignal.timeout(6000), headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client: { clientId: 'krutez', clientVersion: '1.0' }, threatInfo: { threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'], platformTypes: ['ANY_PLATFORM'], threatEntryTypes: ['URL'], threatEntries: [{ url }] } })
    });
    if (!r.ok) return null;
    const j = await r.json();
    return { checked: true, matches: Array.isArray(j.matches) ? [...new Set(j.matches.map(m => text(m.threatType, 40)))] : [] };
  } catch { return null; }
};
const registrable = host => { const p = host.split('.'); const two = /^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(p.slice(-2).join('.')); return p.slice(two ? -3 : -2).join('.'); };
// Signs in the address itself that scams often use. These are hints, not proof.
const urlSigns = (u, host) => {
  const s = [];
  if (u.protocol === 'http:') s.push(['warn', 'The link uses http, not https, so what you type could be read on the way.']);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) s.push(['warn', 'The link is a bare IP address instead of a name. Real services almost never do this.']);
  if (host.split('.').some(l => l.startsWith('xn--'))) s.push(['warn', 'The name uses look-alike letters from other alphabets (punycode). It may imitate a well-known site.']);
  if (u.username || u.password) s.push(['warn', 'The link hides a different address before an @ sign, a trick to make it look like another site.']);
  if (host.split('.').length > 4) s.push(['note', 'The name has many parts. Scams often put a real brand at the front, like brand.com.login.example.xyz.']);
  if ((host.match(/-/g) || []).length >= 3) s.push(['note', 'The name has many dashes, common in copied sites such as wallet-support-verify-login.com.']);
  if (SHORTENERS.includes(host)) s.push(['note', 'This is a link shortener. It hides the real destination.']);
  if (/(wallet|seed|recover|airdrop|claim|giveaway|verify|unlock|support|validate|sync|restore|double)/i.test(host) && /(btc|bitcoin|crypto|coin|wallet|meta|trust|ledger|trezor|binance|coinbase|exodus|phantom)/i.test(host)) s.push(['warn', 'The name mixes a crypto brand or wallet word with words like claim, verify or recover, a very common scam pattern.']);
  if (/\.(zip|mov|top|xyz|click|country|gq|tk|ml|cf|ga|work|rest|cam)$/i.test(host)) s.push(['note', 'This domain ending is cheap and often used by short-lived scam sites. Many honest sites use it too.']);
  return s;
};
const site = async raw => {
  let s = text(raw, 400); if (!s) throw new Problem(400, 'NO_URL', 'Type a website address.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s); } catch { throw new Problem(400, 'BAD_URL', 'That is not a website address.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Problem(400, 'BAD_URL', 'Only http and https addresses can be checked.');
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const ipHost = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':');
  if (!ipHost && !X.HOST.test(host)) throw new Problem(400, 'BAD_HOST', 'That website name is not valid.');
  if (ipHost && X.isPrivate(host.replace(/^\[|\]$/g, ''))) throw new Problem(400, 'BLOCKED_HOST', 'That is a private network address, so Krutez will not contact it.');
  const signs = urlSigns(u, host);
  const r = await cached('site:' + host, 600000, async () => {
    const dom = ipHost ? null : registrable(host);
    const [p, reg, sb] = await Promise.all([ipHost ? { https: false, error: 'Bare IP addresses are not contacted.' } : probe(host), dom ? rdap(dom) : null, safeBrowsing('https://' + host + '/')]);
    return { host, domain: dom, probe: p, registration: reg, safeBrowsing: sb };
  });
  const v = r.value, age = v.registration && v.registration.registered ? (Date.now() - Date.parse(v.registration.registered)) / 864e5 : null;
  if (age !== null && age < 30) signs.push(['warn', 'The domain was registered ' + Math.max(0, Math.floor(age)) + ' days ago. Most scam sites are only days or weeks old.']);
  else if (age !== null && age < 180) signs.push(['note', 'The domain is less than six months old.']);
  if (v.probe.cert && !v.probe.cert.valid) signs.push(['warn', 'The security certificate is not trusted' + (v.probe.cert.reason ? ' (' + v.probe.cert.reason + ')' : '') + '. Browsers show a warning for this site.']);
  if (v.probe.redirect) { try { const to = new URL(v.probe.redirect).hostname; if (registrable(to) !== registrable(host)) signs.push(['note', 'The site sends visitors on to a different domain: ' + to + '.']); } catch {} }
  if (v.safeBrowsing && v.safeBrowsing.matches.length) signs.push(['bad', 'Listed as dangerous by a browser threat list: ' + v.safeBrowsing.matches.join(', ').toLowerCase().replace(/_/g, ' ') + '.']);
  return { data: { input: u.href.slice(0, 300), ...v, signs, threatListConfigured: Boolean(process.env.SAFE_BROWSING_KEY) }, source: 'The website itself and public domain registration records', cached: r.cached, asOf: new Date(r.at).toISOString() };
};
const setProbe = (p, r, s) => { if (p) probe = p; if (r) rdap = r; if (s) safeBrowsing = s; };

module.exports = { fx, coins, coinPrices, coinSearch, coinChart, site, urlSigns, registrable, setFetch, setProbe, Problem, FX_CODES, _store: store };
