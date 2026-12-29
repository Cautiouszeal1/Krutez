// Krutez Markets: live Bitcoin market data. Built with DOM nodes, never HTML strings from data.
// Every box says where its data comes from and when it was fetched; nothing is estimated or made up.
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); }
    const add = k => { if (k === null || k === undefined || k === false) return; if (Array.isArray(k)) k.forEach(add); else e.append(k.nodeType ? k : String(k)); };
    kids.forEach(add); return e;
  };
  const store = { get(k, d) { try { const v = localStorage.getItem('krutez-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('krutez-' + k, JSON.stringify(v)); } catch {} } };
  const memo = new Map();
  const api = async (op, params = {}, ttl = 0) => {
    const qs = new URLSearchParams({ op, ...params }).toString(), hit = memo.get(qs);
    if (ttl && hit && Date.now() - hit.t < ttl) return hit.v;
    const r = await fetch('/api/btc?' + qs, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    let j; try { j = await r.json(); } catch { throw new Error('The answer could not be read. Try again.'); }
    if (!r.ok || !j.ok) throw new Error((j.error && j.error.message) || 'Not available right now.');
    memo.set(qs, { t: Date.now(), v: j }); return j;
  };
  // ---------- formatting ----------
  const usd = (v, d) => v === null || v === undefined ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: d ?? (Math.abs(v) < 10 ? 2 : 0), maximumFractionDigits: d ?? (Math.abs(v) < 10 ? 4 : Math.abs(v) < 1000 ? 2 : 0) });
  const big = v => { if (v === null || v === undefined) return '—'; const a = Math.abs(v); return a >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : a >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : usd(v); };
  const n = (v, d = 0) => v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 2) => v === null || v === undefined ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
  const tone = v => v === null || v === undefined ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '';
  const time = iso => iso ? new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const date = (s, o = { dateStyle: 'medium' }) => new Date(s * 1000).toLocaleDateString(undefined, o);
  const credit = (el, meta, extra) => { if (!el) return; el.replaceChildren(meta.source || '', ' · fetched ', time(meta.asOf || meta.fetchedAt), meta.stale ? h('b', { class: 'stale' }, ' · the source is not answering, so this is the last good copy') : '', extra || ''); };
  const fail = (el, e) => el.replaceChildren(h('p', { class: 'err' }, e.message || 'Not available right now.', ' ', h('button', { type: 'button', class: 'alt sm', onclick: () => location.reload() }, 'Try again')));

  // ---------- live price and market panel ----------
  let live = null, mk = null, mkMeta = null;
  const kpi = (label, value, sub, cls) => h('div', { class: 'kpi' }, h('span', null, label), h('b', { class: cls || null }, value), sub ? h('small', null, sub) : null);
  const drawPanel = () => {
    const p = live ? live.data.usd : mk && mk.priceUsd;
    if (p) { $('px').textContent = usd(p, 0); document.title = usd(p, 0) + ' · Bitcoin markets · Krutez'; }
    if (live) {
      const s = live.data.sources, spread = live.data.spreadPercent;
      $('pxsub').textContent = (s.length === 2 ? 'Average of two independent sources' + (spread !== null ? ' (they differ by ' + spread.toFixed(2) + '%)' : '') : 'From one source; the second is not answering') + (live.data.fetchedAt ? ' · updated ' + time(live.data.fetchedAt) : '') + '. Refreshes every 15 seconds.';
    }
    if (!mk) return;
    const c = mk.change;
    $('pxch').textContent = pct(c.h24) + '\u00a0today'; $('pxch').className = 'chg ' + tone(c.h24);
    $('lo24').textContent = usd(mk.low24hUsd, 0); $('hi24').textContent = usd(mk.high24hUsd, 0);
    if (p && mk.high24hUsd > mk.low24hUsd) $('rdot').style.left = Math.max(0, Math.min(100, (p - mk.low24hUsd) / (mk.high24hUsd - mk.low24hUsd) * 100)) + '%';
    const g = mk.global || {};
    $('kpis').replaceChildren(
      kpi('Market cap', big(mk.marketCapUsd), mk.marketCapRank ? 'Rank #' + mk.marketCapRank : null),
      kpi('Volume, 24 hours', big(mk.volume24hUsd), mk.marketCapUsd && mk.volume24hUsd ? (mk.volume24hUsd / mk.marketCapUsd * 100).toFixed(1) + '% of market cap' : null),
      kpi('All-time high', usd(mk.athUsd, 0), mk.athDate ? pct(mk.athChangePercent, 1) + ' from it · ' + new Date(mk.athDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null, 'ath'),
      kpi('Supply mined', n(mk.circulatingSupply) + ' BTC', h('span', { class: 'mbar' }, h('i', { style: 'width:' + (mk.minedPercent || 0) + '%' }), h('em', null, (mk.minedPercent ?? '—') + '% of 21,000,000'))),
      kpi('Dominance', g.dominancePercent !== null && g.dominancePercent !== undefined ? g.dominancePercent.toFixed(1) + '%' : '—', 'of all crypto by value'),
      kpi('Fully diluted value', big(mk.fullyDilutedUsd), 'if all 21M coins existed'));
    $('chgrow').replaceChildren(...[['1 hour', c.h1], ['24 hours', c.h24], ['7 days', c.d7], ['30 days', c.d30], ['200 days', c.d200], ['1 year', c.y1]].map(([l, v]) => h('div', { class: 'cc ' + tone(v) }, h('span', null, l), h('b', null, pct(v, 1)))));
    credit($('mcredit'), mkMeta, mk.atlUsd ? ' · all-time low ' + usd(mk.atlUsd, 2) + (mk.atlDate ? ' on ' + new Date(mk.atlDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '') : '');
  };
  const tickPrice = async () => { try { live = await api('price'); drawPanel(); checkAlerts(live.data.usd); } catch {} };
  const tickMarket = async () => {
    try { const r = await api('market'); mk = r.data; mkMeta = r.meta; drawPanel(); drawDominance(); }
    catch (e) { if (!mk) $('kpis').replaceChildren(h('p', { class: 'err' }, e.message)); }
  };

  // ---------- chart ----------
  const cv = $('cv'), cx = cv.getContext('2d');
  let range = '30', ctype = store.get('mk-ctype', 'candle'), cscale = store.get('mk-cscale', 'lin'), series = null, hover = -1, hist = null;
  const css = k => getComputedStyle(document.body).getPropertyValue(k).trim();
  const setSeg = (id, attr, val) => $(id).querySelectorAll('button').forEach(b => { const on = b.dataset[attr] === val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const loadChart = async () => {
    $('cload').hidden = false; $('cload').textContent = 'Loading the chart…'; hover = -1; $('readout').textContent = '';
    try {
      if (range === 'all') {
        const r = await api('history', {}, 3600000); hist = r.data;
        series = { kind: 'line', pts: r.data.points.map(p => [p[0], p[1]]), vol: [], meta: r.meta, note: 'Daily price since ' + date(r.data.from, { year: 'numeric', month: 'long' }) + ' (weekly before ' + date(r.data.dailyFrom, { year: 'numeric' }) + ').' };
      } else {
        const r = await api('ohlc', { days: range }, 60000), d = r.data;
        series = { kind: ctype === 'candle' && d.ohlc.length >= 5 ? 'candle' : 'line', ohlc: d.ohlc, pts: d.prices.length ? d.prices : d.ohlc.map(k => [k[0], k[4]]), vol: d.volumes, caps: d.caps, meta: r.meta,
          note: d.ohlc.length ? 'Each candle is ' + ({ 1: '30 minutes', 7: '4 hours', 30: '4 hours', 90: '4 days', 365: '4 days' })[range] + '.' : '' };
      }
      $('cload').hidden = true; draw(); credit($('ccredit'), series.meta, series.note ? ' · ' + series.note : '');
    } catch (e) { $('cload').hidden = false; $('cload').textContent = e.message; series = null; draw(); }
  };
  const draw = () => {
    const W = cv.clientWidth, H = cv.clientHeight, R = devicePixelRatio || 1;
    cv.width = W * R; cv.height = H * R; cx.setTransform(R, 0, 0, R, 0, 0); cx.clearRect(0, 0, W, H);
    if (!series) return;
    const ink = css('--ink') || '#1c1b1a', mid = css('--mid') || '#5c5954', line = css('--line') || '#cdcbc6', up = '#2f7d4f', down = css('--ember') || '#a52d08';
    const L = 8, Rr = 64, T = 10, B = 24, volH = series.vol.length ? Math.round((H - T - B) * 0.18) : 0, PH = H - T - B - volH - (volH ? 6 : 0), PW = W - L - Rr;
    const isC = series.kind === 'candle', data = isC ? series.ohlc : series.pts;
    if (!data.length) return;
    const t0 = data[0][0], t1 = data[data.length - 1][0] || t0 + 1;
    let lo = Infinity, hi = -Infinity; for (const k of data) { lo = Math.min(lo, isC ? k[3] : k[1]); hi = Math.max(hi, isC ? k[2] : k[1]); }
    const log = cscale === 'log' && lo > 0;
    const f = v => log ? Math.log10(v) : v, pad = (f(hi) - f(lo)) * 0.06 || 1, a = f(lo) - pad, b = f(hi) + pad;
    const X = t => L + (t1 === t0 ? PW / 2 : (t - t0) / (t1 - t0) * PW), Y = v => T + (b - f(v)) / (b - a) * PH;
    // grid and price axis
    cx.font = '11px ' + (css('--mono') || 'monospace'); cx.fillStyle = mid; cx.strokeStyle = line; cx.lineWidth = 1; cx.textBaseline = 'middle';
    const ticks = 5; for (let i = 0; i <= ticks; i++) { const fv = a + (b - a) * i / ticks, v = log ? 10 ** fv : fv, y = Y(v); cx.globalAlpha = .55; cx.beginPath(); cx.moveTo(L, y); cx.lineTo(L + PW, y); cx.stroke(); cx.globalAlpha = 1; cx.fillText(v >= 1000 ? '$' + (v / 1000).toFixed(v >= 1e5 ? 0 : 1) + 'K' : '$' + v.toFixed(v < 10 ? 2 : 0), L + PW + 6, y); }
    // time axis
    cx.textBaseline = 'top'; const span = t1 - t0; for (let i = 0; i <= 4; i++) { const t = t0 + span * i / 4, s = span <= 2 * 86400 ? new Date(t * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : span <= 400 * 86400 ? new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(new Date(t * 1000).getFullYear()); const x = X(t); cx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center'; cx.fillText(s, Math.min(Math.max(x, L), L + PW), H - B + 6); }
    cx.textAlign = 'left';
    // volume bars
    if (volH) { const vmax = Math.max(...series.vol.map(v => v[1])), bw = Math.max(1, PW / series.vol.length * 0.7), vy = T + PH + 6 + volH; cx.fillStyle = mid; cx.globalAlpha = .35; for (const [t, v] of series.vol) { const hh = v / vmax * volH; cx.fillRect(X(t) - bw / 2, vy - hh, bw, hh); } cx.globalAlpha = 1; }
    if (isC) {
      const bw = Math.max(1.5, PW / data.length * 0.68);
      for (const [t, o, hh, l, c] of data) { const x = X(t), col = c >= o ? up : down; cx.strokeStyle = col; cx.fillStyle = col; cx.beginPath(); cx.moveTo(x, Y(hh)); cx.lineTo(x, Y(l)); cx.stroke(); const y1 = Y(Math.max(o, c)), y2 = Y(Math.min(o, c)); cx.fillRect(x - bw / 2, y1, bw, Math.max(1, y2 - y1)); }
    } else {
      const g = cx.createLinearGradient(0, T, 0, T + PH); g.addColorStop(0, 'rgba(165,45,8,.18)'); g.addColorStop(1, 'rgba(165,45,8,0)');
      cx.beginPath(); data.forEach(([t, v], i) => i ? cx.lineTo(X(t), Y(v)) : cx.moveTo(X(t), Y(v))); cx.strokeStyle = down; cx.lineWidth = 2; cx.stroke();
      cx.lineTo(X(t1), T + PH); cx.lineTo(X(t0), T + PH); cx.closePath(); cx.fillStyle = g; cx.fill(); cx.lineWidth = 1;
    }
    // live price line
    const lp = live && live.data.usd; if (lp && range !== 'all' && f(lp) >= a && f(lp) <= b) { const y = Y(lp); cx.setLineDash([4, 4]); cx.strokeStyle = ink; cx.globalAlpha = .6; cx.beginPath(); cx.moveTo(L, y); cx.lineTo(L + PW, y); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; cx.fillStyle = ink; cx.fillRect(L + PW + 2, y - 9, Rr - 4, 18); cx.fillStyle = css('--bg') || '#f3f2ef'; cx.textBaseline = 'middle'; cx.fillText(usd(lp, 0), L + PW + 6, y); }
    // crosshair
    if (hover >= 0 && hover < data.length) { const k = data[hover], x = X(k[0]); cx.strokeStyle = ink; cx.globalAlpha = .5; cx.beginPath(); cx.moveTo(x, T); cx.lineTo(x, T + PH); cx.stroke(); cx.globalAlpha = 1; cx.beginPath(); cx.arc(x, Y(isC ? k[4] : k[1]), 3.5, 0, 6.3); cx.fillStyle = ink; cx.fill(); }
    draw.X = X; draw.data = data; draw.isC = isC;
  };
  const pick = e => {
    if (!draw.data) return; const r = cv.getBoundingClientRect(), x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left, d = draw.data;
    let best = 0, bd = Infinity; for (let i = 0; i < d.length; i++) { const dd = Math.abs(draw.X(d[i][0]) - x); if (dd < bd) { bd = dd; best = i; } }
    hover = best; const k = d[best], when = new Date(k[0] * 1000).toLocaleString(undefined, range === '1' || range === '7' ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
    $('readout').textContent = draw.isC ? when + ' · open ' + usd(k[1], 0) + ' · high ' + usd(k[2], 0) + ' · low ' + usd(k[3], 0) + ' · close ' + usd(k[4], 0) : when + ' · ' + usd(k[1], 0);
    draw();
  };
  cv.addEventListener('pointermove', pick); cv.addEventListener('touchstart', pick, { passive: true }); cv.addEventListener('pointerleave', () => { hover = -1; $('readout').textContent = ''; draw(); });
  $('ranges').onclick = e => { const b = e.target.closest('button'); if (!b) return; range = b.dataset.d; setSeg('ranges', 'd', range); if (range === 'all' && cscale === 'lin') { cscale = 'log'; setSeg('cscale', 's', 'log'); } loadChart(); };
  $('ctype').onclick = e => { const b = e.target.closest('button'); if (!b) return; ctype = b.dataset.t; store.set('mk-ctype', ctype); setSeg('ctype', 't', ctype); loadChart(); };
  $('cscale').onclick = e => { const b = e.target.closest('button'); if (!b) return; cscale = b.dataset.s; store.set('mk-cscale', cscale); setSeg('cscale', 's', cscale); draw(); };
  addEventListener('resize', () => { clearTimeout(draw.t); draw.t = setTimeout(draw, 120); });
  const save = (name, rows) => { const blob = new Blob([rows.map(r => r.join(',')).join('\n') + '\n'], { type: 'text/csv' }), a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  $('csv1').onclick = () => {
    if (!series) return; const iso = t => new Date(t * 1000).toISOString();
    if (series.kind === 'candle' && series.ohlc.length) save('krutez-btc-candles-' + range + 'd.csv', [['time_utc', 'open_usd', 'high_usd', 'low_usd', 'close_usd'], ...series.ohlc.map(k => [iso(k[0]), k[1], k[2], k[3], k[4]])]);
    else if (range === 'all') save('krutez-btc-daily-price.csv', [['date_utc', 'price_usd'], ...series.pts.map(p => [iso(p[0]).slice(0, 10), p[1]])]);
    else { const vol = new Map(series.vol.map(v => [v[0], v[1]])), cap = new Map((series.caps || []).map(v => [v[0], v[1]])); save('krutez-btc-' + range + 'd.csv', [['time_utc', 'price_usd', 'volume_usd', 'market_cap_usd'], ...series.pts.map(p => [iso(p[0]), p[1], vol.get(p[0]) ?? '', cap.get(p[0]) ?? ''])]); }
  };
  $('csv2').onclick = async () => { try { const r = await api('history', {}, 3600000); save('krutez-btc-daily-price.csv', [['date_utc', 'price_usd'], ...r.data.points.map(p => [new Date(p[0] * 1000).toISOString().slice(0, 10), p[1]])]); } catch (e) { $('ccredit').textContent = e.message; } };

  // ---------- dominance ----------
  const drawDominance = () => {
    const g = mk && mk.global; if (!g) { if (mk) $('domb').replaceChildren(h('p', { class: 'err' }, 'Dominance is not available right now.')); return; }
    const btc = g.dominancePercent, eth = g.ethDominancePercent, rest = btc !== null && eth !== null ? Math.max(0, 100 - btc - eth) : null;
    $('domb').replaceChildren(
      h('div', { class: 'big' }, btc !== null ? btc.toFixed(1) + '%' : '—'), h('p', { class: 'sub' }, 'of the value of all crypto is Bitcoin.'),
      btc !== null ? h('div', { class: 'stack', role: 'img', 'aria-label': 'Bitcoin ' + btc.toFixed(1) + '%, Ether ' + (eth ?? 0).toFixed(1) + '%, everything else ' + (rest ?? 0).toFixed(1) + '%' }, h('i', { class: 's1', style: 'width:' + btc + '%' }), h('i', { class: 's2', style: 'width:' + (eth || 0) + '%' }), h('i', { class: 's3', style: 'width:' + (rest || 0) + '%' })) : null,
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 's1' }), 'Bitcoin'), h('span', null, h('i', { class: 's2' }), 'Ether ' + (eth !== null ? eth.toFixed(1) + '%' : '')), h('span', null, h('i', { class: 's3' }), 'Everything else')),
      h('dl', { class: 'kv' }, h('dt', null, 'All crypto, market cap'), h('dd', null, big(g.totalMarketCapUsd), ' ', h('span', { class: tone(g.totalChange24hPercent) }, pct(g.totalChange24hPercent, 1)), ' in 24 h'), h('dt', null, 'All crypto, volume 24 h'), h('dd', null, big(g.totalVolumeUsd)), h('dt', null, 'Coins tracked'), h('dd', null, n(g.coins))),
      h('p', { class: 'credit' }, mkMeta.source + ' · fetched ' + time(mkMeta.asOf)));
  };

  // ---------- Fear & Greed ----------
  const loadFng = async () => {
    try {
      const r = await api('sentiment', {}, 1800000), d = r.data, v = d.now.value;
      const gauge = h('div', { class: 'gauge', role: 'img', 'aria-label': 'Fear and Greed Index ' + v + ' out of 100, ' + d.now.label }, h('div', { class: 'gtrack' }, h('i', { style: 'left:' + v + '%' })), h('div', { class: 'gl' }, h('span', null, 'Extreme fear'), h('span', null, 'Neutral'), h('span', null, 'Extreme greed')));
      const c = h('canvas', { class: 'spark', 'aria-hidden': 'true' });
      $('fngb').replaceChildren(h('div', { class: 'big' }, String(v), h('small', null, ' / 100 · ' + d.now.label)), gauge,
        h('div', { class: 'cmp' }, [['Yesterday', d.yesterday], ['A week ago', d.weekAgo], ['A month ago', d.monthAgo]].map(([l, x]) => h('div', null, h('span', null, l), h('b', null, x ? x.value + ' · ' + x.label : '—')))),
        c, h('p', { class: 'credit' }, h('b', null, 'Fear & Greed Index by Alternative.me'), ' · fetched ' + time(r.meta.asOf), r.meta.stale ? ' · last good copy' : ''),
        h('p', { class: 'sub' }, 'A daily score from 0 to 100 built from price swings, momentum, trading volume, social media and searches. Extreme fear has often come near lows, but it is not a signal to buy or sell.'));
      requestAnimationFrame(() => spark(c, d.history.map(p => p[1]), 0, 100));
    } catch (e) { fail($('fngb'), e); }
  };
  const spark = (c, vals, lo, hi) => { const W = c.clientWidth, H = c.clientHeight, R = devicePixelRatio || 1; c.width = W * R; c.height = H * R; const g = c.getContext('2d'); g.setTransform(R, 0, 0, R, 0, 0); g.strokeStyle = css('--ember') || '#a52d08'; g.lineWidth = 1.5; g.beginPath(); vals.forEach((v, i) => { const x = i / (vals.length - 1) * W, y = H - (v - lo) / (hi - lo) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };

  // ---------- exchanges ----------
  let ex = null, exMeta = null, quote = 'all', sortBy = 'depth2Usd', sortDir = -1, showOdd = false;
  const loadEx = async () => { try { const r = await api('exchanges', {}, 300000); ex = r.data.items; exMeta = r.meta; drawEx(); } catch (e) { fail($('exb'), e); } };
  const drawEx = () => {
    const quotes = ['all', ...new Set(ex.map(x => x.pair.split('/')[1]))].slice(0, 7);
    $('quote').replaceChildren(...quotes.map(q => h('button', { type: 'button', class: q === quote ? 'on' : null, 'aria-pressed': q === quote, onclick: () => { quote = q; drawEx(); } }, q === 'all' ? 'All' : q)));
    const odd = ex.filter(x => x.unusual).length;
    const rows = ex.filter(x => (quote === 'all' || x.pair.endsWith('/' + quote)) && (showOdd || !x.unusual)).sort((a, b) => ((a[sortBy] ?? -1) - (b[sortBy] ?? -1)) * sortDir);
    const good = ex.filter(x => !x.unusual), prices = (good.length >= 3 ? good : ex).map(x => x.priceUsd).sort((a, b) => a - b), mid = prices[Math.floor(prices.length / 2)];
    const th = (k, label) => h('th', { 'aria-sort': sortBy === k ? (sortDir < 0 ? 'descending' : 'ascending') : 'none' }, h('button', { type: 'button', class: 'sort', onclick: () => { if (sortBy === k) sortDir = -sortDir; else { sortBy = k; sortDir = -1; } drawEx(); } }, label, sortBy === k ? (sortDir < 0 ? ' ↓' : ' ↑') : ''));
    $('exb').replaceChildren(
      h('div', { class: 'grid' }, h('div', { class: 'stat' }, h('span', null, 'Markets shown'), h('b', null, n(rows.length)), h('small', null, 'ranked by depth')), h('div', { class: 'stat' }, h('span', null, 'Middle price'), h('b', null, usd(mid, 0))), h('div', { class: 'stat' }, h('span', null, 'Gap, cheapest to dearest'), h('b', null, usd(prices[prices.length - 1] - prices[0], 0)), h('small', null, ((prices[prices.length - 1] - prices[0]) / mid * 100).toFixed(2) + '%'))),
      h('div', { class: 'tw' }, h('table', { class: 'fees mk' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Exchange'), h('th', null, 'Pair'), th('priceUsd', 'Price'), th('volume24hUsd', 'Volume 24 h'), th('spreadPercent', 'Spread'), th('depth2Usd', 'Depth ±2%'), th('depthUp2Usd', '+2%'), th('depthDown2Usd', '−2%'), h('th', null, 'Note'))),
        h('tbody', null, rows.map((x, i) => h('tr', null, h('td', null, i + 1), h('td', null, h('b', null, x.exchange)), h('td', null, x.pair), h('td', { class: 'num' }, usd(x.priceUsd, 0), h('small', { class: tone(x.priceUsd - mid) }, ' ' + pct((x.priceUsd - mid) / mid * 100, 2))), h('td', { class: 'num' }, big(x.volume24hUsd)), h('td', { class: 'num' }, x.spreadPercent === null ? '—' : x.spreadPercent.toFixed(3) + '%'), h('td', { class: 'num' }, h('b', null, big(x.depth2Usd))), h('td', { class: 'num' }, big(x.depthUp2Usd)), h('td', { class: 'num' }, big(x.depthDown2Usd)), h('td', null, x.unusual ? h('span', { class: 'dot yellow', title: 'Reported volume is far larger than the orders near the price' }, 'Unusual volume') : x.trust ? h('span', { class: 'dot ' + x.trust }, x.trust) : '')))))),
      odd ? h('p', null, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: showOdd || null, onchange: e => { showOdd = e.target.checked; drawEx(); } }), ' Show ' + odd + ' markets with unusual volume (huge reported volume, very few orders near the price)')) : null,
      h('p', { class: 'credit' }, exMeta.source + ' · fetched ' + time(exMeta.asOf) + '. Small price differences between exchanges are normal. Markets flagged as unusual or not updating are left out.'));
  };

  // ---------- futures ----------
  const loadFut = async () => {
    try {
      const r = await api('derivatives', {}, 300000), d = r.data;
      const fund = d.weightedFundingPercent;
      $('futb').replaceChildren(
        h('div', { class: 'grid' }, h('div', { class: 'stat' }, h('span', null, 'Open interest'), h('b', null, d.totalOpenInterestBtc ? n(d.totalOpenInterestBtc) + ' BTC' : '—'), h('small', null, live && d.totalOpenInterestBtc ? big(d.totalOpenInterestBtc * live.data.usd) + ', top ' + d.exchanges.length + ' exchanges' : 'top exchanges')),
          h('div', { class: 'stat' }, h('span', null, 'Funding, weighted'), h('b', { class: tone(fund) }, fund === null ? '—' : pct(fund, 4)), h('small', null, fund === null ? '' : fund > 0 ? 'buyers with leverage pay' : fund < 0 ? 'sellers with leverage pay' : 'balanced'))),
        d.exchanges.length ? h('div', { class: 'bars' }, h('h3', null, 'Open interest by exchange'), d.exchanges.slice(0, 10).map(x => h('div', { class: 'obar' }, h('span', null, x.name), h('div', null, h('i', { style: 'width:' + (x.openInterestBtc / d.exchanges[0].openInterestBtc * 100).toFixed(1) + '%' })), h('b', null, n(x.openInterestBtc) + ' BTC')))) : null,
        d.perpetuals.length ? h('div', { class: 'tw' }, h('h3', null, 'Bitcoin perpetual contracts'), h('table', { class: 'fees mk' }, h('thead', null, h('tr', null, h('th', null, 'Exchange'), h('th', null, 'Contract'), h('th', null, 'Price'), h('th', null, 'Funding'), h('th', null, 'Open interest'), h('th', null, 'Volume 24 h'))),
          h('tbody', null, d.perpetuals.map(p => h('tr', null, h('td', null, h('b', null, p.exchange)), h('td', null, p.symbol), h('td', { class: 'num' }, usd(p.price, 0)), h('td', { class: 'num ' + tone(p.fundingPercent) }, pct(p.fundingPercent, 4)), h('td', { class: 'num' }, big(p.openInterestUsd)), h('td', { class: 'num' }, big(p.volume24hUsd))))))) : null,
        h('p', { class: 'credit' }, r.meta.source + ' · fetched ' + time(r.meta.asOf) + (r.meta.stale ? ' · last good copy' : '') + '. Funding is each exchange’s latest rate for its own payment period, usually 8 hours.'));
    } catch (e) { fail($('futb'), e); }
  };

  // ---------- treasuries ----------
  const loadTr = async () => {
    try {
      const r = await api('treasury', {}, 1800000), d = r.data, P = live ? live.data.usd : mk && mk.priceUsd;
      $('trb').replaceChildren(
        h('div', { class: 'grid' }, h('div', { class: 'stat' }, h('span', null, 'Held by public companies'), h('b', null, n(d.totalBtc) + ' BTC')), h('div', { class: 'stat' }, h('span', null, 'Worth'), h('b', null, big(P ? d.totalBtc * P : d.totalValueUsd))), h('div', { class: 'stat' }, h('span', null, 'Share of all 21M'), h('b', null, (d.totalBtc / 21e6 * 100).toFixed(2) + '%')), h('div', { class: 'stat' }, h('span', null, 'Companies'), h('b', null, n(d.count)))),
        h('div', { class: 'tw' }, h('table', { class: 'fees mk' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Company'), h('th', null, 'Ticker'), h('th', null, 'Country'), h('th', null, 'BTC held'), h('th', null, 'Value now'), h('th', null, 'Share of 21M'))),
          h('tbody', null, d.items.slice(0, 50).map((c, i) => h('tr', null, h('td', null, i + 1), h('td', null, h('b', null, c.name)), h('td', null, c.symbol), h('td', null, c.country), h('td', { class: 'num' }, n(c.btc)), h('td', { class: 'num' }, big(P ? c.btc * P : c.valueUsd)), h('td', { class: 'num' }, (c.btc / 21e6 * 100).toFixed(3) + '%')))))),
        h('p', { class: 'credit' }, r.meta.source + ' · fetched ' + time(r.meta.asOf) + '. Values use the live price. Holdings are what companies have reported and can be weeks old. Exchange-traded funds are not included.'));
    } catch (e) { fail($('trb'), e); }
  };

  // ---------- price alerts ----------
  let alerts = store.get('price-alerts', []).filter(a => a && (a.dir === 'above' || a.dir === 'below') && a.px > 0).slice(0, 20), last = null;
  const drawAlerts = () => $('allist').replaceChildren(...(alerts.length ? alerts.map(a => h('li', null, h('div', null, h('b', null, 'BTC ' + a.dir + ' ' + usd(a.px, 0)), h('div', { class: 'sub' }, a.hit ? 'Reached ' + new Date(a.hit).toLocaleString() : 'Waiting')), h('button', { type: 'button', class: 'alt', onclick: () => { alerts = alerts.filter(x => x !== a); store.set('price-alerts', alerts); drawAlerts(); } }, 'Remove'))) : [h('li', { class: 'empty' }, 'No alerts yet.')]));
  const ring = () => { try { const ac = new AudioContext(); [880, 1320].forEach((f, i) => { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + i * .15; o.frequency.value = f; v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(.15, t + .02); v.gain.exponentialRampToValueAtTime(.0001, t + .3); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + .32); }); } catch {} };
  function checkAlerts(p) {
    if (!p) return; let changed = false;
    for (const a of alerts) { if (a.hit) continue; const crossed = a.dir === 'above' ? p >= a.px : p <= a.px; if (crossed) { a.hit = Date.now(); changed = true; const msg = 'Bitcoin is ' + a.dir + ' ' + usd(a.px, 0) + ': now ' + usd(p, 0); $('almsg').textContent = msg; ring(); try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Krutez price alert', { body: msg, icon: '/icon-192.png', tag: 'krutez-px-' + a.px }); } catch {} } }
    if (changed) { store.set('price-alerts', alerts); drawAlerts(); }
    last = p;
  }
  $('alform').onsubmit = async e => {
    e.preventDefault(); const px = Number($('alpx').value), dir = $('aldir').value;
    if (!(px > 0 && px < 1e8)) { $('almsg').textContent = 'Enter a price in dollars.'; return; }
    if (alerts.length >= 20) { $('almsg').textContent = 'You can keep up to 20 alerts.'; return; }
    const p = live && live.data.usd; if (p && ((dir === 'above' && p >= px) || (dir === 'below' && p <= px))) { $('almsg').textContent = 'Bitcoin is already ' + dir + ' that price (' + usd(p, 0) + ').'; return; }
    alerts.push({ dir, px }); store.set('price-alerts', alerts); $('alpx').value = ''; drawAlerts();
    if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
    $('almsg').textContent = 'Alert added. ' + ('Notification' in window && Notification.permission === 'granted' ? 'You will get a notification and a sound.' : 'Keep this page open; you will hear a sound and see a message here.');
  };

  // ---------- widgets ----------
  const W = [['price', 'Live price', 'BTC price with the 24-hour change.', 300, 120], ['fees', 'Network fees', 'What sending costs now, in sat/vB.', 300, 120], ['market', 'Market box', 'Price, market cap, volume and dominance.', 320, 200]];
  $('wgrid').replaceChildren(...W.map(([k, title, text, w, hh]) => {
    const code = `<iframe src="https://krutez.com/widget?w=${k}" width="${w}" height="${hh}" style="border:0" title="Krutez ${title.toLowerCase()}" loading="lazy"></iframe>`;
    const ta = h('textarea', { class: 'mono field', rows: 3, readonly: true, 'aria-label': 'Embed code for ' + title }); ta.value = code;
    return h('div', { class: 'wcard' }, h('b', null, title), h('p', { class: 'sub' }, text), h('iframe', { src: '/widget.html?w=' + k, width: w, height: hh, title: 'Preview: ' + title, loading: 'lazy', style: 'border:0;max-width:100%' }), ta,
      h('button', { type: 'button', class: 'alt', onclick: e => { navigator.clipboard.writeText(code).then(() => { e.target.textContent = 'Copied'; }, () => { ta.select(); e.target.textContent = 'Select and copy'; }); } }, 'Copy code'));
  }));

  // ---------- start ----------
  setSeg('ctype', 't', ctype); setSeg('cscale', 's', cscale); setSeg('ranges', 'd', range);
  drawAlerts();
  tickPrice(); tickMarket(); loadChart();
  // The lower boxes load when they come into view, so one visit doesn't ask for everything at once.
  const lazy = [['sentiment', loadFng], ['exchanges', loadEx], ['futures', loadFut], ['treasuries', loadTr]];
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); const f = lazy.find(x => x[0] === e.target.id); if (f) f[1](); }), { rootMargin: '400px' }); lazy.forEach(([id]) => io.observe($(id))); }
  else lazy.forEach(x => x[1]());
  setInterval(() => { if (!document.hidden) tickPrice().then(() => { if (series && range === '1') draw(); }); }, 15000);
  setInterval(() => { if (!document.hidden) tickMarket(); }, 60000);
  setInterval(() => { if (!document.hidden && (range === '1' || range === '7')) { memo.forEach((v, k) => { if (k.includes('op=ohlc')) memo.delete(k); }); loadChart(); } }, 120000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tickPrice(); tickMarket(); } });
})();
