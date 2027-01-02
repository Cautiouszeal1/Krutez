// Krutez Bitcoin explorer. All data comes from /api/btc (public Bitcoin nodes), amounts are whole satoshis
// handled as BigInt, and every page is built with text nodes, never HTML strings, so nothing from the
// blockchain can run as code here.
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const main = $('main');
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(9)) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k));
    return el;
  };

  // ---------- data ----------
  const cache = new Map();
  const api = async (op, params = {}, maxAge = 0) => {
    const qs = new URLSearchParams({ op, ...params }).toString(), hit = cache.get(qs);
    if (hit && Date.now() - hit.t < maxAge) return hit.v;
    let r;
    try { r = await fetch('/api/btc?' + qs, { headers: { accept: 'application/json' } }); } catch { throw new Error('No connection. Check your internet and try again.'); }
    let j; try { j = await r.json(); } catch { throw new Error('The Krutez server sent an answer that could not be read.'); }
    if (!j.ok) { const e = new Error(j.error && j.error.message || 'Something went wrong.'); e.code = j.error && j.error.code; throw e; }
    cache.set(qs, { t: Date.now(), v: j }); if (cache.size > 200) cache.delete(cache.keys().next().value);
    return j;
  };

  // ---------- amounts ----------
  let price = 0, unit = 'btc';
  try { unit = ['btc', 'sats', 'usd'].includes(localStorage.getItem('krutez-xunit')) ? localStorage.getItem('krutez-xunit') : 'btc'; } catch {}
  const btcText = s => { const v = BigInt(s), neg = v < 0n, a = neg ? -v : v, w = a / 100000000n, f = (a % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return (neg ? '-' : '') + w.toLocaleString('en-US') + (f ? '.' + f : ''); };
  const usdText = s => { const v = Number(BigInt(s)) / 1e8 * price; return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 }); };
  const amt = s => {
    if (s === null || s === undefined) return 'unknown';
    if (unit === 'sats') return BigInt(s).toLocaleString('en-US') + ' sats';
    if (unit === 'usd' && price) return usdText(s);
    return btcText(s) + ' BTC';
  };
  const Amt = (s, extra) => h('span', { class: 'amt', 'data-sats': s ?? '', title: s === null || s === undefined ? 'Not known' : BigInt(s).toLocaleString('en-US') + ' sats' }, amt(s), extra);
  const relabel = () => document.querySelectorAll('[data-sats]').forEach(e => { const s = e.dataset.sats; e.firstChild.textContent = s === '' ? 'unknown' : amt(s); });
  const n = v => v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US');
  const rate = v => v === null || v === undefined ? '—' : (v < 10 ? Number(v).toFixed(2).replace(/\.?0+$/, '') : Math.round(v).toLocaleString('en-US')) + ' sat/vB';
  const ago = t => { if (!t) return ''; const s = Math.max(0, Date.now() / 1000 - t); if (s < 90) return Math.round(s) + ' s ago'; if (s < 5400) return Math.round(s / 60) + ' min ago'; if (s < 172800) return Math.round(s / 3600) + ' h ago'; return Math.round(s / 86400).toLocaleString('en-US') + ' days ago'; };
  const when = t => t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const short = id => id.length > 20 ? id.slice(0, 10) + '…' + id.slice(-8) : id;
  const bytes = v => v === null || v === undefined ? '—' : v >= 1e6 ? (v / 1e6).toFixed(2) + ' MB' : (v / 1e3).toFixed(1) + ' kB';

  const copy = text => h('button', { type: 'button', class: 'copy', 'aria-label': 'Copy', onclick: async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; setTimeout(() => { e.target.textContent = 'Copy'; }, 1500); } catch {} } }, 'Copy');
  const share = (kind, id) => h('button', { type: 'button', class: 'copy', onclick: async e => { const url = 'https://krutez.com/explorer/' + kind + '/' + id; try { if (navigator.share) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); e.target.textContent = 'Link copied'; } } catch {} } }, 'Share');
  const link = (kind, id, label) => h('a', { href: '#/' + kind + '/' + id }, label === undefined ? h('span', { class: 'id' }, id) : label);
  const kv = rows => h('dl', { class: 'kv' }, rows.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  const stat = (label, value, small) => h('div', { class: 'stat' }, h('span', null, label), h('b', null, value), small ? h('small', null, small) : null);
  const fail = e => h('p', { class: 'err', role: 'alert' }, e.message || String(e));
  const show = (...kids) => { main.replaceChildren(...kids); };
  const loading = text => show(h('p', { class: 'loading' }, text || 'Loading…'));

  // ---------- live strip ----------
  let tip = 0, net = null;
  const tick = async () => {
    try {
      const [a, b] = await Promise.allSettled([api('network', {}, 20000), api('price', {}, 55000)]);
      if (a.status === 'fulfilled') { net = a.value.data; tip = net.height; }
      if (b.status === 'fulfilled' && b.value.data.usd > 0) { const had = price; price = b.value.data.usd; if (!had && unit === 'usd') relabel(); }
      $('tick').replaceChildren(...[h('span', { class: 'dot', 'aria-hidden': 'true' }), 'Live · block ', h('b', null, n(tip)), price ? [' · 1 BTC = ', h('b', null, '$' + price.toLocaleString('en-US', { maximumFractionDigits: 0 }))] : [], net && net.fees ? [' · next-block fee ', h('b', null, rate(net.fees.fastest))] : []].flat());
    } catch {}
  };

  // ---------- pages ----------
  const halving = height => {
    const era = Math.floor(height / 210000), next = (era + 1) * 210000, left = next - height;
    const subsidy = 5000000000n >> BigInt(era);
    return { next, left, subsidy, after: subsidy >> 1n, days: left * 10 / 1440 };
  };


  // ---------- overview extras that stay in place across refreshes ----------
  const keep = {};
  const ticker = () => {
    if (keep.ticker) return keep.ticker;
    const track = h('div', { class: 'tk-track' }), box = h('div', { class: 'ticker', role: 'region', 'aria-label': 'Latest Bitcoin headlines' }, h('b', { class: 'tk-label' }, 'News'), h('div', { class: 'tk-view' }, track));
    keep.ticker = box;
    api('news', {}, 300000).then(r => {
      const items = r.data.items.slice(0, 12), one = () => items.map(it => h('a', { href: it.url, target: '_blank', rel: 'noopener noreferrer' }, it.title, h('span', null, ' · ' + it.source)));
      track.replaceChildren(...one(), ...one().map(a => { a.setAttribute('aria-hidden', 'true'); a.tabIndex = -1; return a; }));
      track.style.animationDuration = Math.max(40, items.length * 7) + 's';
    }).catch(() => { box.hidden = true; });
    return box;
  };
  const shortcuts = () => keep.short || (keep.short = h('div', { class: 'shortcuts' },
    [['#/track', 'Track a payment', 'Arrived? Stuck?'], ['#/request', 'Request a payment', 'QR code and link'], ['#/check', 'Before you send', 'Catch mistakes'], ['#/savings', 'Savings calculator', 'Real past prices']].map(([href, t, s]) => h('a', { class: 'sc', href }, h('b', null, t), h('span', null, s)))));
  // Large transfers in the newest blocks, plus the latest arrivals waiting in the mempool.
  const whaleCard = token => {
    if (!keep.whale) {
      const min = h('select', { 'aria-label': 'Show transfers from' }, [1, 10, 100, 1000].map(v => h('option', { value: v, selected: v === 10 }, 'From ' + v.toLocaleString('en-US') + ' BTC')));
      const plot = h('div', { class: 'wplot' }), list = h('ul', { class: 'rows' }), note = h('p', { class: 'sub' });
      keep.whale = { el: h('section', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Large transfers'), min), plot, list, note), min, plot, list, note, items: [] };
      min.addEventListener('change', () => drawWhales());
    }
    api('whales', { minBtc: '1', blocks: '3', limit: '300' }, 25000).then(r => {
      if (token !== route.token) return;
      keep.whale.items = r.data.items.map(t => ({ id: t.txid, btc: Number(t.detailed ? t.sentToOthersSats : t.totalOutSats) / 1e8, raw: !t.detailed, t: t.blockTime, h: t.blockHeight }));
      keep.whale.blocks = r.data.blocks; keep.whale.complete = r.data.complete; drawWhales();
    }).catch(e => { keep.whale.plot.replaceChildren(fail(e)); });
    return keep.whale.el;
  };
  function drawWhales() {
    const w = keep.whale, m = Number(w.min.value), a = w.items.filter(x => x.btc >= m);
    if (!w.blocks) return;
    const W = 900, H = 260, L = 54, B = 26, ns = 'http://www.w3.org/2000/svg', el = (t, at) => { const e = document.createElementNS(ns, t); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const t0 = Math.min(...w.items.map(x => x.t), Date.now() / 1000 - 1800), t1 = Date.now() / 1000;
    const X = t => L + (t - t0) / Math.max(60, t1 - t0) * (W - L - 16), Y = v => H - B - Math.min(4.3, Math.log10(Math.max(1, v))) / 4.3 * (H - B - 14), R = v => Math.min(26, 3 + Math.sqrt(v) * 0.5);
    const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': 'Large transfers by size and time' });
    [1, 10, 100, 1000, 10000].forEach(v => { svg.append(el('line', { x1: L, x2: W - 10, y1: Y(v), y2: Y(v), class: 'grid' })); const tx = el('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end' }); tx.textContent = v.toLocaleString('en-US'); svg.append(tx); });
    const ta = el('text', { x: L, y: H - 6 }); ta.textContent = ago(t0); svg.append(ta); const tb = el('text', { x: W - 12, y: H - 6, 'text-anchor': 'end' }); tb.textContent = 'Now'; svg.append(tb);
    a.slice().sort((p, q) => q.btc - p.btc).slice(0, 400).forEach(x => { const c = el('circle', { cx: X(x.t).toFixed(1), cy: Y(x.btc).toFixed(1), r: R(x.btc).toFixed(1), class: x.btc >= 500 ? 'big' : 'dot' }); const ti = el('title', {}); ti.textContent = (x.raw ? 'Up to ' : '') + x.btc.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' BTC'; c.append(ti); c.addEventListener('click', () => { location.hash = '#/tx/' + x.id; }); svg.append(c); });
    w.plot.replaceChildren(a.length ? svg : h('p', { class: 'empty' }, 'No transfers this size in the newest blocks. Try a lower amount.'));
    const top = a.slice().sort((p, q) => q.t - p.t || q.btc - p.btc).slice(0, 8);
    w.list.replaceChildren(...top.map(x => h('li', null, h('div', null, link('tx', x.id, h('span', { class: 'id' }, short(x.id))), h('div', { class: 'sub' }, 'Block ' + n(x.h) + ' · ' + ago(x.t))), h('span', { class: 'amt', 'data-sats': '' + Math.round(x.btc * 1e8) }, (x.raw ? 'Up to ' : '') + amt(String(Math.round(x.btc * 1e8)))))));
    w.note.textContent = 'From the newest ' + w.blocks.length + ' blocks' + (w.complete ? ', read in full' : ', read in part') + '. The largest are read in full and show what really left the sender, without change. The rest show "Up to" their total output. Tap a dot to open it.';
  }
  // A small spinning globe that opens the World page.
  const miniGlobe = () => {
    if (keep.globe) { if (keep.G) keep.G.start(); return keep.globe; }
    const canvas = h('canvas', { class: 'globe mini', role: 'img', 'aria-label': 'Spinning globe of companies holding Bitcoin, by country' });
    const box = h('a', { class: 'card gmini', href: '#/world' }, h('div', null, h('h2', null, 'Bitcoin around the world'), h('p', { class: 'sub' }, 'Companies holding Bitcoin, futures and spot trading, and everyday use, by country.'), h('span', { class: 'btn alt' }, 'Open the globe')), h('div', { class: 'gm' }, canvas));
    keep.globe = box;
    const start = () => Promise.all([api('land', {}, 86400000), api('world', {}, 600000)]).then(([l, w]) => { const G = keep.G = globe(canvas, l.data.dots), L = w.data.layers.find(x => x.id === 'companies' && x.available) || w.data.layers.find(x => x.available); if (L) G.set(L.items.slice(0, 25), L.unit); G.start(); }).catch(() => { canvas.hidden = true; });
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); start(); } }); io.observe(box); } else start();
    return box;
  };

  async function overview(token) {
    loading('Loading the newest blocks…');
    const [bl, mp] = await Promise.allSettled([api('blocks', {}, 15000), api('mempool', {}, 10000)]);
    if (token !== route.token) return;
    if (bl.status === 'rejected') return show(fail(bl.reason));
    const blocks = bl.value.data.items, pool = mp.status === 'fulfilled' ? mp.value.data : null;
    tip = Math.max(tip, bl.value.data.tip || 0, blocks[0] ? blocks[0].height : 0);
    const hv = halving(tip), d = net && net.difficulty;
    const kids = [];
    kids.push(ticker(), shortcuts());
    { const [mr, fr] = await Promise.allSettled([api('market', {}, 60000), api('sentiment', {}, 1800000)]); if (token !== route.token) return;
      const M = mr.status === 'fulfilled' ? mr.value.data : null, F = fr.status === 'fulfilled' ? fr.value.data.now : null;
      if (M || F) { const c = v => v == null ? '—' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : '$' + (v / 1e9).toFixed(1) + 'B';
        kids.push(h('div', { class: 'grid' }, stat('Market cap', M ? c(M.marketCapUsd) : '—', M && M.change.h24 != null ? (M.change.h24 >= 0 ? '+' : '') + M.change.h24.toFixed(2) + '% in 24 hours' : ''), stat('Traded in 24 hours', M ? c(M.volume24hUsd) : '—', M && M.athUsd ? 'All-time high $' + M.athUsd.toLocaleString('en-US') : ''), stat('Bitcoin dominance', M && M.global && M.global.dominancePercent != null ? M.global.dominancePercent.toFixed(1) + '%' : '—', 'Share of all crypto'), stat('Fear & Greed', F ? F.value + ' / 100' : '—', F ? F.label + ' · Fear & Greed Index by Alternative.me' : '')),
          h('p', { class: 'sub' }, 'Market cap, volume and dominance: data provided by CoinGecko. ', h('a', { href: '/markets' }, 'Open Bitcoin markets'), ' for candles, exchanges and futures.')); } }
    kids.push(h('div', { class: 'grid' },
      stat('Block height', n(tip), blocks[0] ? 'Last block ' + ago(blocks[0].time) : ''),
      stat('Waiting transactions', pool ? n(pool.count) : '—', pool ? bytes(pool.vsize) + ' of virtual size' : ''),
      stat('Fee for the next block', net && net.fees ? rate(net.fees.fastest) : '—', net && net.fees ? 'About an hour: ' + rate(net.fees.hour) : ''),
      stat('Difficulty change', d && Number.isFinite(d.estimatedChangePercent) ? (d.estimatedChangePercent > 0 ? '+' : '') + d.estimatedChangePercent.toFixed(2) + '%' : '—', d ? 'Estimate, in ' + n(d.remainingBlocks) + ' blocks' : ''),
      stat('Next halving', n(hv.left) + ' blocks', 'At block ' + n(hv.next) + ', about ' + Math.round(hv.days).toLocaleString('en-US') + ' days')
    ));
    const pc = h('section', { class: 'card' }, h('h2', null, 'Bitcoin price'), h('p', { class: 'loading' }, 'Loading the price history…')); kids.push(pc); priceChart(pc, token);
    const chain = h('div', { class: 'chain', 'aria-label': 'Next and newest blocks' });
    if (pool && pool.nextBlocks) pool.nextBlocks.slice(0, 3).reverse().forEach((b, i, all) => chain.append(h('a', { class: 'cube next', href: '#/mempool' },
      h('span', null, i === all.length - 1 ? 'Next block' : 'In ' + (all.length - i) + ' blocks'), h('b', null, '~' + rate(b.medianFeeRate)),
      h('div', { class: 'fill' }, h('i', { style: 'width:' + Math.min(100, (b.vsize || 0) / 10000) + '%' })), h('span', null, n(b.txCount) + ' transactions'))));
    blocks.forEach(b => chain.append(h('a', { class: 'cube mined', href: '#/block/' + b.height },
      h('span', null, ago(b.time)), h('b', null, n(b.height)),
      h('div', { class: 'fill', title: (b.fullnessPercent ?? '?') + '% full' }, h('i', { style: 'width:' + Math.min(100, b.fullnessPercent || 0) + '%' })),
      h('span', null, n(b.txCount) + ' transactions'), h('span', null, b.miner || 'Miner not known'))));
    kids.push(h('section', { class: 'card' }, h('h2', null, 'Blocks'), h('p', { class: 'sub' }, 'Orange: blocks miners are likely to build next, from the waiting transactions. Dark: blocks already in the chain. The bar shows how full each block is.'), chain));
    kids.push(h('div', { class: 'two wide' }, whaleCard(token), miniGlobe()));
    const tbl = h('ul', { class: 'rows' }, blocks.map(b => h('li', null,
      h('div', null, link('block', b.height, h('b', null, 'Block ' + n(b.height))), h('div', { class: 'sub' }, when(b.time) + ' · ' + (b.miner || 'Miner not known'))),
      h('div', { class: 'sub' }, n(b.txCount) + ' tx · ' + bytes(b.size)), b.totalFeesSats !== null ? Amt(b.totalFeesSats, h('span', { class: 'sub' }, ' fees')) : h('span', { class: 'sub' }, 'Fees not known'))));
    const older = blocks.length ? h('a', { class: 'btn alt', href: '#/blocks/' + Math.max(0, blocks[blocks.length - 1].height - 1) }, 'Older blocks') : null;
    const recent = pool && pool.recent ? h('ul', { class: 'rows' }, pool.recent.map(t => h('li', null, link('tx', t.txid, h('span', { class: 'id' }, short(t.txid))), h('span', { class: 'sub' }, rate(t.feeRate)), t.valueSats ? Amt(t.valueSats) : null))) : h('p', { class: 'empty' }, 'Not available right now.');
    const newsCard = h('section', { class: 'card' }, h('h2', null, 'Bitcoin news'), h('p', { class: 'loading' }, 'Loading headlines…'));
    api('news', {}, 300000).then(r => { if (token === route.token) newsCard.replaceChildren(h('h2', null, 'Bitcoin news'), newsList(r.data.items.slice(0, 6)), h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/news' }, 'More news'), h('a', { class: 'btn alt', href: '#/world' }, 'Open the globe'))); }).catch(e => newsCard.replaceChildren(h('h2', null, 'Bitcoin news'), fail(e)));
    kids.push(newsCard);
    kids.push(h('div', { class: 'two' }, h('section', { class: 'card' }, h('h2', null, 'Newest blocks'), tbl, h('div', { class: 'pager' }, older)), h('section', { class: 'card' }, h('h2', null, 'Just arrived in the mempool'), recent, h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/mempool' }, 'Open the mempool')))));
    show(...kids);
  }

  async function blockList(from, token) {
    loading('Loading blocks…');
    const r = await api('blocks', { from }, 300000);
    if (token !== route.token) return;
    const list = r.data.items;
    show(h('a', { class: 'back', href: '#/' }, '← Overview'), h('section', { class: 'card' }, h('h1', null, 'Blocks ' + n(list[list.length - 1] ? list[list.length - 1].height : 0) + ' to ' + n(list[0] ? list[0].height : 0)),
      h('ul', { class: 'rows' }, list.map(b => h('li', null, h('div', null, link('block', b.height, h('b', null, 'Block ' + n(b.height))), h('div', { class: 'sub' }, when(b.time) + ' · ' + (b.miner || 'Miner not known'))), h('span', { class: 'sub' }, n(b.txCount) + ' tx · ' + (b.fullnessPercent ?? '?') + '% full'), b.totalFeesSats !== null ? Amt(b.totalFeesSats) : null))),
      h('div', { class: 'pager' }, list[0] && list[0].height < tip ? h('a', { class: 'btn alt', href: '#/blocks/' + Math.min(tip, list[0].height + list.length) }, '← Newer') : h('span'), list.length && list[list.length - 1].height > 0 ? h('a', { class: 'btn alt', href: '#/blocks/' + (list[list.length - 1].height - 1) }, 'Older →') : null)));
  }

  // The proof-of-work and merkle checks: Krutez's server only supplies public raw data; this device does the maths.
  let verifier = null;
  const getVerifier = () => verifier || (verifier = window.KrutezVerify.load('/verify.wasm').catch(e => { verifier = null; throw e; }));
  const verifyBox = (title, text, run) => {
    const res = h('div', { class: 'res', 'aria-live': 'polite' });
    const btn = h('button', { type: 'button', onclick: async () => { btn.disabled = true; res.className = 'res'; res.textContent = 'Checking on this device…'; try { const v = await getVerifier(); await run(v, res); } catch (e) { res.className = 'res bad'; res.textContent = e.message || 'The check could not run.'; } btn.disabled = false; } }, 'Verify');
    return h('section', { class: 'verify' }, h('h3', null, title), h('p', { class: 'sub' }, text), btn, res);
  };
  const result = (el, good, msg, ...lines) => { el.className = 'res ' + (good ? 'ok' : 'bad'); el.replaceChildren((good ? '✓ ' : '✗ ') + msg, ...lines.map(l => h('code', null, l))); };

  async function blockPage(id, start, token) {
    loading('Loading block ' + id + '…');
    const r = await api('block', { id }, 30000);
    if (token !== route.token) return;
    const b = r.data, st = Number(start) || 0;
    const kids = [h('a', { class: 'back', href: '#/' }, '← Overview')];
    kids.push(h('section', { class: 'card' },
      h('h1', null, 'Block ', n(b.height)), h('p', { class: 'sub' }, when(b.time), ' · ', ago(b.time), ' · ', b.confirmations ? n(b.confirmations) + ' confirmations' : ''),
      h('div', { class: 'pager' }, b.height > 0 ? h('a', { class: 'btn alt', href: '#/block/' + (b.height - 1) }, '← Block ' + n(b.height - 1)) : h('span'), b.nextHash ? h('a', { class: 'btn alt', href: '#/block/' + (b.height + 1) }, 'Block ' + n(b.height + 1) + ' →') : h('span', { class: 'sub' }, 'Newest block')),
      kv([
        ['Hash', h('span', null, h('span', { class: 'id' }, b.hash), ' ', copy(b.hash), ' ', share('block', b.height))],
        ['Miner', b.miner || 'Not known'],
        ['Transactions', n(b.txCount)],
        ['Size', bytes(b.size) + ' · weight ' + n(b.weight)],
        ['How full', h('span', null, (b.fullnessPercent ?? '—') + '%', h('div', { class: 'meter' }, h('i', { style: 'width:' + Math.min(100, b.fullnessPercent || 0) + '%' })))],
        b.rewardSats !== null && ['Miner reward', h('span', null, Amt(b.rewardSats), ' (new coins plus fees)')],
        b.totalFeesSats !== null && ['Fees in this block', Amt(b.totalFeesSats)],
        b.medianFeeRate !== null && ['Median fee rate', rate(b.medianFeeRate) + (b.feeRange ? ' (range ' + rate(b.feeRange[0]) + ' to ' + rate(b.feeRange[1]) + ')' : '')],
        ['Difficulty', b.difficulty ? Math.round(b.difficulty).toLocaleString('en-US') : '—'],
        ['Previous block', b.previousHash ? link('block', b.previousHash) : 'None. This is the first block.'],
        ['Merkle root', h('span', { class: 'id' }, b.merkleRoot || '—')],
        ['Version · bits · nonce', h('span', { class: 'mono' }, '0x' + (b.version >>> 0).toString(16) + ' · 0x' + (b.bits >>> 0).toString(16) + ' · ' + n(b.nonce))]
      ])));
    kids.push(verifyBox('Check the proof of work yourself', 'Hashes the 80-byte block header on this device and checks that the result is below the target the header itself sets. A fake block would fail.', async (v, res) => {
      const c = v.header(b.headerHex);
      if (!c) return result(res, false, 'The header could not be read.');
      const same = c.hash === b.hash;
      result(res, c.valid && same, c.valid && same ? 'Proof of work is valid and the hash matches this block.' : !same ? 'The header does not hash to this block’s ID.' : 'The hash is above the target.', 'Hash   ' + c.hash, 'Target ' + c.target);
    }));
    kids.push(verifyBox('Check the transaction list yourself', 'Downloads every transaction ID in this block, rebuilds the merkle tree on this device and compares the result with the root inside the header you just checked.', async (v, res) => {
      const ids = (await api('block-txids', { hash: b.hash }, 600000)).data.txids;
      const root = v.merkle(ids), inHeader = b.headerHex.slice(72, 136).match(/../g).reverse().join('');
      result(res, root === inHeader, root === inHeader ? 'All ' + n(ids.length) + ' transaction IDs add up to the merkle root in the header.' : 'The transaction list does not match the header.', 'Rebuilt   ' + root, 'In header ' + inHeader);
    }));
    const list = h('section', { class: 'card' }, h('h2', null, 'Transactions'), h('p', { class: 'loading' }, 'Loading transactions…'));
    kids.push(list); show(...kids);
    try {
      const t = await api('block-txs', { hash: b.hash, start: st }, 300000);
      if (token !== route.token) return;
      const last = Math.min(b.txCount || 0, st + 25);
      list.replaceChildren(h('h2', null, 'Transactions ' + n(st + 1) + ' to ' + n(last) + ' of ' + n(b.txCount)),
        h('ul', { class: 'rows' }, t.data.items.map(x => h('li', null, h('div', null, link('tx', x.txid, h('span', { class: 'id' }, short(x.txid))), h('div', { class: 'sub' }, x.coinbase ? 'Miner reward (new coins)' : n(x.inputCount) + ' in · ' + n(x.outputCount) + ' out · ' + rate(x.feeRate))), Amt(x.totalOutSats)))),
        h('div', { class: 'pager' }, st > 0 ? h('a', { class: 'btn alt', href: '#/block/' + b.height + '/' + (st - 25) }, '← Previous 25') : h('span'), last < (b.txCount || 0) ? h('a', { class: 'btn alt', href: '#/block/' + b.height + '/' + (st + 25) }, 'Next 25 →') : null));
    } catch (e) { list.replaceChildren(h('h2', null, 'Transactions'), fail(e)); }
  }

  const story = t => {
    if (t.coinbase) return 'This is a miner’s reward. It creates ' + amt(t.totalOutSats) + ' of new coins and fees for whoever mined block ' + n(t.blockHeight) + '.';
    const back = BigInt(t.returnedToSenderSats), others = BigInt(t.sentToOthersSats);
    let s = 'Paid from ' + n(t.inputCount) + (t.inputCount === 1 ? ' coin' : ' coins') + ' into ' + n(t.outputCount) + (t.outputCount === 1 ? ' output' : ' outputs') + ', ' + amt(t.totalOutSats) + ' in total.';
    if (back > 0n) s += ' ' + amt(t.returnedToSenderSats) + ' went back to an address that also paid in, so it is change.';
    s += ' Up to ' + amt(t.sentToOthersSats) + ' went to other addresses' + (back > 0n ? '.' : ' (some may be change to a new address of the sender; that can’t be told apart).');
    if (t.feeSats !== null) s += ' The miner fee was ' + amt(t.feeSats) + (t.feeRate ? ' (' + rate(t.feeRate) + ')' : '') + '.';
    if (others === 0n && back > 0n) s += ' Nothing left the sender’s own addresses.';
    return s;
  };

  async function txPage(id, token) {
    loading('Loading transaction…');
    const [r, o] = await Promise.allSettled([api('tx', { txid: id }, 30000), api('outspends', { txid: id }, 30000)]);
    if (token !== route.token) return;
    if (r.status === 'rejected') throw r.reason;
    const t = r.value.data, outs = o.status === 'fulfilled' ? o.value.data.items : null;
    const state = t.confirmed ? h('span', { class: 'tag ok' }, n(t.confirmations) + ' confirmations') : h('span', { class: 'tag wait' }, 'Waiting in the mempool');
    const kids = [h('a', { class: 'back', href: t.blockHeight !== null ? '#/block/' + t.blockHeight : '#/mempool' }, t.blockHeight !== null ? '← Block ' + n(t.blockHeight) : '← Mempool')];
    kids.push(h('section', { class: 'card' }, h('h1', null, 'Transaction'), h('p', null, h('span', { class: 'id' }, t.txid), ' ', copy(t.txid), ' ', share('tx', t.txid)), h('p', null, state, ' ', t.blockTime ? h('span', { class: 'sub' }, when(t.blockTime) + ' · ' + ago(t.blockTime)) : null),
      h('p', { class: 'plain' }, story(t)),
      kv([
        ['Total sent out', Amt(t.totalOutSats)],
        !t.coinbase && ['Back to sender (change)', Amt(t.returnedToSenderSats)],
        !t.coinbase && ['To other addresses', h('span', null, 'Up to ', Amt(t.sentToOthersSats))],
        ['Miner fee', t.feeSats !== null ? h('span', null, Amt(t.feeSats), t.feeRate ? ' · ' + rate(t.feeRate) : '') : t.coinbase ? 'None, this creates new coins' : 'Not known (an input value is missing)'],
        ['Size', t.vsize ? n(t.vsize) + ' vB' : '—'],
        t.blockHeight !== null && ['Block', link('block', t.blockHeight, 'Block ' + n(t.blockHeight))]
      ])));
    const spentNote = i => {
      if (!outs || !outs[i]) return null;
      const s = outs[i];
      return s.spent ? h('div', { class: 'note' }, 'Spent ', s.confirmed ? '' : '(not yet confirmed) ', 'in ', link('tx', s.byTxid, h('span', null, short(s.byTxid) + ' →'))) : h('div', { class: 'note' }, h('span', { class: 'tag ok' }, 'Unspent'), ' still sitting at this address');
    };
    const ins = h('ul', { class: 'rows io' }, t.inputs.map(i => h('li', null, h('div', { class: 'line' }, i.coinbase ? h('span', null, 'New coins (block reward)') : i.address ? link('address', i.address, h('span', { class: 'addr' }, i.address)) : h('span', { class: 'addr' }, 'Address not shown'), i.coinbase ? null : Amt(i.valueSats)), i.txid ? h('div', { class: 'note' }, 'From ', link('tx', i.txid, h('span', null, '← ' + short(i.txid))), ' output ' + i.vout) : null)));
    const outsList = h('ul', { class: 'rows io' }, t.outputs.map(x => h('li', null, h('div', { class: 'line' }, x.address ? link('address', x.address, h('span', { class: 'addr' }, x.address)) : h('span', { class: 'addr' }, x.type === 'op_return' ? 'Data (OP_RETURN), not a payment' : 'No address (' + (x.type || 'script') + ')'), Amt(x.valueSats)), x.toPayer ? h('div', { class: 'note' }, h('span', { class: 'hl' }, 'Change'), ' back to an address that paid in') : null, spentNote(x.n))));
    kids.push(h('section', { class: 'card' }, h('h2', null, 'Follow the coins'), h('p', { class: 'sub' }, 'Where the money came from, where it went, and whether each output has been spent since. Tap any link to follow the coins one step further.'),
      h('div', { class: 'flow' }, h('div', null, h('h3', null, n(t.inputCount) + (t.inputCount === 1 ? ' input' : ' inputs')), ins), h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'), h('div', null, h('h3', null, n(t.outputCount) + (t.outputCount === 1 ? ' output' : ' outputs')), outsList))));
    kids.push(verifyBox('Check this transaction ID yourself', 'Downloads the raw transaction and hashes it on this device. If anyone changed even one byte, the ID would not match.', async (v, res) => {
      const raw = (await api('tx-hex', { txid: t.txid }, 600000)).data.hex, c = v.tx(raw);
      if (!c) return result(res, false, 'The raw transaction could not be read.');
      result(res, c.txid === t.txid, c.txid === t.txid ? 'The raw data hashes to exactly this transaction ID' + (c.segwit ? ' (SegWit).' : '.') : 'The raw data does not match this ID.', 'txid  ' + c.txid, c.segwit ? 'wtxid ' + c.wtxid : 'Size  ' + n(raw.length / 2) + ' bytes');
    }));
    show(...kids);
  }

  const watched = a => { try { return (JSON.parse(localStorage.getItem('krutez-watch')) || []).some(w => w.a === a); } catch { return false; } };
  const addWatch = (a, bal) => { try { const l = JSON.parse(localStorage.getItem('krutez-watch')) || []; if (!l.some(w => w.a === a) && l.length < 20) { l.push({ a, n: 'Wallet ' + a.slice(0, 6), bal, base: bal, label: '', t: Date.now() }); localStorage.setItem('krutez-watch', JSON.stringify(l)); } return true; } catch { return false; } };

  async function addressPage(a, after, token) {
    loading('Loading address…');
    const [s, x] = await Promise.all([api('address', { address: a }, 30000), api('address-txs', after ? { address: a, after } : { address: a }, 30000)]);
    if (token !== route.token) return;
    const d = s.data, items = x.data.items;
    const bal = Number(BigInt(d.balanceSats)) / 1e8;
    const wbtn = h('button', { type: 'button', class: 'alt', disabled: watched(d.address), onclick: e => { if (addWatch(d.address, bal)) { e.target.textContent = 'On your watchlist'; e.target.disabled = true; } } }, watched(d.address) ? 'On your watchlist' : 'Add to my watchlist');
    show(h('a', { class: 'back', href: '#/' }, '← Overview'),
      h('section', { class: 'card' }, h('h1', null, 'Address'), h('p', null, h('span', { class: 'id' }, d.address), ' ', copy(d.address), ' ', share('address', d.address)),
        h('div', { class: 'grid' }, stat('Balance', Amt(d.balanceSats), BigInt(d.pendingChangeSats) !== 0n ? h('span', null, 'Includes ', Amt(d.pendingChangeSats), ' waiting to confirm') : 'All confirmed'), stat('Received in total', Amt(d.totalReceivedSats)), stat('Sent in total', Amt(d.totalSentSats)), stat('Transactions', n(d.confirmedTxCount + d.pendingTxCount), d.pendingTxCount ? n(d.pendingTxCount) + ' waiting' : 'All confirmed')),
        h('p', { class: 'sub' }, 'Krutez never guesses who owns an address. Balances count every coin received minus every coin spent, in whole satoshis.'),
        h('div', { class: 'pager' }, wbtn, h('a', { class: 'btn alt', href: '/dashboard' }, 'Open the dashboard'))),
      h('section', { class: 'card' }, h('h2', null, after ? 'Older transactions' : 'Newest transactions'),
        items.length ? h('ul', { class: 'rows' }, items.map(t => {
          const net = t.netSats === null ? null : BigInt(t.netSats);
          return h('li', null, h('div', null, link('tx', t.txid, h('span', { class: 'id' }, short(t.txid))), h('div', { class: 'sub' }, t.confirmed ? when(t.blockTime) + ' · block ' + n(t.blockHeight) : 'Waiting to confirm')),
            net === null ? h('span', { class: 'sub' }, 'Received ', Amt(t.receivedSats)) : h('span', { class: 'tag ' + (net >= 0n ? 'ok' : 'bad') }, net >= 0n ? '+' : '', Amt(t.netSats)));
        })) : h('p', { class: 'empty' }, 'No transactions yet.'),
        h('div', { class: 'pager' }, after ? h('a', { class: 'btn alt', href: '#/address/' + d.address }, '← Newest') : h('span'), x.data.next ? h('a', { class: 'btn alt', href: '#/address/' + d.address + '/' + x.data.next }, 'Older →') : null)));
  }

  async function mempoolPage(token) {
    loading('Loading the mempool…');
    const r = await api('mempool', {}, 8000);
    if (token !== route.token) return;
    const p = r.data;
    const kids = [h('h1', null, 'Mempool'), h('p', { class: 'sub' }, 'Transactions that have been sent but are not in a block yet. Miners usually pick the highest fee rates first. Updates every 15 seconds.')];
    kids.push(h('div', { class: 'grid' }, stat('Waiting transactions', n(p.count)), stat('Virtual size', bytes(p.vsize), p.vsize ? 'About ' + Math.max(1, Math.ceil(p.vsize / 1e6)) + ' blocks of space' : ''), stat('Fees waiting', p.totalFeesSats !== null ? Amt(p.totalFeesSats) : '—'), stat('Lowest suggested fee', p.fees ? rate(p.fees.minimum) : '—', 'Some nodes accept less')));
    if (p.fees) kids.push(h('section', { class: 'card' }, h('h2', null, 'Fee to pay now'), h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'Speed'), h('th', null, 'Fee rate'), h('th', null, 'Typical payment'))), h('tbody', null,
      [['Next block (~10 min)', p.fees.fastest], ['About 30 minutes', p.fees.halfHour], ['About 1 hour', p.fees.hour], ['No hurry', p.fees.economy]].map(([k, v]) => h('tr', null, h('td', null, k), h('td', null, rate(v)), h('td', null, Amt(String(Math.ceil(v * 141))), h('span', { class: 'sub' }, ' for 141 vB'))))))));
    if (p.nextBlocks && p.nextBlocks.length) kids.push(h('section', { class: 'card' }, h('h2', null, 'Blocks miners are likely to build next'),
      h('ul', { class: 'rows' }, p.nextBlocks.map((b, i) => h('li', null, h('div', null, h('b', null, i === 0 ? 'Next block' : 'Block +' + (i + 1)), h('div', { class: 'sub' }, n(b.txCount) + ' transactions · ' + bytes(b.vsize))), h('span', null, 'Median ' + rate(b.medianFeeRate) + (b.feeRange ? ' · ' + rate(b.feeRange[0]) + ' to ' + rate(b.feeRange[1]) : '')), b.totalFeesSats !== null ? Amt(b.totalFeesSats) : null)))));
    try { const fh = await api('feehist', {}, 1800000); if (token !== route.token) return; const P = fh.data.points.filter(x => x[2] > 0);
      if (P.length > 20) { const med = P.map(x => x[2]).sort((x, y) => x - y), lo = med[0], hi = med[med.length - 1], mid = med[Math.floor(med.length / 2)], cv = h('canvas', { class: 'fsp', role: 'img', 'aria-label': 'Typical fee rate over the last 7 days, from ' + lo + ' to ' + hi + ' sat/vB' });
        kids.push(h('section', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Fees this week'), h('a', { class: 'btn alt', href: '#/tools/timing' }, 'Best time to send')), h('div', { class: 'grid' }, stat('Lowest', rate(lo), 'typical fee in a block'), stat('Typical', rate(mid), 'middle of the week'), stat('Highest', rate(hi), ''), stat('Now', p.fees ? rate(p.fees.hour) : '—', 'for about 1 hour')), cv, h('p', { class: 'sub' }, 'The middle fee rate paid in blocks over the last 7 days. Bitcoin network data.')));
        requestAnimationFrame(() => { const W = cv.clientWidth, H = cv.clientHeight, R = devicePixelRatio || 1; if (!W) return; cv.width = W * R; cv.height = H * R; const g = cv.getContext('2d'); g.setTransform(R, 0, 0, R, 0, 0); const t0 = P[0][0], t1 = P[P.length - 1][0], top = Math.max(hi, 1), X = t => (t - t0) / (t1 - t0 || 1) * W, Y = v => H - 4 - Math.log10(1 + v) / Math.log10(1 + top) * (H - 8); g.strokeStyle = getComputedStyle(document.body).getPropertyValue('--ember') || '#a52d08'; g.lineWidth = 1.5; g.beginPath(); P.forEach((x, i) => i ? g.lineTo(X(x[0]), Y(x[2])) : g.moveTo(X(x[0]), Y(x[2]))); g.stroke(); }); } } catch {}
    if (p.recent) kids.push(h('section', { class: 'card' }, h('h2', null, 'Just arrived'), h('ul', { class: 'rows' }, p.recent.map(t => h('li', null, link('tx', t.txid, h('span', { class: 'id' }, short(t.txid))), h('span', { class: 'sub' }, rate(t.feeRate) + ' · ' + n(Math.round(t.vsize)) + ' vB'), t.valueSats ? Amt(t.valueSats) : null)))));
    show(...kids);
  }

  // Typical sizes in virtual bytes (vB) for one input and two outputs. Sources: BIP 141 weight rules and the
  // standard script sizes; custom counts use 10.5 vB overhead, 68 vB per SegWit input and 31 vB per SegWit output.
  const SIZES = [['Native SegWit (bc1q), 1 in · 2 out', 141], ['Taproot (bc1p), 1 in · 2 out', 154], ['Nested SegWit (3…), 1 in · 2 out', 166], ['Legacy (1…), 1 in · 2 out', 226]];
  async function toolsPage(token) {
    if (!net) await tick();
    if (token !== route.token) return;
    const f = net && net.fees;
    const out = h('div', { 'aria-live': 'polite' });
    const type = h('select', { id: 'ctype' }, SIZES.map(([k, v], i) => h('option', { value: v, selected: i === 0 }, k)), h('option', { value: 'custom' }, 'Native SegWit, my own counts'));
    const ins = h('input', { type: 'number', min: 1, max: 500, value: 1, id: 'cin' }), outs = h('input', { type: 'number', min: 1, max: 500, value: 2, id: 'cout' });
    const custom = h('div', { class: 'calc', hidden: true }, h('label', null, 'Inputs', ins), h('label', null, 'Outputs', outs));
    const calc = () => {
      custom.hidden = type.value !== 'custom';
      const i = Math.min(500, Math.max(1, ins.value | 0)), o = Math.min(500, Math.max(1, outs.value | 0));
      const vb = type.value === 'custom' ? Math.ceil(10.5 + 68 * i + 31 * o) : Number(type.value);
      if (!f) { out.replaceChildren(h('p', { class: 'err' }, 'Live fee rates are not available right now.')); return; }
      out.replaceChildren(h('p', null, 'About ', h('b', null, n(vb) + ' vB'), '. Fees right now:'), h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'Speed'), h('th', null, 'Rate'), h('th', null, 'Fee'))), h('tbody', null,
        [['Next block', f.fastest], ['About 30 minutes', f.halfHour], ['About 1 hour', f.hour], ['No hurry', f.economy]].map(([k, v]) => h('tr', null, h('td', null, k), h('td', null, rate(v)), h('td', null, Amt(String(Math.ceil(v * vb)))))))), h('p', { class: 'sub' }, 'An estimate. Your wallet shows the exact size before you send.'));
    };
    [type, ins, outs].forEach(e => e.addEventListener('input', calc));
    const vbox = h('textarea', { rows: 4, class: 'mono', style: 'width:100%;padding:10px;border-radius:7px;border:1px solid var(--line);background:var(--field);color:var(--ink)', placeholder: 'Paste a raw transaction in hex (from your wallet, before or after sending)', 'aria-label': 'Raw transaction hex' });
    const vres = h('div', { class: 'res', 'aria-live': 'polite' });
    const vbtn = h('button', { type: 'button', onclick: async () => {
      vres.className = 'res'; vres.textContent = 'Checking on this device…';
      try { const v = await getVerifier(), raw = vbox.value.replace(/\s+/g, '').toLowerCase(), c = v.tx(raw); if (!c) return result(vres, false, 'That is not a complete raw transaction.'); result(vres, true, 'Worked out on this device. Nothing was sent anywhere.', 'txid  ' + c.txid, c.segwit ? 'wtxid ' + c.wtxid : 'Legacy (no SegWit)'); vres.append(h('p', null, link('tx', c.txid, 'Look it up on the blockchain →'))); }
      catch (e) { vres.className = 'res bad'; vres.textContent = e.message; }
    } }, 'Work out the ID');
    show(h('a', { class: 'back', href: '#/tools' }, '← Tools'), h('h1', null, 'More tools'),
      h('section', { class: 'card' }, h('h2', null, 'Fee calculator'), h('div', { class: 'calc' }, h('label', null, 'Payment type', type)), custom, out),
      h('section', { class: 'card' }, h('h2', null, 'Also in tools'), h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/tools/clock' }, 'Halving and difficulty clock'), h('a', { class: 'btn alt', href: '#/tools/convert' }, 'Sats converter'), h('a', { class: 'btn alt', href: '#/tools/stuck' }, 'Fix a stuck payment'))),
      h('section', { class: 'verify' }, h('h3', null, 'Transaction ID from raw data'), h('p', { class: 'sub' }, 'Works out the ID of a raw transaction on this device, without sending it anywhere. Useful to check what your wallet is about to broadcast.'), vbox, h('p', null), vbtn, vres));
    calc();
  }


  // ---------- world globe ----------
  // A dotted globe drawn on a canvas: land dots from a public-domain world map, one bubble per country sized by the chosen
  // measure. It turns slowly, can be dragged, and turns to a country when you pick it in the list.
  const fmtVal = (v, u) => u === 'rank' ? '#' + v : u === 'BTC' ? (unit === 'usd' && price ? '$' + Math.round(v * price).toLocaleString('en-US') : (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 2 })) + ' BTC') : Math.round(v).toLocaleString('en-US') + ' ' + u;
  const RAD = Math.PI / 180;
  function globe(canvas, dots) {
    const g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const st = { lon: -20, lat: 18, vlon: still ? 0 : 0.06, items: [], max: 1, unit: '', pick: null, goal: null, drag: null, t0: performance.now(), alive: true, hover: null };
    let W = 0, R = 0, dpr = 1;
    const size = () => { const w = canvas.clientWidth; if (!w) { R = 0; return; } dpr = Math.min(2, window.devicePixelRatio || 1); W = w; canvas.width = w * dpr; canvas.height = w * dpr; R = w / 2 - 6; };
    size(); const ro = new ResizeObserver(size); ro.observe(canvas);
    const proj = (lat, lon) => {
      const p = lat * RAD, l = (lon - st.lon) * RAD, p0 = st.lat * RAD;
      const z = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
      return [W / 2 + R * Math.cos(p) * Math.sin(l), W / 2 - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)), z];
    };
    const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--ink').trim() || '#1d1c1a';
    const frame = now => {
      if (!st.alive || !canvas.isConnected) { st.alive = false; st.running = false; ro.disconnect(); return; }
      if (st.goal) { const d = ((st.goal[1] - st.lon + 540) % 360) - 180, e = st.goal[0] - st.lat; st.lon += d * 0.08; st.lat += e * 0.08; if (Math.abs(d) < 0.2 && Math.abs(e) < 0.2) st.goal = null; }
      else if (!st.drag && !document.hidden) st.lon -= st.vlon;
      if (R < 20) { size(); if (R < 20) { requestAnimationFrame(frame); return; } }
      const t = (now - st.t0) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, W);
      const sea = g.createRadialGradient(W / 2 - R * 0.35, W / 2 - R * 0.4, R * 0.1, W / 2, W / 2, R);
      sea.addColorStop(0, '#3a3633'); sea.addColorStop(1, '#1c1a18');
      g.fillStyle = sea; g.beginPath(); g.arc(W / 2, W / 2, R, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d8d4cc';
      for (let i = 0; i < dots.length; i += 2) { const [x, y, z] = proj(dots[i], dots[i + 1]); if (z <= 0.02) continue; g.globalAlpha = 0.25 + 0.6 * z; const r = Math.max(0.6, R / 300 * (0.6 + 0.6 * z)); g.fillRect(x - r, y - r, r * 2, r * 2); }
      g.globalAlpha = 1;
      const shown = [];
      st.items.forEach((it, i) => {
        const [x, y, z] = proj(it.lat, it.lon); if (z <= 0.05) return;
        const k = Math.sqrt(it.value / st.max), r = Math.max(3, k * R * 0.12) * (0.7 + 0.3 * z);
        const ph = (t * 0.7 + i * 0.37) % 1;
        g.strokeStyle = 'rgba(255,122,69,' + (0.6 * (1 - ph) * z).toFixed(3) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r * (1 + ph * 1.2), 0, Math.PI * 2); g.stroke();
        g.fillStyle = it === st.pick ? 'rgba(255,255,255,.95)' : 'rgba(255,122,69,' + (0.45 + 0.45 * z).toFixed(3) + ')';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        shown.push({ it, x, y, r, z, i });
      });
      g.font = '600 ' + Math.max(11, R / 22) + 'px "Schibsted Grotesk",system-ui,sans-serif'; g.textAlign = 'center';
      shown.filter(s => s.i < 6 || s.it === st.pick).forEach(s => { const lbl = s.it.country; g.fillStyle = 'rgba(0,0,0,.55)'; const w = g.measureText(lbl).width + 10; g.fillRect(s.x - w / 2, s.y - s.r - 22, w, 17); g.fillStyle = '#fff'; g.fillText(lbl, s.x, s.y - s.r - 9); });
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.beginPath(); g.arc(W / 2, W / 2, R, 0, Math.PI * 2); g.stroke();
      st.shown = shown;
      requestAnimationFrame(frame);
    };
    const at = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); st.drag = { p: at(e), lon: st.lon, lat: st.lat, moved: false }; st.goal = null; });
    canvas.addEventListener('pointermove', e => { if (!st.drag) return; const [x, y] = at(e), dx = x - st.drag.p[0], dy = y - st.drag.p[1]; if (Math.abs(dx) + Math.abs(dy) > 4) st.drag.moved = true; st.lon = st.drag.lon - dx / R * 57; st.lat = Math.max(-70, Math.min(70, st.drag.lat + dy / R * 57)); });
    canvas.addEventListener('pointerup', e => { const d = st.drag; st.drag = null; if (d && !d.moved && st.shown) { const [x, y] = at(e); const hit = st.shown.filter(s => Math.hypot(s.x - x, s.y - y) < s.r + 8).sort((a, b) => b.z - a.z)[0]; if (hit && st.onpick) st.onpick(hit.it); } });
    return {
      set(items, u) { st.items = items; st.unit = u; st.max = Math.max(1e-9, ...items.map(i => i.value)); st.pick = null; },
      focus(it) { st.pick = it; st.goal = [Math.max(-60, Math.min(60, it.lat)), it.lon]; },
      onpick(f) { st.onpick = f; },
      stop() { st.alive = false; },
      get running() { return st.running; },
      start() { if (st.running) return; st.alive = true; st.running = true; ro.observe(canvas); requestAnimationFrame(frame); }
    };
  }

  async function worldPage(token, want) {
    loading('Loading the globe…');
    const [lr, wr] = await Promise.allSettled([api('land', {}, 86400000), api('world', {}, 600000)]);
    if (token !== route.token) return;
    if (wr.status === 'rejected') return show(fail(wr.reason));
    const layers = wr.value.data.layers, dots = lr.status === 'fulfilled' ? lr.value.data.dots : [];
    const canvas = h('canvas', { class: 'globe', role: 'img', 'aria-label': 'Spinning globe with a bubble for each country' });
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'What the globe shows' });
    const info = h('div', { class: 'ginfo', 'aria-live': 'polite' }), list = h('ol', { class: 'rank' }), about = h('p', { class: 'sub' });
    const G = globe(canvas, dots);
    const pickRow = it => { G.focus(it); list.querySelectorAll('li').forEach(li => li.classList.toggle('on', li.dataset.code === it.code)); const L = layers.find(l => l.id === cur); info.replaceChildren(...[h('b', null, it.country), ' · ', L.unit === 'rank' ? 'Rank ' + it.rank + ' of ' + L.entities : fmtVal(it.value, L.unit), it.count > 1 ? ' · ' + it.count + (L.id === 'companies' ? ' companies' : ' exchanges') : '', it.top && it.top.length ? h('div', { class: 'sub' }, 'Largest: ' + it.top.map(x => x.name + ' (' + fmtVal(x.value, L.unit) + ')').join(', ')) : ''].filter(x => x !== null && x !== undefined)); };
    G.onpick(pickRow);
    let cur = 'companies', gall = false;
    const gq = h('input', { type: 'search', placeholder: 'Find a country', 'aria-label': 'Find a country', class: 'nq', oninput: () => choose(cur) });
    const gmore = h('button', { type: 'button', class: 'alt', onclick: () => { gall = !gall; choose(cur); } });
    const gcsv = h('button', { type: 'button', class: 'alt', onclick: () => { const L = layers.find(l => l.id === cur); if (!L || !L.available) return; const rows = [['country', L.unit === 'rank' ? 'rank' : 'value_' + L.unit.toLowerCase(), 'top_names'], ...L.items.map(it => [it.country, L.unit === 'rank' ? it.rank : it.value, (it.top || []).map(x => x.name).join('; ')])]; const q = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v; const a = h('a', { href: URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(',')).join('\n') + '\n'], { type: 'text/csv' })), download: 'krutez-world-' + L.id + '.csv' }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 500); } }, 'Download CSV');
    const choose = id => {
      cur = id; const L = layers.find(l => l.id === id);
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
      if (!L.available) { G.set([], ''); list.replaceChildren(h('li', { class: 'empty' }, L.message)); about.textContent = ''; info.textContent = ''; return; }
      const items = L.items.slice(0, 40);
      G.set(items, L.unit);
      const top = items[0] ? items[0].value : 1, qq = gq.value.trim().toLowerCase(), shown = L.items.map((it, i) => [it, i]).filter(([it]) => !qq || it.country.toLowerCase().includes(qq)).slice(0, gall ? 500 : 15);
      gmore.hidden = L.items.length <= 15 || !!qq; gmore.textContent = gall ? 'Show the top 15' : 'Show all ' + L.items.length + ' countries';
      list.replaceChildren(...(shown.length ? [] : [h('li', { class: 'empty' }, 'No country matches.')]), ...shown.map(([it, i]) => {
        const bar = h('i', { style: 'width:0%' });
        const li = h('li', { 'data-code': it.code, tabindex: 0, role: 'button', onclick: () => pickRow(it), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickRow(it); } } },
          h('span', { class: 'rn' }, L.unit === 'rank' ? '#' + it.rank : i + 1), h('span', { class: 'rc' }, it.country), h('span', { class: 'rv' }, L.unit === 'rank' ? '' : fmtVal(it.value, L.unit)), h('span', { class: 'rb' }, bar));
        requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = Math.min(100, (L.unit === 'rank' ? (21 - it.rank) / 20 * 100 : it.value / top * 100)).toFixed(1) + '%'; }));
        return li;
      }));
      const tot = L.total ? ' Total: ' + fmtVal(L.total, L.unit) + (L.entities ? ' across ' + L.entities.toLocaleString('en-US') + (L.id === 'companies' ? ' companies' : ' exchanges') : '') + '.' : '';
      const miss = L.unplacedValue > 0 ? (L.id === 'nodes' ? ' Not placed on the map: ' : ' Not on the map (no country given): ') + fmtVal(L.unplacedValue, L.unit) + '.' : '';
      about.replaceChildren(L.note + tot + miss + ' ', h('b', null, L.source), L.asOf ? ' · ' + new Date(L.asOf).toLocaleDateString(undefined, { dateStyle: 'medium' }) : L.fetchedAt ? ' · updated ' + ago(Date.parse(L.fetchedAt) / 1000) : '');
      if (items[0]) pickRow(items[0]);
    };
    const NAMES = { companies: 'Companies', futures: 'Futures', spot: 'Spot trading', nodes: 'Nodes', adoption: 'Everyday use' };
    layers.forEach(L => tabs.append(h('button', { type: 'button', role: 'tab', 'data-id': L.id, class: L.available ? '' : 'off', onclick: () => choose(L.id) }, NAMES[L.id] || L.title)));
    show(h('h1', null, 'Bitcoin around the world'),
      h('p', { class: 'sub' }, 'Where Bitcoin is held and traded, from live public data. Drag the globe to turn it, or tap a country.'),
      tabs,
      h('div', { class: 'world' }, h('div', { class: 'gwrap' }, canvas, info, lr.status === 'rejected' ? h('p', { class: 'sub' }, 'The map outline is not available right now, so only the countries are shown.') : null), h('div', null, gq, list, h('div', { class: 'pager' }, gmore, gcsv), about)));
    choose(want && layers.find(l => l.id === want && l.available) ? want : layers.find(l => l.id === 'companies' && l.available) ? 'companies' : layers.find(l => l.available).id);
    G.start();
  }

  // ---------- news ----------
  const newsList = items => h('ul', { class: 'rows news' }, items.map(it => h('li', null, h('div', null, h('a', { href: it.url, target: '_blank', rel: 'noopener noreferrer' }, h('b', null, it.title)), h('div', { class: 'sub' }, it.source + ' · ' + ago(Date.parse(it.time) / 1000))))));
  async function newsPage(token) {
    loading('Loading Bitcoin news…');
    const r = await api('news', {}, 300000);
    if (token !== route.token) return;
    const all = r.data.items, srcs = [...new Set(all.map(i => i.source))], q = h('input', { type: 'search', placeholder: 'Search headlines', 'aria-label': 'Search headlines', class: 'nq' }), chips = h('div', { class: 'units nchips', role: 'group', 'aria-label': 'Publisher' }), box = h('div', { 'aria-live': 'polite' });
    let pick = 'all';
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), now = Date.now();
      const items = all.filter(i => (pick === 'all' || i.source === pick) && words.every(w => i.title.toLowerCase().includes(w)));
      chips.replaceChildren(...['all', ...srcs].map(x => h('button', { type: 'button', 'aria-pressed': String(x === pick), onclick: () => { pick = x; draw(); } }, x === 'all' ? 'All (' + all.length + ')' : x + ' (' + all.filter(i => i.source === x).length + ')')));
      const age = i => now - Date.parse(i.time), groups = [['In the last 3 hours', i => age(i) < 3 * 3600e3], ['Earlier today', i => age(i) >= 3 * 3600e3 && age(i) < 24 * 3600e3], ['This week', i => age(i) >= 24 * 3600e3]];
      box.replaceChildren(...(items.length ? groups.map(([t, f]) => { const g = items.filter(f); return g.length ? h('section', { class: 'card' }, h('h2', { class: 'grp' }, t + ' · ' + g.length), newsList(g)) : null; }).filter(Boolean) : [h('p', { class: 'empty' }, 'No headlines match.')]));
    };
    q.addEventListener('input', draw);
    show(h('h1', null, 'Bitcoin news'), h('p', { class: 'sub' }, 'Latest headlines from ' + r.data.sources.filter(s => s.ok).map(s => s.name).join(', ') + '. Each link opens the publisher’s own page. Krutez does not write or check these stories. Refreshes every 5 minutes.'), h('div', { class: 'card nbar' }, q, chips), box);
    draw();
  }


  // ---------- everyday tools ----------
  const satsOf = (val, u) => { // exact satoshis from a typed amount in BTC, sats or USD (USD uses the live price)
    const s = String(val).trim().replace(/,/g, '');
    if (u === 'btc') { if (!/^\d{1,8}(\.\d{1,8})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return BigInt(w) * 100000000n + BigInt(f.padEnd(8, '0')); }
    if (u === 'sats') return /^\d{1,16}$/.test(s) ? BigInt(s) : null;
    if (u === 'usd') { if (!/^\d{1,9}(\.\d{1,2})?$/.test(s) || !price) return null; return BigInt(Math.round(Number(s) / price * 1e8)); }
    return null;
  };
  const btcPlain = sats => { const v = BigInt(sats), w = v / 100000000n, f = (v % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return w.toString() + (f ? '.' + f : ''); };
  const amountInput = (id, def = '') => { const inp = h('input', { id, type: 'text', inputmode: 'decimal', value: def, autocomplete: 'off' }), sel = h('select', { 'aria-label': 'Unit' }, h('option', { value: 'usd' }, 'USD'), h('option', { value: 'btc' }, 'BTC'), h('option', { value: 'sats' }, 'sats')); return { inp, sel, el: h('div', { class: 'amtin' }, inp, sel), sats: () => satsOf(inp.value, sel.value) }; };
  const shortAddr = a => { const g = a.match(/.{1,4}/g); return h('span', { class: 'chunks' }, g.map((c, i) => h('span', { class: i < 2 || i >= g.length - 2 ? 'hl' : '' }, c))); };
  const qrImg = text => { const img = h('img', { class: 'qr', alt: 'QR code for this payment', width: 260, height: 260 }); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(window.KrutezQR.svg(text)); return img; };

  async function toolsHome(token) {
    const card = (href, title, text) => h('a', { class: 'tool', href }, h('b', null, title), h('span', null, text));
    const X = window.KXT ? window.KXT.LIST : [];
    const pick = (...ids) => ids.map(id => { const x = X.find(y => y[0] === id); return x ? card('#/tools/' + x[0], x[1], x[2]) : null; }).filter(Boolean);
    const sec = (id, title, sub, ...cards) => h('section', { class: 'tsec', id: 'tools-' + id }, h('h2', { class: 'grp' }, title), sub ? h('p', { class: 'sub' }, sub) : null, h('div', { class: 'tools' }, ...cards));
    const aiNote = h('span', null, 'Answers, summaries and drafts. Daily limits apply. Krutez AI never gives financial advice.');
    fetch('/api/agent').then(r => r.json()).then(j => { if (!j.ready) aiNote.append(' ', h('span', { class: 'tag wait' }, 'Not switched on yet')); }).catch(() => {});
    const idx = [['bitcoin', 'Bitcoin'], ['markets', 'Markets and portfolio'], ['ai', 'AI'], ['daily', 'Everyday tools'], ['security', 'Security Centre'], ['learn', 'Learn']];
    show(h('h1', null, 'Krutez tools'), h('p', { class: 'sub' }, 'Free tools for Bitcoin, crypto markets, everyday maths and staying safe. No sign-up. Anything you save stays in this browser, and Krutez never asks for your keys or seed phrase.'),
      h('nav', { class: 'chips tindex', 'aria-label': 'Tool sections' }, idx.map(([id, t]) => h('a', { class: 'chip', href: '#/tools', onclick: e => { e.preventDefault(); const el = document.getElementById('tools-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, t))),
      sec('bitcoin', 'Bitcoin', 'Send, receive, track and plan with live Bitcoin data.',
        card('#/', 'Bitcoin explorer', 'Search any transaction, address or block height.'),
        card('#/track', 'Track a payment', 'Did it arrive? How many confirmations? Is it stuck, and what can you do?'),
        card('#/request', 'Request a payment', 'Make a QR code and link for an exact amount, then watch it arrive.'),
        card('#/check', 'Before you send', 'Check the address, amount and fee before you press send.'),
        ...pick('feeest', 'network', 'stuck', 'timing', 'lightning', 'lnaddr'),
        card('#/savings', 'Bitcoin DCA calculator', 'What buying a fixed amount on a schedule would be worth, with average price and profit or loss.'),
        ...pick('watch', 'clock', 'mining', 'convert', 'time', 'bot'),
        card('#/world/nodes', 'Bitcoin node map', 'Where the computers running Bitcoin are, by country, on the live globe.'),
        card('#/tools/fees', 'Transaction ID from raw data', 'Work out a transaction\u2019s ID on your device before you broadcast it.')),
      sec('markets', 'Markets and portfolio', 'Live prices for the top coins, your holdings, a watchlist and alerts.',
        ...pick('crypto', 'portfolio', 'coinwatch', 'alerts'),
        h('a', { class: 'tool', href: '/markets' }, h('b', null, 'Bitcoin markets'), h('span', null, 'Live price, candles, exchanges ranked by depth, futures and company holdings.')),
        ...pick('impact', 'reserves'),
        h('a', { class: 'tool', href: '/markets#widgets' }, h('b', null, 'Widgets for your website'), h('span', null, 'A live price, fee or market box for any site, in one line.'))),
      sec('ai', 'AI', aiNote, ...pick('assistant', 'pdf', 'research', 'write')),
      sec('daily', 'Everyday tools', 'Free for everyone. They run on your device.', ...pick('currency', 'qrmake', 'password', 'percent', 'units', 'files', 'tz', 'calc', 'scical')),
      sec('security', 'Security Centre', 'Check before you trust. Warnings come from real, named lists, never made-up scores.', ...pick('validate', 'risk', 'txrisk', 'site', 'qr', 'message', 'health', 'backup', 'checklist', 'scams')),
      sec('learn', 'Learn', null, ...pick('learn')),
      h('h2', { class: 'grp' }, 'Coming in 2028 on paid plans'),
      h('p', { class: 'sub' }, 'On-chain tools planned for the Pro plan ($19 a month), with bulk versions on Business ($99 a month). Your own wallet signs every transaction. They are not available yet, and plans and prices may change before they open. Everything above stays free.'),
      h('div', { class: 'tools' }, (window.KXT ? window.KXT.SOON : []).map(([t, plan, text]) => h('div', { class: 'tool soon', 'aria-disabled': 'true' }, h('span', { class: 'soontag' }, 'Coming soon · ' + plan), h('b', null, t), h('span', null, text)))));
  }

  // Helpers shared with explorer-tools.js.
  const K = {
    h, api, show, fail, kv, n, Amt, rate, when, ago, copy, stat, tick, btcPlain,
    get route() { return route; }, getPrice: () => price,
    amtText: s => amt(s), btc: sats => btcText(sats.toString()) + ' BTC',
    back: () => h('a', { class: 'back', href: '#/tools' }, '← Tools')
  };

  // Track a payment: a transaction ID or an address.
  async function trackPage(id, token) {
    const q = h('input', { id: 'tq', value: id || '', placeholder: 'Transaction ID or Bitcoin address', autocomplete: 'off', spellcheck: 'false' });
    const out = h('div', { 'aria-live': 'polite' });
    const form = h('form', { class: 'row2', onsubmit: e => { e.preventDefault(); const v = q.value.trim(); if (v) location.hash = '#/track/' + encodeURIComponent(v); } }, q, h('button', null, 'Track'));
    show(h('a', { class: 'back', href: '#/tools' }, '← Tools'), h('h1', null, 'Track a payment'), h('p', { class: 'sub' }, 'Paste the transaction ID from the sender, or your own address. The page checks again every 30 seconds.'), h('section', { class: 'card' }, form), out);
    if (!id) return;
    const run = async () => {
      if (token !== route.token) return;
      try {
        if (/^[0-9a-f]{64}$/i.test(id)) await trackTx(id.toLowerCase(), out, token); else await trackAddr(id, out, token);
      } catch (e) { if (token === route.token) out.replaceChildren(fail(e)); }
    };
    await run(); route.timer = setInterval(() => { if (!document.hidden) run(); }, 30000);
  }
  async function trackTx(id, out, token) {
    const [r, m] = await Promise.all([api('tx', { txid: id }, 20000), api('mempool', {}, 15000).catch(() => null)]);
    if (token !== route.token) return;
    const t = r.data, pool = m && m.data, kids = [];
    if (t.confirmed) {
      const c = t.confirmations, steps = [1, 3, 6];
      kids.push(h('section', { class: 'card status ok' }, h('h2', null, c >= 6 ? '✓ Confirmed, and settled' : '✓ Confirmed'), h('p', null, n(c) + (c === 1 ? ' confirmation' : ' confirmations') + ' · in block ' + n(t.blockHeight) + ' · ' + ago(t.blockTime)),
        h('div', { class: 'steps' }, steps.map(s => h('span', { class: c >= s ? 'on' : '' }, s + (s === 1 ? ' confirmation' : ' confirmations')))),
        h('p', { class: 'sub' }, 'Each new block adds a confirmation, about every 10 minutes. Many services treat 1 confirmation as enough for small amounts and wait for 3 to 6 for large ones.')));
    } else {
      const r8 = t.feeRate, blocks = pool && pool.nextBlocks || [], fees = pool && pool.fees;
      let at = -1; for (let i = 0; i < blocks.length; i++) if (blocks[i].feeRange && r8 >= blocks[i].feeRange[0]) { at = i; break; }
      const mins = at >= 0 ? (at + 1) * 10 : null;
      const kidsA = [h('h2', null, '⏳ Sent, waiting for its first confirmation'), h('p', null, 'Seen by the network. Fee rate: ', h('b', null, rate(r8)), t.feeSats ? ' (' + amt(t.feeSats) + ')' : '')];
      if (at >= 0) kidsA.push(h('p', null, 'Estimate: ', h('b', null, at === 0 ? 'in the next block, about 10 minutes' : 'in about ' + (at + 1) + ' blocks, roughly ' + mins + ' minutes'), '. Estimates change as new transactions arrive.'));
      else kidsA.push(h('p', null, h('b', null, 'Its fee is lower than everything miners are likely to pick soon.'), ' It may wait hours or days, until the queue empties. Most nodes drop a transaction that has waited about two weeks; the coins then stay with the sender.'));
      if (at < 0 || at > 2) {
        const target = fees ? fees.halfHour : null;
        kidsA.push(h('div', { class: 'advice' }, h('h3', null, 'How to speed it up'),
          t.rbf ? h('p', null, h('b', null, 'The sender can replace it with a higher fee.'), ' This transaction allows it (replace-by-fee). In their wallet, look for "Speed up" or "Bump fee"', target ? ' and choose about ' + rate(target) + '.' : '.') : h('p', null, 'This transaction does not allow the sender to replace it with a higher fee.'),
          h('p', null, h('b', null, 'The receiver can pull it through'), ' by spending the coins they are receiving with a high fee (called child-pays-for-parent), if their wallet supports it.'),
          h('p', null, h('a', { class: 'btn', href: '#/tools/stuck/' + t.txid }, 'Work out the exact fee to speed it up')),
          h('p', { class: 'warnline' }, 'Nobody can speed it up for a payment by message. Anyone offering that is running a scam.')));
      }
      kids.push(h('section', { class: 'card status wait' }, kidsA));
    }
    kids.push(h('section', { class: 'card' }, h('h3', null, 'Payment'), kv([['Transaction', link('tx', t.txid, h('span', { class: 'id' }, short(t.txid)))], ['Total sent out', Amt(t.totalOutSats)], !t.coinbase && ['To other addresses', h('span', null, 'Up to ', Amt(t.sentToOthersSats))], ['Outputs', t.outputs.map(o => h('div', null, o.address ? h('span', { class: 'mono' }, o.address) : 'No address', ' · ', Amt(o.valueSats), o.toPayer ? ' (change)' : ''))]]), h('p', { class: 'sub' }, 'Last checked ' + new Date().toLocaleTimeString() + '.')));
    out.replaceChildren(...kids);
  }
  async function trackAddr(a, out, token) {
    const [s, x] = await Promise.all([api('address', { address: a }, 20000), api('address-txs', { address: a }, 20000)]);
    if (token !== route.token) return;
    const inc = x.data.items.filter(t => BigInt(t.receivedSats || '0') > 0n).slice(0, 8);
    out.replaceChildren(h('section', { class: 'card' }, h('h2', null, 'Payments to this address'), h('p', null, h('span', { class: 'mono' }, s.data.address)),
      h('p', null, 'Balance ', Amt(s.data.balanceSats), BigInt(s.data.pendingChangeSats) > 0n ? h('span', null, ' · ', Amt(s.data.pendingChangeSats), ' waiting to confirm') : ''),
      inc.length ? h('ul', { class: 'rows' }, inc.map(t => h('li', null, h('div', null, h('b', null, '+', Amt(t.receivedSats)), h('div', { class: 'sub' }, t.confirmed ? '✓ ' + n(t.confirmations) + ' confirmations · ' + when(t.blockTime) : '⏳ Waiting to confirm')), h('a', { class: 'btn alt', href: '#/track/' + t.txid }, 'Track')))) : h('p', { class: 'empty' }, 'No payments received yet.'),
      h('p', { class: 'sub' }, 'Last checked ' + new Date().toLocaleTimeString() + '. Shows the newest 25 transactions.')));
  }

  // Request a payment: a standard bitcoin: link (BIP 21) and QR code, made on this device.
  const bip21 = (addr, sats, label, msg) => { const q = []; if (sats) q.push('amount=' + btcPlain(sats)); if (label) q.push('label=' + encodeURIComponent(label)); if (msg) q.push('message=' + encodeURIComponent(msg)); return 'bitcoin:' + addr + (q.length ? '?' + q.join('&') : ''); };
  async function requestPage(token) {
    if (!price) await tick();
    const addr = h('input', { id: 'ra', placeholder: 'Your Bitcoin address (bc1…, 1… or 3…)', autocomplete: 'off', spellcheck: 'false' });
    const am = amountInput('ram', ''), label = h('input', { id: 'rl', maxlength: 40, placeholder: 'For example: Invoice 42' });
    const out = h('div', { 'aria-live': 'polite' });
    const make = async e => {
      e.preventDefault(); out.replaceChildren(h('p', { class: 'loading' }, 'Checking the address…'));
      try {
        const r = await api('search', { q: addr.value.trim() });
        if (r.data.type !== 'address') throw new Error('That is not a Bitcoin address. Paste the receive address from your own wallet.');
        const sats = am.inp.value.trim() ? am.sats() : null;
        if (am.inp.value.trim() && (sats === null || sats <= 0n)) throw new Error(am.sel.value === 'usd' && !price ? 'The live price is not available, so enter the amount in BTC or sats.' : 'Type the amount as a number, for example 25 or 0.0005.');
        if (sats !== null && sats < 546n) throw new Error('That is below 546 sats, which most wallets will not send.');
        location.hash = '#/pay/' + r.data.id + '/' + (sats ? btcPlain(sats) : '0') + (label.value.trim() ? '/' + encodeURIComponent(label.value.trim().slice(0, 40)) : '');
      } catch (err) { out.replaceChildren(fail(err)); }
    };
    show(h('a', { class: 'back', href: '#/tools' }, '← Tools'), h('h1', null, 'Request a payment'), h('p', { class: 'sub' }, 'Make a QR code and a link for an exact amount. The payer scans it with any Bitcoin wallet. Use a receive address from a wallet you control.'),
      h('section', { class: 'card' }, h('form', { class: 'formgrid', onsubmit: make }, h('label', null, 'Your Bitcoin address', addr), h('label', null, 'Amount (optional)', am.el), h('label', null, 'Note for the payer (optional)', label), h('button', null, 'Make the QR code')), h('p', { class: 'sub' }, 'Amounts in USD are turned into BTC at the live price when you press the button.')), out);
  }
  async function payPage(addr, btcAmt, label, token) {
    const valid = await api('search', { q: addr }).catch(() => null);
    if (token !== route.token) return;
    if (!valid || valid.data.type !== 'address') return show(fail(new Error('This payment link has an address that is not valid.')));
    const sats = btcAmt && btcAmt !== '0' ? satsOf(btcAmt, 'btc') : null, lbl = label ? String(label).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 40) : '';
    const uri = bip21(valid.data.id, sats, lbl), page = location.origin + '/explorer#/pay/' + valid.data.id + '/' + (sats ? btcPlain(sats) : '0') + (lbl ? '/' + encodeURIComponent(lbl) : '');
    const state = h('div', { class: 'paystate wait', 'aria-live': 'polite' }, '⏳ Waiting for the payment…');
    const opened = Date.now() / 1000 - 3600;
    show(h('section', { class: 'card pay' }, h('h1', null, lbl || 'Bitcoin payment'), sats ? h('p', { class: 'big' }, btcPlain(sats) + ' BTC', price ? h('span', { class: 'sub' }, ' ≈ $' + (Number(sats) / 1e8 * price).toLocaleString('en-US', { maximumFractionDigits: 2 })) : '') : h('p', { class: 'sub' }, 'Any amount'),
      qrImg(uri), h('p', null, shortAddr(valid.data.id)),
      h('div', { class: 'pager' }, copy(valid.data.id), h('button', { type: 'button', class: 'alt', onclick: async e => { try { await navigator.clipboard.writeText(uri); e.target.textContent = 'Copied'; } catch {} } }, 'Copy payment link'), h('button', { type: 'button', class: 'alt', onclick: async e => { try { if (navigator.share) await navigator.share({ title: lbl || 'Bitcoin payment', url: page }); else { await navigator.clipboard.writeText(page); e.target.textContent = 'Page link copied'; } } catch {} } }, 'Share this page')),
      h('p', { class: 'note warnline' }, 'This request was made by whoever shared this link, not by Krutez. Krutez does not know who owns this address. Pay only if you trust the person who sent it.'), state, h('p', { class: 'sub' }, 'Check the address on the payer’s screen matches, especially the highlighted start and end. This page watches the address and updates by itself.')));
    const check = async () => {
      if (token !== route.token) return;
      try {
        const x = await api('address-txs', { address: valid.data.id }, 15000);
        const hit = x.data.items.find(t => (!t.confirmed || t.blockTime >= opened) && BigInt(t.receivedSats || '0') > 0n && (!sats || BigInt(t.receivedSats) >= sats));
        if (!hit) return;
        state.className = 'paystate ' + (hit.confirmed ? 'ok' : 'seen');
        state.replaceChildren(hit.confirmed ? '✓ Paid and confirmed: ' : '✓ Payment seen, waiting to confirm: ', Amt(hit.receivedSats), ' ', link('tx', hit.txid, 'View'));
      } catch {}
    };
    await check(); route.timer = setInterval(() => { if (!document.hidden) check(); }, 20000);
  }

  // Before you send: catches the costly mistakes.
  async function checkPage(token) {
    if (!net || !price) await tick();
    const addr = h('input', { id: 'ca', placeholder: 'Address you are sending to', autocomplete: 'off', spellcheck: 'false' }), am = amountInput('cam', '');
    const speed = h('select', { id: 'cs' }, h('option', { value: 'fastest' }, 'Next block'), h('option', { value: 'halfHour', selected: true }, 'About 30 minutes'), h('option', { value: 'hour' }, 'About 1 hour'), h('option', { value: 'economy' }, 'No hurry'));
    const out = h('div', { 'aria-live': 'polite' });
    const item = (kind, title, text) => h('li', { class: 'chk ' + kind }, h('b', null, (kind === 'ok' ? '✓ ' : kind === 'bad' ? '✗ ' : '⚠ ') + title), text ? h('div', null, text) : null);
    const run = async e => {
      e.preventDefault(); const a = addr.value.trim(), list = []; out.replaceChildren(h('p', { class: 'loading' }, 'Checking…'));
      if (/^ln(bc|tb)/i.test(a)) list.push(item('bad', 'This is a Lightning invoice, not a Bitcoin address', 'Pay it from a wallet that supports Lightning. Sending on-chain to it is not possible.'));
      else if (/^0x[0-9a-f]{40}$/i.test(a)) list.push(item('bad', 'This is an Ethereum-style address', 'Bitcoin sent here would be lost. Ask for a Bitcoin address.'));
      else if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) list.push(item('bad', 'This looks like a Tron address (often used for USDT)', 'Bitcoin sent here would be lost. Ask for a Bitcoin address.'));
      else if (/^(tb1|bcrt1|[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$)/.test(a)) list.push(item('bad', 'This is a test-network address', 'Real bitcoin cannot be sent to it.'));
      let ok = false;
      if (!list.length) {
        try { const r = await api('search', { q: a }); ok = r.data.type === 'address'; if (!ok) list.push(item('bad', 'That is not a Bitcoin address', 'It looks like a ' + (r.data.type === 'tx' ? 'transaction ID' : 'block') + '.')); }
        catch { list.push(item('bad', 'That is not a valid Bitcoin address', 'Check it is copied in full. One wrong character makes the built-in check fail, which protects you from typos.')); }
      }
      if (ok) {
        list.push(item('ok', 'Valid Bitcoin address', h('span', null, 'Its built-in checksum is correct. ', /^bc1p/i.test(a) ? 'It is a Taproot address (bc1p); most current wallets can send to it.' : /^bc1q/i.test(a) ? 'It is a SegWit address (bc1q).' : /^3/.test(a) ? 'It is a script address (3…).' : 'It is a legacy address (1…).')));
        list.push(item('warn', 'Compare it with the address you were given', h('span', null, 'Some malware swaps copied addresses. Check the start and the end match: ', shortAddr(/^bc1/i.test(a) ? a.toLowerCase() : a))));
        const [info, shield] = await Promise.all([api('address', { address: a }, 20000).catch(() => null), fetch('/api/shield', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ addresses: [a] }) }).then(r => r.json()).catch(() => null)]);
        if (shield && shield.addresses) list.push(shield.addresses.bad.length ? item('bad', 'This address is on a public sanctions list', 'Do not send. Sending to it may be illegal where you live.') : item('ok', 'Not on the public sanctions list', 'Checked against ' + n(shield.addresses.size) + ' listed addresses. This does not prove the receiver is honest.'));
        if (info) list.push(info.data.confirmedTxCount + info.data.pendingTxCount === 0 ? item('ok', 'A fresh address', 'It has never been used. That is normal for a new receive address.') : item('warn', 'This address has been used before', n(info.data.confirmedTxCount + info.data.pendingTxCount) + ' transactions so far. Fine if you expected that; if someone says it is brand new, ask why.'));
      }
      const sats = am.inp.value.trim() ? am.sats() : null;
      if (am.inp.value.trim() && sats === null) list.push(item('bad', 'The amount could not be read', 'Type a number, for example 25 or 0.0005.'));
      if (sats !== null) {
        const f = net && net.fees ? net.fees[speed.value] : null, fee = f ? BigInt(Math.ceil(f * 141)) : null;
        if (sats < 546n) list.push(item('bad', 'The amount is too small to send', 'Below 546 sats most wallets and nodes refuse it.'));
        else list.push(item('ok', 'Amount: ' + btcPlain(sats) + ' BTC', price ? '≈ $' + (Number(sats) / 1e8 * price).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' at the live price.' : ''));
        if (fee !== null && sats >= 546n) { const pct = Number(fee) / Number(sats) * 100; list.push(item(pct > 5 ? 'warn' : 'ok', 'Fee: about ' + btcPlain(fee) + ' BTC (' + rate(f) + ')', (price ? '≈ $' + (Number(fee) / 1e8 * price).toFixed(2) + ', ' : '') + pct.toFixed(pct < 1 ? 2 : 1) + '% of the amount, for a simple payment. ' + (pct > 5 ? 'That is a large share. Waiting for a lower fee, or sending more at once, costs less.' : ''))); }
        if (price && Number(sats) / 1e8 * price >= 1000) list.push(item('warn', 'A large amount', 'If this is the first payment to this address, send a small test first and ask the receiver to confirm it arrived.'));
      }
      list.push(item('warn', 'Bitcoin payments cannot be reversed', 'Nobody, including Krutez, can undo a payment or get it back for you. Be wary of anyone who rushes you.'));
      const bad = list.some(x => x.classList.contains('bad'));
      out.replaceChildren(h('section', { class: 'card' }, h('h2', null, bad ? 'Stop and fix the problems below' : 'Ready, with the notes below'), h('ul', { class: 'checks' }, list)));
    };
    show(h('a', { class: 'back', href: '#/tools' }, '← Tools'), h('h1', null, 'Before you send'), h('p', { class: 'sub' }, 'Paste the address and amount from your wallet. Krutez checks for the mistakes that cost people money. Nothing is sent anywhere, and nothing is stored.'),
      h('section', { class: 'card' }, h('form', { class: 'formgrid', onsubmit: run }, h('label', null, 'Sending to', addr), h('label', null, 'Amount', am.el), h('label', null, 'Speed', speed), h('button', null, 'Check'))), out);
  }

  // Savings calculator: real daily prices, whole satoshis.
  const priceAt = (P, t) => { let lo = 0, hi = P.length - 1; if (t < P[0][0]) return null; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (P[mid][0] <= t) lo = mid; else hi = mid - 1; } return P[lo][1]; };
  const lineChart = (series, opts = {}) => {
    const W = 900, H = 330, L = 62, B = 28, T = 12, R = 12, all = series.flatMap(s => s.points), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), log = opts.log, f = v => log ? Math.log10(Math.max(v, 1e-3)) : v, y0 = log ? f(Math.min(...ys)) : 0, y1 = f(Math.max(...ys)) || 1;
    const X = t => L + (t - x0) / Math.max(1, x1 - x0) * (W - L - R), Y = v => H - B - (f(v) - y0) / Math.max(1e-9, y1 - y0) * (H - B - T);
    const ns = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': opts.label || 'Chart' });
    const ticks = log ? [] : [0, .25, .5, .75, 1].map(k => (Math.max(...ys)) * k);
    if (log) { for (let p = Math.floor(y0); p <= Math.ceil(y1); p++) ticks.push(Math.pow(10, p)); }
    ticks.forEach(v => { const y = Y(v); if (y < T - 1 || y > H - B + 1) return; svg.append(el('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' })); const tx = el('text', { x: L - 6, y: y + 4, 'text-anchor': 'end' }); tx.textContent = '$' + (v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? Math.round(v / 1e3).toLocaleString('en-US') + 'k' : v >= 1 ? Math.round(v) : v.toFixed(2)); svg.append(tx); });
    const yrs = new Date(x0 * 1000).getUTCFullYear(), yre = new Date(x1 * 1000).getUTCFullYear(), step = Math.max(1, Math.ceil((yre - yrs + 1) / 7));
    if (x1 - x0 > 86400 * 400) for (let y = yrs + 1; y <= yre; y += step) { const t = Date.UTC(y, 0, 1) / 1000, tx = el('text', { x: X(t), y: H - 6, 'text-anchor': 'middle' }); tx.textContent = y; svg.append(tx); }
    else [x0, (x0 + x1) / 2, x1].forEach((t, i) => { const tx = el('text', { x: X(t), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === 2 ? 'end' : 'middle' }); tx.textContent = new Date(t * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); svg.append(tx); });
    series.forEach(s => { const d = s.points.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''); svg.append(el('path', { d, class: 'ln ' + (s.cls || '') })); });
    return svg;
  };
  async function savingsPage(token) {
    loading('Loading the price history…');
    const [hr, pr] = await Promise.all([api('history', {}, 3600000), api('price', {}, 60000).catch(() => null)]);
    if (token !== route.token) return;
    const P = hr.data.points, now = pr && pr.data.usd > 0 ? pr.data.usd : P[P.length - 1][1];
    const amtIn = h('input', { type: 'text', inputmode: 'decimal', value: '25', id: 'sa' }), freq = h('select', { id: 'sf' }, h('option', { value: 'w' }, 'every week'), h('option', { value: 'm', selected: true }, 'every month'));
    const first = new Date(P[0][0] * 1000).toISOString().slice(0, 10), start = h('input', { type: 'date', id: 'sd', min: first, max: new Date().toISOString().slice(0, 10), value: new Date(Date.now() - 4 * 365.25 * 864e5).toISOString().slice(0, 10) }), stop = h('input', { type: 'date', id: 'se', min: first, max: new Date().toISOString().slice(0, 10), value: new Date().toISOString().slice(0, 10) });
    const out = h('div', { 'aria-live': 'polite' });
    const calc = () => {
      const a = Number(amtIn.value.replace(/,/g, '')), t0 = Date.parse(start.value) / 1000, t1 = stop.value ? Math.min(Date.now() / 1000, Date.parse(stop.value) / 1000 + 86399) : Date.now() / 1000;
      if (Number.isFinite(t0) && t1 < t0) { out.replaceChildren(h('p', { class: 'err' }, 'The end date must be after the start date.')); return; }
      if (!(a > 0 && a <= 1e7) || !Number.isFinite(t0)) { out.replaceChildren(h('p', { class: 'err' }, 'Type an amount and a start date.')); return; }
      let sats = 0n, spent = 0, buys = 0; const val = [], inv = [];
      const d = new Date(Math.max(t0, P[0][0]) * 1000), end = t1, endNow = Date.now() / 1000 - end < 86400;
      while (d.getTime() / 1000 <= end) {
        const t = d.getTime() / 1000, p = priceAt(P, t);
        if (p) { sats += BigInt(Math.floor(a / p * 1e8)); spent += a; buys++; val.push([t, Number(sats) / 1e8 * p]); inv.push([t, spent]); }
        if (freq.value === 'w') d.setUTCDate(d.getUTCDate() + 7); else d.setUTCMonth(d.getUTCMonth() + 1);
      }
      if (!buys) { out.replaceChildren(h('p', { class: 'err' }, 'Pick an earlier start date.')); return; }
      const endP = endNow ? now : priceAt(P, end), worth = Number(sats) / 1e8 * endP, gain = (worth - spent) / spent * 100, avg = spent / (Number(sats) / 1e8);
      const lumpP = priceAt(P, Math.max(t0, P[0][0])), lump = spent / lumpP * endP;
      val.push([end, worth]); inv.push([end, spent]);
      out.replaceChildren(h('div', { class: 'grid' }, stat('You would have put in', '$' + Math.round(spent).toLocaleString('en-US'), buys + ' buys of $' + a.toLocaleString('en-US')), stat('Bitcoin bought', btcPlain(sats) + ' BTC', n(sats) + ' sats'), stat(endNow ? 'Worth today' : 'Worth on the end date', '$' + Math.round(worth).toLocaleString('en-US'), 'At $' + Math.round(endP).toLocaleString('en-US') + ' per BTC'), stat('Average price paid', '$' + Math.round(avg).toLocaleString('en-US'), 'per BTC, across all buys'), stat(gain >= 0 ? 'Gain' : 'Loss', (gain >= 0 ? '+' : '') + gain.toFixed(gain > 1000 ? 0 : 1) + '%', (gain >= 0 ? '+$' : '-$') + Math.abs(Math.round(worth - spent)).toLocaleString('en-US'))),
        h('section', { class: 'card' }, h('h2', null, 'Value over time'), h('p', { class: 'legend' }, h('i', { class: 'k1' }), ' Worth of your bitcoin  ', h('i', { class: 'k2' }), ' Money put in'), lineChart([{ points: inv, cls: 'inv' }, { points: val, cls: 'val' }], { label: 'Value of savings compared with money put in' }),
          h('p', { class: 'sub' }, 'Putting the whole $' + Math.round(spent).toLocaleString('en-US') + ' in on the first day instead would be worth about $' + Math.round(lump).toLocaleString('en-US') + (endNow ? ' today.' : ' on the end date.')),
          h('p', { class: 'sub' }, 'Each buy uses the latest price on or before its date: one price a day from ' + new Date(hr.data.dailyFrom * 1000).toLocaleDateString(undefined, { dateStyle: 'medium' }) + ', one a week before that. Fees and taxes are left out. Past prices do not predict future ones. Not financial advice.')));
    };
    [amtIn, freq, start, stop].forEach(e => e.addEventListener('input', calc));
    show(h('a', { class: 'back', href: '#/tools' }, '← Tools'), h('h1', null, 'Bitcoin DCA calculator'), h('p', { class: 'sub' }, 'Dollar-cost averaging: what buying a fixed amount of Bitcoin on a schedule would be worth, using real past prices.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Amount in USD', amtIn), h('label', null, 'How often', freq), h('label', null, 'Starting from', start), h('label', null, 'Until', stop))), out,
      h('details', { class: 'card howto' }, h('summary', null, 'How to use this tool'), h('p', null, 'Type how much you would buy each time, how often, and the dates. The result updates as you type.'), h('p', null, 'Average price paid = total put in ÷ bitcoin bought. Profit or loss compares that with the price on the end date (today\'s live price if the end date is today).'), h('p', null, 'Assumptions: no fees, no taxes, and each buy at the day\'s price. Past prices do not predict future ones.')));
    calc();
  }

  // Price chart for the overview.
  const priceChart = async (box, token) => {
    try {
      const r = await api('history', {}, 3600000); if (token !== route.token) return;
      const P = r.data.points, ranges = [['1M', 31], ['1Y', 366], ['5Y', 1827], ['All', 0]];
      const body = h('div'), tabs = h('div', { class: 'tabs small' });
      const draw = (days, btn) => {
        tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
        const from = days ? Date.now() / 1000 - days * 86400 : 0, pts = P.filter(p => p[0] >= from);
        if (price) pts.push([Date.now() / 1000, price]);
        const a = pts[0][1], z = pts[pts.length - 1][1], ch = (z - a) / a * 100;
        body.replaceChildren(...[h('p', null, h('b', null, '$' + Math.round(z).toLocaleString('en-US')), ' ', h('span', { class: 'tag ' + (ch >= 0 ? 'ok' : 'bad') }, (ch >= 0 ? '+' : '') + ch.toFixed(Math.abs(ch) >= 1000 ? 0 : 1) + '%'), h('span', { class: 'sub' }, ' over this period')), lineChart([{ points: pts, cls: 'val' }], { log: !days || days > 1000, label: 'Bitcoin price in US dollars' }), !days || days > 1000 ? h('p', { class: 'sub' }, 'Shown on a log scale, so each step up is ten times the price.') : null].filter(Boolean));
      };
      ranges.forEach(([l, d], i) => { const b = h('button', { type: 'button', onclick: () => draw(d, b) }, l); tabs.append(b); if (i === 1) setTimeout(() => draw(d, b)); });
      box.replaceChildren(h('div', { class: 'chead' }, h('h2', null, 'Bitcoin price'), tabs), body);
    } catch (e) { box.replaceChildren(h('h2', null, 'Bitcoin price'), fail(e)); }
  };

  // Status of each live data feed, timed from this browser.
  async function statusPage(token) {
    const rows = [['Bitcoin network', 'network'], ['Price', 'price'], ['Newest blocks', 'blocks'], ['Mempool', 'mempool'], ['Large transfers', 'whales', { minBtc: '10', blocks: '1' }], ['Price history', 'history'], ['Market data', 'market'], ['Price candles', 'ohlc', { days: '1' }], ['Exchanges', 'exchanges'], ['Futures', 'derivatives'], ['Company holdings', 'treasury'], ['Fear & Greed', 'sentiment'], ['World data', 'world'], ['News', 'news']];
    const list = h('ul', { class: 'rows' });
    show(h('h1', null, 'Status'), h('p', { class: 'sub' }, 'Each live data feed, checked from your browser just now.'), h('section', { class: 'card' }, list));
    for (const [name, op, q] of rows) {
      const li = h('li', null, h('b', null, name), h('span', { class: 'tag' }, 'Checking…')); list.append(li);
      const t0 = performance.now(); let meta = {};
      try { await fetch('/api/btc?' + new URLSearchParams({ op, ...(q || {}) })).then(async r => { const j = await r.json(); if (!j.ok) throw new Error(j.error && j.error.message); if (op === 'world' && !j.data.layers.every(l => l.available)) throw new Error('Some layers are not available'); meta = j.meta || {}; }); const ms = Math.round(performance.now() - t0); if (token !== route.token) return; const old = meta.stale; li.lastChild.className = 'tag ' + (old ? 'wait' : ms < 1500 ? 'ok' : 'wait'); li.lastChild.textContent = (old ? 'Source not answering · showing a copy from ' + new Date(meta.asOf).toLocaleTimeString() : (ms < 1500 ? 'Working' : 'Slow') + ' · ' + ms + ' ms'); }
      catch (e) { if (token !== route.token) return; li.lastChild.className = 'tag bad'; li.lastChild.textContent = 'Problem: ' + (e.message || 'no answer'); }
    }
  }

  // ---------- routing ----------
  const route = { token: 0, timer: 0 };
  const go = async () => {
    const token = ++route.token; clearInterval(route.timer);
    // A broken %-code in a link must not stop the page, so each part is decoded on its own.
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(p => { try { return decodeURIComponent(p); } catch { return p; } });
    const [kind, id, extra] = parts;
    document.querySelectorAll('.bar nav a').forEach(a => a.removeAttribute('aria-current'));
    const top = ['mempool', 'tools', 'world', 'news'].includes(kind) ? kind : ['track', 'request', 'pay', 'check', 'savings'].includes(kind) ? 'tools' : '', nav = document.querySelector('.bar nav a[href="#/' + top + '"]');
    if (nav && (!kind || top)) nav.setAttribute('aria-current', 'page');
    try {
      if (!kind) { document.title = 'Krutez Bitcoin explorer'; await overview(token); route.timer = setInterval(() => { if (!document.hidden && token === route.token) overview(token).catch(() => {}); }, 30000); }
      else if (kind === 'block' && id) { document.title = 'Block ' + id + ' · Krutez'; await blockPage(id, extra, token); }
      else if (kind === 'blocks') { document.title = 'Blocks · Krutez'; await blockList(id, token); }
      else if (kind === 'tx' && id) { document.title = 'Transaction ' + short(id) + ' · Krutez'; await txPage(id, token); }
      else if (kind === 'address' && id) { document.title = 'Address ' + short(id) + ' · Krutez'; await addressPage(id, extra, token); }
      else if (kind === 'mempool') { document.title = 'Mempool · Krutez'; await mempoolPage(token); route.timer = setInterval(() => { if (!document.hidden && token === route.token) mempoolPage(token).catch(() => {}); }, 15000); }
      else if (kind === 'world') { document.title = 'Bitcoin around the world · Krutez'; await worldPage(token, id); }
      else if (kind === 'news') { document.title = 'Bitcoin news · Krutez'; await newsPage(token); route.timer = setInterval(() => { if (!document.hidden && token === route.token) { const y = scrollY; newsPage(token).then(() => scrollTo(0, y)).catch(() => {}); } }, 300000); }
      else if (kind === 'tools' && (id === 'fees' || id === 'more')) { document.title = 'Bitcoin tools · Krutez'; await toolsPage(token); }
      else if (kind === 'tools' && id && window.KXT && window.KXT.has(id)) { document.title = window.KXT.title(id) + ' · Krutez'; await window.KXT.pages[id](K, parts.slice(2), token); }
      else if (kind === 'tools') { document.title = 'Bitcoin tools · Krutez'; await toolsHome(token); }
      else if (kind === 'track') { document.title = 'Track a payment · Krutez'; await trackPage(id, token); }
      else if (kind === 'request') { document.title = 'Request a payment · Krutez'; await requestPage(token); }
      else if (kind === 'pay' && id) { document.title = 'Bitcoin payment · Krutez'; await payPage(id, extra, parts[3], token); }
      else if (kind === 'check') { document.title = 'Before you send · Krutez'; await checkPage(token); }
      else if (kind === 'savings') { document.title = 'Savings calculator · Krutez'; await savingsPage(token); }
      else if (kind === 'status') { document.title = 'Status · Krutez'; await statusPage(token); }
      else show(h('p', { class: 'err' }, 'That page does not exist.'), h('a', { class: 'btn alt', href: '#/' }, 'Go to the overview'));
    } catch (e) { if (token === route.token) show(h('a', { class: 'back', href: '#/' }, '← Overview'), fail(e)); }
    if (token === route.token && kind) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };

  $('search').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('q').value.trim(); if (!q) return;
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { const r = await api('search', { q }); location.hash = '#/' + r.data.type + '/' + r.data.id; $('q').value = ''; }
    catch (err) { show(fail(err)); }
    btn.disabled = false;
  });
  document.querySelectorAll('[data-unit]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.unit === unit));
    b.addEventListener('click', () => { unit = b.dataset.unit; try { localStorage.setItem('krutez-xunit', unit); } catch {} document.querySelectorAll('[data-unit]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); relabel(); });
  });
  // Shareable links like /explorer/tx/<id> open the matching page.
  { const m = location.pathname.match(/^\/explorer\/(.+)$/); if (m && !location.hash) history.replaceState(null, '', '/explorer#/' + m[1].replace(/\/+$/, '')); }
  // Old style links like /explorer?tx=… still work.
  const qp = new URLSearchParams(location.search);
  for (const k of ['tx', 'block', 'address']) if (qp.get(k) && !location.hash) location.hash = '#/' + k + '/' + qp.get(k);
  window.addEventListener('hashchange', go);
  tick(); setInterval(() => { if (!document.hidden) tick(); }, 30000);
  go();
})();
