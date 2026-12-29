// Krutez embeddable widgets: price, fees or a market box. Text only, built with DOM nodes.
'use strict';
(() => {
  const kind = (new URLSearchParams(location.search).get('w') || 'price').replace(/[^a-z]/g, '');
  const box = document.getElementById('w');
  const h = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x !== null && x !== undefined)); return e; };
  const usd = v => v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const big = v => v == null ? '—' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : usd(v);
  const pct = v => v == null ? '' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%';
  const get = async op => { const r = await fetch('/api/btc?op=' + op, { signal: AbortSignal.timeout(15000) }); const j = await r.json(); if (!j.ok) throw Error(); return j; };
  const foot = src => h('div', 'foot', h('span', null, src), h('span', null, 'by ', h('b', null, 'Krutez')));
  const show = async () => {
    try {
      if (kind === 'fees') {
        box.href = 'https://krutez.com/explorer#/tools/fees';
        const n = (await get('network')).data.fees;
        box.replaceChildren(h('div', 'top', h('span', 'lbl', 'Bitcoin fees'), h('span', 'lbl', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))),
          h('div', 'row', h('span', null, 'Next block'), h('b', null, n.fastest + ' sat/vB')), h('div', 'row', h('span', null, 'About 1 hour'), h('b', null, n.hour + ' sat/vB')), h('div', 'row', h('span', null, 'Low priority'), h('b', null, n.economy + ' sat/vB')), foot('Bitcoin network data'));
      } else if (kind === 'market') {
        const [p, m] = await Promise.all([get('price'), get('market')]), d = m.data, c = d.change.h24;
        box.replaceChildren(h('div', 'top', h('span', 'lbl', 'Bitcoin'), h('span', c >= 0 ? 'up' : 'down', pct(c))), h('div', 'big', usd(p.data.usd)),
          h('div', 'row', h('span', null, 'Market cap'), h('b', null, big(d.marketCapUsd))), h('div', 'row', h('span', null, 'Volume 24 h'), h('b', null, big(d.volume24hUsd))), h('div', 'row', h('span', null, 'Dominance'), h('b', null, d.global && d.global.dominancePercent != null ? d.global.dominancePercent.toFixed(1) + '%' : '—')), foot('Data provided by CoinGecko'));
      } else {
        const p = await get('price'); let c = null; try { c = (await get('market')).data.change.h24; } catch {}
        box.replaceChildren(h('div', 'top', h('span', 'lbl', 'Bitcoin · BTC'), c === null ? null : h('span', c >= 0 ? 'up' : 'down', pct(c) + ' 24 h')), h('div', 'big', usd(p.data.usd)), foot(c === null ? 'Live price' : 'Live price · CoinGecko'));
      }
    } catch { box.replaceChildren(h('span', 'lbl', 'Bitcoin data is not available right now')); }
  };
  show(); setInterval(() => { if (!document.hidden) show(); }, kind === 'fees' ? 60000 : 30000);
})();
