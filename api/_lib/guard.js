// Checks shared by every Krutez server function.
const crypto = require('crypto');

// Only the real website may use the functions. Copies on other hostnames, including old deployments, are refused.
const HOSTS = () => (process.env.SITE_HOSTS || 'krutez.com,www.krutez.com').split(',').map(h => h.trim().toLowerCase());
const host = req => { const h = String(req.headers.host || '').toLowerCase(); return HOSTS().includes(h) ? h : ''; };
const sameSite = req => { const h = host(req); if (!h) return false; try { return new URL(req.headers.origin).host === h; } catch { return false; } };

// The visitor's network address, set by the host. One IPv6 customer owns a whole /64 block, so the block counts as one visitor.
const ip = req => {
  const a = String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || 'unknown').split(',')[0].trim().toLowerCase();
  if (!a.includes(':') || a.includes('.')) return a.replace(/^::ffff:/, '');
  const [l, r] = a.split('::'), left = l ? l.split(':') : [], right = r ? r.split(':') : [];
  const all = a.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
};

// The request body as an object, or null if it is missing, malformed or larger than this function needs.
const body = (req, max) => {
  if (Number(req.headers['content-length']) > max) return null;
  let b; try { b = req.body; } catch { return null; }
  if (!b || typeof b !== 'object' || Array.isArray(b) || Buffer.byteLength(JSON.stringify(b)) > max) return null;
  return b;
};

// The login cookie. Only a hash of its token is stored, so a copy of the database can't log anyone in.
const COOKIE = '__Host-krutez';
const cookie = (req, name = COOKIE) => { const m = new RegExp('(?:^|;\\s*)' + name + '=([A-Za-z0-9_.-]{43,90})(?:;|$)').exec(req.headers.cookie || ''); return m ? m[1] : ''; };
const sessionKey = token => 'kz:s:' + crypto.createHash('sha256').update(token).digest('hex');
const userKey = name => 'kz:u:' + name;

// Accounts (sign-up, login, sync) open with the paid plans. Until KRUTEZ_ACCOUNTS is set to "on", they are closed.
const accountsOpen = () => process.env.KRUTEZ_ACCOUNTS === 'on';

module.exports = { accountsOpen, host, sameSite, ip, body, COOKIE, cookie, sessionKey, userKey };
