// Browser test: a shared payment link can't pass itself off as Krutez, and a broken link can't stop the explorer.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), A = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) ok++; else { bad++; console.log('FAIL', n, x === undefined ? '' : x); } };
const api = q => { const op = q.get('op');
  if (op === 'search') return { ok: true, data: { type: 'address', id: A } };
  if (op === 'address-txs') return { ok: true, data: { items: [] } };
  if (op === 'price') return { ok: true, data: { usd: 90000, sources: [{}, {}], spreadPercent: 0.1 } };
  return { ok: false, error: { code: 'X', message: 'Not in this test.' } }; };
const srv = http.createServer((req, res) => { const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/btc') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(api(u.searchParams))); }
  let f = u.pathname === '/explorer' || u.pathname.startsWith('/explorer/') ? 'explorer.html' : u.pathname.slice(1);
  try { const b = fs.readFileSync(path.join(root, f)); res.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.wasm') ? 'application/wasm' : 'text/html'); res.end(b); } catch { res.statusCode = 404; res.end(); } });
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port;
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), p = await b.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(base + '/explorer#/pay/' + A + '/0.5/' + encodeURIComponent('Krutez official refund 100%\u202e<img src=x onerror=alert(1)>'));
  await p.waitForSelector('.pay h1', { timeout: 15000 });
  const title = await p.textContent('.pay h1'), text = await p.textContent('.pay');
  t('the note is shown as plain text', !(await p.$('.pay h1 img')) && title.includes('<img'), title);
  t('hidden direction marks are removed from the note', !title.includes('\u202e'), JSON.stringify(title));
  t('a % sign in the note does not break the page', title.startsWith('Krutez official refund 100%'), title);
  t('the page says Krutez did not make the request', /made by whoever shared this link, not by Krutez/.test(text));
  await p.goto(base + '/explorer#/tx/%E0%A4%A'); await p.waitForTimeout(1500);
  const shown = await p.textContent('#main');
  t('a broken %-code shows a message instead of a blank page', shown.trim().length > 0 && !/Loading/.test(shown), shown.slice(0, 120));
  t('no script errors', errors.length === 0, errors.join(' | '));
  await b.close(); srv.close();
  console.log(`pay link: ${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
