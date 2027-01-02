// Server code for the newer free tools: Lightning address check, Bitcoin time machine, exchange reserve checker
// and the count of Bitcoin nodes by country. Read-only, like the rest of /api/btc.
'use strict';
const https = require('https');
const dns = require('dns');
const net = require('net');
const B = require('./btc.js');
const { Problem } = B;

// ---------- a safe way to read someone else's Lightning server ----------
// A Lightning address points at any website on the internet, so a request to it must never reach a private network
// (the cloud's own addresses, localhost, a home router). Every address the name resolves to is checked, the
// connection is made to that checked address, redirects are refused, and the answer is size-limited.
const privateV4 = ip => {
  const p = ip.split('.').map(Number);
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 192 && p[1] === 0 && p[2] === 0) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) || p[0] >= 224;
};
const isPrivate = ip => {
  if (net.isIPv4(ip)) return privateV4(ip);
  const s = ip.toLowerCase();
  const m = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return privateV4(m[1]);
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('ff') || s.startsWith('64:ff9b') || s.startsWith('2001:db8');
};
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
// The lookup used for the connection itself, so the checked address is the one connected to.
const safeLookup = (host, opts, cb) => dns.lookup(host, { all: true }, (err, list) => {
  if (err) return cb(err);
  const good = (list || []).filter(a => !isPrivate(a.address));
  if (!list || !list.length || good.length !== list.length) return cb(Object.assign(new Error('blocked'), { code: 'EBLOCKED' }));
  if (opts && opts.all) return cb(null, good);
  cb(null, good[0].address, good[0].family);
});
let requester = (url, ms, max) => new Promise((ok, bad) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !HOST.test(u.hostname) || (u.port && u.port !== '443')) return bad(new Problem(400, 'BAD_URL', 'Only normal https web addresses can be checked.'));
  const req = https.get(u, { lookup: safeLookup, timeout: ms, headers: { accept: 'application/json', 'user-agent': 'Krutez/1.0 (+https://krutez.com)' } }, res => {
    if (res.statusCode >= 300 && res.statusCode < 400) { res.resume(); return bad(new Problem(502, 'REDIRECTED', 'That server tried to send Krutez somewhere else, so the check stopped.')); }
    if (res.statusCode === 404) { res.resume(); return bad(new Problem(404, 'NOT_FOUND', 'That server says this Lightning address does not exist.')); }
    if (res.statusCode !== 200) { res.resume(); return bad(new Problem(502, 'REMOTE_ERROR', 'That server answered with an error (' + res.statusCode + ').')); }
    let size = 0; const parts = [];
    res.on('data', c => { size += c.length; if (size > max) { req.destroy(); bad(new Problem(502, 'TOO_BIG', 'That server sent far too much data.')); } else parts.push(c); });
    res.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { bad(new Problem(502, 'NOT_JSON', 'That server did not answer like a Lightning server.')); } });
  });
  req.on('timeout', () => { req.destroy(); bad(new Problem(504, 'REMOTE_TIMEOUT', 'That server did not answer within 6 seconds.')); });
  req.on('error', e => bad(e instanceof Problem ? e : e.code === 'EBLOCKED' ? new Problem(400, 'BLOCKED_HOST', 'That address points to a private network, so Krutez will not contact it.') : e.code === 'ENOTFOUND' ? new Problem(404, 'NO_SUCH_DOMAIN', 'That website does not exist.') : new Problem(502, 'REMOTE_ERROR', 'That server could not be reached.')));
});
const setRequester = f => { requester = f; };

const clean = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '';
const cache = new Map();
const cached = async (key, ms, make) => {
  const hit = cache.get(key); if (hit && hit.until > Date.now()) return { value: hit.value, cached: true };
  const value = await make(); cache.set(key, { value, until: Date.now() + ms }); if (cache.size > 500) cache.delete(cache.keys().next().value);
  return { value, cached: false };
};

