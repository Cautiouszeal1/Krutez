// Krutez market, portfolio and Bitcoin tools: crypto market tracker and coin pages, portfolio manager,
// crypto watchlist, crypto price alerts, Bitcoin fee estimator and Bitcoin network monitor.
// Also defines window.KD, small helpers shared by the other new tool files.
// Portfolios, watchlists and alerts are saved only in this browser (localStorage). Nothing is sent to Krutez
// except the coin IDs needed to fetch prices. Built with DOM nodes, never HTML strings.
'use strict';
(() => {
  if (!window.KXT) return;
  const P = window.KXT.pages;

  // ---------- shared helpers (window.KD) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('krutez-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('krutez-' + k, JSON.stringify(v)); return true; } catch { return false; } }
  };
  // Prices: small coins need more decimals. Returns '—' for missing values, never a made-up number.
  const usd = v => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const a = Math.abs(v), d = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : a > 0 ? 8 : 2;
    return (v < 0 ? '-$' : '$') + a.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
  };
  const big = v => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const a = Math.abs(v), s = a >= 1e12 ? (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a.toLocaleString('en-US', { maximumFractionDigits: 0 });
    return (v < 0 ? '-$' : '$') + s;
  };
  const pct = v => (v === null || v === undefined || !Number.isFinite(v)) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const tone = v => !Number.isFinite(v) ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '';
  const qty = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 8 });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const SVG = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const spark = (pts, w = 110, hgt = 32) => {
    const svg = s('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'spark', 'aria-hidden': 'true' });
    if (!pts || pts.length < 2) return svg;
    const lo = Math.min(...pts), hi = Math.max(...pts), r = hi - lo || 1;
    svg.append(s('polyline', { points: pts.map((v, i) => (i / (pts.length - 1) * w).toFixed(1) + ',' + (hgt - 2 - (v - lo) / r * (hgt - 4)).toFixed(1)).join(' '), fill: 'none', class: pts[pts.length - 1] >= pts[0] ? 'sup' : 'sdown', 'stroke-width': 1.6 }));
    return svg;
  };
  // A line chart with a hover readout. points: [[unixSeconds, value], ...]
  const chart = (h, points, { label = 'Price chart', fmt = usd, days = 30 } = {}) => {
    const W = 760, H = 260, pad = 8, wrap = h('div', { class: 'kchart' }), read = h('p', { class: 'sub', 'aria-live': 'polite' });
    if (!points || points.length < 2) { wrap.append(h('p', { class: 'empty' }, 'No chart data.')); return wrap; }
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]), x0 = xs[0], x1 = xs[xs.length - 1], lo = Math.min(...ys), hi = Math.max(...ys), r = hi - lo || 1;
    const X = t => pad + (t - x0) / (x1 - x0 || 1) * (W - 2 * pad), Y = v => H - pad - (v - lo) / r * (H - 2 * pad);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label + '. From ' + fmt(ys[0]) + ' to ' + fmt(ys[ys.length - 1]) + '. Low ' + fmt(lo) + ', high ' + fmt(hi) + '.', preserveAspectRatio: 'none' });
    const d = points.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
    const up = ys[ys.length - 1] >= ys[0];
    svg.append(s('path', { d: d + ` L${X(x1)} ${H - pad} L${X(x0)} ${H - pad} Z`, class: up ? 'afill up' : 'afill down' }), s('path', { d, fill: 'none', class: up ? 'sup' : 'sdown', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    const dot = s('circle', { r: 4, class: 'cdot', cx: -10, cy: -10 }), vline = s('line', { y1: pad, y2: H - pad, class: 'cline', x1: -10, x2: -10 }); svg.append(vline, dot);
    const when = t => new Date(t * 1000).toLocaleString(undefined, days <= 1 ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: days > 90 ? 'numeric' : undefined });
    const base = 'Low ' + fmt(lo) + ' · High ' + fmt(hi) + ' · Change ' + pct((ys[ys.length - 1] - ys[0]) / ys[0] * 100);
    read.textContent = base;
    const move = e => {
      const b = svg.getBoundingClientRect(), px = ((e.touches ? e.touches[0].clientX : e.clientX) - b.left) / b.width * W;
      let i = 0, best = Infinity; for (let j = 0; j < points.length; j++) { const dd = Math.abs(X(points[j][0]) - px); if (dd < best) { best = dd; i = j; } }
      const [t, v] = points[i]; dot.setAttribute('cx', X(t)); dot.setAttribute('cy', Y(v)); vline.setAttribute('x1', X(t)); vline.setAttribute('x2', X(t));
      read.textContent = when(t) + ': ' + fmt(v);
    };
    svg.addEventListener('pointermove', move); svg.addEventListener('touchmove', move, { passive: true });
    svg.addEventListener('pointerleave', () => { read.textContent = base; dot.setAttribute('cx', -10); vline.setAttribute('x1', -10); vline.setAttribute('x2', -10); });
    wrap.append(svg, read); return wrap;
  };
  // A coin picker: search box with results. onPick({id, symbol, name}).
  const picker = (K, onPick, placeholder = 'Search a coin, e.g. Ethereum or SOL') => {
    const { h } = K, q = h('input', { type: 'search', placeholder, autocomplete: 'off', 'aria-label': 'Search coins' }), list = h('div', { class: 'picks', 'aria-live': 'polite' });
    let timer = 0, seq = 0;
    const run = async () => {
      const v = q.value.trim(), my = ++seq;
      if (v.length < 2) { list.replaceChildren(); return; }
      list.replaceChildren(h('p', { class: 'sub' }, 'Searching…'));
      try {
        // Search the top 100 first (no extra request), then the full list.
        const top = await K.api('coins', {}, 60000).then(r => r.data.items).catch(() => []);
        const lv = v.toLowerCase(), local = top.filter(c => c.name.toLowerCase().includes(lv) || c.symbol.toLowerCase() === lv || c.id.includes(lv)).slice(0, 8);
        let items = local;
        if (local.length < 3) { const r = await K.api('coinsearch', { q: v }, 3600000); items = [...local, ...r.data.items.filter(c => !local.some(l => l.id === c.id))].slice(0, 10); }
        if (my !== seq) return;
        list.replaceChildren(...(items.length ? items.map(c => h('button', { type: 'button', class: 'pick', onclick: () => { onPick(c); q.value = ''; list.replaceChildren(); } }, h('b', null, c.symbol), ' ', c.name, c.rank ? h('small', null, ' #' + c.rank) : null)) : [h('p', { class: 'empty' }, 'No coins match.')]));
      } catch (e) { if (my === seq) list.replaceChildren(K.fail(e)); }
    };
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
    return { el: h('div', { class: 'picker' }, q, list), input: q };
  };
  // Current prices for a list of coin IDs, from the top-100 list where possible.
  const prices = async (K, ids) => {
    const want = [...new Set(ids)]; if (!want.length) return {};
    const map = {};
    const top = await K.api('coins', {}, 60000).then(r => r.data.items).catch(() => []);
    top.forEach(c => { if (want.includes(c.id)) map[c.id] = c; });
    const rest = want.filter(id => !map[id]);
    for (let i = 0; i < rest.length; i += 50) { const r = await K.api('prices', { ids: rest.slice(i, i + 50).join(',') }, 60000); r.data.items.forEach(c => { map[c.id] = c; }); }
    return map;
  };
  const credit = h => h('p', { class: 'credit' }, 'Data provided by CoinGecko');
  const help = (h, ...lines) => h('details', { class: 'card howto' }, h('summary', null, 'How to use this tool'), ...lines.map(l => h('p', null, l)));
  window.KD = { store, usd, big, pct, tone, qty, uid, spark, chart, picker, prices, credit, help, svg: s };

  // ---------- background price alerts ----------
  // Alerts are checked once a minute on any Krutez explorer page that is open. They do not run when every Krutez page is closed.
  const alertsCheck = async K => {
    const list = store.get('coinalerts', []), live = list.filter(a => a.active);
    if (!live.length) return [];
    let map; try { map = await prices(K, live.map(a => a.id)); } catch { return []; }
    const fired = [], log = store.get('coinalert-log', []), prefs = store.get('coinalert-prefs', { notify: true, sound: true });
    for (const a of live) {
      const c = map[a.id]; if (!c || !Number.isFinite(c.price)) continue;
      if ((a.cond === 'above' && c.price >= a.target) || (a.cond === 'below' && c.price <= a.target)) {
        a.active = false; a.firedAt = Date.now(); a.firedPrice = c.price; fired.push(a);
        log.unshift({ at: Date.now(), symbol: a.symbol, name: a.name, cond: a.cond, target: a.target, price: c.price });
        const msg = a.symbol + ' is ' + (a.cond === 'above' ? 'at or above ' : 'at or below ') + usd(a.target) + ' (now ' + usd(c.price) + ')';
        if (prefs.notify && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Krutez price alert', { body: msg, icon: '/icon-192.png', tag: 'kz-' + a.key }); } catch {} }
        if (prefs.sound) { try { const ac = new (window.AudioContext || window.webkitAudioContext)(), o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.6); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.6); } catch {} }
      }
    }
    if (fired.length) { store.set('coinalerts', list); store.set('coinalert-log', log.slice(0, 100)); }
    return fired;
  };
  window.KD.alertsCheck = alertsCheck;
  // Start the once-a-minute check on every explorer page, only while there are active alerts.
  const miniK = { api: async (op, params = {}) => { const r = await fetch('/api/btc?' + new URLSearchParams({ op, ...params }), { headers: { accept: 'application/json' } }); const j = await r.json(); if (!j.ok) throw new Error(j.error && j.error.message || 'Error'); return j; } };
  const toast = text => { const t = document.createElement('div'); t.className = 'kztoast'; t.setAttribute('role', 'status'); t.textContent = text; document.body.append(t); setTimeout(() => t.remove(), 12000); t.addEventListener('click', () => { location.hash = '#/tools/alerts'; t.remove(); }); };
  const loop = async () => {
    if (!store.get('coinalerts', []).some(a => a.active)) return;
    try { (await alertsCheck(miniK)).forEach(a => toast('Price alert: ' + a.symbol + ' is ' + (a.cond === 'above' ? 'at or above ' : 'at or below ') + usd(a.target) + ' (now ' + usd(a.firedPrice) + '). Tap to see alerts.')); } catch {}
  };
  setTimeout(() => { loop(); setInterval(loop, 60000); }, 4000);

  // ---------- 6. Live crypto market tracker ----------
  P.crypto = async (K, _, token) => {
    const { h, show } = K;
    show(K.back(), h('h1', null, 'Crypto market tracker'), h('p', { class: 'loading' }, 'Loading the top 100 coins…'));
    let r; try { r = await K.api('coins', {}, 60000); } catch (e) { if (token === K.route.token) show(K.back(), h('h1', null, 'Crypto market tracker'), K.fail(e)); return; }
    if (token !== K.route.token) return;
    const items = r.data.items, watch = new Set(store.get('coinwatch', []));
    const q = h('input', { type: 'search', placeholder: 'Filter by name or symbol', 'aria-label': 'Filter coins' });
    const sortSel = h('select', { 'aria-label': 'Sort by' }, [['rank', 'Market value'], ['change24h', '24h change, highest'], ['-change24h', '24h change, lowest'], ['volume24h', 'Trading volume'], ['change7d', '7-day change']].map(([v, t]) => h('option', { value: v }, t)));
    const body = h('tbody');
    const total = items.reduce((a, c) => a + (c.marketCap || 0), 0), vol = items.reduce((a, c) => a + (c.volume24h || 0), 0), btc = items.find(c => c.id === 'bitcoin'), eth = items.find(c => c.id === 'ethereum');
    const draw = () => {
      const v = q.value.trim().toLowerCase(), key = sortSel.value.replace('-', ''), dir = sortSel.value.startsWith('-') ? 1 : -1;
      let list = items.filter(c => !v || c.name.toLowerCase().includes(v) || c.symbol.toLowerCase().includes(v));
      list = key === 'rank' ? list.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9)) : list.sort((a, b) => ((b[key] ?? -1e18) - (a[key] ?? -1e18)) * -dir);
      body.replaceChildren(...(list.length ? list.map(c => h('tr', null,
        h('td', null, h('button', { type: 'button', class: 'star', 'aria-pressed': String(watch.has(c.id)), 'aria-label': (watch.has(c.id) ? 'Remove ' : 'Add ') + c.name + (watch.has(c.id) ? ' from' : ' to') + ' watchlist', onclick: e => { watch.has(c.id) ? watch.delete(c.id) : watch.add(c.id); store.set('coinwatch', [...watch]); e.currentTarget.setAttribute('aria-pressed', String(watch.has(c.id))); e.currentTarget.textContent = watch.has(c.id) ? '★' : '☆'; } }, watch.has(c.id) ? '★' : '☆')),
        h('td', null, c.rank || '—'),
        h('td', null, h('a', { href: '#/tools/coin/' + c.id, class: 'coinname' }, c.image ? h('img', { src: c.image, alt: '', width: 20, height: 20, loading: 'lazy' }) : null, h('b', null, c.name), ' ', h('small', null, c.symbol))),
        h('td', { class: 'num' }, usd(c.price)), h('td', { class: 'num ' + tone(c.change24h) }, pct(c.change24h)), h('td', { class: 'num ' + tone(c.change7d) }, pct(c.change7d)),
        h('td', { class: 'num' }, big(c.marketCap)), h('td', { class: 'num' }, big(c.volume24h)), h('td', null, spark(c.spark)))) : [h('tr', null, h('td', { colspan: 9, class: 'empty' }, 'No coins match.'))]));
    };
    q.addEventListener('input', draw); sortSel.addEventListener('input', draw);
    show(K.back(), h('h1', null, 'Crypto market tracker'), h('p', { class: 'sub' }, 'The 100 largest coins by market value, updated every minute. Tap a coin for its chart, or ☆ to add it to your watchlist.'),
      h('div', { class: 'grid' }, K.stat('Top 100 market value', big(total)), K.stat('24h trading volume', big(vol)), K.stat('Bitcoin', usd(btc && btc.price), btc ? pct(btc.change24h) + ' in 24h' : ''), K.stat('Bitcoin share of top 100', total && btc ? (btc.marketCap / total * 100).toFixed(1) + '%' : '—', eth ? 'Ethereum ' + (eth.marketCap / total * 100).toFixed(1) + '%' : '')),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Find', q), h('label', null, 'Sort', sortSel)),
        h('div', { class: 'tw' }, h('table', { class: 'fees coins' }, h('thead', null, h('tr', null, ['', '#', 'Coin', 'Price', '24h', '7d', 'Market value', 'Volume (24h)', 'Last 7 days'].map(t => h('th', null, t)))), body)),
        h('p', { class: 'sub' }, (r.meta.stale ? 'Showing the last good data from ' : 'Updated ') + new Date(r.meta.asOf || r.meta.fetchedAt).toLocaleTimeString() + '. Not financial advice.'), credit(h)),
      help(h, 'Type in Find to narrow the list. Change Sort to see the biggest movers.', 'Prices are in US dollars. Market value is price × coins in circulation.', 'The ☆ button saves a coin to your watchlist in this browser only.'));
    draw();
    K.route.timer = setInterval(async () => { if (document.hidden) return; try { const n = await K.api('coins', {}, 55000); if (token !== K.route.token) return; items.splice(0, items.length, ...n.data.items); draw(); } catch {} }, 60000);
  };

  // Coin detail page (part of the market tracker).
  P.coin = async (K, [id], token) => {
    const { h, show } = K;
    if (!/^[a-z0-9-]{1,80}$/.test(id || '')) { location.hash = '#/tools/crypto'; return; }
    const back = h('a', { class: 'back', href: '#/tools/crypto' }, '← Crypto market tracker');
    show(back, h('p', { class: 'loading' }, 'Loading…'));
    let c; try { c = (await prices(K, [id]))[id]; } catch (e) { if (token === K.route.token) show(back, K.fail(e)); return; }
    if (token !== K.route.token) return;
    if (!c) { show(back, h('p', { class: 'err' }, 'That coin was not found.')); return; }
    const box = h('div', { 'aria-live': 'polite' }), tabs = h('div', { class: 'tabs small', role: 'group', 'aria-label': 'Chart range' });
    const load = async d => {
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.d === d)));
      box.replaceChildren(h('p', { class: 'loading' }, 'Loading chart…'));
      try { const r = await K.api('coinchart', { id, days: d }, 300000); if (token !== K.route.token) return; box.replaceChildren(chart(h, r.data.points, { label: c.name + ' price, ' + d + ' days', days: Number(d) })); }
      catch (e) { box.replaceChildren(K.fail(e)); }
    };
    [['1', '24H'], ['7', '7D'], ['30', '1M'], ['90', '3M'], ['365', '1Y']].forEach(([d, t]) => tabs.append(h('button', { type: 'button', 'data-d': d, onclick: () => load(d) }, t)));
    const watch = new Set(store.get('coinwatch', [])), wbtn = h('button', { type: 'button', class: 'alt', onclick: () => { watch.has(id) ? watch.delete(id) : watch.add(id); store.set('coinwatch', [...watch]); wbtn.textContent = watch.has(id) ? '★ On your watchlist' : '☆ Add to watchlist'; } }, watch.has(id) ? '★ On your watchlist' : '☆ Add to watchlist');
    show(back, h('h1', null, c.image ? h('img', { src: c.image, alt: '', width: 32, height: 32, style: 'vertical-align:-6px;margin-right:8px' }) : null, c.name, ' ', h('small', null, c.symbol)),
      h('div', { class: 'grid' }, K.stat('Price', usd(c.price), pct(c.change24h) + ' in 24h'), K.stat('Market value', big(c.marketCap), c.rank ? 'Rank #' + c.rank : ''), K.stat('24h range', usd(c.low24h) + ' – ' + usd(c.high24h)), K.stat('Volume (24h)', big(c.volume24h))),
      h('section', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Price'), tabs), box, credit(h)),
      h('section', { class: 'card' }, h('h2', null, 'Details'), h('table', { class: 'fees' }, h('tbody', null,
        [['7-day change', pct(c.change7d)], ['All-time high', usd(c.ath) + (c.athDate ? ' on ' + new Date(c.athDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '')], ['From all-time high', c.ath ? pct((c.price - c.ath) / c.ath * 100) : '—'], ['Coins in circulation', c.supply ? qty(Math.round(c.supply)) : '—'], ['Maximum supply', c.maxSupply ? qty(Math.round(c.maxSupply)) : 'No fixed maximum reported']].map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v))))),
        h('div', { class: 'pager' }, wbtn, h('a', { class: 'btn alt', href: '#/tools/portfolio/add/' + id }, 'Add to portfolio'), h('a', { class: 'btn alt', href: '#/tools/alerts/new/' + id }, 'Set a price alert')),
        h('p', { class: 'sub' }, 'Not financial advice.')));
    load('30');
  };

  // ---------- 7. Crypto portfolio manager ----------
  P.portfolio = async (K, [mode, preId], token) => {
    const { h, show } = K;
    let rows = store.get('portfolio', []);
    const out = h('div', { 'aria-live': 'polite' }), formBox = h('div');
    const save = () => store.set('portfolio', rows);
    let picked = null;
    const pickedLabel = h('p', { class: 'sub' }, 'No coin chosen yet.');
    const pk = picker(K, c => { picked = c; pickedLabel.replaceChildren('Coin: ', h('b', null, c.name + ' (' + c.symbol + ')')); qIn.focus(); });
    const qIn = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'e.g. 0.25', autocomplete: 'off' }), pIn = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'e.g. 42000', autocomplete: 'off' });
    const dIn = h('input', { type: 'date', max: new Date().toISOString().slice(0, 10) }), nIn = h('input', { type: 'text', maxlength: 60, placeholder: 'Optional, e.g. cold wallet' });
    const msg = h('p', { 'aria-live': 'polite' });
    let editing = null;
    const numOk = (v, max) => { const s2 = String(v).trim().replace(/,/g, ''); if (!/^\d+(\.\d+)?$/.test(s2)) return null; const n2 = Number(s2); return n2 > 0 && n2 <= max ? n2 : null; };
    const addBtn = h('button', { type: 'button', onclick: () => {
      if (!picked) { msg.className = 'err'; msg.textContent = 'Choose a coin first.'; return; }
      const qv = numOk(qIn.value, 1e12), pv = numOk(pIn.value, 1e9);
      if (qv === null) { msg.className = 'err'; msg.textContent = 'Type a quantity above 0.'; return; }
      if (pv === null) { msg.className = 'err'; msg.textContent = 'Type the price you paid for one coin, in US dollars.'; return; }
      const row = { key: editing || uid(), id: picked.id, symbol: picked.symbol, name: picked.name, qty: qv, buy: pv, date: dIn.value || '', note: nIn.value.trim().slice(0, 60) };
      if (editing) rows = rows.map(r2 => r2.key === editing ? row : r2); else { if (rows.length >= 200) { msg.className = 'err'; msg.textContent = 'You can keep up to 200 holdings.'; return; } rows.push(row); }
      save(); msg.className = ''; msg.textContent = editing ? 'Holding updated.' : 'Holding added.'; editing = null; addBtn.textContent = 'Add holding';
      picked = null; pickedLabel.textContent = 'No coin chosen yet.'; [qIn, pIn, dIn, nIn].forEach(i => { i.value = ''; }); draw();
    } }, 'Add holding');
    formBox.append(h('section', { class: 'card' }, h('h2', null, 'Add a holding'), pk.el, pickedLabel,
      h('div', { class: 'calc' }, h('label', null, 'Quantity', qIn), h('label', null, 'Price paid per coin (USD)', pIn), h('label', null, 'Date bought', dIn), h('label', null, 'Note', nIn)), h('p', null, addBtn), msg));
    const draw = async () => {
      if (!rows.length) { out.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'empty' }, 'Your portfolio is empty. Add your first holding below.'))); return; }
      out.replaceChildren(h('p', { class: 'loading' }, 'Loading prices…'));
      let map; try { map = await prices(K, rows.map(r2 => r2.id)); } catch (e) { if (token === K.route.token) out.replaceChildren(K.fail(e)); return; }
      if (token !== K.route.token) return;
      let value = 0, cost = 0, missing = 0; const byCoin = {};
      const lines = rows.map(r2 => {
        const c = map[r2.id], now = c && Number.isFinite(c.price) ? c.price : null, v = now === null ? null : now * r2.qty, paid = r2.buy * r2.qty;
        if (v === null) missing++; else { value += v; cost += paid; byCoin[r2.symbol] = (byCoin[r2.symbol] || 0) + v; }
        const pl = v === null ? null : v - paid;
        return h('tr', null, h('td', null, h('a', { href: '#/tools/coin/' + r2.id }, h('b', null, r2.symbol)), h('br'), h('small', null, r2.name + (r2.note ? ' · ' + r2.note : '') + (r2.date ? ' · ' + r2.date : ''))),
          h('td', { class: 'num' }, qty(r2.qty)), h('td', { class: 'num' }, usd(r2.buy)), h('td', { class: 'num' }, usd(now)), h('td', { class: 'num' }, usd(v)),
          h('td', { class: 'num ' + tone(pl) }, pl === null ? '—' : usd(pl), h('br'), h('small', null, pl === null ? '' : pct(pl / paid * 100))),
          h('td', null, h('button', { type: 'button', class: 'alt small', 'aria-label': 'Edit ' + r2.name, onclick: () => { editing = r2.key; picked = { id: r2.id, symbol: r2.symbol, name: r2.name }; pickedLabel.replaceChildren('Editing: ', h('b', null, r2.name)); qIn.value = r2.qty; pIn.value = r2.buy; dIn.value = r2.date; nIn.value = r2.note; addBtn.textContent = 'Save changes'; qIn.focus(); } }, 'Edit'), ' ',
            h('button', { type: 'button', class: 'alt small', 'aria-label': 'Delete ' + r2.name, onclick: () => { if (!confirm('Delete this ' + r2.symbol + ' holding?')) return; rows = rows.filter(x => x.key !== r2.key); save(); draw(); } }, 'Delete')));
      });
      const pl = value - cost, alloc = Object.entries(byCoin).sort((a, b) => b[1] - a[1]), colors = ['#a52d08', '#2a2927', '#d97a50', '#6d6a64', '#98958d', '#c3a89b', '#4b4945', '#e0b09a'];
      out.replaceChildren(h('div', { class: 'grid' }, K.stat('Total value', usd(value), missing ? missing + ' holding(s) without a price' : ''), K.stat('Total cost', usd(cost)), K.stat('Profit or loss', h('span', { class: tone(pl) }, usd(pl)), cost ? pct(pl / cost * 100) : ''), K.stat('Holdings', String(rows.length))),
        h('section', { class: 'card' }, h('h2', null, 'Allocation'), h('div', { class: 'allocbar', role: 'img', 'aria-label': alloc.map(([k, v]) => k + ' ' + (v / value * 100).toFixed(1) + '%').join(', ') }, alloc.map(([k, v], i) => h('i', { style: `width:${(v / value * 100).toFixed(2)}%;background:${colors[i % colors.length]}`, title: k }))),
          h('ul', { class: 'alloclist' }, alloc.map(([k, v], i) => h('li', null, h('i', { style: 'background:' + colors[i % colors.length] }), h('b', null, k), ' ' + (v / value * 100).toFixed(1) + '% · ' + usd(v))))),
        h('section', { class: 'card' }, h('h2', null, 'Holdings'), h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, ['Coin', 'Quantity', 'Paid / coin', 'Price now', 'Value', 'Profit / loss', ''].map(t => h('th', null, t)))), h('tbody', null, lines))),
          h('p', { class: 'sub' }, 'Prices update when you open this page. Fees and taxes are left out. Not financial advice.'), credit(h)));
    };
    const exportBtn = h('button', { type: 'button', class: 'alt', onclick: () => { const blob = new Blob([JSON.stringify({ krutezPortfolio: 1, rows }, null, 2)], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(blob), download: 'krutez-portfolio.json' }); document.body.append(a); a.click(); a.remove(); } }, 'Export backup');
    const importIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    importIn.addEventListener('change', async () => {
      const f = importIn.files[0]; if (!f) return;
      try {
        if (f.size > 500000) throw new Error('That file is too big.');
        const j = JSON.parse(await f.text()); if (!j || j.krutezPortfolio !== 1 || !Array.isArray(j.rows)) throw new Error('That is not a Krutez portfolio backup.');
        const ok = j.rows.filter(r2 => r2 && /^[a-z0-9-]{1,80}$/.test(r2.id) && Number(r2.qty) > 0 && Number(r2.buy) > 0).slice(0, 200).map(r2 => ({ key: uid(), id: r2.id, symbol: String(r2.symbol || '').slice(0, 15), name: String(r2.name || r2.id).slice(0, 60), qty: Number(r2.qty), buy: Number(r2.buy), date: /^\d{4}-\d{2}-\d{2}$/.test(r2.date || '') ? r2.date : '', note: String(r2.note || '').slice(0, 60) }));
        if (!confirm('Replace your portfolio with the ' + ok.length + ' holdings in this file?')) return;
        rows = ok; save(); draw();
      } catch (e) { alert(e.message); }
      importIn.value = '';
    });
    show(K.back(), h('h1', null, 'Portfolio manager'), h('p', { class: 'sub' }, 'Track what you hold and how it is doing. Your holdings are saved only in this browser: Krutez does not see them, and they do not sync to other devices. Export a backup to move them.'),
      out, formBox, h('section', { class: 'card' }, h('h2', null, 'Backup'), h('div', { class: 'pager' }, exportBtn, h('button', { type: 'button', class: 'alt', onclick: () => importIn.click() }, 'Import backup'), importIn), h('p', { class: 'sub' }, 'Krutez does not connect to wallets or exchanges and cannot trade. It only shows the holdings you type in.')),
      help(h, 'Search for a coin, choose it, then type how many you hold and the price you paid for one coin.', 'Use Edit to change a holding and Delete to remove it. Several buys of the same coin can be separate holdings.', 'Profit or loss = value now − (quantity × price paid).'));
    if (mode === 'add' && /^[a-z0-9-]{1,80}$/.test(preId || '')) { try { const c = (await prices(K, [preId]))[preId]; if (c && token === K.route.token) { picked = c; pickedLabel.replaceChildren('Coin: ', h('b', null, c.name + ' (' + c.symbol + ')')); pIn.value = c.price ? String(+c.price.toPrecision(8)) : ''; } } catch {} }
    draw();
  };

  // ---------- 8. Crypto watchlist ----------
  P.coinwatch = async (K, _, token) => {
    const { h, show } = K;
    let ids = store.get('coinwatch', []);
    const out = h('div', { 'aria-live': 'polite' });
    const pk = picker(K, c => { if (ids.includes(c.id)) return; if (ids.length >= 50) { alert('You can watch up to 50 coins.'); return; } ids.push(c.id); store.set('coinwatch', ids); draw(); });
    const draw = async () => {
      if (!ids.length) { out.replaceChildren(h('p', { class: 'empty' }, 'Your watchlist is empty. Search for a coin above to add it.')); return; }
      out.replaceChildren(h('p', { class: 'loading' }, 'Loading prices…'));
      let map; try { map = await prices(K, ids); } catch (e) { if (token === K.route.token) out.replaceChildren(K.fail(e)); return; }
      if (token !== K.route.token) return;
      out.replaceChildren(h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, ['Coin', 'Price', '24h', '7d', 'Market value', 'Last 7 days', ''].map(t => h('th', null, t)))),
        h('tbody', null, ids.map(id => { const c = map[id] || { id, symbol: id, name: id }; return h('tr', null, h('td', null, h('a', { href: '#/tools/coin/' + id, class: 'coinname' }, h('b', null, c.name), ' ', h('small', null, c.symbol))), h('td', { class: 'num' }, usd(c.price)), h('td', { class: 'num ' + tone(c.change24h) }, pct(c.change24h)), h('td', { class: 'num ' + tone(c.change7d) }, pct(c.change7d)), h('td', { class: 'num' }, big(c.marketCap)), h('td', null, spark(c.spark)),
          h('td', null, h('button', { type: 'button', class: 'alt small', 'aria-label': 'Remove ' + c.name, onclick: () => { ids = ids.filter(x => x !== id); store.set('coinwatch', ids); draw(); } }, 'Remove'))); })))),
        h('p', { class: 'sub' }, 'Updated ' + new Date().toLocaleTimeString() + '. Refreshes every minute while open.'), credit(h));
    };
    show(K.back(), h('h1', null, 'Crypto watchlist'), h('p', { class: 'sub' }, 'Coins you want to keep an eye on. Saved only in this browser. For Bitcoin addresses, use the ', h('a', { href: '#/tools/watch' }, 'whale watchlist'), '.'),
      h('section', { class: 'card' }, h('h2', null, 'Add a coin'), pk.el), h('section', { class: 'card' }, h('h2', null, 'Watching'), out),
      help(h, 'Search for a coin by name or symbol and tap it to add it.', 'Tap a coin name for its chart and details. Use Remove to drop it.', 'You can also add coins with ☆ in the market tracker.'));
    draw();
    K.route.timer = setInterval(() => { if (!document.hidden) draw(); }, 60000);
  };

  // ---------- 9. Crypto price alerts ----------
  P.alerts = async (K, [mode, preId], token) => {
    const { h, show } = K;
    let list = store.get('coinalerts', []), prefs = store.get('coinalert-prefs', { notify: true, sound: true });
    const out = h('div', { 'aria-live': 'polite' }), histBox = h('div'), msg = h('p', { 'aria-live': 'polite' });
    let picked = null;
    const pickedLabel = h('p', { class: 'sub' }, 'No coin chosen yet.');
    const pk = picker(K, c => { picked = c; pickedLabel.replaceChildren('Coin: ', h('b', null, c.name + ' (' + c.symbol + ')')); tIn.focus(); });
    const cond = h('select', { 'aria-label': 'Condition' }, h('option', { value: 'above' }, 'rises to or above'), h('option', { value: 'below' }, 'falls to or below'));
    const tIn = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'e.g. 100000', autocomplete: 'off' });
    const notif = h('input', { type: 'checkbox', checked: prefs.notify }), sound = h('input', { type: 'checkbox', checked: prefs.sound }), permNote = h('p', { class: 'sub' });
    const savePrefs = () => { prefs = { notify: notif.checked, sound: sound.checked }; store.set('coinalert-prefs', prefs); };
    const perm = () => { permNote.textContent = !('Notification' in window) ? 'This browser does not support notifications; alerts show on this page.' : Notification.permission === 'granted' ? 'Browser notifications are allowed.' : Notification.permission === 'denied' ? 'Notifications are blocked for krutez.com in your browser settings.' : 'Your browser will ask to allow notifications when you add an alert.'; };
    notif.addEventListener('change', () => { savePrefs(); if (notif.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(perm); });
    sound.addEventListener('change', savePrefs);
    const draw = async () => {
      if (!list.length) { out.replaceChildren(h('p', { class: 'empty' }, 'No alerts yet.')); }
      else {
        let map = {}; try { map = await prices(K, list.map(a => a.id)); } catch {}
        if (token !== K.route.token) return;
        out.replaceChildren(h('ul', { class: 'rows' }, list.map(a => { const c = map[a.id]; return h('li', null,
          h('div', null, h('b', null, a.symbol + ' ' + (a.cond === 'above' ? '≥ ' : '≤ ') + usd(a.target)), h('div', { class: 'sub' }, (a.active ? 'Active' : a.firedAt ? 'Triggered ' + new Date(a.firedAt).toLocaleString() + ' at ' + usd(a.firedPrice) : 'Paused') + (c ? ' · now ' + usd(c.price) : ''))),
          h('div', { class: 'pager' }, h('button', { type: 'button', class: 'alt small', onclick: () => { a.active = !a.active; if (a.active) { a.firedAt = null; } store.set('coinalerts', list); draw(); } }, a.active ? 'Pause' : 'Turn on'),
            h('button', { type: 'button', class: 'alt small', 'aria-label': 'Delete alert', onclick: () => { list = list.filter(x => x.key !== a.key); store.set('coinalerts', list); draw(); } }, 'Delete'))); })));
      }
      const log = store.get('coinalert-log', []);
      histBox.replaceChildren(log.length ? h('ul', { class: 'rows' }, log.slice(0, 30).map(l => h('li', null, h('div', null, h('b', null, l.symbol + ' ' + (l.cond === 'above' ? 'reached ' : 'fell to ') + usd(l.target)), h('div', { class: 'sub' }, new Date(l.at).toLocaleString() + ' · price ' + usd(l.price)))))) : h('p', { class: 'empty' }, 'No alerts have triggered yet.'),
        log.length ? h('button', { type: 'button', class: 'alt small', onclick: () => { store.set('coinalert-log', []); draw(); } }, 'Clear history') : null);
    };
    const add = h('button', { type: 'button', onclick: async () => {
      if (!picked) { msg.className = 'err'; msg.textContent = 'Choose a coin first.'; return; }
      const v = Number(tIn.value.replace(/,/g, '')); if (!/^\d+(\.\d+)?$/.test(tIn.value.replace(/,/g, '').trim()) || !(v > 0 && v < 1e9)) { msg.className = 'err'; msg.textContent = 'Type a target price above 0, in US dollars.'; return; }
      if (list.filter(a => a.active).length >= 30) { msg.className = 'err'; msg.textContent = 'You can have up to 30 active alerts.'; return; }
      let now = null; try { now = (await prices(K, [picked.id]))[picked.id]?.price ?? null; } catch {}
      if (now !== null && ((cond.value === 'above' && now >= v) || (cond.value === 'below' && now <= v))) { msg.className = 'err'; msg.textContent = picked.symbol + ' is already ' + (cond.value === 'above' ? 'above ' : 'below ') + 'that price (' + usd(now) + '). Choose another target.'; return; }
      list.push({ key: uid(), id: picked.id, symbol: picked.symbol, name: picked.name, cond: cond.value, target: v, active: true, created: Date.now() });
      store.set('coinalerts', list); msg.className = ''; msg.textContent = 'Alert added.'; tIn.value = '';
      if (notif.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(perm);
      draw();
    } }, 'Add alert');
    perm();
    show(K.back(), h('h1', null, 'Crypto price alerts'), h('p', { class: 'sub' }, 'Get told when a coin crosses a price you choose.'),
      h('section', { class: 'card status wait' }, h('p', null, h('b', null, 'Alerts are checked once a minute while a Krutez explorer page is open'), ' in this browser, even in a background tab. They do not run when every Krutez page is closed: Krutez has no account or server job watching for you yet. Alerts are saved only in this browser.')),
      h('section', { class: 'card' }, h('h2', null, 'New alert'), pk.el, pickedLabel, h('div', { class: 'calc' }, h('label', null, 'When the price', cond), h('label', null, 'Target (USD)', tIn)), h('p', null, add), msg),
      h('section', { class: 'card' }, h('h2', null, 'Your alerts'), out),
      h('section', { class: 'card' }, h('h2', null, 'Notifications'), h('label', { class: 'check' }, notif, ' Browser notification'), h('label', { class: 'check' }, sound, ' Sound'), permNote),
      h('section', { class: 'card' }, h('h2', null, 'History'), histBox), credit(h),
      help(h, 'Search a coin, choose above or below, type a price and tap Add alert.', 'An alert fires once, then pauses. Tap Turn on to use it again.', 'Keep a Krutez explorer tab open for alerts to work.'));
    if (mode === 'new' && /^[a-z0-9-]{1,80}$/.test(preId || '')) { try { const c = (await prices(K, [preId]))[preId]; if (c && token === K.route.token) { picked = c; pickedLabel.replaceChildren('Coin: ', h('b', null, c.name + ' (' + c.symbol + ')')); } } catch {} }
    draw();
  };

  // ---------- 3. Bitcoin fee estimator ----------
  // Sizes in virtual bytes (vB), from BIP 141 weights: overhead 10.5 vB for SegWit (10 for legacy) plus per-input and per-output sizes.
  const IN = { p2wpkh: ['Native SegWit (bc1q)', 68], p2tr: ['Taproot (bc1p)', 57.5], 'p2sh-p2wpkh': ['Nested SegWit (3…)', 91], p2pkh: ['Legacy (1…)', 148] };
  const OUT = { p2wpkh: 31, p2tr: 43, 'p2sh-p2wpkh': 32, p2pkh: 34, p2wsh: 43 };
  const vsize = (inType, ins, outs) => Math.ceil((inType === 'p2pkh' ? 10 : 10.5) + IN[inType][1] * ins + outs.reduce((a, o) => a + OUT[o], 0));
  window.KD.vsize = vsize;
  P.feeest = async (K, _, token) => {
    const { h, show } = K;
    show(K.back(), h('h1', null, 'Bitcoin fee estimator'), h('p', { class: 'loading' }, 'Loading live fees…'));
    let net, pr;
    try { [net, pr] = await Promise.all([K.api('network', {}, 20000), K.api('price', {}, 60000).catch(() => null)]); } catch (e) { if (token === K.route.token) show(K.back(), h('h1', null, 'Bitcoin fee estimator'), K.fail(e)); return; }
    if (token !== K.route.token) return;
    const f = net.data.fees, price = pr && pr.data.usd > 0 ? pr.data.usd : 0;
    const mode = h('select', { 'aria-label': 'How to size the transaction' }, h('option', { value: 'build' }, 'From inputs and outputs'), h('option', { value: 'vb' }, 'I know the size in vB'));
    const inType = h('select', { 'aria-label': 'Wallet type' }, Object.entries(IN).map(([k, [t]]) => h('option', { value: k }, t)));
    const ins = h('input', { type: 'number', min: 1, max: 1000, value: 1, inputmode: 'numeric' }), outs = h('input', { type: 'number', min: 1, max: 1000, value: 2, inputmode: 'numeric' });
    const outType = h('select', { 'aria-label': 'Paying to' }, h('option', { value: 'p2wpkh' }, 'bc1q addresses'), h('option', { value: 'p2tr' }, 'bc1p addresses'), h('option', { value: 'p2sh-p2wpkh' }, '3… addresses'), h('option', { value: 'p2pkh' }, '1… addresses'));
    const vbIn = h('input', { type: 'number', min: 60, max: 400000, value: 141, inputmode: 'numeric' });
    const build = h('div', { class: 'calc' }, h('label', null, 'Your wallet type', inType), h('label', null, 'Inputs (coins spent)', ins), h('label', null, 'Outputs (incl. change)', outs), h('label', null, 'Paying to', outType));
    const vbBox = h('div', { class: 'calc', hidden: true }, h('label', null, 'Size (vB)', vbIn));
    const res = h('div', { 'aria-live': 'polite' });
    const calc = () => {
      build.hidden = mode.value !== 'build'; vbBox.hidden = mode.value !== 'vb';
      let vb;
      if (mode.value === 'vb') { vb = Math.round(Number(vbIn.value)); if (!(vb >= 60 && vb <= 400000)) { res.replaceChildren(h('p', { class: 'err' }, 'Type a size between 60 and 400,000 vB.')); return; } }
      else { const i = Math.round(Number(ins.value)), o = Math.round(Number(outs.value)); if (!(i >= 1 && i <= 1000 && o >= 1 && o <= 1000)) { res.replaceChildren(h('p', { class: 'err' }, 'Inputs and outputs must be between 1 and 1,000.')); return; } vb = vsize(inType.value, i, [outType.value, ...Array(o - 1).fill(inType.value === 'p2pkh' ? 'p2pkh' : inType.value)]); }
      if (!f) { res.replaceChildren(h('p', { class: 'err' }, 'Live fee rates are not available right now. Size: about ' + vb + ' vB.')); return; }
      const tiers = [['High priority', f.fastest, 'Next block, about 10 minutes'], ['Medium priority', f.halfHour, 'About 30 minutes'], ['Low priority', f.hour, 'About 1 hour'], ['No hurry', f.economy, 'Hours, possibly a day or more']];
      res.replaceChildren(h('p', null, 'Estimated size: ', h('b', null, vb.toLocaleString('en-US') + ' vB')),
        h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, ['Priority', 'Fee rate', 'Likely wait', 'Fee (sats)', 'Fee (USD)'].map(t => h('th', null, t)))),
          h('tbody', null, tiers.map(([k, r2, wait]) => { const sats = Math.ceil(r2 * vb); return h('tr', null, h('td', null, h('b', null, k)), h('td', { class: 'num' }, r2 + ' sat/vB'), h('td', null, wait), h('td', { class: 'num' }, sats.toLocaleString('en-US')), h('td', { class: 'num' }, price ? usd(sats / 1e8 * price) : '—')); })))),
        h('p', { class: 'sub' }, 'These are estimates, not promises. Waits change as new transactions arrive, and your wallet shows the exact size before you send. Fee rates checked ' + new Date(net.meta.fetchedAt).toLocaleTimeString() + '.'));
    };
    [mode, inType, ins, outs, outType, vbIn].forEach(e => e.addEventListener('input', calc));
    show(K.back(), h('h1', null, 'Bitcoin fee estimator'), h('p', { class: 'sub' }, 'What a Bitcoin payment costs right now, at four speeds.'),
      h('div', { class: 'grid' }, K.stat('High priority', f ? f.fastest + ' sat/vB' : '—', 'Next block'), K.stat('Medium', f ? f.halfHour + ' sat/vB' : '—', '~30 min'), K.stat('Low', f ? f.hour + ' sat/vB' : '—', '~1 hour'), K.stat('Waiting transactions', net.data.mempool ? net.data.mempool.count.toLocaleString('en-US') : '—')),
      h('section', { class: 'card' }, h('h2', null, 'Work out a fee'), h('div', { class: 'calc' }, h('label', null, 'Size from', mode)), build, vbBox, res),
      h('section', { class: 'card' }, h('h2', null, 'Related'), h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/tools/timing' }, 'Best time to send'), h('a', { class: 'btn alt', href: '#/tools/stuck' }, 'Fix a stuck payment'), h('a', { class: 'btn alt', href: '#/mempool' }, 'Mempool'))),
      help(h, 'Pick your wallet type and how many coins (inputs) you are spending. A normal payment has 2 outputs: the payment and your change.', 'Or, if your wallet shows the size in vB, choose "I know the size in vB" and type it.', 'Fee = fee rate × size. A higher rate gets picked by miners sooner.'));
    calc();
  };

  // ---------- 5. Bitcoin network monitor ----------
  P.network = async (K, _, token) => {
    const { h, show } = K;
    const body = h('div', { 'aria-live': 'polite' }, h('p', { class: 'loading' }, 'Loading network data…'));
    show(K.back(), h('h1', null, 'Bitcoin network monitor'), h('p', { class: 'sub' }, 'Live health of the Bitcoin network. Refreshes every 30 seconds.'), body,
      help(h, 'Block height is the number of blocks so far. A new one is found about every 10 minutes.', 'Waiting transactions (the mempool) are payments not yet in a block. When it is large, fees rise.', 'Hashrate is the total computing power securing Bitcoin, an estimate from how fast blocks are found.'));
    const run = async () => {
      const [n, m, b] = await Promise.allSettled([K.api('network', {}, 25000), K.api('mining', {}, 300000), K.api('blocks', {}, 25000)]);
      if (token !== K.route.token) return;
      if (n.status !== 'fulfilled') { body.replaceChildren(K.fail(n.reason)); return; }
      const d = n.value.data, mi = m.status === 'fulfilled' ? m.value.data : null, bl = b.status === 'fulfilled' ? b.value.data : null;
      const blocks = (bl && bl.items) || [], last = blocks[0];
      const lastAge = last && last.time ? Math.max(0, Math.round((Date.now() / 1000 - last.time) / 60)) : null;
      const status = d.check && d.check.agrees === false ? ['wait', 'Providers disagree on the height; data may be a few minutes behind.'] : lastAge !== null && lastAge > 60 ? ['wait', 'No new block for ' + lastAge + ' minutes. This happens now and then and is usually normal.'] : ['ok', 'The network is running normally.'];
      body.replaceChildren(h('section', { class: 'card status ' + status[0] }, h('h2', null, status[0] === 'ok' ? '✓ Online' : '⏳ Check'), h('p', null, status[1])),
        h('div', { class: 'grid' }, K.stat('Block height', d.height.toLocaleString('en-US'), d.check ? (d.check.agrees ? 'Confirmed by a second provider' : 'Second provider: ' + d.check.height.toLocaleString('en-US')) : ''),
          K.stat('Latest block', lastAge === null ? '—' : lastAge + ' min ago', last && last.txCount ? last.txCount.toLocaleString('en-US') + ' transactions' : ''),
          K.stat('Waiting transactions', d.mempool ? d.mempool.count.toLocaleString('en-US') : '—', d.mempool ? (d.mempool.vsize / 1e6).toFixed(1) + ' MvB, about ' + Math.ceil(d.mempool.vsize / 1e6) + ' blocks' : ''),
          K.stat('Fee, next block', d.fees ? d.fees.fastest + ' sat/vB' : '—', d.fees ? 'No hurry: ' + d.fees.economy + ' sat/vB' : ''),
          K.stat('Hashrate (estimate)', mi && mi.hashrateEhs ? mi.hashrateEhs.toLocaleString('en-US') + ' EH/s' : '—', 'Average of the last 3 days'),
          K.stat('Difficulty', mi ? (mi.difficulty / 1e12).toFixed(2) + ' T' : '—', d.difficulty ? 'Next change ' + pct(d.difficulty.estimatedChangePercent) + ' in ' + d.difficulty.remainingBlocks.toLocaleString('en-US') + ' blocks' : ''),
          K.stat('Block reward', mi && mi.subsidySats ? (mi.subsidySats / 1e8) + ' BTC' : '—', mi && mi.feesPerBlockSats ? '+ about ' + (mi.feesPerBlockSats / 1e8).toFixed(3) + ' BTC in fees' : ''),
          K.stat('Next halving', d.height ? (Math.ceil((d.height + 1) / 210000) * 210000 - d.height).toLocaleString('en-US') + ' blocks' : '—', 'About ' + Math.round((Math.ceil((d.height + 1) / 210000) * 210000 - d.height) / 144) + ' days')),
        blocks.length ? h('section', { class: 'card' }, h('h2', null, 'Latest blocks'), h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, ['Height', 'Found', 'Transactions', 'Size', 'Miner'].map(t => h('th', null, t)))),
          h('tbody', null, blocks.slice(0, 6).map(x => h('tr', null, h('td', null, h('a', { href: '#/block/' + x.height }, x.height.toLocaleString('en-US'))), h('td', null, x.time ? new Date(x.time * 1000).toLocaleTimeString() : '—'), h('td', { class: 'num' }, x.txCount ? x.txCount.toLocaleString('en-US') : '—'), h('td', { class: 'num' }, x.size ? (x.size / 1e6).toFixed(2) + ' MB' : '—'), h('td', null, x.pool || x.miner || '—'))))))) : null,
        h('p', { class: 'sub' }, 'Bitcoin network data. Checked ' + new Date().toLocaleTimeString() + '.'));
    };
    await run(); K.route.timer = setInterval(() => { if (!document.hidden) run(); }, 30000);
  };

  window.KXT.LIST.push(
    ['crypto', 'Crypto market tracker', 'Top 100 coins: price, 24h and 7-day change, market value, volume and charts.'],
    ['coin', 'Coin details', 'Price chart and details for one coin.'],
    ['portfolio', 'Portfolio manager', 'Record what you hold, then see its value, profit or loss and allocation.'],
    ['coinwatch', 'Crypto watchlist', 'Coins you want to follow, with live prices and 7-day trend.'],
    ['alerts', 'Crypto price alerts', 'Be told when any coin rises above or falls below your price.'],
    ['feeest', 'Bitcoin fee estimator', 'Low, medium and high fees now, and the cost of your payment.'],
    ['network', 'Bitcoin network monitor', 'Block height, mempool, fees, hashrate and difficulty, live.']
  );
})();
