// The server's memory cache stays inside its size budget, even after many lookups of very large transactions.
process.env.SITE_HOSTS = 'krutez.com';
const B = require('../api/_lib/btc.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : extra); } };
const big = '01' + 'ab'.repeat(3900000); // close to the largest possible transaction, as hex
B.setFetch(async () => ({ ok: true, status: 200, headers: { get: () => 'text/plain' }, json: async () => big, text: async () => big }));
(async () => {
  let fine = 0;
  for (let i = 0; i < 60; i++) { const r = await B.txHex(i.toString(16).padStart(64, '0')).catch(() => null); if (r && r.data.hex.length === big.length) fine++; }
  t('every large lookup still answers', fine === 60, fine);
  t('the cache stays under its budget', B.cacheBytes() <= 48 * 1024 * 1024, B.cacheBytes());
  t('the cache keeps some large answers', B.cacheBytes() > 7000000, B.cacheBytes());
  const again = await B.txHex((59).toString(16).padStart(64, '0'));
  t('the newest large answer is served from the cache', again.cached === true);
  B.setFetch(async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => [], text: async () => '[]' }));
  t('clearing resets the size count', B.cacheBytes() === 0);
  console.log(`cache: ${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