// ---------- Lightning address / LNURL-pay check ----------
// "name@domain" → https://domain/.well-known/lnurlp/name (LUD-16). A decoded LNURL arrives as its https link (LUD-06).
const LNADDR = /^([a-z0-9._+-]{1,64})@([a-z0-9.-]{4,253})$/i;
const lnurlp = async ({ address, url }) => {
  let target, kind;
  if (address) {
    const m = String(address).trim().toLowerCase().replace(/^lightning:/, '').match(LNADDR);
    if (!m || !HOST.test(m[2])) throw new Problem(400, 'INVALID_LN_ADDRESS', 'A Lightning address looks like an email: name@domain.com.');
    target = 'https://' + m[2] + '/.well-known/lnurlp/' + encodeURIComponent(m[1]); kind = 'address';
  } else {
    let u; try { u = new URL(String(url).trim()); } catch { throw new Problem(400, 'BAD_URL', 'That link could not be read.'); }
    if (u.protocol !== 'https:' || !HOST.test(u.hostname) || u.username || u.password) throw new Problem(400, 'BAD_URL', 'Only https links can be checked. A Lightning link that is not https is a warning sign.');
    target = u.toString().slice(0, 600); kind = 'lnurl';
  }
  const host = new URL(target).hostname;
  const r = await cached('lnurl:' + target, 60000, async () => {
    const j = await requester(target, 6000, 64 * 1024);
    if (j && j.status === 'ERROR') throw new Problem(404, 'REMOTE_SAYS_ERROR', 'That server says: ' + (clean(j.reason, 160) || 'error'));
    if (!j || j.tag !== 'payRequest') throw new Problem(502, 'NOT_PAY_REQUEST', 'That server answered, but not with a Lightning payment request.');
    const min = Number(j.minSendable), max = Number(j.maxSendable);
    let meta = []; try { meta = JSON.parse(j.metadata); } catch {}
    const text = Array.isArray(meta) ? meta.find(x => Array.isArray(x) && x[0] === 'text/plain') : null;
    const ident = Array.isArray(meta) ? meta.find(x => Array.isArray(x) && (x[0] === 'text/identifier' || x[0] === 'text/email')) : null;
    let cbHost = null; try { const c = new URL(j.callback); if (c.protocol === 'https:') cbHost = c.hostname; } catch {}
    return {
      kind, host, callbackHost: cbHost, callbackSameSite: Boolean(cbHost && (cbHost === host || cbHost.endsWith('.' + host) || host.endsWith('.' + cbHost))),
      minSats: Number.isFinite(min) && min > 0 ? Math.ceil(min / 1000) : null, maxSats: Number.isFinite(max) && max > 0 ? Math.floor(max / 1000) : null,
      description: text ? clean(text[1], 300) : '', identifier: ident ? clean(ident[1], 120) : '',
      commentChars: Number.isInteger(j.commentAllowed) && j.commentAllowed > 0 ? Math.min(j.commentAllowed, 2000) : 0,
      nostr: j.allowsNostr === true, checkedAt: new Date().toISOString()
    };
  });
  return { data: r.value, source: 'The Lightning server itself', cached: r.cached };
};

// ---------- Bitcoin time machine ----------
// Pick a day: the price that day, the last block of that day, and what the network looked like then.
const GENESIS = Date.UTC(2009, 0, 3) / 1000;
const supplyAt = height => { let s = 0, r = 5000000000, h = height + 1; while (h > 0 && r > 0) { const n = Math.min(h, 210000); s += n * r; h -= n; r = Math.floor(r / 2); } return s; };
const timeMachine = async day => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Problem(400, 'INVALID_DATE', 'Choose a date like 2017-12-17.');
  const start = Date.parse(day + 'T00:00:00Z') / 1000;
  if (!Number.isFinite(start) || start < GENESIS || start > Date.now() / 1000) throw new Problem(400, 'INVALID_DATE', 'Choose a day between 3 January 2009 and today.');
  const end = start + 86399;
  const r = await cached('tm:' + day, start + 172800 < Date.now() / 1000 ? 86400000 : 600000, async () => {
    const [hist, at] = await Promise.allSettled([B.history(), B.blockAtTime(Math.min(end, Math.floor(Date.now() / 1000)))]);
    let price = null, priceDay = null, weekly = false, nowPrice = null;
    if (hist.status === 'fulfilled') {
      const pts = hist.value.data.points; nowPrice = pts.length ? pts[pts.length - 1][1] : null;
      let best = null; for (const p of pts) { if (p[0] <= end) best = p; else break; }
      if (best && end - best[0] <= 8 * 86400) { price = best[1]; priceDay = best[0]; weekly = best[0] < hist.value.data.dailyFrom; }
    }
    let block = null;
    if (at.status === 'fulfilled' && at.value.data && Number.isInteger(at.value.data.height)) {
      try { block = (await B.block(String(at.value.data.height))).data; } catch { block = { height: at.value.data.height, hash: at.value.data.hash, time: at.value.data.time }; }
    }
    if (!block && price === null) throw new Problem(502, 'PROVIDER_ERROR', 'History for that day is not available right now. Try again in a minute.');
    const height = block ? block.height : null;
    return {
      day, price, priceDay, priceWeekly: weekly, priceNow: nowPrice,
      block: block ? { height: block.height, hash: block.hash || null, time: block.time || null, txCount: block.txCount ?? null, sizeBytes: block.size ?? null, miner: block.miner || null, totalFeesSats: block.totalFeesSats || null, medianFeeRate: block.medianFeeRate ?? null } : null,
      era: height === null ? null : { halvings: Math.floor(height / 210000), rewardSats: Math.floor(5000000000 / 2 ** Math.floor(height / 210000)), supplySats: supplyAt(height), minedPercent: Math.round(supplyAt(height) / 2.1e15 * 10000) / 100 }
    };
  });
  return { data: r.value, source: 'Bitcoin network and price history', cached: r.cached };
};

