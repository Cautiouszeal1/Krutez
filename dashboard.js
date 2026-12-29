/* Krutez dashboard. Data comes from /api/btc (public Bitcoin data), /api/agent (AI) and /api/account (your saved data).
   Everything shown is fetched or typed by you: no sample numbers. Amounts are handled as integer satoshis. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const main = $('#main');
const PAGES = { overview: 'Overview', whales: 'Whale tracker', wallet: 'Wallet intelligence', analyst: 'AI analyst', tokens: 'Token intelligence', watchlists: 'Watchlists', alerts: 'Alerts', utilities: 'Utilities', settings: 'Settings' };
const TXID = /^[0-9a-fA-F]{64}$/;

// ---------- numbers ----------
const SAT = 100000000n;
const big = s => { try { return BigInt(s); } catch { return null; } };
// Exact BTC text from satoshis, with thousands separators. dp rounds half up to that many decimals.
const coin = (s, dp = 8) => {
  let v = big(s); if (v === null) return '—';
  const neg = v < 0n; if (neg) v = -v;
  if (dp < 8) { const step = 10n ** BigInt(8 - dp); v = (v + step / 2n) / step * step; }
  const w = (v / SAT).toLocaleString('en'), f = (v % SAT).toString().padStart(8, '0').slice(0, dp).replace(/0+$/, '');
  return (neg ? '−' : '') + w + (f ? '.' + f : '');
};
const short = (s, dp) => coin(s, dp ?? 4);
const toSats = t => { const s = String(t).trim().replace(/,/g, ''); if (!/^\d{1,8}(\.\d{1,8})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return BigInt(w) * SAT + BigInt(f.padEnd(8, '0')); };
const usd = n => '$' + Number(n).toLocaleString('en', { maximumFractionDigits: n < 10 ? 2 : 0 });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
const when = sec => sec ? new Date(sec * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const cut = (s, n = 8) => s && s.length > n * 2 + 1 ? s.slice(0, n) + '…' + s.slice(-n) : (s || '—');

// ---------- small UI helpers ----------
const toast = m => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; $('#toasts').append(d); setTimeout(() => d.remove(), 3800); };
const empty = m => `<div class="empty">${esc(m)}</div>`;
const pill = (t, k = '') => `<span class="pill ${k}">${esc(t)}</span>`;
const copyBtn = v => `<button type="button" class="alt copy" data-copy="${esc(v)}" aria-label="Copy ${esc(cut(v, 6))}">Copy</button>`;
const txLink = id => `<button type="button" class="linkbtn mono" data-inspect-tx="${esc(id)}" title="Inspect ${esc(id)}">${esc(cut(id, 8))}</button>`;
const addrLink = a => `<button type="button" class="linkbtn mono" data-inspect-addr="${esc(a)}" title="${esc(a)}">${esc(cut(a, 8))}</button>`;
// Only web links are made clickable, whatever the server sends.
const safeUrl = u => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
const ext = (url, t = 'Open in explorer ↗') => safeUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : '';
const busy = (el, on, text = 'Working…') => { if (!el) return; if (on) { el.dataset.t = el.innerHTML; el.disabled = true; el.innerHTML = `<span class="spin" aria-hidden="true"></span> ${esc(text)}`; } else { el.disabled = false; if (el.dataset.t) el.innerHTML = el.dataset.t; } };
const meta = m => m ? `<p class="hint">Source: ${esc(m.source)}, fetched ${esc(new Date(m.fetchedAt).toLocaleTimeString('en'))}${m.cached ? ' (from cache)' : ''}</p>` : '';

// ---------- data from the server ----------
const api = async (op, params = {}) => {
  const q = new URLSearchParams({ op, ...params });
  let r, j;
  try { r = await fetch('/api/btc?' + q, { signal: AbortSignal.timeout(25000) }); j = await r.json(); }
  catch (e) { throw Object.assign(Error(e.name === 'TimeoutError' ? 'This took too long. Try again.' : 'Could not reach Krutez. Check your connection.'), { code: 'NETWORK' }); }
  if (!j || j.ok !== true) throw Object.assign(Error((j && j.error && j.error.message) || 'Request failed (' + r.status + ').'), { code: j && j.error && j.error.code, status: r.status });
  return j;
};

// ---------- saved data: this browser, plus your account when one is logged in ----------
// The keys and shapes are the same as on the home page, so a watchlist or alert made in one place shows in the other.
const ADDR = /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/;
const S = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', N = (v, lo, hi, d = 0) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const R = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(x => x && typeof x === 'object' ? f(x) : null).filter(Boolean);
const TYPES = ['size', 'wallet', 'wake', 'above', 'below', 'fee'];
const tidy = {
  watch: v => R(v, 20, w => ADDR.test(w.a) ? { a: w.a, n: S(w.n, 30) || 'Wallet', bal: N(w.bal, 0, 21e6), base: N(w.base, 0, 21e6), label: S(w.label, 20), t: N(w.t, 0, 1e14) } : null),
  agents: v => R(v, 30, a => TYPES.includes(a.type) && (a.type !== 'wallet' || ADDR.test(a.addr)) ? { id: N(a.id, 0, 1e15), name: S(a.name, 40) || 'Agent', type: a.type, btc: N(a.btc, 0, 1e9), years: N(a.years, 1, 15, 5), addr: a.type === 'wallet' ? a.addr : '', cool: N(a.cool, 0, 1440, 1), on: a.on !== false, hook: S(a.hook, 200) } : null),
  alerts: v => R(v, 50, a => ({ n: S(a.n, 40), msg: S(a.msg, 240), t: N(a.t, 0, 1e14), id: /^[0-9a-f]{64}$/.test(a.id || '') ? a.id : '' })),
  notes: v => R(v, 50, x => /^[A-Za-z0-9]{25,90}$/.test(x.a || '') && S(x.text, 280) ? { a: x.a, text: S(x.text, 280), t: N(x.t, 0, 1e14) } : null),
  chat: v => R(v, 30, m => (m.r === 'u' || m.r === 'a') && S(m.t, 2000) ? { r: m.r, t: S(m.t, 2000), at: N(m.at, 0, 1e14) } : null)
};
const KEYS = { watch: 'krutez-watch', agents: 'krutez-agents', alerts: 'krutez-alerts', notes: 'krutez-notes', chat: 'krutez-chat' };
const read = k => { try { return tidy[k](JSON.parse(localStorage.getItem(KEYS[k])) || []); } catch { return []; } };
const prefsRead = () => { try { return JSON.parse(localStorage.getItem('krutez-prefs')) || {}; } catch { return {}; } };
const acct = { mode: 'device', user: '', rev: 0, data: null, timer: 0, busy: false, again: false };
const syncText = t => { $('#sync-text').textContent = t; };
const write = (k, v) => {
  const clean = tidy[k](v);
  try { localStorage.setItem(KEYS[k], JSON.stringify(clean)); } catch { toast('This browser would not save it. Private mode may block storage.'); }
  if (acct.mode === 'cloud') { clearTimeout(acct.timer); acct.timer = setTimeout(push, 1200); syncText('Saving to your account…'); }
  return clean;
};
const uniq = (a, b, key, n) => { const m = new Map(); [...a, ...b].forEach(x => { const k = key(x); if (!m.has(k)) m.set(k, x); }); return [...m.values()].slice(0, n); };
const snapshot = () => {
  const prefs = prefsRead();
  return { ...(acct.data || {}), prefs: Object.keys(prefs).length ? prefs : acct.data && acct.data.prefs, watch: read('watch'), agents: read('agents').map(({ hook, ...a }) => a), alerts: read('alerts'), notes: read('notes'), chat: read('chat') };
};
const merge = (x, y) => ({
  ...y, ...x,
  watch: uniq(x.watch || [], y.watch || [], w => w.a, 20),
  agents: uniq(x.agents || [], y.agents || [], a => [a.name, a.type, a.btc, a.years, a.addr].join('|'), 30),
  alerts: uniq(x.alerts || [], y.alerts || [], a => a.t + a.msg, 99).sort((a, b) => b.t - a.t).slice(0, 50),
  notes: uniq(x.notes || [], y.notes || [], n => n.a, 50),
  chat: (x.chat && x.chat.length ? x.chat : y.chat) || [], book: uniq(x.book || [], y.book || [], b => b.a, 50), ai: uniq(x.ai || [], y.ai || [], a => a.name, 20)
});
const apply = d => {
  const hooks = Object.fromEntries(read('agents').map(a => [a.id, a.hook]));
  for (const k of ['watch', 'alerts', 'notes', 'chat']) if (Array.isArray(d[k])) try { localStorage.setItem(KEYS[k], JSON.stringify(tidy[k](d[k]))); } catch {}
  if (Array.isArray(d.agents)) try { localStorage.setItem(KEYS.agents, JSON.stringify(tidy.agents(d.agents.map(a => ({ ...a, hook: hooks[a.id] || '' }))))); } catch {}
};
const accountCall = async body => {
  const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(j.error || 'The account did not answer.'), { status: r.status, d: j });
  return j;
};
async function push() {
  if (acct.mode !== 'cloud') return;
  if (acct.busy) { acct.again = true; return; }
  acct.busy = true;
  try {
    const data = snapshot();
    const r = await accountCall({ action: 'save', user: acct.user, rev: acct.rev, data });
    acct.rev = r.rev; acct.data = data; syncText('Saved to your account (' + acct.user + ')');
  } catch (e) {
    if (e.status === 409 && e.d && e.d.data) { acct.rev = e.d.rev; const m = merge(snapshot(), e.d.data); apply(m); acct.data = e.d.data; acct.again = true; }
    else if (e.status === 401) { acct.mode = 'device'; syncText('Logged out. Saved on this device only.'); }
    else { syncText('Not saved to your account yet. Retrying…'); clearTimeout(acct.timer); acct.timer = setTimeout(push, 15000); }
  }
  acct.busy = false;
  if (acct.again) { acct.again = false; push(); }
}
const startAccount = async () => {
  try {
    const r = await fetch('/api/account', { signal: AbortSignal.timeout(15000) }), j = await r.json();
    if (j.ready && j.user) {
      acct.mode = 'cloud'; acct.user = j.wallet ? cut(j.wallet.address, 6) : j.user; acct.rev = j.rev; acct.data = j.data || {};
      const m = merge(snapshot(), acct.data); apply(m); syncText('Saved to your account (' + acct.user + ')');
      push(); render();
    } else syncText(j.ready ? 'Saved on this device. Log in on the home page to sync.' : 'Saved on this device');
  } catch { syncText('Saved on this device'); }
};

// ---------- state ----------
const st = {
  page: 'overview', net: null, netMeta: null, price: null, priceMeta: null, health: null,
  whales: null, whalesMeta: null, whaleErr: '', wmin: '', wblocks: '1', wq: '', wsort: 'size',
  wallet: null, walletTxs: [], walletNext: null, walletMeta: null, walletErr: '',
  tx: null, txMeta: null, txErr: '', ai: null, aiBusy: false, ruleMsg: ''
};
const defaultMin = () => { const m = Number(prefsRead().min); return [1, 10, 100, 1000].includes(m) ? String(Math.max(m, 10)) : '100'; };
st.wmin = defaultMin();

// ---------- loaders ----------
const loadNet = async () => { try { const r = await api('network'); st.net = r.data; st.netMeta = r.meta; } catch (e) { st.net = null; st.netErr = e.message; } };
const loadMk = async () => { const [m, f] = await Promise.allSettled([api('market'), api('sentiment')]); st.mk = m.status === 'fulfilled' ? m.value.data : null; st.fng = f.status === 'fulfilled' ? f.value.data.now : null; st.mkTried = true; };
const csv = (name, rows) => { const q = v => { const x = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(',')).join('\n') + '\n'], { type: 'text/csv' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
const cmpUsd = v => v == null ? '—' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : usd(v);
const loadPrice = async () => { try { const r = await api('price'); st.price = r.data; st.priceMeta = r.meta; st.priceErr = ''; } catch (e) { st.price = null; st.priceErr = e.message; } };
const loadHealth = async () => {
  try { const r = await api('health'); st.health = r.data; } catch (e) { st.health = null; }
  const on = st.health && st.health.bitcoin === 'online';
  $('#net-dot').className = 'dot ' + (on ? 'on' : 'off');
  $('#net-text').textContent = on ? 'Bitcoin data live, block ' + Number(st.health.height).toLocaleString('en') : 'Bitcoin data unavailable';
};
const loadWhales = async () => {
  st.whaleErr = '';
  try { const r = await api('whales', { minBtc: st.wmin, blocks: st.wblocks }); st.whales = r.data; st.whalesMeta = r.meta; }
  catch (e) { st.whales = null; st.whaleErr = e.message; }
};
const loadAi = async () => { if (st.ai) return; try { const j = await (await fetch('/api/agent', { signal: AbortSignal.timeout(15000) })).json(); st.ai = { ready: !!j.ready }; } catch { st.ai = { ready: false, error: true }; } };

// ---------- pages ----------
const head = (title, text, actions = '') => `<div class="head"><div><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}</div><div class="row">${actions}</div></div>`;
const stat = (k, v, s) => `<div class="card stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;

const whaleRows = (items, compact) => {
  if (!items || !items.length) return empty('No transactions this size in the blocks read. Lower the minimum or read more blocks.');
  return `<div class="tw"><table><thead><tr><th>Transaction</th><th>Block</th><th class="num">Total output (BTC)</th>${compact ? '' : '<th class="num">Largest output</th><th class="num">Back to sender</th><th class="num">Sent to others</th><th class="num">Fee (sats)</th><th class="num">In / out</th>'}</tr></thead><tbody>${items.map(t => `<tr><td>${txLink(t.txid)}</td><td>${t.blockHeight ? Number(t.blockHeight).toLocaleString('en') : 'Pending'}</td><td class="num" title="${esc(coin(t.totalOutSats))} BTC">${short(t.totalOutSats, 2)}</td>${compact ? '' : t.detailed ? `<td class="num">${short(t.largestOutputSats, 2)}</td><td class="num">${short(t.returnedToSenderSats, 2)}</td><td class="num">${short(t.sentToOthersSats, 2)}</td><td class="num">${t.feeSats ? Number(t.feeSats).toLocaleString('en') : '—'}</td><td class="num">${t.inputCount} / ${t.outputCount}</td>` : `<td class="num muted" colspan="5">Not read in full. Inspect for details.</td>`}</tr>`).join('')}</tbody></table></div>`;
};
const METHOD = 'Total output is every output of one transaction added up once. It often includes change, so it is not one payment from one person to another. "Back to sender" is change that went to an address that also paid in. "Sent to others" is the rest, and may still hold change sent to a new address.';

const pages = {
  overview() {
    const n = st.net, p = st.price, w = st.whales, watch = read('watch');
    const top = w ? w.items.slice(0, 8) : [];
    const max = top.reduce((m, t) => { const v = big(t.totalOutSats) || 0n; return v > m ? v : m; }, 1n);
    return head('Bitcoin at a glance', 'Live figures from the Bitcoin network. Each number shows where it came from.', `<button type="button" class="alt" data-act="refresh">↻ Refresh</button>`) +
      `<div class="grid g4">${stat('BTC price', p ? usd(p.usd) : '—', p ? (p.sources.length === 2 ? `Average of two independent sources${p.spreadPercent > 1 ? ', which differ by ' + p.spreadPercent.toFixed(1) + '%' : ''}` : 'From one source') : esc(st.priceErr || 'Loading…'))}
      ${stat('Latest block', n ? Number(n.height).toLocaleString('en') : '—', n && n.mempool ? Number(n.mempool.count).toLocaleString('en') + ' transactions waiting' : esc(st.netErr || 'Loading…'))}
      ${stat('Next-block fee', n && n.fees ? n.fees.fastest + ' sat/vB' : '—', n && n.fees ? 'About an hour: ' + n.fees.hour + ' sat/vB' : '')}
      ${stat('Next difficulty change', n && n.difficulty && typeof n.difficulty.estimatedChangePercent === 'number' ? (n.difficulty.estimatedChangePercent > 0 ? '+' : '') + n.difficulty.estimatedChangePercent.toFixed(2) + '%' : '—', n && n.difficulty ? 'Estimate, ' + Number(n.difficulty.remainingBlocks).toLocaleString('en') + ' blocks to go' : '')}</div>
      ${st.mk || st.fng ? `<div class="grid g4 mt">${stat('Market cap', st.mk ? cmpUsd(st.mk.marketCapUsd) : '—', st.mk && st.mk.change.h24 != null ? (st.mk.change.h24 >= 0 ? '+' : '') + st.mk.change.h24.toFixed(2) + '% in 24 hours' : '')}${stat('Traded in 24 hours', st.mk ? cmpUsd(st.mk.volume24hUsd) : '—', st.mk && st.mk.athUsd ? 'All-time high ' + usd(st.mk.athUsd) : '')}${stat('Bitcoin dominance', st.mk && st.mk.global && st.mk.global.dominancePercent != null ? st.mk.global.dominancePercent.toFixed(1) + '%' : '—', 'Share of the value of all crypto')}${stat('Fear & Greed', st.fng ? st.fng.value + ' / 100' : '—', st.fng ? esc(st.fng.label) + '. Fear & Greed Index by Alternative.me' : '')}</div><p class="hint">Market cap, volume and dominance: data provided by CoinGecko. <a href="/markets">Open Bitcoin markets</a> for the chart, exchanges and futures.</p>` : ''}
      <div class="grid wide mt">
        <section class="card"><div class="card-head"><h3>Largest transactions in the latest block</h3><a class="btn alt small" href="#whales">Open whale tracker</a></div>
          ${st.whaleErr ? `<div class="note bad">${esc(st.whaleErr)}</div>` : !w ? '<p class="loading"><span class="spin"></span> Reading the latest block…</p>' : top.length ? `<div class="bars" role="list">${top.map(t => { const v = big(t.totalOutSats) || 0n; return `<div class="bar" role="listitem"><span>${txLink(t.txid)}</span><span class="track"><span class="fill" style="width:${Math.max(2, Number(v * 100n / max))}%"></span></span><span class="num">${short(t.totalOutSats, 1)} BTC</span></div>`; }).join('')}</div><p class="hint">Total output of each transaction of ${esc(st.wmin)} BTC or more, block ${esc(w.blocks.map(b => b.height.toLocaleString('en')).join(', '))}. Total output includes change.</p>` : empty('No transaction of ' + st.wmin + ' BTC or more in the latest block.')}
        </section>
        <section class="card"><h3>Look something up</h3>
          <form data-form="quick"><div class="field"><label for="q-in">Bitcoin address or transaction ID</label><input id="q-in" name="q" autocomplete="off" spellcheck="false" placeholder="bc1… or a 64-character ID" required></div><button type="submit">Look up</button></form>
          <div class="out"><div class="kv"><b>Watched wallets</b><span>${watch.length} of 20</span></div><div class="kv"><b>Alert rules</b><span>${read('agents').length}</span></div><div class="kv"><b>Alerts received</b><span>${read('alerts').length}</span></div></div>
        </section>
      </div>
      <section class="card mt"><h3>What works today</h3><div class="grid g3">
        ${[['Bitcoin transactions, wallets and blocks', st.health ? (st.health.bitcoin === 'online' ? 'Live' : 'Unavailable') : 'Checking', st.health && st.health.bitcoin === 'online' ? 'good' : 'warn'],
           ['Analyst', st.health ? (st.health.ai === 'configured' ? 'AI on' : 'Built-in, no key needed') : 'Checking', st.health ? 'good' : ''],
           ['Saved data', st.health ? (st.health.accountsStorage === 'server' ? 'Synced to accounts' : 'Kept in this browser') : 'Checking', st.health && st.health.accountsStorage === 'server' ? 'good' : ''],
           ['Ethereum and Solana tokens', 'Live, from the blockchain', 'good'], ['Token prices', 'Live when listed', 'good'], ['Alerts while this page is closed', 'Not available yet', 'warn']]
          .map(([a, b, k]) => `<div class="kv"><b>${esc(a)}</b><span>${pill(b, k)}</span></div>`).join('')}</div></section>`;
  },

  whales() {
    const w = st.whales;
    let items = w ? [...w.items] : [];
    const q = st.wq.trim().toLowerCase();
    if (q) items = items.filter(t => t.txid.includes(q));
    const by = { size: (a, b) => big(b.totalOutSats) > big(a.totalOutSats) ? 1 : -1, largest: (a, b) => (big(b.largestOutputSats || '0') > big(a.largestOutputSats || '0') ? 1 : -1), others: (a, b) => (big(b.sentToOthersSats || '0') > big(a.sentToOthersSats || '0') ? 1 : -1), newest: (a, b) => (b.blockHeight || 1e9) - (a.blockHeight || 1e9) };
    items.sort(by[st.wsort] || by.size);
    return head('Whale tracker', 'Large transactions in the newest Bitcoin blocks. The largest 12 are read in full.', `<button type="button" class="alt" data-act="whales-reload">↻ Refresh</button>${w && w.items.length ? '<button type="button" class="alt" data-act="whales-csv">Download CSV</button>' : ''}`) +
      `<section class="card"><form data-form="whales" class="grid g4">
        <div class="field"><label for="w-min">Minimum total output (BTC)</label><input id="w-min" name="min" inputmode="decimal" value="${esc(st.wmin)}" required></div>
        <div class="field"><label for="w-blocks">Blocks to read</label><select id="w-blocks" name="blocks">${['1', '2', '3'].map(b => `<option value="${b}"${st.wblocks === b ? ' selected' : ''}>Latest ${b === '1' ? 'block' : b + ' blocks'}</option>`).join('')}</select></div>
        <div class="field"><label for="w-sort">Sort by</label><select id="w-sort" name="sort" data-live="wsort">${[['size', 'Total output'], ['largest', 'Largest single output'], ['others', 'Sent to others'], ['newest', 'Newest block']].map(([v, t]) => `<option value="${v}"${st.wsort === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label for="w-q">Find a transaction ID</label><input id="w-q" data-live="wq" value="${esc(st.wq)}" placeholder="Part of an ID" autocomplete="off" spellcheck="false"></div>
        <div><button type="submit">Apply</button></div></form>
        <div class="note info">${esc(METHOD)}</div>
        <div id="whale-table">${st.whaleErr ? `<div class="note bad">${esc(st.whaleErr)}</div>` : !w ? '<p class="loading"><span class="spin"></span> Reading blocks…</p>' : `<p class="hint">${w.matched} transaction${w.matched === 1 ? '' : 's'} of ${esc(st.wmin)} BTC or more in block ${esc(w.blocks.map(b => b.height.toLocaleString('en')).join(', '))}${w.complete ? '' : '. Some blocks could not be read in full'}${q ? `, ${items.length} matching “${esc(q)}”` : ''}.</p>` + whaleRows(items) + meta(st.whalesMeta)}</div></section>`;
  },

  wallet() {
    const w = st.wallet, notes = read('notes'), note = w && notes.find(x => x.a === w.address), watched = w && read('watch').some(x => x.a === w.address);
    const txs = st.walletTxs;
    const times = txs.filter(t => t.blockTime).map(t => t.blockTime);
    return head('Wallet intelligence', 'Look up any Bitcoin address: balance, history and activity. Krutez never says who owns an address.', w ? `<a class="btn alt" href="/explorer#/address/${encodeURIComponent(w.address)}">Full history in the explorer</a>` : '') +
      `<section class="card"><form data-form="wallet" class="row"><div class="field" style="flex:1;margin:0"><label for="w-addr">Bitcoin address</label><input id="w-addr" name="address" value="${esc(w ? w.address : '')}" placeholder="bc1…, 1… or 3…" autocomplete="off" spellcheck="false" required></div><button type="submit">Look up</button></form>
      ${st.walletErr ? `<div class="note bad mt">${esc(st.walletErr)}</div>` : ''}</section>` +
      (!w ? `<div class="mt">${empty('Enter an address to see its balance and history.')}</div>` :
      `<div class="grid g4 mt">${stat('Balance', coin(w.balanceSats) + ' BTC', big(w.pendingChangeSats) ? 'Includes ' + coin(w.pendingChangeSats) + ' BTC pending' : 'Confirmed')}
        ${stat('Total received', short(w.totalReceivedSats) + ' BTC', 'All confirmed payments in')}
        ${stat('Total sent', short(w.totalSentSats) + ' BTC', 'All confirmed spends')}
        ${stat('Transactions', (w.confirmedTxCount + w.pendingTxCount).toLocaleString('en'), w.pendingTxCount ? w.pendingTxCount + ' pending' : 'All confirmed')}</div>
      <div class="grid wide mt"><section class="card"><div class="card-head"><h3>History</h3><span class="hint">${txs.length} loaded${times.length ? ', ' + esc(when(Math.min(...times)).split(',')[0]) + ' to ' + esc(when(Math.max(...times)).split(',')[0]) : ''}</span></div>
        ${txs.length ? `<div class="tw"><table><thead><tr><th>Transaction</th><th>When</th><th class="num">Change to this address (BTC)</th><th>Status</th></tr></thead><tbody>${txs.map(t => `<tr><td>${txLink(t.txid)}</td><td>${t.blockTime ? esc(when(t.blockTime)) : 'Pending'}</td><td class="num">${t.netSats === null ? '<span class="muted" title="An input value was missing">Unknown</span>' : (big(t.netSats) > 0n ? '+' : '') + coin(t.netSats)}</td><td>${t.confirmed ? pill(t.confirmations + ' confirmations', 'good') : pill('Pending', 'warn')}</td></tr>`).join('')}</tbody></table></div>` : empty('No transactions yet.')}
        ${st.walletNext ? `<button type="button" class="alt mt" data-act="wallet-more">Load older transactions</button>` : ''}${meta(st.walletMeta)}</section>
        <section class="card"><h3>This address</h3><p class="mono wrap">${esc(w.address)} ${copyBtn(w.address)}</p>
          <div class="row">${watched ? pill('In your watchlist', 'good') : `<button type="button" data-act="watch-this">☆ Add to watchlist</button>`}${safeUrl(w.explorer) ? `<a class="btn alt" href="${esc(w.explorer)}" target="_blank" rel="noopener noreferrer">Explorer ↗</a>` : ''}</div>
          <form data-form="note" class="mt"><div class="field"><label for="n-text">Private note</label><textarea id="n-text" name="text" maxlength="280" placeholder="Only you can see this">${esc(note ? note.text : '')}</textarea><p class="hint">Saved ${acct.mode === 'cloud' ? 'to your account' : 'on this device'}. 280 characters at most.</p></div><div class="row"><button type="submit">Save note</button>${note ? '<button type="button" class="alt" data-act="note-del">Delete note</button>' : ''}</div></form>
          <p class="hint mt">Owner names are never guessed. A label you add is your own note, not a fact about the address.</p></section></div>`);
  },

  analyst() {
    const chat = read('chat'), ai = st.ai;
    const can = ai && !st.aiBusy;
    return head('AI analyst', 'Ask about a Bitcoin transaction or address. Krutez fetches the real data first and answers only from it, with sources.', chat.length ? `<button type="button" class="alt" data-act="chat-clear">Clear conversation</button>` : '') +
      (!ai ? '<p class="loading"><span class="spin"></span> Checking the analyst…</p>' : ai.ready ? `<div class="note good">AI analyst on. Answers come from an AI that reads only the data Krutez fetched.</div>` : `<div class="note info">Built-in analyst. No AI key is set, so answers come from fixed rules applied to the real data. They are exact, but shorter than an AI's.</div>`) +
      `<section class="card chat"><div class="log" id="log">${chat.length ? chat.map(m => `<div class="msg ${m.r}">${esc(m.t)}</div>`).join('') : `<div class="msg">Paste a transaction ID or a Bitcoin address in your question, for example: “What happened in this transaction? …” I answer only from data Krutez fetches, and I say when the data can’t answer.</div>`}${st.aiBusy ? '<div class="msg"><span class="spin"></span> Fetching the data and thinking…</div>' : ''}</div>
      <form data-form="ask" class="compose"><label class="sr" for="ask-in">Your question</label><input id="ask-in" name="q" maxlength="600" placeholder="Ask about a transaction ID or address" autocomplete="off" ${can ? '' : 'disabled'} required><button type="submit" ${can ? '' : 'disabled'}>Ask</button></form>
      <p class="hint">Never paste a seed phrase or private key. Krutez blocks them before anything is sent.</p></section>`;
  },

  tokens() {
    return head('Token intelligence', 'Look up an Ethereum or Solana token. Its facts are read straight from the blockchain.') +
      `<div class="note info">Supply and decimals come from the blockchain through free public nodes. The price comes from CoinGecko when the token is listed there. Holders and liquidity are not shown yet. Bitcoin has no tokens like these.</div>
      <section class="card"><form data-form="token" class="grid g3"><div class="field"><label for="t-net">Network</label><select id="t-net" name="network"><option value="ethereum">Ethereum</option><option value="solana">Solana</option></select></div>
      <div class="field"><label for="t-addr">Token contract or mint address</label><input id="t-addr" name="address" maxlength="64" autocomplete="off" spellcheck="false" placeholder="0x… or a Solana mint address" required></div><div class="field" style="align-self:end"><button type="submit">Check</button></div></form><div id="token-out"></div></section>`;
  },

  watchlists() {
    const list = read('watch');
    return head('Watchlists', 'Keep up to 20 Bitcoin addresses in one place. The same list shows on the home page.', list.length ? `<button type="button" class="alt" data-act="watch-refresh">↻ Refresh balances</button><button type="button" class="alt" data-act="watch-csv">Download CSV</button>` : '') +
      (list.length ? `<div class="grid g3">${stat('Watched wallets', list.length + ' of 20', '')}${stat('Total balance', list.reduce((s, w) => s + (Number(w.bal) || 0), 0).toLocaleString('en', { maximumFractionDigits: 8 }) + ' BTC', st.price ? usd(list.reduce((s, w) => s + (Number(w.bal) || 0), 0) * st.price.usd) + ' at the live price' : '')}${stat('Largest', (() => { const m = list.reduce((a, w) => (Number(w.bal) || 0) > (Number(a && a.bal) || 0) ? w : a, null); return m ? esc(m.n || 'Wallet') : '—'; })(), '')}</div>` : '') +
      `<section class="card"><form data-form="watch-add" class="grid g3"><div class="field"><label for="wa-a">Bitcoin address</label><input id="wa-a" name="address" autocomplete="off" spellcheck="false" placeholder="bc1…, 1… or 3…" required></div><div class="field"><label for="wa-n">Name</label><input id="wa-n" name="name" maxlength="30" placeholder="For example: Cold storage"></div><div class="field" style="align-self:end"><button type="submit" ${list.length >= 20 ? 'disabled' : ''}>Add to watchlist</button></div></form>
      ${list.length ? `<div class="tw"><table><thead><tr><th>Name</th><th>Address</th><th class="num">Balance (BTC)</th><th class="num">Change since added</th><th>Added</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${list.map((w, i) => { const d = w.bal - w.base; return `<tr><td>${esc(w.n)}</td><td>${addrLink(w.a)}</td><td class="num">${w.t ? w.bal.toLocaleString('en', { maximumFractionDigits: 8 }) : '—'}</td><td class="num">${w.t && Math.abs(d) > 1e-9 ? (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString('en', { maximumFractionDigits: 8 }) : w.t ? 'No change' : '—'}</td><td>${w.t ? esc(ago(w.t)) : '—'}</td><td class="row"><button type="button" class="alt small" data-inspect-addr="${esc(w.a)}">Inspect</button><button type="button" class="alt small" data-act="watch-rm" data-i="${i}" aria-label="Remove ${esc(w.n)}">Remove</button></td></tr>`; }).join('')}</tbody></table></div>` : empty('No watched addresses yet.')}
      <p class="hint">Balances update when you press Refresh, and on the home page while it is open. Saved ${acct.mode === 'cloud' ? 'to your account' : 'on this device'}.</p></section>`;
  },

  alerts() {
    const rules = read('agents'), events = read('alerts');
    const desc = a => ({ size: `A transaction of ${a.btc.toLocaleString('en')} BTC or more`, wallet: `${cut(a.addr, 6)} spends coins`, wake: `${a.btc.toLocaleString('en')} BTC or more moves after ${a.years} years asleep`, above: `Price rises to ${usd(a.btc)}`, below: `Price falls to ${usd(a.btc)}`, fee: `Next-block fee drops to ${a.btc} sat/vB`, move: `Price moves ${a.btc}% in 24 hours`, fear: `Fear & Greed falls to ${a.btc}`, greed: `Fear & Greed rises to ${a.btc}` })[a.type];
    return head('Alerts', 'Rules that watch Bitcoin for you. The same rules run on the home page.', (rules.length ? `<button type="button" data-act="rules-check">Check now</button>` : '') + (events.length ? `<button type="button" class="alt" data-act="alerts-csv">Download CSV</button>` : '')) +
      `<div class="note info">Rules are checked when you press “Check now”, and all the time while the home page is open. Alerts while every Krutez page is closed are not available yet.</div>
      <div class="grid wide"><section class="card"><h3>Your rules</h3>${rules.length ? `<div class="tw"><table><thead><tr><th>Name</th><th>Fires when</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${rules.map((a, i) => `<tr><td>${esc(a.name)}</td><td>${esc(desc(a))}</td><td>${a.on ? pill('On', 'good') : pill('Paused')}</td><td class="row"><button type="button" class="alt small" data-act="rule-toggle" data-i="${i}">${a.on ? 'Pause' : 'Turn on'}</button><button type="button" class="alt small" data-act="rule-rm" data-i="${i}" aria-label="Delete ${esc(a.name)}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : empty('No rules yet. Create one.')}
        ${st.ruleMsg ? `<div class="note good mt">${esc(st.ruleMsg)}</div>` : ''}</section>
      <section class="card"><h3>New rule</h3><form data-form="rule"><div class="field"><label for="r-name">Name</label><input id="r-name" name="name" maxlength="40" placeholder="For example: Big moves"></div>
        <div class="field"><label for="r-type">Fires when</label><select id="r-type" name="type" data-live="rtype">${[['size', 'A large transaction'], ['wallet', 'A wallet spends coins'], ['wake', 'Sleeping coins move (home page only)'], ['above', 'Price rises to'], ['below', 'Price falls to'], ['fee', 'Fee drops to']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
        <div class="field" id="r-amt"><label for="r-btc" id="r-btc-l">Minimum BTC</label><input id="r-btc" name="btc" inputmode="decimal" value="500"></div>
        <div class="field" id="r-years" hidden><label for="r-y">Years asleep</label><input id="r-y" name="years" inputmode="numeric" value="5"></div>
        <div class="field" id="r-addr" hidden><label for="r-a">Bitcoin address</label><input id="r-a" name="addr" autocomplete="off" spellcheck="false"></div>
        <button type="submit" ${rules.length >= 30 ? 'disabled' : ''}>Create rule</button></form></section></div>
      <section class="card mt"><div class="card-head"><h3>Alerts received</h3>${events.length ? '<button type="button" class="alt small" data-act="alerts-clear">Clear all</button>' : ''}</div>${events.length ? `<div class="tw"><table><thead><tr><th>When</th><th>Rule</th><th>What happened</th><th>Transaction</th></tr></thead><tbody>${events.map(a => `<tr><td>${esc(ago(a.t))}</td><td>${esc(a.n)}</td><td>${esc(a.msg)}</td><td>${a.id ? txLink(a.id) : '—'}</td></tr>`).join('')}</tbody></table></div>` : empty('No alerts yet.')}</section>`;
  },

  utilities() {
    const t = st.tx;
    return head('Utilities', 'Bitcoin tools that work with real data. Nothing you type here is stored.') +
      `<div class="grid g2">
      <section class="card"><div class="card-head"><h3>BTC and satoshi converter</h3>${pill('Exact', 'good')}</div>
        <div class="field"><label for="u-btc">BTC</label><input id="u-btc" data-conv="btc" inputmode="decimal" placeholder="0.00000000" autocomplete="off"></div>
        <div class="field"><label for="u-sats">Satoshis</label><input id="u-sats" data-conv="sats" inputmode="numeric" placeholder="0" autocomplete="off"></div>
        <p class="hint" id="u-conv-msg">1 BTC = 100,000,000 satoshis. Whole-number maths, so nothing is lost to rounding.</p></section>
      <section class="card"><div class="card-head"><h3>BTC and US dollar estimate</h3>${pill('Live price')}</div>
        <form data-form="usd"><div class="grid g2"><div class="field"><label for="u-pb">BTC</label><input id="u-pb" name="btc" inputmode="decimal" placeholder="1"></div><div class="field"><label for="u-pu">US dollars</label><input id="u-pu" name="usd" inputmode="decimal" placeholder="1000"></div></div><button type="submit">Estimate</button></form>
        <div id="usd-out" class="out muted">Fill in one box. The price is fetched when you press Estimate.</div></section>
      <section class="card"><div class="card-head"><h3>Address checker</h3>${pill('Checks the checksum')}</div>
        <form data-form="check-addr"><div class="field"><label for="u-a">Address</label><input id="u-a" name="address" autocomplete="off" spellcheck="false" required></div><button type="submit">Check</button></form><div id="addr-out" class="out muted">Finds typos before you send anything. A valid address can still belong to a scammer.</div></section>
      <section class="card"><div class="card-head"><h3>Transaction ID checker</h3></div>
        <form data-form="check-txid"><div class="field"><label for="u-t">Transaction ID</label><input id="u-t" name="txid" autocomplete="off" spellcheck="false" required></div><button type="submit">Check</button></form><div id="txid-out" class="out muted">A transaction ID is 64 characters, 0-9 and a-f.</div></section>
      <section class="card"><div class="card-head"><h3>Wallet lookup</h3>${pill('Live')}</div>
        <form data-form="u-wallet"><div class="field"><label for="u-w">Bitcoin address</label><input id="u-w" name="address" autocomplete="off" spellcheck="false" required></div><button type="submit">Look up</button></form><div id="u-wallet-out" class="out muted">Shows the balance and the latest transactions.</div></section>
      <section class="card" id="inspector"><div class="card-head"><h3>Transaction inspector</h3>${pill('Live')}</div>
        <form data-form="tx"><div class="field"><label for="u-tx">Transaction ID</label><input id="u-tx" name="txid" value="${esc(t ? t.txid : '')}" autocomplete="off" spellcheck="false" required></div><button type="submit">Inspect</button></form>
        ${st.txErr ? `<div class="note bad mt">${esc(st.txErr)}</div>` : ''}${t ? '' : '<div class="out muted">Shows inputs, outputs, fee and confirmations.</div>'}</section>
      </div>${t ? txDetail(t) : ''}
      <section class="card mt"><h3>More tools in the explorer</h3><div class="grid g3">${[['/explorer#/tools/stuck','Fix a stuck payment'],['/explorer#/tools/lightning','Read a Lightning invoice'],['/explorer#/tools/message','Check a signed message'],['/explorer#/tools/health','Wallet health check'],['/explorer#/tools/timing','Best time to send'],['/markets#alerts','Price alerts']].map(([h, l]) => `<a class="btn alt" href="${h}">${l}</a>`).join('')}</div></section>`;
  },

  settings() {
    const p = prefsRead(), h = st.health;
    return head('Settings', 'Look, defaults and the state of each data connection.') +
      `<div class="grid g2"><section class="card"><h3>Look and defaults</h3><form data-form="prefs">
        <div class="field"><label for="s-look">Colours</label><select id="s-look" name="look">${[['ash', 'Ash'], ['paper', 'Paper'], ['night', 'Night']].map(([v, t]) => `<option value="${v}"${(p.look || 'ash') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label for="s-min">Default whale minimum</label><select id="s-min" name="min">${[10, 100, 1000].map(v => `<option value="${v}"${Number(st.wmin) === v ? ' selected' : ''}>${v.toLocaleString('en')} BTC</option>`).join('')}</select></div>
        <button type="submit">Save</button></form><p class="hint">Shared with the home page.</p></section>
      <section class="card"><div class="card-head"><h3>Connections</h3><button type="button" class="alt small" data-act="health">Check again</button></div>
        ${h ? [['Bitcoin data', h.bitcoin === 'online' ? 'Live' : 'Unavailable', h.bitcoin === 'online' ? 'good' : 'bad'], ['Your saved data', acct.mode === 'cloud' ? 'Synced to your account' : h.accountsStorage === 'server' ? 'This device (log in to sync)' : 'This device', acct.mode === 'cloud' ? 'good' : ''], ['Analyst', h.ai === 'configured' ? 'AI on' : 'Built-in (add an AI key for longer answers)', 'good'], ['Ethereum tokens', 'Live, public nodes', 'good'], ['Solana tokens', 'Live, public nodes', 'good'], ['Token prices', 'CoinGecko, when listed', 'good']].map(([a, b, k]) => `<div class="kv"><b>${a}</b><span>${pill(b, k)}</span></div>`).join('') : '<p class="loading"><span class="spin"></span> Checking…</p>'}</section>
      <section class="card"><h3>Your data</h3><p class="muted">Notes and the AI conversation are saved ${acct.mode === 'cloud' ? 'to your account' : 'in this browser'}. Watchlists and alert rules are shared with the home page.</p><button type="button" class="alt" data-act="wipe">Delete my notes and AI conversation</button></section>
      <section class="card"><h3>Safety</h3><p class="muted">Krutez only needs public addresses and transaction IDs. Never type a seed phrase, private key or exchange password into any website. Server keys stay in the hosting settings and never reach this page.</p></section></div>`;
  }
};

const txDetail = t => `<section class="card mt" id="txd" tabindex="-1"><div class="card-head"><h3>Transaction</h3><div class="row">${copyBtn(t.txid)}${ext('https://krutez.com/explorer#/tx/' + t.txid)}</div></div>
  <p class="mono wrap">${esc(t.txid)}</p>
  <div class="grid g4">${stat('Status', t.confirmed ? t.confirmations.toLocaleString('en') + ' confirmations' : 'Pending', t.confirmed ? 'Block ' + Number(t.blockHeight).toLocaleString('en') + ', ' + esc(when(t.blockTime)) : 'Not in a block yet')}
  ${stat('Total output', coin(t.totalOutSats) + ' BTC', t.outputCount + ' output' + (t.outputCount === 1 ? '' : 's'))}
  ${stat('Fee', t.feeSats === null ? 'Unknown' : Number(t.feeSats).toLocaleString('en') + ' sats', t.feeRate ? t.feeRate.toFixed(1) + ' sat/vB' : t.coinbase ? 'Miner reward: no fee' : 'An input value is missing')}
  ${stat('Sent to others', coin(t.sentToOthersSats) + ' BTC', big(t.returnedToSenderSats) ? coin(t.returnedToSenderSats) + ' BTC went back to the sender' : 'No change back to a paying address')}</div>
  <div class="grid g2 mt"><div><h3>Inputs (${t.inputCount})</h3><div class="tw"><table><thead><tr><th>From</th><th class="num">BTC</th></tr></thead><tbody>${t.inputs.slice(0, 60).map(i => `<tr><td>${i.coinbase ? 'New coins (miner reward)' : i.address ? addrLink(i.address) : '<span class="muted">Unknown</span>'}</td><td class="num">${i.valueSats === null ? '—' : coin(i.valueSats)}</td></tr>`).join('')}</tbody></table></div>${t.inputCount > 60 ? `<p class="hint">First 60 of ${t.inputCount}.</p>` : ''}</div>
  <div><h3>Outputs (${t.outputCount})</h3><div class="tw"><table><thead><tr><th>To</th><th class="num">BTC</th></tr></thead><tbody>${t.outputs.slice(0, 60).map(o => `<tr><td>${o.address ? addrLink(o.address) : '<span class="muted">' + esc(o.type || 'No address') + '</span>'} ${o.toPayer ? pill('Back to sender') : ''}</td><td class="num">${coin(o.valueSats)}</td></tr>`).join('')}</tbody></table></div>${t.outputCount > 60 ? `<p class="hint">First 60 of ${t.outputCount}.</p>` : ''}</div></div>
  <p class="hint">${esc(METHOD)}</p>${meta(st.txMeta)}</section>`;

const num = (v, d = 2) => Number(v).toLocaleString('en', { maximumFractionDigits: d });
const tokenCard = (t, m) => {
  const p = t.price || {};
  const priceRow = p.status === 'listed' ? `<div class="kv"><b>Price</b><span>$${Number(p.usd).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: p.usd < 1 ? 6 : p.usd < 10 ? 4 : 2 })}${p.change24hPercent !== null ? ` (${p.change24hPercent > 0 ? '+' : ''}${p.change24hPercent.toFixed(2)}% in 24 h)` : ''}</span></div>${p.marketCapUsd ? `<div class="kv"><b>Market value</b><span>$${num(p.marketCapUsd, 0)}</span></div>` : ''}${p.volume24hUsd ? `<div class="kv"><b>Traded in 24 h</b><span>$${num(p.volume24hUsd, 0)}</span></div>` : ''}`
    : `<div class="kv"><b>Price</b><span>${p.status === 'not listed' ? 'Not listed on CoinGecko' : p.status === 'busy' ? 'Price service busy. Try again soon.' : 'Not available right now'}</span></div>`;
  const auth = t.authorities ? `<div class="kv"><b>More can be created</b><span>${t.authorities.canMintMore ? pill('Yes', 'warn') + ' <span class="mono">' + esc(cut(t.authorities.mint, 5)) + '</span>' : pill('No', 'good')}</span></div><div class="kv"><b>Holders can be frozen</b><span>${t.authorities.canFreeze ? pill('Yes', 'warn') : pill('No', 'good')}</span></div>` : '';
  return `<div class="out"><div class="card-head"><h3>${esc(t.name || (t.network === 'solana' ? 'Solana token' : 'Token'))}${t.symbol ? ' (' + esc(t.symbol) + ')' : ''}</h3><div class="row">${copyBtn(t.address)}${ext(t.explorer)}</div></div>
    <div class="kv"><b>Network</b><span>${t.network === 'ethereum' ? 'Ethereum' : 'Solana'}, ${esc(t.standard)}</span></div>
    <div class="kv"><b>Address</b><span class="mono wrap">${esc(t.address)}</span></div>
    <div class="kv"><b>Total supply</b><span>${t.totalSupply === null ? 'Not readable' : esc(Number(t.totalSupply) >= 1e6 ? num(t.totalSupply, 0) : t.totalSupply)}</span></div>
    <div class="kv"><b>Decimals</b><span>${t.decimals === null ? 'Not readable' : t.decimals}</span></div>${auth}${priceRow}
    <p class="hint">${t.network === 'solana' && !t.name ? 'Solana token names are not read yet. ' : ''}A real token can still be a scam: check the address on the project's own site.</p>${meta(m)}</div>`;
};

// The built-in analyst: fixed rules applied to real data, used when no AI key is set. It never guesses owners.
const builtIn = async q => {
  const ids = [...new Set((q.match(/\b[0-9a-fA-F]{64}\b/g) || []).map(x => x.toLowerCase()))].slice(0, 2);
  const addrs = [...new Set((q.match(/\b(bc1[02-9ac-hj-np-zA-HJ-NP-Z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\b/g) || []).map(a => validAddress(a)).filter(r => r.ok).map(r => r.address))].slice(0, 2);
  if (!ids.length && !addrs.length) return 'Paste a Bitcoin transaction ID (64 characters) or a Bitcoin address in your question. The built-in analyst explains only data it can look up, so it can’t answer general questions or predict prices.';
  const parts = [], used = [];
  for (const id of ids) {
    try {
      const t = (await api('tx', { txid: id })).data; used.push('Transaction ' + cut(id, 6));
      const back = big(t.returnedToSenderSats) || 0n, total = big(t.totalOutSats) || 0n;
      const largest = t.outputs.reduce((m, o) => (big(o.valueSats) > big(m.valueSats) ? o : m), t.outputs[0] || { valueSats: '0' });
      const facts = [
        t.confirmed ? `Confirmed in block ${Number(t.blockHeight).toLocaleString('en')}, ${t.confirmations.toLocaleString('en')} confirmations (${when(t.blockTime)}).` : 'Not confirmed yet: it is waiting to go into a block.',
        `${t.inputCount} input${t.inputCount === 1 ? '' : 's'} and ${t.outputCount} output${t.outputCount === 1 ? '' : 's'}. Total output: ${coin(t.totalOutSats)} BTC.`,
        t.coinbase ? 'This is a miner’s reward: new coins, with no fee.' : t.feeSats === null ? 'The fee is unknown because an input value is missing.' : `Fee: ${Number(t.feeSats).toLocaleString('en')} satoshis${t.feeRate ? ` (${t.feeRate.toFixed(1)} sat/vB)` : ''}.`,
        back ? `${coin(t.returnedToSenderSats)} BTC went back to an address that paid in (change). ${coin(t.sentToOthersSats)} BTC went to other addresses.` : `Nothing went back to an address that paid in. ${coin(t.sentToOthersSats)} BTC went to other addresses.`,
        largest && largest.address ? `Largest single output: ${coin(largest.valueSats)} BTC to ${cut(largest.address, 6)}.` : ''
      ].filter(Boolean);
      const maybe = [];
      if (t.coinbase) maybe.push('A mining pool collected its block reward.');
      else if (total && back === total) maybe.push('Everything went back to addresses that paid in. This looks like a wallet moving its own coins, not a payment to someone else.');
      else if (t.outputCount >= 20) maybe.push('Many outputs at once. Exchanges and mining pools often pay many people in one transaction. Not certain.');
      else if (t.inputCount >= 20 && t.outputCount <= 2) maybe.push('Many inputs joined into one or two outputs. Wallets do this to tidy up small amounts. Not certain.');
      else if (t.outputCount === 2 && back) maybe.push('One payment plus change: the most common shape of a Bitcoin payment.');
      else if (t.outputCount === 2) maybe.push('Two outputs: often a payment plus change sent to a new address. Which one is the change can’t be known for sure.');
      else maybe.push('The data fits more than one explanation, so none is given.');
      parts.push(`Transaction ${cut(id, 8)}\n\nFacts\n${facts.map(f => '• ' + f).join('\n')}\n\nPossible explanations\n${maybe.map(f => '• ' + f).join('\n')}`);
    } catch (e) { parts.push(`Transaction ${cut(id, 8)}: ${e.message}`); }
  }
  for (const a of addrs) {
    try {
      const [s, h] = await Promise.all([api('address', { address: a }), api('address-txs', { address: a })]); used.push('Address ' + cut(a, 6));
      const d = s.data, items = h.data.items, n = d.confirmedTxCount + d.pendingTxCount, last = items.find(x => x.blockTime);
      const facts = [`Balance: ${coin(d.balanceSats)} BTC${big(d.pendingChangeSats) ? `, including ${coin(d.pendingChangeSats)} BTC pending` : ''}.`, `Received ${coin(d.totalReceivedSats)} BTC and sent ${coin(d.totalSentSats)} BTC in ${n.toLocaleString('en')} transaction${n === 1 ? '' : 's'}.`,
        last ? `Latest confirmed activity: ${when(last.blockTime)}${last.netSats !== null ? `, a change of ${(big(last.netSats) > 0n ? '+' : '') + coin(last.netSats)} BTC` : ''}.` : 'No confirmed activity yet.'];
      const maybe = [];
      const yrs = last ? (Date.now() / 1000 - last.blockTime) / 31557600 : 0;
      if (last && yrs >= 1) maybe.push(`No confirmed activity for about ${Math.floor(yrs)} year${Math.floor(yrs) === 1 ? '' : 's'}. The coins may be in long-term storage, or the keys may be lost. Nobody can tell which from the blockchain.`);
      if (n >= 1000) maybe.push('A very busy address. Services such as exchanges often use addresses like this. Not certain.');
      if (big(d.balanceSats) === 0n && n) maybe.push('The address is empty now. Wallets usually move change to new addresses, so this is normal.');
      if (!maybe.length) maybe.push('The data fits more than one explanation, so none is given.');
      parts.push(`Address ${cut(a, 8)}\n\nFacts\n${facts.map(f => '• ' + f).join('\n')}\n\nPossible explanations\n${maybe.map(f => '• ' + f).join('\n')}`);
    } catch (e) { parts.push(`Address ${cut(a, 8)}: ${e.message}`); }
  }
  return parts.join('\n\n') + '\n\nNot known\n• Who controls these addresses. Krutez never guesses owners.\n• Whether coins sent to “other addresses” were a payment: change sent to a new address looks the same.' + (used.length ? '\n\nData fetched: ' + used.join(', ') + '. Built-in analysis, no AI.' : '');
};

// ---------- routing ----------
function render() {
  const p = st.page;
  main.innerHTML = pages[p]();
  if (p === 'alerts') ruleForm();
  if (p === 'analyst') { const l = $('#log'); if (l) l.scrollTop = l.scrollHeight; }
}
function go(page, focus) {
  if (!PAGES[page]) page = 'overview';
  st.page = page;
  $('#page-title').textContent = PAGES[page];
  document.title = PAGES[page] + ' · Krutez dashboard';
  document.querySelectorAll('.side nav a').forEach(a => { if (a.dataset.page === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  menu(false);
  render();
  window.scrollTo(0, 0);
  if (focus) main.focus({ preventScroll: true });
  if (page === 'overview' && !st.whales && !st.whaleErr) loadWhales().then(() => st.page === 'overview' && render());
  if (page === 'overview' && !st.mkTried) loadMk().then(() => st.page === 'overview' && render());
  if (page === 'whales' && !st.whales && !st.whaleErr) loadWhales().then(() => st.page === 'whales' && render());
  if (page === 'analyst' && !st.ai) loadAi().then(() => st.page === 'analyst' && render());
}
const route = () => go(location.hash.slice(1) || 'overview', true);
window.addEventListener('hashchange', route);
const menu = open => { $('#side').classList.toggle('open', open); $('#menu').setAttribute('aria-expanded', open); };
$('#menu').addEventListener('click', () => menu(!$('#side').classList.contains('open')));
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });
document.addEventListener('click', e => { if ($('#side').classList.contains('open') && !e.target.closest('#side') && !e.target.closest('#menu')) menu(false); });

// ---------- actions ----------
const validAddress = a => { const r = window.KZ ? KZ.readAddress(a) : null; if (r) return r.ok && r.chain === 'Bitcoin' ? { ok: true, address: r.address, kind: r.kind } : { ok: false, why: r.chain && r.chain !== 'Bitcoin' && r.ok ? 'That is a ' + r.chain + ' address, not Bitcoin.' : r.why || 'That is not a valid Bitcoin address.' }; return ADDR.test(a) ? { ok: true, address: a } : { ok: false, why: 'That is not a valid Bitcoin address.' }; };
const openTx = async id => {
  st.txErr = ''; st.tx = null; st.page !== 'utilities' ? (location.hash = 'utilities') : render();
  const btn = $('[data-form=tx] button'); busy(btn, true, 'Inspecting…');
  try { const r = await api('tx', { txid: id.trim() }); st.tx = r.data; st.txMeta = r.meta; }
  catch (e) { st.txErr = e.message; }
  if (st.page === 'utilities') { render(); const d = $('#txd'); if (d) d.scrollIntoView({ block: 'start' }); }
};
const openWallet = async (addr, btn) => {
  const v = validAddress(addr.trim());
  if (!v.ok) { st.walletErr = v.why; st.wallet = null; if (st.page !== 'wallet') location.hash = 'wallet'; else render(); return; }
  if (st.page !== 'wallet') location.hash = 'wallet';
  st.walletErr = ''; busy(btn || $('[data-form=wallet] button'), true, 'Looking up…');
  try {
    const [s, h] = await Promise.all([api('address', { address: v.address }), api('address-txs', { address: v.address })]);
    st.wallet = s.data; st.walletTxs = h.data.items; st.walletNext = h.data.next; st.walletMeta = s.meta;
  } catch (e) { st.walletErr = e.message; st.wallet = null; }
  render();
};
const fire = (rule, msg, id) => {
  const ev = read('alerts');
  if (ev.some(a => a.n === rule.name && (id ? a.id === id : a.msg === msg && Date.now() - a.t < 36e5))) return false;
  write('alerts', [{ n: rule.name, msg, t: Date.now(), id: id || '' }, ...ev].slice(0, 50));
  return true;
};
const checkRules = async btn => {
  const rules = read('agents').filter(a => a.on);
  busy(btn, true, 'Checking…');
  let n = 0;
  const sizes = rules.filter(a => a.type === 'size');
  if (sizes.length) {
    const min = Math.max(1, Math.min(...sizes.map(a => a.btc)));
    try {
      const r = await api('whales', { minBtc: String(min), blocks: '3' });
      for (const t of r.data.items) for (const a of sizes) if ((big(t.totalOutSats) || 0n) >= (toSats(String(a.btc)) || 0n)) if (fire(a, `Up to ${short(t.totalOutSats, 2)} BTC moved (total output, block ${t.blockHeight})`, t.txid)) n++;
    } catch (e) { toast('Large transactions: ' + e.message); }
  }
  for (const a of rules.filter(x => x.type === 'wallet')) {
    try { const r = await api('address-txs', { address: a.addr }); const t = r.data.items.find(x => x.spentSats && big(x.spentSats) > 0n); if (t && fire(a, `${cut(a.addr, 6)} spent coins${t.netSats !== null ? ', a change of ' + coin(t.netSats) + ' BTC' : ''}`, t.txid)) n++; } catch (e) { toast(a.name + ': ' + e.message); }
  }
  if (rules.some(a => ['above', 'below'].includes(a.type))) { await loadPrice(); if (st.price) for (const a of rules) if ((a.type === 'above' && st.price.usd >= a.btc) || (a.type === 'below' && st.price.usd <= a.btc)) if (fire(a, `Bitcoin is at ${usd(st.price.usd)}`)) n++; }
  if (rules.some(a => a.type === 'fee')) { await loadNet(); if (st.net && st.net.fees) for (const a of rules.filter(x => x.type === 'fee')) if (st.net.fees.fastest <= a.btc && fire(a, `Next-block fee is ${st.net.fees.fastest} sat/vB`)) n++; }
  st.ruleMsg = n ? `${n} new alert${n === 1 ? '' : 's'}.` : 'Checked. Nothing new matched your rules.' + (rules.some(a => a.type === 'wake') ? ' Sleeping-coin rules run on the home page only.' : '');
  render();
};
const ruleForm = () => {
  const s = $('#r-type'); if (!s) return;
  const t = s.value, lab = { size: 'Minimum BTC', wake: 'Minimum BTC', above: 'Price in US dollars', below: 'Price in US dollars', fee: 'Fee in sat/vB' };
  $('#r-amt').hidden = t === 'wallet'; $('#r-addr').hidden = t !== 'wallet'; $('#r-years').hidden = t !== 'wake';
  if (lab[t]) $('#r-btc-l').textContent = lab[t];
  const def = { size: 500, wake: 1, above: 100000, below: 30000, fee: 2 };
  if (def[t] !== undefined && !s.dataset.touched) $('#r-btc').value = def[t];
};

document.addEventListener('click', async e => {
  const c = e.target.closest('[data-copy]');
  if (c) { try { await navigator.clipboard.writeText(c.dataset.copy); toast('Copied'); } catch { toast('Copying is blocked in this browser. Select the text instead.'); } return; }
  const it = e.target.closest('[data-inspect-tx]'); if (it) { openTx(it.dataset.inspectTx); return; }
  const ia = e.target.closest('[data-inspect-addr]'); if (ia) { openWallet(ia.dataset.inspectAddr); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const i = Number(b.dataset.i);
  switch (b.dataset.act) {
    case 'whales-csv': { const w = st.whales; if (!w) break; const P = st.price && st.price.usd; csv('krutez-whales.csv', [['txid', 'block', 'block_time_utc', 'total_output_btc', 'largest_output_btc', 'returned_to_sender_btc', 'sent_to_others_btc', 'fee_sats', 'total_output_usd'], ...w.items.map(t => { const b = x => x == null ? '' : (Number(x) / 1e8).toFixed(8); return [t.txid, t.blockHeight ?? '', t.blockTime ? new Date(t.blockTime * 1000).toISOString() : '', b(t.totalOutSats), b(t.largestOutputSats), b(t.returnedToSenderSats), b(t.sentToOthersSats), t.feeSats ?? '', P ? Math.round(Number(t.totalOutSats) / 1e8 * P) : '']; })]); break; }
    case 'watch-csv': csv('krutez-watchlist.csv', [['name', 'address', 'balance_btc', 'added_utc'], ...read('watch').map(w => [w.n || '', w.a, w.bal ?? '', w.t ? new Date(w.t).toISOString() : ''])]); break;
    case 'alerts-csv': csv('krutez-alerts.csv', [['time_utc', 'agent', 'message', 'txid'], ...read('alerts').map(a => [new Date(a.t).toISOString(), a.n, a.msg, a.id || ''])]); break;
    case 'refresh': busy(b, true, 'Refreshing…'); st.whales = null; await Promise.all([loadNet(), loadPrice(), loadHealth(), loadWhales()]); render(); toast('Updated'); break;
    case 'whales-reload': busy(b, true, 'Refreshing…'); await loadWhales(); render(); break;
    case 'wallet-more': {
      busy(b, true, 'Loading…');
      try { const r = await api('address-txs', { address: st.wallet.address, after: st.walletNext }); const have = new Set(st.walletTxs.map(t => t.txid)); st.walletTxs.push(...r.data.items.filter(t => !have.has(t.txid))); st.walletNext = r.data.next; } catch (er) { toast(er.message); }
      render(); break;
    }
    case 'watch-this': {
      const list = read('watch'); if (list.length >= 20) { toast('The watchlist holds 20 addresses. Remove one first.'); break; }
      const bal = Number(coin(st.wallet.balanceSats).replace(/[−,]/g, ''));
      write('watch', [...list, { a: st.wallet.address, n: 'Wallet', bal, base: bal, label: '', t: Date.now() }]); toast('Added to your watchlist'); render(); break;
    }
    case 'note-del': write('notes', read('notes').filter(x => x.a !== st.wallet.address)); toast('Note deleted'); render(); break;
    case 'chat-clear': write('chat', []); render(); break;
    case 'watch-rm': { const l = read('watch'); const [gone] = l.splice(i, 1); write('watch', l); toast('Removed ' + (gone ? gone.n : '')); render(); break; }
    case 'watch-refresh': {
      busy(b, true, 'Refreshing…');
      const l = read('watch'); let bad = 0;
      for (const w of l) { try { const r = await api('address', { address: w.a }); const v = Number(coin(r.data.balanceSats).replace(/[−,]/g, '')); if (!w.t) { w.base = v; w.t = Date.now(); } w.bal = v; } catch { bad++; } }
      write('watch', l); render(); toast(bad ? `${bad} address${bad === 1 ? '' : 'es'} could not be read. Try again soon.` : 'Balances updated'); break;
    }
    case 'rule-toggle': { const l = read('agents'); if (l[i]) l[i].on = !l[i].on; write('agents', l); render(); break; }
    case 'rule-rm': { const l = read('agents'); const [g] = l.splice(i, 1); write('agents', l); toast('Deleted ' + (g ? g.name : '')); render(); break; }
    case 'rules-check': await checkRules(b); break;
    case 'alerts-clear': if (confirm('Delete every alert in the list? Your rules stay.')) { write('alerts', []); render(); } break;
    case 'health': busy(b, true, 'Checking…'); await loadHealth(); render(); break;
    case 'wipe': if (confirm('Delete your notes and AI conversation? This can\'t be undone.')) { write('notes', []); write('chat', []); toast('Deleted'); render(); } break;
  }
});

document.addEventListener('input', e => {
  const l = e.target.dataset.live;
  if (l === 'wq') { st.wq = e.target.value; const x = $('#whale-table'); if (x) { const pos = e.target.selectionStart; render(); const n = $('#w-q'); n.focus(); n.setSelectionRange(pos, pos); } }
  const cv = e.target.dataset.conv;
  if (cv) {
    const v = e.target.value.trim(), msg = $('#u-conv-msg');
    if (!v) { (cv === 'btc' ? $('#u-sats') : $('#u-btc')).value = ''; return; }
    if (cv === 'btc') { const s = toSats(v); if (s === null) { msg.textContent = 'Use a number with up to 8 decimals, like 0.015.'; return; } if (s > 2100000000000000n) { msg.textContent = 'Only 21,000,000 BTC will ever exist.'; return; } $('#u-sats').value = s.toLocaleString('en'); msg.textContent = coin(s.toString()) + ' BTC = ' + s.toLocaleString('en') + ' satoshis'; }
    else { const raw = v.replace(/[,\s_]/g, ''); if (!/^\d{1,16}$/.test(raw)) { msg.textContent = 'Satoshis are whole numbers, like 150000.'; return; } const s = BigInt(raw); if (s > 2100000000000000n) { msg.textContent = 'Only 21,000,000 BTC will ever exist.'; return; } $('#u-btc').value = coin(s.toString()).replace(/,/g, ''); msg.textContent = s.toLocaleString('en') + ' satoshis = ' + coin(s.toString()) + ' BTC'; }
  }
});
document.addEventListener('change', e => {
  const l = e.target.dataset.live;
  if (l === 'wsort') { st.wsort = e.target.value; render(); }
  if (l === 'rtype') ruleForm();
  if (e.target.id === 'r-btc') e.target.closest('form').querySelector('#r-type').dataset.touched = '1';
});

document.addEventListener('submit', async e => {
  const f = e.target.closest('form'); if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f)), btn = f.querySelector('button[type=submit]');
  if (f.id === 'search') {
    const q = $('#search-input').value.trim(); if (!q) return;
    if (TXID.test(q)) openTx(q); else openWallet(q); return;
  }
  switch (f.dataset.form) {
    case 'quick': { const q = v.q.trim(); if (TXID.test(q)) openTx(q); else openWallet(q); break; }
    case 'whales': {
      const s = toSats(v.min);
      if (s === null || s < SAT) { toast('Choose a minimum of 1 BTC or more.'); break; }
      st.wmin = v.min.trim(); st.wblocks = v.blocks; st.whales = null; busy(btn, true, 'Reading…'); render(); await loadWhales(); render(); break;
    }
    case 'wallet': await openWallet(v.address, btn); break;
    case 'note': {
      const text = v.text.trim(), l = read('notes').filter(x => x.a !== st.wallet.address);
      if (window.KZ && KZ.findSeed(text)) { toast('That looks like a seed phrase or private key. It was not saved.'); break; }
      write('notes', text ? [{ a: st.wallet.address, text, t: Date.now() }, ...l] : l); toast(text ? 'Note saved' : 'Note deleted'); render(); break;
    }
    case 'ask': {
      const q = v.q.trim(); if (!q || st.aiBusy) break;
      if (window.KZ && KZ.findSeed(q)) { toast('That looks like a seed phrase. It was not sent. Never share it with anyone.'); break; }
      const chat = read('chat'); chat.push({ r: 'u', t: q, at: Date.now() }); write('chat', chat.slice(-30)); st.aiBusy = true; render();
      let answer;
      if (!st.ai || !st.ai.ready) answer = await builtIn(q);
      else try {
        const r = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'evidence', question: q }), signal: AbortSignal.timeout(60000) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(j.error || 'The AI could not answer.');
        const src = (j.evidence || []).filter(s => s.type !== 'network').map(s => s.type === 'tx' ? 'Transaction ' + cut(s.id, 6) : 'Address ' + cut(s.id, 6));
        answer = j.parts.map(p => p.text).join('\n').trim() + (src.length ? '\n\nData fetched: ' + src.join(', ') + '.' : '\n\nNo transaction or address was found in the question, so no on-chain data was fetched.') + (typeof j.left === 'number' ? `\n(${j.left} AI questions left today)` : '');
      } catch (er) { answer = 'Sorry: ' + (er.name === 'TimeoutError' ? 'this took too long. Try again.' : er.message); }
      const c2 = read('chat'); c2.push({ r: 'a', t: answer.slice(0, 2000), at: Date.now() }); write('chat', c2.slice(-30)); st.aiBusy = false; render();
      const inp = $('#ask-in'); if (inp) inp.focus(); break;
    }
    case 'token': {
      const out = $('#token-out'); busy(btn, true, 'Checking…');
      try { const r = await api('token', { network: v.network, address: v.address.trim() }); out.innerHTML = tokenCard(r.data, r.meta); }
      catch (er) { out.innerHTML = `<div class="note bad mt">${esc(er.message)}</div>`; }
      busy(btn, false); break;
    }
    case 'watch-add': {
      const r = validAddress(v.address.trim()); if (!r.ok) { toast(r.why); break; }
      const l = read('watch'); if (l.some(w => w.a === r.address)) { toast('That address is already in your watchlist.'); break; }
      if (l.length >= 20) { toast('The watchlist holds 20 addresses. Remove one first.'); break; }
      busy(btn, true, 'Adding…');
      let bal = 0, t = 0;
      try { const s = await api('address', { address: r.address }); bal = Number(coin(s.data.balanceSats).replace(/[−,]/g, '')); t = Date.now(); } catch (er) { toast('Added. The balance could not be read yet: ' + er.message); }
      write('watch', [...l, { a: r.address, n: v.name.trim() || 'Wallet', bal, base: bal, label: '', t }]); if (t) toast('Added to your watchlist'); render(); break;
    }
    case 'rule': {
      const type = v.type, l = read('agents');
      if (l.length >= 30) { toast('You can have 30 rules. Delete one first.'); break; }
      const amt = Number(String(v.btc || '').replace(/,/g, ''));
      if (type !== 'wallet' && !(amt > 0)) { toast('Enter an amount above 0.'); break; }
      let addr = '';
      if (type === 'wallet') { const r = validAddress((v.addr || '').trim()); if (!r.ok) { toast(r.why); break; } addr = r.address; }
      const years = Math.round(Number(v.years || 5));
      if (type === 'wake' && !(years >= 1 && years <= 15)) { toast('Years asleep must be 1 to 15.'); break; }
      const names = { size: 'Large transfer', wallet: 'Wallet spends', wake: 'Sleeping coins', above: 'Price above', below: 'Price below', fee: 'Low fee' };
      write('agents', [...l, { id: Date.now(), name: v.name.trim() || names[type], type, btc: type === 'wallet' ? 0 : amt, years, addr, cool: 1, on: true, hook: '' }]);
      st.ruleMsg = ''; toast('Rule created'); render(); break;
    }
    case 'usd': {
      const out = $('#usd-out'); busy(btn, true, 'Fetching price…');
      await loadPrice(); busy(btn, false);
      if (!st.price) { out.className = 'out'; out.innerHTML = `<span class="pill bad">Price unavailable</span> ${esc(st.priceErr)}`; break; }
      const p = st.price.usd, b = (v.btc || '').trim(), u = (v.usd || '').trim().replace(/,/g, '');
      let line;
      if (b) { const s = toSats(b); if (s === null) { toast('Use a BTC amount with up to 8 decimals.'); break; } line = `${coin(s.toString())} BTC ≈ ${usd(Number(s) / 1e8 * p)}`; }
      else if (u) { const n = Number(u); if (!(n >= 0)) { toast('Enter a dollar amount.'); break; } const s = BigInt(Math.round(n / p * 1e8)); line = `${usd(n)} ≈ ${coin(s.toString())} BTC (${s.toLocaleString('en')} satoshis)`; }
      else { toast('Fill in BTC or US dollars.'); break; }
      out.className = 'out'; out.innerHTML = `<b>${esc(line)}</b><p class="hint">At ${usd(p)} per BTC, ${esc(st.price.sources.map(x => usd(x.usd)).join(' and '))} from two independent sources, fetched ${esc(new Date(st.price.fetchedAt).toLocaleTimeString('en'))}. An estimate: real exchange prices and fees differ.</p>`; break;
    }
    case 'check-addr': {
      const r = window.KZ ? KZ.readAddress(v.address.trim()) : null, out = $('#addr-out'); out.className = 'out';
      if (r && r.ok) out.innerHTML = `${pill('Valid ' + r.chain + ' address', 'good')} <span>${esc(r.kind || '')}</span><p class="hint">The checksum matches, so it has no typo. It says nothing about who owns it.</p>${r.chain === 'Bitcoin' ? `<button type="button" class="alt small" data-inspect-addr="${esc(r.address)}">Look it up</button>` : ''}`;
      else out.innerHTML = `${pill('Not valid', 'bad')} ${esc(r ? r.why || 'That is not a valid address.' : (ADDR.test(v.address.trim()) ? 'The format looks right, but the checker did not load.' : 'That is not a valid Bitcoin address.'))}`;
      break;
    }
    case 'check-txid': {
      const s = v.txid.trim(), out = $('#txid-out'); out.className = 'out';
      out.innerHTML = TXID.test(s) ? `${pill('Valid format', 'good')} <button type="button" class="alt small" data-inspect-tx="${esc(s.toLowerCase())}">Inspect it</button><p class="hint">The format is right. Inspect it to see if it exists.</p>` : `${pill('Not valid', 'bad')} It has ${s.length} characters${/[^0-9a-f]/i.test(s) ? ' and letters other than 0-9 and a-f' : ''}. A transaction ID has 64.`;
      break;
    }
    case 'u-wallet': {
      const r = validAddress(v.address.trim()), out = $('#u-wallet-out'); out.className = 'out';
      if (!r.ok) { out.innerHTML = `${pill('Not valid', 'bad')} ${esc(r.why)}`; break; }
      busy(btn, true, 'Looking up…');
      try {
        const [s, h] = await Promise.all([api('address', { address: r.address }), api('address-txs', { address: r.address })]);
        out.innerHTML = `<div class="kv"><b>Balance</b><span>${coin(s.data.balanceSats)} BTC</span></div><div class="kv"><b>Received</b><span>${short(s.data.totalReceivedSats)} BTC</span></div><div class="kv"><b>Sent</b><span>${short(s.data.totalSentSats)} BTC</span></div><div class="kv"><b>Transactions</b><span>${(s.data.confirmedTxCount + s.data.pendingTxCount).toLocaleString('en')}</span></div>
          ${h.data.items.slice(0, 5).map(t => `<div class="kv"><span>${txLink(t.txid)}</span><span>${t.netSats === null ? 'Unknown' : (big(t.netSats) > 0n ? '+' : '') + coin(t.netSats)} BTC</span></div>`).join('')}
          <div class="row mt">${copyBtn(r.address)}<button type="button" class="alt small" data-inspect-addr="${esc(r.address)}">Full profile</button></div>${meta(s.meta)}`;
      } catch (er) { out.innerHTML = `${pill('Error', 'bad')} ${esc(er.message)}`; }
      busy(btn, false); break;
    }
    case 'tx': { const s = v.txid.trim(); if (!TXID.test(s)) { st.txErr = 'A transaction ID is 64 characters, 0-9 and a-f.'; st.tx = null; render(); break; } await openTx(s); break; }
    case 'prefs': {
      const p = prefsRead(); p.look = ['ash', 'paper', 'night'].includes(v.look) ? v.look : 'ash'; p.min = [10, 100, 1000].includes(Number(v.min)) ? Number(v.min) : 10;
      try { localStorage.setItem('krutez-prefs', JSON.stringify(p)); } catch {}
      document.documentElement.dataset.look = p.look; st.wmin = String(p.min); st.whales = null;
      if (acct.mode === 'cloud') { clearTimeout(acct.timer); acct.timer = setTimeout(push, 800); }
      toast('Saved'); render(); break;
    }
  }
});

// ---------- start ----------
route();
Promise.all([loadNet(), loadPrice(), loadHealth()]).then(() => { if (['overview', 'settings'].includes(st.page)) render(); });
startAccount();
})();
