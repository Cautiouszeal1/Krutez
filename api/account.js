// Krutez accounts: sign up, log in, and one saved record per person.
// Passwords and recovery codes are stored only as salted scrypt hashes. Session tokens are stored only as SHA-256 hashes.
const crypto = require('crypto');
const { promisify } = require('util');
const { wallet: readWallet, verify, toChecksum } = require('./_lib/verify.js');
const { accountsOpen, host, sameSite, ip, body, COOKIE, cookie, sessionKey, userKey } = require('./_lib/guard.js');
const scrypt = promisify(crypto.scrypt);

const env = process.env;
const DB = () => env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = () => env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
const ready = () => accountsOpen() && Boolean(DB() && DB_TOKEN());
const KNOWN = '__Host-krutez-known', DAYS = 30;

class Problem extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }

const redis = async (...commands) => {
  const r = await fetch(DB().replace(/\/$/, '') + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + DB_TOKEN(), 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(8000)
  });
  const out = r.ok ? await r.json().catch(() => null) : null, failed = Array.isArray(out) ? out.find(x => x.error) : { error: 'no answer' };
  // The other answers can hold password hashes, so only the error itself is logged, without the values that some errors repeat.
  if (failed) { console.error('database', r.status, String(failed.error).split(/,? with args/)[0].slice(0, 120)); throw new Problem(503, 'Accounts are not answering right now. Try again in a minute.'); }
  return out.map(x => x.result);
};

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
// scrypt with N = 32768, r = 8 and p = 3, as OWASP advises. The p that was used is kept in front of each hash. Older hashes have none and used p = 1.
const P = 3, slow = async (secret, salt, p) => (await scrypt(secret.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p, maxmem: 128 * 1024 * 1024 })).toString('hex');
const hash = async (secret, salt) => P + '.' + await slow(secret, salt, P);
const old = saved => !saved.startsWith(P + '.');
const matches = async (secret, salt, saved) => { const [h, p] = saved.split('.').reverse(); return same(await slow(secret, salt, Number(p) || 1), h); };
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const newCode = () => Array.from({ length: 20 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('').replace(/(.{5})(?=.)/g, '$1-');
const plainCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const K = { user: userKey, data: n => 'kz:d:' + n, session: sessionKey, ask: n => 'kz:n:' + sha(n) };
// Wallet accounts get a name made from the address, so one wallet always opens the same account.
const walletName = (chain, address) => 'w_' + sha(chain + ':' + address).slice(0, 16), IS_WALLET = /^w_[0-9a-f]{16}$/;
const CHAINS = { btc: 'Bitcoin', evm: 'Ethereum', sol: 'Solana' };

const limit = async (key, max, seconds, say) => {
  const k = 'kz:r:' + sha(DB_TOKEN() + key).slice(0, 32);
  const [n] = await redis(['INCR', k], ['EXPIRE', k, seconds, 'NX']);
  if (n > max) throw new Problem(429, say || 'Too many tries. Wait a while and try again.');
};

const RESERVED = /^(admin|administrator|krutez|krtz|support|help|official|team|root|system|moderator|mod|security)$/;
const username = v => {
  const n = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!/^[a-z0-9_]{3,20}$/.test(n)) throw new Problem(400, 'Use 3 to 20 letters, numbers or underscores for the username.');
  return n;
};
const COMMON = /^(.)\1+$|^(password|qwertyuiop|1234567890|0123456789|abcdefghij|iloveyou|letmein|bitcoin|krutez)[0-9!]*$/i;
const password = (v, name) => {
  if (typeof v !== 'string' || v.length < 10) throw new Problem(400, 'Use at least 10 characters for the password.');
  if (v.length > 200) throw new Problem(400, 'That password is too long.');
  if (COMMON.test(v) || v.toLowerCase() === name) throw new Problem(400, 'That password is easy to guess. Try a few unrelated words.');
  return v;
};

// Keep only fields Krutez knows, at sizes it expects.
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const num = (v, lo, hi, d = 0) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const ok = (re, v) => typeof v === 'string' && re.test(v);
const ADDR = /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/;
const rows = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(x => x && typeof x === 'object' ? f(x) : null).filter(Boolean);
const one = (v, list) => list.includes(v) ? v : list[0];
const CARDS = ['watch', 'alerts', 'agents', 'ai'];
const cards = v => (Array.isArray(v) ? v : []).filter((x, i, a) => CARDS.includes(x) && a.indexOf(x) === i);
const time = (v, d) => ok(/^([01]\d|2[0-3]):[0-5]\d$/, v) ? v : d;
const prefs = p => p && typeof p === 'object' ? {
  name: str(p.name, 24), look: one(p.look, ['ash', 'paper', 'night']), size: one(p.size, ['normal', 'large']), cur: one(p.cur, ['USD', 'EUR', 'GBP']),
  first: p.first !== false, order: cards(p.order), hide: cards(p.hide), sound: p.sound === true, quiet: p.quiet === true, qf: time(p.qf, '22:00'), qt: time(p.qt, '07:00'), min: one(p.min, [10, 1, 100, 1000])
} : undefined;
const clean = d => ({
  prefs: prefs(d.prefs),
  watch: rows(d.watch, 20, w => ok(ADDR, w.a) ? { a: w.a, n: str(w.n, 30) || 'Wallet', bal: num(w.bal, 0, 21e6), base: num(w.base, 0, 21e6), label: str(w.label, 20), t: num(w.t, 0, 1e14) } : null),
  agents: rows(d.agents, 30, a => ['size', 'wallet', 'wake', 'above', 'below', 'fee'].includes(a.type) && (a.type !== 'wallet' || ok(ADDR, a.addr)) ? { id: num(a.id, 0, 1e15), name: str(a.name, 40) || 'Agent', type: a.type, btc: num(a.btc, 0, 1e9), years: num(a.years, 1, 15, 5), addr: a.type === 'wallet' ? a.addr : '', cool: num(a.cool, 0, 1440, 1), on: a.on !== false } : null),
  ai: rows(d.ai, 20, a => a.name && a.goal ? { name: str(a.name, 60), goal: str(a.goal, 1200), steps: str(a.steps, 2500), material: str(a.material, 200), web: a.web === true } : null),
  book: rows(d.book, 50, x => ok(/^[A-Za-z0-9]{25,90}$/, x.a) ? { a: x.a, n: str(x.n, 30) || 'Saved address' } : null),
  alerts: rows(d.alerts, 50, a => ({ n: str(a.n, 40), msg: str(a.msg, 240), t: num(a.t, 0, 1e14), id: ok(/^[0-9a-f]{64}$/, a.id) ? a.id : '' })),
  // Dashboard: private notes on addresses, and the last AI analyst conversation.
  notes: rows(d.notes, 50, x => ok(/^[A-Za-z0-9]{25,90}$/, x.a) && str(x.text, 280) ? { a: x.a, text: str(x.text, 280), t: num(x.t, 0, 1e14) } : null),
  chat: rows(d.chat, 30, m => (m.r === 'u' || m.r === 'a') && str(m.t, 2000) ? { r: m.r, t: str(m.t, 2000), at: num(m.at, 0, 1e14) } : null)
});
const EMPTY = { watch: [], agents: [], ai: [], book: [], alerts: [], notes: [], chat: [] };
// Save only if the login is still valid and nobody else saved since this device last read the record.
const SWAP = "local u=redis.call('GET',KEYS[2]) if not u or cjson.decode(u).v~=ARGV[3] then return -2 end local c=redis.call('GET',KEYS[1]) local r=0 if c then r=cjson.decode(c).rev end if r~=tonumber(ARGV[1]) then return -1 end redis.call('SET',KEYS[1],ARGV[2]) return r+1";
// Change or delete an account in one step, only if it is still the version that was checked. Two changes at once can't undo each other.
const CHANGE = "local u=redis.call('GET',KEYS[1]) if not u or cjson.decode(u).v~=ARGV[1] then return 0 end if ARGV[2]=='' then redis.call('DEL',KEYS[1],KEYS[2]) else redis.call('SET',KEYS[1],ARGV[2]) end return 1";
const change = async (name, v, next) => { const [done] = await redis(['EVAL', CHANGE, 2, K.user(name), K.data(name), v, next ? JSON.stringify(next) : '']); if (!done) throw new Problem(409, 'This account was changed somewhere else a moment ago. Log in and try again.'); };
const readData = raw => { const d = raw ? JSON.parse(raw) : null; return d ? { rev: d.rev, data: d.data } : { rev: 0, data: EMPTY }; };

const line = (name, value, days) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${value ? days * 86400 : 0}`;
const setCookie = (res, token, mark) => res.setHeader('Set-Cookie', mark === undefined ? [line(COOKIE, token, DAYS)] : [line(COOKIE, token, DAYS), line(KNOWN, mark, 365)]);
// A browser that has opened an account gets a mark for it, which stays after logging out. Nobody can make one without our key.
// Wrong guesses by strangers are counted apart from guesses by a marked browser, so strangers can't lock the owner out.
// Changing the password and "Log out other devices" change v, so they cancel the marks of all other browsers.
const mark = (name, v, id) => id + '.' + crypto.createHmac('sha256', DB_TOKEN()).update(['known', name, v, id].join(':')).digest('base64url');
const knows = (req, name, v) => { const m = cookie(req, KNOWN), id = m.split('.')[0]; return Boolean(v && m && same(m, mark(name, v, id))) && sha(id); };
const openSession = async (res, name, v) => {
  const token = crypto.randomBytes(32).toString('base64url');
  await redis(['SET', K.session(token), JSON.stringify({ name, v }), 'EX', DAYS * 86400]);
  setCookie(res, token, mark(name, v, crypto.randomBytes(16).toString('base64url')));
};
const whoami = async req => {
  const token = cookie(req);
  if (!token) return null;
  const [raw] = await redis(['GET', K.session(token)]);
  if (!raw) return null;
  const s = JSON.parse(raw);
  const [u, d] = await redis(['GET', K.user(s.name)], ['GET', K.data(s.name)]);
  const user = u && JSON.parse(u);
  if (!user || user.v !== s.v) return null; // password changed or account deleted
  return { name: s.name, user, token, ...readData(d) };
};
const must = async req => { const me = await whoami(req); if (!me) throw new Problem(401, 'Please log in again.'); return me; };
const profile = (name, r, wallet) => ({ user: name, rev: r.rev, data: { ...EMPTY, ...r.data }, ...(wallet ? { wallet } : {}) });
const NOBODY = { salt: '00', hash: P + '.' + '0'.repeat(64), rsalt: '00', rhash: P + '.' + '0'.repeat(64) };
const lock = u => { if (!u.hash) throw new Problem(400, 'This account opens with a wallet and has no password.'); return u; };
const fresh = async (secret, code, v, created) => {
  const salt = crypto.randomBytes(16).toString('hex'), rsalt = crypto.randomBytes(16).toString('hex');
  const [h, rh] = await Promise.all([hash(secret, salt), hash(plainCode(code), rsalt)]);
  return { salt, hash: h, rsalt, rhash: rh, v, created };
};

const actions = {
  async signup(b, req, res) {
    const name = username(b.name);
    if (RESERVED.test(name) || IS_WALLET.test(name)) throw new Problem(400, 'That username is reserved. Choose another one.');
    const pass = password(b.password, name);
    await limit('signup:' + ip(req), 30, 3600); // many phones on one mobile network share an address
    const code = newCode(), user = await fresh(pass, code, crypto.randomUUID(), Date.now());
    const [made] = await redis(['SET', K.user(name), JSON.stringify(user), 'NX']);
    if (!made) throw new Problem(409, 'That username is taken. Choose another one.');
    await openSession(res, name, user.v);
    return { ...profile(name, { rev: 0, data: EMPTY }), code };
  },
  async login(b, req, res) {
    const name = username(b.name), pass = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    const [u, d] = await redis(['GET', K.user(name)], ['GET', K.data(name)]);
    const user = { ...NOBODY, ...(u ? JSON.parse(u) : {}) }, known = knows(req, name, user.v);
    if (known) await limit('login-known:' + known, 20, 3600);
    else {
      await limit('login:' + ip(req), 30, 900);
      await limit('login:' + ip(req) + ':' + name, 8, 900);
      await limit('login-name:' + name, 60, 3600, 'Too many wrong passwords were tried for this username. Log in with a browser you have used before, choose "Forgot password" and use your recovery code, or wait an hour.');
    }
    const good = await matches(pass, user.salt, user.hash); // same work whether or not the name exists
    if (!u || !good || !JSON.parse(u).hash) throw new Problem(401, 'The username or password is wrong.');
    // An account with an older, weaker hash gets a new one now, because this is the only time the password is here.
    if (old(user.hash)) { const salt = crypto.randomBytes(16).toString('hex'); await change(name, user.v, { ...JSON.parse(u), salt, hash: await hash(pass, salt) }).catch(() => {}); }
    await openSession(res, name, user.v);
    return profile(name, readData(d));
  },
  // Step 1 of wallet login: a message that works once, for five minutes, for one address.
  async challenge(b, req) {
    await limit('ask:' + ip(req), 40, 900);
    const address = readWallet(b.chain, b.address);
    if (!address) throw new Problem(400, 'That wallet address could not be read.');
    const id = crypto.randomBytes(16).toString('hex');
    // The standard sign-in format (EIP-4361). Wallets that know it warn people when another website shows them this message.
    const site = host(req), now = Date.now(), chain = { evm: 'Chain ID: 1\n', sol: 'Chain ID: mainnet\n', btc: '' }[b.chain];
    const message = `${site} wants you to sign in with your ${CHAINS[b.chain]} account:\n${b.chain === 'evm' ? toChecksum(address) : address}\n\nLog in to Krutez. This only proves that the wallet is yours. It can not move coins and costs nothing.\n\nURI: https://${site}/\nVersion: 1\n${chain}Nonce: ${id}\nIssued At: ${new Date(now).toISOString()}\nExpiration Time: ${new Date(now + 3e5).toISOString()}`;
    await redis(['SET', K.ask(id), JSON.stringify({ chain: b.chain, address, message }), 'EX', 300]);
    return { id, message };
  },
  // Step 2: check the signature, then open the account or create it.
  async wallet(b, req, res) {
    await limit('wallet:' + ip(req), 30, 900);
    const [raw] = await redis(['GETDEL', K.ask(String(b.id || '').slice(0, 64))]);
    if (!raw) throw new Problem(400, 'That login request ran out. Connect the wallet again.');
    const { chain, address, message } = JSON.parse(raw);
    if (typeof b.signature !== 'string' || !verify(chain, address, message, b.signature)) throw new Problem(401, 'The signature did not match this wallet. Use a single-owner wallet and try again.');
    const name = walletName(chain, address), first = JSON.stringify({ wallet: { chain, address }, v: crypto.randomUUID(), created: Date.now() });
    const [made, u, d] = await redis(['SET', K.user(name), first, 'NX'], ['GET', K.user(name)], ['GET', K.data(name)]);
    const user = JSON.parse(u);
    // The name is a shortened fingerprint, so make sure that the account really belongs to the wallet that signed.
    if (!user.wallet || user.wallet.chain !== chain || user.wallet.address !== address) throw new Problem(409, 'This wallet can\'t open that account. Use a username and password instead.');
    await openSession(res, name, user.v);
    return { ...profile(name, readData(d), user.wallet), made: Boolean(made) };
  },
  async logout(b, req, res) {
    const t = cookie(req);
    if (t) await redis(['DEL', K.session(t)]);
    setCookie(res, '');
    return { user: null };
  },
  // Ends every session of this account, then logs this device back in.
  async logoutall(b, req, res) {
    const me = await must(req);
    await limit('change:' + me.name, 10, 3600);
    const v = crypto.randomUUID();
    await change(me.name, me.user.v, { ...me.user, v });
    await openSession(res, me.name, v);
    return { ok: true };
  },
  async save(b, req) {
    const me = await must(req);
    // Two accounts can be open in two tabs of one browser. Never put one person's data in the other's account.
    if (b.user !== undefined && b.user !== me.name) throw new Problem(401, 'Please log in again.');
    await limit('save:' + me.name, 600, 3600);
    if (!b.data || typeof b.data !== 'object') throw new Problem(400, 'There was nothing to save.');
    const rev = Math.floor(num(b.rev, 0, 1e12)), data = clean(b.data);
    const [r] = await redis(['EVAL', SWAP, 2, K.data(me.name), K.user(me.name), String(rev), JSON.stringify({ rev: rev + 1, data }), me.user.v]);
    if (r === -2) throw new Problem(401, 'Please log in again.');
    if (r === -1) throw new Problem(409, 'Another device saved first.', profile(me.name, readData((await redis(['GET', K.data(me.name)]))[0])));
    return { rev: r };
  },
  async password(b, req, res) {
    const me = await must(req);
    await limit('change:' + me.name, 10, 3600);
    if (!await matches(String(b.current || '').slice(0, 200), lock(me.user).salt, me.user.hash)) throw new Problem(403, 'The current password is wrong.');
    const pass = password(b.password, me.name), v = crypto.randomUUID(), salt = crypto.randomBytes(16).toString('hex');
    await change(me.name, me.user.v, { ...me.user, salt, hash: await hash(pass, salt), v });
    await redis(['DEL', K.session(me.token)]);
    await openSession(res, me.name, v);
    return { ok: true };
  },
  async recover(b, req, res) {
    const name = username(b.name), pass = password(b.password, name);
    const [u, d] = await redis(['GET', K.user(name)], ['GET', K.data(name)]);
    const user = { ...NOBODY, ...(u ? JSON.parse(u) : {}) }, known = knows(req, name, user.v);
    // A code has 20 random letters, so nobody can guess one. The limit only saves work, and it is never counted for the username.
    await limit(known ? 'recover-known:' + known : 'recover:' + ip(req), 10, 3600);
    const good = await matches(plainCode(b.code).slice(0, 40), user.rsalt, user.rhash);
    if (!u || !good || !JSON.parse(u).rhash) throw new Problem(401, 'The username or recovery code is wrong.');
    const code = newCode(), v = crypto.randomUUID();
    await change(name, user.v, await fresh(pass, code, v, user.created));
    await openSession(res, name, v);
    return { ...profile(name, readData(d)), code };
  },
  async remove(b, req, res) {
    const me = await must(req);
    await limit('change:' + me.name, 10, 3600);
    if (me.user.hash ? !await matches(String(b.current || '').slice(0, 200), me.user.salt, me.user.hash) : b.current !== 'DELETE') throw new Problem(403, me.user.hash ? 'The password is wrong.' : 'Type DELETE in capital letters to confirm.');
    await change(me.name, me.user.v, null);
    await redis(['DEL', K.session(me.token)]);
    setCookie(res, '', '');
    return { user: null };
  }
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      if (!accountsOpen()) return res.status(200).json({ ready: false, open: false, user: null });
      if (!ready() || !host(req)) return res.status(200).json({ ready: false, open: true, user: null });
      const me = await whoami(req);
      return res.status(200).json({ ready: true, open: true, ...(me ? profile(me.name, me, me.user.wallet) : { user: null }) });
    }
    if (req.method !== 'POST') throw new Problem(405, 'Not allowed.');
    if (!sameSite(req)) throw new Problem(403, 'Open this from the Krutez website.');
    if (!accountsOpen()) throw new Problem(403, 'Accounts will open with the paid plans. Everything on Krutez works without one today.', { code: 'ACCOUNTS_CLOSED' });
    if (!ready()) throw new Problem(503, 'Accounts are not switched on yet.');
    const b = body(req, 400000);
    if (!b || !Object.prototype.hasOwnProperty.call(actions, b.action)) throw new Problem(400, 'The request could not be read.');
    return res.status(200).json(await actions[b.action](b, req, res));
  } catch (e) {
    if (e instanceof Problem) return res.status(e.status).json({ error: e.message, ...e.extra });
    console.error(e);
    return res.status(503).json({ error: 'Something went wrong. Try again.' });
  }
};
