// Server data for the everyday, market and security tools (api/_lib/daily.js) with pretend answers,
// and the maths library shared with the browser (daily-lib.js).
const D = require('../api/_lib/daily.js');
const M = require('../api/_lib/market.js');
const L = require('../daily-lib.js');
let ok = 0, bad = 0; const t = (k, c, x) => { c ? ok++ : (bad++, console.log('FAIL', k, x === undefined ? '' : JSON.stringify(x).slice(0, 300))); };
const fails = async (f, code) => { try { await f(); return false; } catch (e) { return e.code === code || e.message; } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

(async () => {
  // ---------- exchange rates ----------
  let fxReply = { base: 'USD', date: '2027-01-01', rates: { EUR: 0.92, GBP: 0.79, JPY: 150.1, CAD: 1.35, AUD: 1.5, CHF: 0.88, XYZ: 5, NGN: 1500 } };
  D.setFetch(async url => ({ ok: true, json: async () => JSON.parse(JSON.stringify(fxReply)) }));
  const fx = await D.fx();
  t('fx base and date', fx.data.base === 'USD' && fx.data.date === '2027-01-01' && fx.data.rates.USD === 1, fx.data);
  t('fx only known majors', fx.data.rates.EUR === 0.92 && !('XYZ' in fx.data.rates), fx.data.rates);
  t('fx never includes naira', !('NGN' in fx.data.rates) && !D.FX_CODES.includes('NGN'));
  t('fx source label has no provider name', !/frankfurter/i.test(fx.source), fx.source);
  D._store.clear(); fxReply = { base: 'EUR', date: 'x', rates: {} };
  t('fx bad data refused', await fails(() => D.fx(), 'BAD_DATA') === true);
  D._store.clear(); D.setFetch(async () => ({ ok: false, status: 500 }));
  t('fx provider error', await fails(() => D.fx(), 'PROVIDER_ERROR') === true);

  // ---------- coins ----------
  const row = (id, sym, price, cap) => ({ id, symbol: sym, name: id[0].toUpperCase() + id.slice(1), image: 'https://coin-images.coingecko.com/x.png', current_price: price, price_change_percentage_24h_in_currency: 1.5, price_change_percentage_7d_in_currency: -2, market_cap: cap, market_cap_rank: 1, total_volume: 10, sparkline_in_7d: { price: Array.from({ length: 168 }, (_, i) => price + i) } });
  M.setFetch(async url => {
    if (url.includes('/coins/markets') && url.includes('ids=')) return { ok: true, status: 200, json: async () => [row('tiny-coin', 'tiny', 0.00001234, 5)] };
    if (url.includes('/coins/markets')) return { ok: true, status: 200, json: async () => [row('bitcoin', 'btc', 50000, 1e12), row('ethereum', 'eth', 3000, 4e11), ...Array.from({ length: 10 }, (_, i) => row('c' + i, 'c' + i, i + 1, 1e9)), { id: 'BAD ID<', current_price: 1 }, { ...row('noprice', 'np', 1, 1), current_price: null }] };
    if (url.includes('/search?')) return { ok: true, status: 200, json: async () => ({ coins: [{ id: 'solana', symbol: 'sol', name: 'Solana', market_cap_rank: 5 }, { id: 'x<script>', symbol: 'x', name: 'x' }] }) };
    if (url.includes('/market_chart')) return { ok: true, status: 200, json: async () => ({ prices: Array.from({ length: 1000 }, (_, i) => [1.7e12 + i * 6e4, 100 + i]) }) };
    return { ok: false, status: 404 };
  });
  const c = await D.coins();
  t('coins parsed', c.data.items[0].id === 'bitcoin' && c.data.items[0].symbol === 'BTC' && c.data.items[0].price === 50000, c.data.items[0]);
  t('coins bad ids dropped', !c.data.items.some(x => /[<\s]/.test(x.id)) && !c.data.items.some(x => x.id === 'noprice'), c.data.items.map(x => x.id));
  t('coins sparkline thinned', c.data.items[0].spark.length > 30 && c.data.items[0].spark.length < 60, c.data.items[0].spark.length);
  t('coins credit', c.source === 'Data provided by CoinGecko');
  t('prices by id', (await D.coinPrices('tiny-coin')).data.items[0].price === 0.00001234);
  t('prices refuses bad ids', await fails(() => D.coinPrices('a,../b'), 'INVALID_IDS') === true);
  t('prices refuses too many', await fails(() => D.coinPrices(Array.from({ length: 51 }, (_, i) => 'c' + i).join(',')), 'INVALID_IDS') === true);
  const s = await D.coinSearch('sol');
  t('search clean', s.data.items.length === 1 && s.data.items[0].id === 'solana', s.data.items);
  t('search too short', await fails(() => D.coinSearch('s'), 'SHORT_QUERY') === true);
  const ch = await D.coinChart('bitcoin', '7');
  t('chart thinned', ch.data.points.length <= 260 && ch.data.points.length > 200 && ch.data.days === 7, ch.data.points.length);
  t('chart last point kept', ch.data.points[ch.data.points.length - 1][1] === 1099);
  t('chart bad id', await fails(() => D.coinChart('../etc', '7'), 'INVALID_ID') === true);
  t('chart bad days → 30', (await D.coinChart('ethereum', '9999')).data.days === 30);

  // ---------- website check ----------
  let probed = [];
  D.setProbe(async host => { probed.push(host); return host === 'newscam.xyz' ? { https: true, status: 200, redirect: 'https://other-domain.top/login', hsts: false, cert: { valid: false, reason: 'CERT_HAS_EXPIRED', matchesName: true, issuer: 'X', from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z', names: [] } } : { https: true, status: 200, redirect: null, hsts: true, cert: { valid: true, reason: null, matchesName: true, issuer: 'Good CA', from: '2026-01-01T00:00:00Z', to: '2027-06-01T00:00:00Z', names: ['example.com'] } }; },
    async dom => dom === 'newscam.xyz' ? { registered: new Date(Date.now() - 5 * 864e5).toISOString(), expires: null, updated: null, registrar: 'R' } : { registered: '1995-08-14T04:00:00Z', expires: null, updated: null, registrar: 'Reg' },
    async () => null);
  const g = (await D.site('https://example.com/path')).data;
  t('site good', g.host === 'example.com' && g.probe.https && g.probe.cert.valid && g.signs.length === 0, g);
  t('site not configured threat list', g.threatListConfigured === false && g.safeBrowsing === null);
  const b2 = (await D.site('newscam.xyz')).data;
  t('site young domain warned', b2.signs.some(x => x[0] === 'warn' && /registered 5 days ago/.test(x[1])), b2.signs);
  t('site bad cert warned', b2.signs.some(x => /certificate is not trusted/.test(x[1])), b2.signs);
  t('site cross-domain redirect noted', b2.signs.some(x => /different domain/.test(x[1])), b2.signs);
  t('site cheap ending noted', b2.signs.some(x => /domain ending/.test(x[1])));
  const w = D.urlSigns(new URL('http://user@wallet-verify-metamask-claim.com.login.example.xyz'), 'wallet-verify-metamask-claim.com.login.example.xyz');
  t('url signs', ['http, not https', 'before an @', 'many parts', 'crypto brand'].every(k => w.some(x => x[1].includes(k))), w);
  t('punycode sign', D.urlSigns(new URL('https://xn--80ak6aa92e.com'), 'xn--80ak6aa92e.com').some(x => /look-alike/.test(x[1])));
  for (const u of ['http://127.0.0.1', 'https://10.0.0.5/admin', 'https://169.254.169.254/latest']) t('site private blocked ' + u, await fails(() => D.site(u), 'BLOCKED_HOST') === true);
  t('site bad scheme', await fails(() => D.site('ftp://example.com'), 'BAD_URL') === true);
  t('site javascript scheme', await fails(() => D.site('javascript:alert(1)'), 'BAD_URL') === true);
  t('site empty', await fails(() => D.site(''), 'NO_URL') === true);
  t('registrable', D.registrable('a.b.example.co.uk') === 'example.co.uk' && D.registrable('www.krutez.com') === 'krutez.com');
  t('site cached', (probed.length, await D.site('example.com'), probed.filter(x => x === 'example.com').length === 1), probed);

  // ---------- calculator parser ----------
  const ev = (s, o) => L.evaluate(s, o);
  t('calc precedence', ev('2+3*4') === 14 && ev('(2+3)*4') === 20 && ev('2^3^2') === 512 && ev('-2^2') === -4);
  t('calc tidy', L.tidy(ev('0.1+0.2')) === '0.3' && L.tidy(ev('1/3')) === '0.333333333333');
  t('calc trig deg', near(ev('sin(30)', { angle: 'deg' }), 0.5) && near(ev('cos 60', { angle: 'deg' }), 0.5) && near(ev('asin(1)', { angle: 'deg' }), 90));
  t('calc trig rad', near(ev('sin(pi/2)'), 1) && near(ev('cos(pi)'), -1));
  t('calc logs', near(ev('log(1000)'), 3) && near(ev('ln(e^2)'), 2) && near(ev('log2(8)'), 3));
  t('calc roots powers', ev('sqrt(16)') === 4 && near(ev('cbrt(-27)'), -3) && near(ev('root(27,3)'), 3) && ev('√9') === 3);
  t('calc factorial percent mod', ev('5!') === 120 && ev('50%') === 0.5 && ev('200*10%') === 20 && ev('17 mod 5') === 2 && ev('-7 mod 3') === 2);
  t('calc implicit multiply', near(ev('2pi'), 2 * Math.PI) && ev('3(4+1)') === 15 && ev('(1+1)(2+2)') === 8);
  t('calc combinatorics', ev('nCr(10,3)') === 120 && ev('nPr(5,2)') === 20);
  t('calc unicode operators', ev('6×7') === 42 && ev('8÷2') === 4 && ev('5−2') === 3);
  for (const [bad2, msg] of [['1/0', 'divide by zero'], ['sqrt(-1)', 'negative'], ['(1+2', 'closing bracket'], ['1+2)', 'extra closing'], ['alert(1)', 'Unknown name'], ['2**3', 'Unexpected'], ['', 'Type a calculation'], ['constructor', 'Unknown name'], ['__proto__', 'Unexpected character'], ['1;2', 'Unexpected character'], ['root(8)', 'needs 2'], ['(-1)!', 'Factorial'], ['x'.repeat(501), 'too long']]) {
    let m = ''; try { ev(bad2); } catch (e) { m = e.message; } t('calc refuses ' + bad2.slice(0, 12), m.includes(msg), m);
  }
  t('calc big numbers', L.tidy(ev('2^64')) === '1.8446744074e+19', L.tidy(ev('2^64')));
  t('calc infinity', L.tidy(ev('171!')) === '∞');
  // ---------- percentages ----------
  const P = L.percent;
  t('pct of', P.of(15, 200) === 30);
  t('pct what', P.whatPercent(30, 120) === 25);
  t('pct change', P.change(80, 100) === 25 && P.change(100, 80) === -20 && P.change(-50, -25) === 50);
  t('pct inc/dec', near(P.increase(250, 12), 280) && near(P.decrease(250, 12), 220));
  t('pct difference', P.difference(40, 60) === 40);
  t('pct original', near(P.original(112, 12), 100) && near(P.original(80, -20), 100));
  t('pct zero guards', await fails(() => P.change(0, 5)) !== false && await fails(() => P.whatPercent(1, 0)) !== false && await fails(() => P.original(1, -100)) !== false);
  // ---------- units ----------
  const U = L.convertUnit;
  t('units length', near(U('length', 1, 'mi', 'km'), 1.609344) && near(U('length', 12, 'in', 'ft'), 1));
  t('units weight', near(U('weight', 1, 'lb', 'kg'), 0.45359237) && near(U('weight', 1, 'st', 'lb'), 14));
  t('units temperature', near(U('temperature', 100, 'c', 'f'), 212) && near(U('temperature', 32, 'f', 'c'), 0) && near(U('temperature', 0, 'k', 'c'), -273.15) && near(U('temperature', -40, 'c', 'f'), -40));
  t('units below absolute zero', await fails(() => U('temperature', -300, 'c', 'k')) !== false);
  t('units area volume speed', near(U('area', 1, 'ha', 'm2'), 10000) && near(U('area', 1, 'ac', 'ft2'), 43560, 1e-6) && near(U('volume', 1, 'gal', 'l'), 3.785411784) && near(U('speed', 100, 'kmh', 'ms'), 27.7777777778, 1e-9) && near(U('speed', 1, 'kn', 'kmh'), 1.852));
  t('units data', U('data', 1, 'GiB', 'MiB') === 1024 && U('data', 1, 'GB', 'MB') === 1000 && U('data', 8, 'bit', 'B') === 1);
  t('units unknown', await fails(() => U('length', 1, 'm', 'parsec')) !== false);
  // ---------- passwords ----------
  const rnd = (() => { const c = require('crypto'); return () => c.randomBytes(4).readUInt32BE(0); })();
  const pw = L.password({ length: 24, lower: true, upper: true, digits: true, symbols: true }, rnd);
  t('pw length', pw.value.length === 24);
  t('pw has each kind', /[a-z]/.test(pw.value) && /[A-Z]/.test(pw.value) && /\d/.test(pw.value) && /[^a-zA-Z0-9]/.test(pw.value), pw.value);
  t('pw entropy', pw.bits === Math.floor(24 * Math.log2(26 + 26 + 10 + L.SETS.symbols.length)), pw.bits);
  t('pw digits only', /^\d{12}$/.test(L.password({ length: 12, digits: true }, rnd).value));
  t('pw no look-alikes', !/[Il1O0o]/.test(L.password({ length: 128, lower: true, upper: true, digits: true, noAmbiguous: true }, rnd).value));
  t('pw refuses bad length', await fails(() => L.password({ length: 4, lower: true }, rnd)) !== false && await fails(() => L.password({ length: 20 }, rnd)) !== false);
  const counts = {}; for (let i = 0; i < 20000; i++) { const v = L.password({ length: 8, digits: true }, rnd).value[3]; counts[v] = (counts[v] || 0) + 1; }
  t('pw roughly uniform', Object.keys(counts).length === 10 && Math.max(...Object.values(counts)) / Math.min(...Object.values(counts)) < 1.25, counts);
  t('pw strength labels', L.strength(30)[0] === 'Weak' && L.strength(100)[0] === 'Very strong');
  // ---------- time zones ----------
  const ny = L.wallToUtc('2027-07-01', '12:00', 'America/New_York'), nyw = L.wallToUtc('2027-01-15', '12:00', 'America/New_York');
  t('tz summer time', new Date(ny).toISOString() === '2027-07-01T16:00:00.000Z', new Date(ny).toISOString());
  t('tz winter time', new Date(nyw).toISOString() === '2027-01-15T17:00:00.000Z', new Date(nyw).toISOString());
  t('tz tokyo', new Date(L.wallToUtc('2027-03-01', '09:00', 'Asia/Tokyo')).toISOString() === '2027-03-01T00:00:00.000Z');
  t('tz kolkata half hour', L.zoneOffsetMin('Asia/Kolkata', Date.UTC(2027, 0, 1)) === 330);
  t('tz utc', new Date(L.wallToUtc('2027-05-05', '23:30', 'UTC')).toISOString() === '2027-05-05T23:30:00.000Z');
  // ---------- CSV / JSON ----------
  const rows = L.csvToJson('name,note\r\nAda,"Hello, world"\nBob,"He said ""hi"""\n');
  t('csv parse quotes', rows.length === 2 && rows[0].note === 'Hello, world' && rows[1].note === 'He said "hi"', rows);
  const back = L.jsonToCsv(rows);
  t('csv round trip', JSON.stringify(L.csvToJson(back)) === JSON.stringify(rows), back);
  t('json to csv needs objects', await fails(() => L.jsonToCsv([1, 2])) !== false);
  t('csv missing header filled', Object.keys(L.csvToJson(',b\n1,2')[0])[0] === 'column1');

  console.log(`daily: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
