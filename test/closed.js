// While accounts are closed (KRUTEZ_ACCOUNTS is not "on"), nobody can sign up or log in, visitors get all the free AI tasks,
// and the status says saved data stays in the browser. Accounts open with the paid plans.
delete process.env.KRUTEZ_ACCOUNTS;
Object.assign(process.env, { KV_REST_API_URL: 'http://db', KV_REST_API_TOKEN: 'closed', SITE_HOSTS: 'krutez.test' });
let ok = 0, bad = 0; const t = (k, c, x) => { c ? ok++ : (bad++, console.log('FAIL', k, x === undefined ? '' : JSON.stringify(x).slice(0, 300))); };
let dbCalls = 0; global.fetch = async u => { if (String(u).startsWith('http://db')) dbCalls++; return new Response('{}', { status: 404 }); };
const account = require('../api/account.js'), { accountsOpen } = require('../api/_lib/guard.js');
const run = async (b, method = 'POST') => { const r = { h: {} }, res = { setHeader: (k, v) => { r.h[k.toLowerCase()] = v; }, status: c => { r.s = c; return res; }, json: j => { r.j = j; return res; } };
  await account({ method, headers: { host: 'krutez.test', origin: 'https://krutez.test', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' }, body: b ? JSON.stringify(b) : undefined, socket: {} }, res); return r; };
(async () => {
  t('closed unless switched on', accountsOpen() === false);
  const g = await run(null, 'GET'); t('the page is told accounts are closed', g.s === 200 && g.j.open === false && g.j.ready === false && g.j.user === null, g);
  for (const action of ['signup', 'login', 'challenge', 'recover', 'save']) { const r = await run({ action, name: 'someone', password: 'a good long password' }); t(action + ' is refused', r.s === 403 && r.j.code === 'ACCOUNTS_CLOSED' && /paid plans/.test(r.j.error) && !r.h['set-cookie'], r); }
  t('no account data was read or written', dbCalls === 0, dbCalls);
  process.env.KRUTEZ_ACCOUNTS = 'yes'; t('only "on" opens them', accountsOpen() === false);
  process.env.KRUTEZ_ACCOUNTS = 'on'; t('"on" opens them', accountsOpen() === true);
  const g2 = await run(null, 'GET'); t('open: the page is told', g2.j.open === true, g2);
  console.log('accounts closed:', ok, 'passed,', bad, 'failed'); if (bad) process.exit(1);
})();