// ---------- exchange reserve checker ----------
// Adds up the coins really held by a list of public addresses, and when each last spent.
const reserves = async list => {
  const items = [...new Set(String(list || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean))];
  if (!items.length) throw new Problem(400, 'NO_ADDRESSES', 'Paste at least one Bitcoin address.');
  if (items.length > 20) throw new Problem(400, 'TOO_MANY', 'Check up to 20 addresses at a time.');
  const out = new Array(items.length); let i = 0;
  const work = async () => {
    while (i < items.length) {
      const k = i++, a = items[k];
      try {
        const s = (await B.addressSummary(a)).data;
        let lastActive = null, lastSpent = null;
        try {
          const t = await B.raw('/address/' + s.address + '/txs');
          const txs = Array.isArray(t.data) ? t.data : [];
          const conf = txs.find(x => x.status && x.status.block_time);
          lastActive = conf ? conf.status.block_time : null;
          const spend = txs.find(x => x.status && x.status.block_time && Array.isArray(x.vin) && x.vin.some(v => v.prevout && v.prevout.scriptpubkey_address === s.address));
          lastSpent = spend ? spend.status.block_time : null;
        } catch {}
        out[k] = { address: s.address, ok: true, balanceSats: s.confirmedBalanceSats, pendingSats: s.pendingChangeSats, txCount: s.confirmedTxCount, lastActive, lastSpentRecent: lastSpent };
      } catch (e) { out[k] = { address: a.slice(0, 90), ok: false, error: e instanceof Problem ? e.message : 'Could not be read.' }; }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  const good = out.filter(x => x.ok);
  const total = good.reduce((s, x) => s + BigInt(x.balanceSats), 0n);
  return { data: { items: out, checked: good.length, failed: out.length - good.length, totalSats: total.toString(), checkedAt: new Date().toISOString() }, source: 'Bitcoin network', cached: false };
};

// ---------- reachable Bitcoin nodes by country ----------
// A public crawler connects to every node that accepts connections. Its snapshot API gives the total and which nodes
// are on Tor; its snapshot page lists the countries with the most nodes. Nodes on Tor have no location, so they are
// counted apart and never placed on the map.
let pullNodes = async () => {
  const r = await fetch('https://bitnodes.io/api/v1/snapshots/latest/', { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' }, redirect: 'follow' });
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'Node data is not available right now.');
  return r.json();
};
let pullPage = async () => {
  const r = await fetch('https://bitnodes.io/nodes/', { signal: AbortSignal.timeout(15000), headers: { accept: 'text/html' }, redirect: 'follow' });
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'Node countries are not available right now.');
  return r.text();
};
let pullCoords = async () => {
  const r = await fetch('https://bitnodes.io/api/v1/snapshots/latest/?field=coordinates', { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' }, redirect: 'follow' });
  if (!r.ok) throw new Problem(502, 'PROVIDER_ERROR', 'Node locations are not available right now.');
  return r.json();
};
const setNodes = (f, page, coords) => { pullNodes = f; if (page) pullPage = page; if (coords) pullCoords = coords; cache.delete('nodes'); };
// "Top 10 countries ... RANK COUNTRY NODES 1 n/a 14991 (63.83%) 2 United States 2650 (11.28%) ..."
const topCountries = html => {
  const text = String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ');
  const at = text.search(/Top 10 countries/i); if (at < 0) return [];
  const part = text.slice(at, at + 2000).split(/Top 10 networks|All \(\d+\)/i)[0];
  const out = []; const re = /\b(\d{1,2}) ([A-Za-z\u00c0-\u017f][A-Za-z\u00c0-\u017f .,'()/-]{1,60}?) (\d{1,6}) \(([\d.]+)%\)/g; let m;
  while ((m = re.exec(part))) { const name = m[2].trim(); if (!/^n\/a$/i.test(name)) out.push([name, Number(m[3])]); }
  return out.slice(0, 12);
};
const nodes = async () => {
  const r = await cached('nodes', 3600000, async () => {
    const [api, page, co] = await Promise.allSettled([pullNodes(), pullPage(), pullCoords()]);
    const j = api.status === 'fulfilled' ? api.value : null;
    const all = j && j.nodes && typeof j.nodes === 'object' ? j.nodes : null;
    if (!all) throw new Problem(502, 'PROVIDER_ERROR', 'Node data is not available right now.');
    let tor = 0, total = 0;
    for (const addr of Object.keys(all)) { total++; if (/\.onion/i.test(addr)) tor++; }
    const top = page.status === 'fulfilled' ? topCountries(page.value) : [];
    const coords = co.status === 'fulfilled' && Array.isArray(co.value && co.value.coordinates) ? co.value.coordinates.filter(c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180).map(c => [c[0], c[1]]) : [];
    return { total, tor, byCountry: top, coords, at: Number.isInteger(j.timestamp) ? j.timestamp : null, height: Number.isInteger(j.latest_height) ? j.latest_height : null };
  });
  return r.value;
};

module.exports = { lnurlp, timeMachine, reserves, nodes, topCountries, setRequester, setNodes, isPrivate, safeLookup, HOST, supplyAt, _cache: cache };
