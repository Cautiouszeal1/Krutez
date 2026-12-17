// Krutez Defence: looks up websites and addresses in public warning lists.
// The lists are read on the server, kept in memory, and refreshed every six hours. Nothing a visitor checks is stored.
const { ip, sameSite, body } = require('./_lib/guard.js');
const RAW = 'https://raw.githubusercontent.com/';
const SITES = RAW + 'MetaMask/eth-phishing-detect/main/src/config.json';
const SANCTIONS = ['XBT', 'ETH', 'TRX', 'SOL', 'USDT', 'USDC'].map(c => RAW + `0xB10C/ofac-sanctioned-digital-currency-addresses/lists/sanctioned_addresses_${c}.txt`);
const AGE = 6 * 36e5;
let sites = null, banned = null;
const job = {}, failed = {};
const get = async (url, kind) => { const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status + ' ' + url); return r[kind](); };
const norm = a => /^(0x|bc1)/i.test(a) ? a.toLowerCase() : a;
const loadSites = async () => { const c = await get(SITES, 'json'); if (!Array.isArray(c.blacklist) || c.blacklist.length < 1000) throw Error('site list looks wrong'); sites = { bad: new Set(c.blacklist), good: new Set(c.whitelist), t: Date.now() }; };
const loadBanned = async () => { const l = (await Promise.all(SANCTIONS.map(u => get(u, 'text')))).flatMap(t => t.split(/\s+/)).filter(a => a.length > 20); if (l.length < 100) throw Error('address list looks wrong'); banned = { set: new Set(l.map(norm)), t: Date.now() }; };
// One download at a time. An old list is better than none, so it is used while a new one loads.
const fresh = async (name, have, load) => {
  if (have && Date.now() - have.t < AGE) return;
  if (Date.now() - (failed[name] || 0) < 6e4) return; // after a failure, wait a minute before asking again
  job[name] = job[name] || load().catch(e => { failed[name] = Date.now(); console.error(name, e.message); }).finally(() => { job[name] = null; });
  if (!have) await job[name];
};
const hits = new Map();
const busy = ip => { const now = Date.now(); if (hits.size > 5000) for (const [k, l] of hits) if (now - l[l.length - 1] > 6e4) hits.delete(k); if (hits.size > 20000) return true; const h = (hits.get(ip) || []).filter(t => now - t < 6e4); if (h.length < 61) h.push(now); hits.set(ip, h); return h.length > 60; };
const strings = (v, n) => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x.length < 254).slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Not allowed.' });
  if (req.method === 'POST' && !sameSite(req)) return res.status(403).json({ error: 'Open this from the Krutez website.' });
  if (busy(ip(req))) return res.status(429).json({ error: 'Too many checks. Wait a minute and try again.' });
  await Promise.all([fresh('sites', sites, loadSites), fresh('addresses', banned, loadBanned)]);
  const b = body(req, 12000) || {};
  const listed = h => { const p = h.toLowerCase().split('.'); for (let i = 0; i < p.length - 1; i++) { const d = p.slice(i).join('.'); if (sites.good.has(d)) return false; if (sites.bad.has(d)) return true; } return false; };
  return res.status(200).json({
    sites: sites ? { size: sites.bad.size, read: sites.t, bad: strings(b.hosts, 10).filter(listed) } : null,
    addresses: banned ? { size: banned.set.size, read: banned.t, bad: strings(b.addresses, 10).filter(a => banned.set.has(norm(a))) } : null
  });
};
