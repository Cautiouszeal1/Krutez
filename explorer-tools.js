// Krutez everyday Bitcoin tools, shown inside the explorer at #/tools/<name>.
// explorer.js calls KXT.page(name, K, args, token) with its helpers in K. Everything is built with DOM nodes,
// never HTML strings. Nothing typed here is sent anywhere except public addresses and transaction IDs,
// which go to /api/btc to read public blockchain data. Krutez never asks for keys or seed phrases.
'use strict';
window.KXT = (() => {
  const store = {
    get(k, d) { try { const v = localStorage.getItem('krutez-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('krutez-' + k, JSON.stringify(v)); } catch {} }
  };
  // The signing and Lightning code is large, so it loads only on the pages that need it.
  let libP = null;
  const lib = () => libP || (libP = new Promise((ok, bad) => {
    if (window.KT) return ok(window.KT);
    const s = document.createElement('script'); s.src = '/btc-tools.js'; s.onload = () => window.KT ? ok(window.KT) : bad(new Error('The checking code did not load.'));
    s.onerror = () => { libP = null; bad(new Error('The checking code could not load. Check your connection and try again.')); }; document.head.append(s);
  }));
  const TXID = /^[0-9a-f]{64}$/i;
  // Virtual size of spending one coin of each address type, and of one output, in vB (BIP-141 weights / 4).
  const typeOf = a => /^bc1p/i.test(a) ? 'p2tr' : /^bc1q/i.test(a) ? (a.length > 50 ? 'p2wsh' : 'p2wpkh') : /^3/.test(a) ? 'p2sh' : /^1/.test(a) ? 'p2pkh' : null;
  const IN_VB = { p2pkh: 148, p2sh: 91, p2wpkh: 68, p2tr: 58, p2wsh: 105 };
  const OUT_VB = { p2pkh: 34, p2sh: 32, p2wpkh: 31, p2tr: 43, p2wsh: 43 };
  const TYPE_NAME = { p2pkh: 'Legacy (1…)', p2sh: 'Script (3…), usually wrapped SegWit', p2wpkh: 'SegWit (bc1q…)', p2tr: 'Taproot (bc1p…)', p2wsh: 'SegWit script or multisig (long bc1q…)' };
  const notify = (title, body) => { try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body, icon: '/icon-192.png', tag: 'krutez-' + title }); } catch {} };
  const askNotify = async () => { if (!('Notification' in window)) return 'unsupported'; if (Notification.permission === 'default') { try { return await Notification.requestPermission(); } catch { return 'denied'; } } return Notification.permission; };
  const dur = s => { s = Math.max(0, Math.round(s)); const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? d + ' d ' + hh + ' h' : hh ? hh + ' h ' + m + ' min' : m + ' min'; };

  const pages = {};

  // ---------- 1. Stuck transaction fixer ----------
  pages.stuck = async (K, [id], token) => {
    const { h, api, show, fail, kv, n, Amt, rate } = K;
    const q = h('input', { value: id || '', placeholder: 'Transaction ID (64 letters and numbers)', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Transaction ID' });
    const out = h('div', { 'aria-live': 'polite' });
    show(K.back(), h('h1', null, 'Fix a stuck payment'), h('p', { class: 'sub' }, 'Paste the transaction ID. You will see the exact fee needed to speed it up, both ways it can be done.'),
      h('section', { class: 'card' }, h('form', { class: 'row2', onsubmit: e => { e.preventDefault(); const v = q.value.trim(); if (v) location.hash = '#/tools/stuck/' + encodeURIComponent(v); } }, q, h('button', null, 'Check'))), out);
    if (!id) return;
    if (!TXID.test(id)) return out.replaceChildren(h('p', { class: 'err' }, 'A transaction ID is 64 letters and numbers (0-9, a-f).'));
    out.replaceChildren(h('p', { class: 'loading' }, 'Checking…'));
    const [tr, mr, sr] = await Promise.allSettled([api('tx', { txid: id.toLowerCase() }, 15000), api('mempool', {}, 15000), api('outspends', { txid: id.toLowerCase() }, 15000)]);
    if (token !== K.route.token) return;
    if (tr.status === 'rejected') return out.replaceChildren(fail(tr.reason.code === 'NOT_FOUND' ? new Error('The network does not know this transaction. It may never have been sent, or it waited so long that nodes dropped it. If it was dropped, the coins are still with the sender, who can send again.') : tr.reason));
    const t = tr.value.data, pool = mr.status === 'fulfilled' ? mr.value.data : null, f = pool && pool.fees;
    if (t.confirmed) return out.replaceChildren(h('section', { class: 'card status ok' }, h('h2', null, '✓ Not stuck. It is confirmed.'), h('p', null, n(t.confirmations) + ' confirmations, in block ' + n(t.blockHeight) + '. Nothing to do.'), h('a', { class: 'btn alt', href: '#/track/' + t.txid }, 'Track it')));
    if (t.coinbase || t.feeSats === null || !t.vsize || !f) return out.replaceChildren(h('p', { class: 'err' }, 'The fee of this transaction, or today’s fee rates, could not be read right now. Try again in a minute.'));
    const fee = Number(t.feeSats), vs = t.vsize, now = t.feeRate;
    const blocks = pool.nextBlocks || []; let at = -1; for (let i = 0; i < blocks.length; i++) if (blocks[i].feeRange && now >= blocks[i].feeRange[0]) { at = i; break; }
    const head = h('section', { class: 'card status ' + (at >= 0 && at <= 2 ? 'ok' : 'wait') },
      h('h2', null, at === 0 ? 'Not really stuck: it should go in the next block' : at > 0 && at <= 2 ? 'Nearly there: about ' + (at + 1) + ' blocks to go' : '⏳ Stuck behind higher fees'),
      kv([['Fee paid', h('span', null, Amt(String(fee)), ' · ', rate(now))], ['Size', n(vs) + ' vB'], ['Next block needs about', rate(f.fastest)], ['Within an hour needs about', rate(f.hour)]]));
    if (at >= 0 && at <= 2) return out.replaceChildren(head, h('p', { class: 'sub' }, 'Its fee is high enough for the next few blocks, so speeding it up would cost money for little gain. Estimates change as new transactions arrive.'));
    // Replace-by-fee: the replacement must pay more in total and at least 1 sat/vB more over its own size (BIP-125 rules 3 and 4).
    const targets = [['Next block', f.fastest], ['About 30 minutes', f.halfHour], ['About 1 hour', f.hour]].filter(x => x[1] > now);
    const rbfRow = ([label, r]) => { const nf = Math.max(Math.ceil(r * vs), fee + vs); return h('tr', null, h('td', null, label), h('td', null, rate(nf / vs)), h('td', null, Amt(String(nf))), h('td', null, '+', Amt(String(nf - fee)))); };
    const rbf = h('section', { class: 'card' }, h('h2', null, 'Way 1: the sender replaces it (RBF)'),
      h('p', null, 'In the wallet that sent it, use “Speed up”, “Bump fee” or “Replace by fee”, and set the new fee to at least:'),
      targets.length ? h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'Goal'), h('th', null, 'New rate'), h('th', null, 'New total fee'), h('th', null, 'Extra cost'))), h('tbody', null, targets.map(rbfRow)))) : h('p', null, 'Its rate is already above today’s targets.'),
      h('p', { class: 'sub' }, t.rbf ? 'This transaction says it can be replaced, so every wallet and node should accept the new one.' : 'This transaction did not say it can be replaced. Most nodes accept a replacement anyway since Bitcoin Core 28 (2024), but some wallets will not offer the button.'));
    // Child-pays-for-parent: a new transaction spending one of its outputs, paying for both.
    const spends = sr.status === 'fulfilled' ? sr.value.data.items : [];
    const outs = t.outputs.map(o => ({ ...o, spent: spends[o.n] ? spends[o.n].spent : false })).filter(o => o.address && !o.spent && typeOf(o.address));
    const best = outs.slice().sort((a, b) => Number(BigInt(b.valueSats) - BigInt(a.valueSats)))[0];
    let cpfp;
    if (!best) cpfp = h('section', { class: 'card' }, h('h2', null, 'Way 2: the receiver pulls it through (CPFP)'), h('p', null, 'No unspent output of this transaction can be used for this.'));
    else {
      const tp = typeOf(best.address), child = Math.ceil(10.5 + IN_VB[tp] + OUT_VB.p2wpkh);
      const rows = targets.map(([label, r]) => { const cf = Math.ceil(r * (vs + child)) - fee; return [label, cf]; }).filter(x => x[1] > 0);
      cpfp = h('section', { class: 'card' }, h('h2', null, 'Way 2: the receiver pulls it through (CPFP)'),
        h('p', null, 'Whoever owns an output can spend it right away with a high fee. Miners take both together. The best output to use:'),
        kv([['Output', h('span', { class: 'mono' }, best.address)], ['Amount', Amt(best.valueSats)], ['Owner', best.toPayer ? 'Likely the sender (change)' : 'Likely the receiver']]),
        rows.length ? h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'Goal'), h('th', null, 'Fee for the new transaction'))), h('tbody', null, rows.map(([l, cf]) => h('tr', null, h('td', null, l), h('td', null, Amt(String(cf)), ' · ', rate(cf / child))))))) : null,
        h('p', { class: 'sub' }, 'Worked out for a simple new transaction of about ' + child + ' vB (one input, one SegWit output). In the wallet, spend this coin to yourself and set the fee shown. Use “coin control” if the wallet has it.'),
        rows.length && BigInt(best.valueSats) <= BigInt(rows[0][1]) ? h('p', { class: 'warnline' }, 'This output is too small to pay that fee.') : null);
    }
    out.replaceChildren(head, rbf, cpfp,
      h('section', { class: 'card' }, h('h2', null, 'Good to know'), h('ul', { class: 'blist' },
        h('li', null, 'Nobody else can speed it up. People offering to do it for a payment, by message, are scammers.'),
        h('li', null, 'If you do nothing, it usually confirms when the queue empties. Most nodes drop a transaction after about two weeks; the coins then stay with the sender.'),
        h('li', null, 'Fees right now: next block ' + rate(f.fastest) + ', 30 minutes ' + rate(f.halfHour) + ', 1 hour ' + rate(f.hour) + '.'))));
  };

  // ---------- 2. Best time to send ----------
  pages.timing = async (K, args, token) => {
    const { h, api, show, fail, rate } = K;
    show(K.back(), h('h1', null, 'Best time to send'), h('p', { class: 'loading' }, 'Loading a week of fees…'));
    const [hr, nr] = await Promise.allSettled([api('feehist', {}, 1800000), api('network', {}, 20000)]);
    if (token !== K.route.token) return;
    if (hr.status === 'rejected') return show(K.back(), h('h1', null, 'Best time to send'), fail(hr.reason));
    const P = hr.value.data.points, fees = nr.status === 'fulfilled' ? nr.value.data.fees : null;
    // Typical (median) fee paid, by day of week and hour, in this browser's time zone.
    const cells = Array.from({ length: 168 }, () => []);
    for (const [t, , med] of P) { const d = new Date(t * 1000); cells[d.getDay() * 24 + d.getHours()].push(med); }
    const mid = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const val = cells.map(mid), have = val.filter(v => v !== null);
    const lo = Math.min(...have), hi = Math.max(...have);
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const grid = h('div', { class: 'heat', role: 'img', 'aria-label': 'Typical fee by day and hour over the last week. Lighter is cheaper.' },
      h('span'), Array.from({ length: 24 }, (_, i) => h('span', { class: 'hx' }, i % 3 ? '' : String(i).padStart(2, '0'))),
      days.map((d, di) => [h('span', { class: 'hy' }, d), Array.from({ length: 24 }, (_, hh) => { const v = val[di * 24 + hh]; const k = v === null ? null : hi > lo ? (v - lo) / (hi - lo) : 0; return h('span', { class: 'hc' + (v === null ? ' none' : ''), style: v === null ? null : '--k:' + k.toFixed(2), title: days[di] + ' ' + String(hh).padStart(2, '0') + ':00 · ' + (v === null ? 'no data' : rate(v)) }); })]));
    const ranked = val.map((v, i) => [v, i]).filter(x => x[0] !== null).sort((a, b) => a[0] - b[0]);
    const slot = i => days[Math.floor(i / 24)] + ' ' + String(i % 24).padStart(2, '0') + ':00';
    const nowIdx = new Date().getDay() * 24 + new Date().getHours();
    // Alert when the 1-hour fee drops to the chosen rate.
    const th = h('input', { type: 'number', min: 1, max: 1000, step: 1, value: store.get('fee-alert', Math.max(1, Math.floor(lo || 1))), 'aria-label': 'Alert at this fee rate' });
    const status = h('p', { class: 'sub', 'aria-live': 'polite' });
    let watching = false;
    const check = async () => {
      if (!watching || token !== K.route.token) return;
      try { const r = await api('network', {}, 0); const v = r.data.fees && r.data.fees.hour; if (v !== undefined && v <= Number(th.value)) { status.replaceChildren(h('b', null, 'Fees are low now: ' + rate(v) + ' for about an hour.'), ' Good time to send.'); notify('Bitcoin fees are low', rate(v) + ' gets a payment through in about an hour.'); watching = false; btn.textContent = 'Alert me'; } else status.textContent = 'Watching. Now ' + rate(v) + '; alert at ' + rate(Number(th.value)) + '. Checks every minute while this page is open.'; } catch { status.textContent = 'Could not check just now. Trying again in a minute.'; }
    };
    const btn = h('button', { type: 'button', onclick: async () => {
      if (watching) { watching = false; btn.textContent = 'Alert me'; status.textContent = 'Stopped.'; return; }
      const v = Number(th.value); if (!(v >= 1 && v <= 1000)) { status.textContent = 'Choose a rate from 1 to 1,000 sat/vB.'; return; }
      store.set('fee-alert', v); const p = await askNotify(); watching = true; btn.textContent = 'Stop';
      status.textContent = p === 'granted' ? 'Watching…' : 'Watching. Your browser will not show pop-up alerts, so keep this page in view.'; check();
    } }, 'Alert me');
    K.route.timer = setInterval(() => { if (!document.hidden) check(); }, 60000);
    show(K.back(), h('h1', null, 'Best time to send'), h('p', { class: 'sub' }, 'What blocks actually charged over the last 7 days, by hour, in your time zone. Lighter squares were cheaper. Use it to plan payments that are not urgent.'),
      h('div', { class: 'grid' }, K.stat('Right now', fees ? rate(fees.hour) : '—', 'for about 1 hour'), K.stat('Cheapest this week', rate(lo), slot(ranked[0][1])), K.stat('Most expensive', rate(hi), slot(ranked[ranked.length - 1][1])), K.stat('This hour last week', val[nowIdx] === null ? '—' : rate(val[nowIdx]), slot(nowIdx))),
      h('section', { class: 'card' }, h('h2', null, 'Typical fee by day and hour'), grid, h('p', { class: 'sub' }, 'Cheapest hours: ' + ranked.slice(0, 3).map(x => slot(x[1]) + ' (' + rate(x[0]) + ')').join(', ') + '. Each square is the middle fee rate paid in that hour’s blocks. One week is a small sample, so treat it as a guide, not a promise.')),
      h('section', { class: 'card' }, h('h2', null, 'Tell me when fees are low'), h('div', { class: 'calc' }, h('label', null, 'Alert at or below (sat/vB)', th), btn), status,
        h('p', { class: 'sub' }, 'Works while this page is open, even in a background tab. Nothing is stored except your chosen rate, on this device.')));
  };

  // ---------- 3. Lightning invoice reader ----------
  pages.lightning = async (K, args, token) => {
    const { h, show, kv, n, rate } = K;
    const box = h('textarea', { rows: 4, class: 'mono field', placeholder: 'Paste a Lightning invoice (starts with lnbc)', spellcheck: 'false', 'aria-label': 'Lightning invoice' });
    const out = h('div', { 'aria-live': 'polite' });
    const read = async () => {
      const v = box.value.trim(); if (!v) { out.replaceChildren(); return; }
      let K2; try { K2 = await lib(); } catch (e) { return out.replaceChildren(K.fail(e)); }
      let d; try { d = K2.decodeInvoice(v); } catch (e) { return out.replaceChildren(h('section', { class: 'card status bad' }, h('h2', null, '✗ Do not pay this'), h('p', null, e.message))); }
      const nowS = Date.now() / 1000, left = d.expiresAt - nowS, sats = d.amountMsat === null ? null : BigInt(d.amountMsat) / 1000n, msatRest = d.amountMsat === null ? 0n : BigInt(d.amountMsat) % 1000n;
      const warn = [];
      if (!d.mainnet) warn.push('This invoice is for ' + d.network + ', not real Bitcoin. A normal wallet will refuse it.');
      if (left <= 0) warn.push('It expired ' + dur(-left) + ' ago. Ask for a new invoice.');
      if (d.amountMsat === null) warn.push('It has no amount, so your wallet will ask you how much to send. Check the amount with the person you are paying.');
      if (d.descriptionHash && d.description === undefined) warn.push('It shows only a fingerprint of its description, not the words. Make sure you know what you are paying for.');
      out.replaceChildren(h('section', { class: 'card status ' + (warn.length ? 'wait' : 'ok') },
        h('h2', null, d.amountMsat === null ? 'Any amount' : K.Amt(sats.toString()), msatRest ? ' + ' + msatRest + ' msat' : ''),
        h('p', null, d.description !== undefined ? h('b', null, '“' + d.description + '”') : h('span', { class: 'sub' }, 'No description text')),
        warn.length ? h('ul', { class: 'blist warnlist' }, warn.map(w => h('li', null, w))) : h('p', null, '✓ Valid, signed, and not expired.')),
        h('section', { class: 'card' }, kv([
          ['Network', d.network], ['Created', K.when(d.timestamp)],
          ['Expires', left > 0 ? K.when(d.expiresAt) + ' (in ' + dur(left) + ')' : K.when(d.expiresAt) + ' (expired)'],
          ['Pays node', h('span', null, h('span', { class: 'mono' }, d.payee), K.copy(d.payee))],
          ['Signature', d.signedBy === 'named' ? 'Checked against the node named in the invoice' : 'Checked: this node signed it'],
          ['Payment hash', h('span', { class: 'mono' }, d.paymentHash)],
          d.descriptionHash && ['Description fingerprint', h('span', { class: 'mono' }, d.descriptionHash)],
          ['Route hints', n(d.routes)], d.features.length && ['Features', d.features.join(', ')],
          d.fallbacks.length && ['On-chain fallback', d.fallbacks.map(a => h('div', { class: 'mono' }, a))],
          ['Final delay', d.minFinalCltv + ' blocks']
        ]), h('p', { class: 'sub' }, 'Read and checked on this device. The invoice was not sent anywhere. The node ID shows who will receive the money, not their name.')));
    };
    box.addEventListener('input', () => { clearTimeout(box.t); box.t = setTimeout(read, 250); });
    show(K.back(), h('h1', null, 'Read a Lightning invoice'), h('p', { class: 'sub' }, 'See the amount, what it is for, who gets paid and when it expires, before you pay. Nothing leaves your device.'), h('section', { class: 'card' }, box), out);
    lib().catch(() => {});
  };

  // ---------- 4. Wallet health check ----------
  pages.health = async (K, args, token) => {
    const { h, api, show, fail, kv, n, Amt, rate } = K;
    const box = h('textarea', { rows: 4, class: 'mono field', placeholder: 'One or more Bitcoin addresses, one per line (up to 10)', spellcheck: 'false', 'aria-label': 'Addresses' });
    box.value = store.get('health-list', []).join('\n');
    const out = h('div', { 'aria-live': 'polite' });
    const run = async () => {
      const list = [...new Set(box.value.split(/[\s,]+/).map(s => s.trim()).filter(Boolean))].slice(0, 10);
      if (!list.length) return out.replaceChildren(h('p', { class: 'err' }, 'Paste at least one address.'));
      const bad = list.filter(a => !typeOf(a)); if (bad.length) return out.replaceChildren(h('p', { class: 'err' }, 'Not a Bitcoin address: ' + bad[0]));
      store.set('health-list', list);
      out.replaceChildren(h('p', { class: 'loading' }, 'Checking ' + list.length + (list.length === 1 ? ' address…' : ' addresses…')));
      const nr = await api('network', {}, 20000).catch(() => null), f = nr && nr.data.fees;
      const res = [];
      for (const a of list) { try { const [s, u] = await Promise.all([api('address', { address: a }, 30000), api('utxo', { address: a }, 30000)]); res.push({ a, s: s.data, u: u.data }); } catch (e) { res.push({ a, e }); } if (token !== K.route.token) return; }
      if (!f) return out.replaceChildren(h('p', { class: 'err' }, 'Today’s fee rates are not available, so costs cannot be worked out. Try again in a minute.'));
      const r = f.halfHour, low = f.economy;
      let coins = 0, total = 0n, dust = 0, small = 0, inVb = 0; const notes = [];
      const cards = res.map(x => {
        if (x.e) return h('section', { class: 'card' }, h('h3', { class: 'mono' }, x.a), fail(x.e));
        const tp = typeOf(x.a), cost = Math.ceil(IN_VB[tp] * r), uses = x.s.confirmedTxCount + x.s.pendingTxCount, items = x.u.items;
        coins += x.u.count; total += BigInt(x.s.balanceSats); inVb += IN_VB[tp] * x.u.count;
        const d = items.filter(c => BigInt(c.valueSats) <= BigInt(cost)), sm = items.filter(c => BigInt(c.valueSats) > BigInt(cost) && BigInt(c.valueSats) <= BigInt(cost * 10));
        dust += d.length; small += sm.length;
        const flags = [];
        if (uses > 2) flags.push(h('li', null, h('b', null, 'Used ' + n(uses) + ' times. '), 'Reusing an address lets anyone link your payments together. Use a fresh receive address each time; most wallets do this for you.'));
        if (tp === 'p2pkh') flags.push(h('li', null, h('b', null, 'Old address type. '), 'Spending from it costs about twice as much as a SegWit (bc1q…) or Taproot (bc1p…) address.'));
        if (d.length) flags.push(h('li', null, h('b', null, d.length + (d.length === 1 ? ' coin costs' : ' coins cost') + ' more to spend than ' + (d.length === 1 ? 'it is' : 'they are') + ' worth '), 'at today’s rate (' + rate(r) + '). Leave them until fees are low, or ignore them. Never spend dust you did not expect: it can be a trick to track you.'));
        if (sm.length) flags.push(h('li', null, h('b', null, sm.length + ' small ' + (sm.length === 1 ? 'coin' : 'coins') + ' '), 'where the fee to spend would be more than a tenth of the value.'));
        if (x.u.truncated) flags.push(h('li', null, 'This address has more than 500 coins; only the largest 500 are counted.'));
        return h('section', { class: 'card' }, h('h3', null, h('span', { class: 'mono' }, x.a)),
          kv([['Type', TYPE_NAME[tp]], ['Balance', Amt(x.s.balanceSats)], ['Coins (unspent outputs)', n(x.u.count)], ['Cost to spend one coin now', h('span', null, Amt(String(cost)), ' (' + IN_VB[tp] + ' vB × ' + rate(r) + ')')]]),
          flags.length ? h('ul', { class: 'blist warnlist' }, flags) : h('p', null, '✓ Looks healthy.'));
      });
      if (coins > 1) {
        const vb = Math.ceil(10.5 + inVb + OUT_VB.p2wpkh), now = Math.ceil(vb * r), cheap = Math.ceil(vb * low);
        notes.push(h('section', { class: 'card' }, h('h2', null, 'Combining your coins'), h('p', null, 'Sending all ' + n(coins) + ' coins to one new address of your own would be about ' + n(vb) + ' vB: ',
          h('b', null, Amt(String(now))), ' at today’s 30-minute rate, or ', h('b', null, Amt(String(cheap))), ' if you wait for a low-fee time (' + rate(low) + ').'),
          h('p', { class: 'sub' }, 'Fewer coins make later payments cheaper, but combining links those addresses together for anyone watching. Do it when fees are low: '), h('a', { class: 'btn alt', href: '#/tools/timing' }, 'See the cheapest hours')));
      }
      out.replaceChildren(h('div', { class: 'grid' }, K.stat('Total balance', Amt(total.toString())), K.stat('Coins', n(coins)), K.stat('Uneconomic coins', n(dust), 'cost more to spend than they hold'), K.stat('Fee used', rate(r), 'about 30 minutes')), ...notes, ...cards,
        h('p', { class: 'sub' }, 'Only public addresses are used. The list is saved on this device so you can check again later; clear the box to forget it.'));
    };
    show(K.back(), h('h1', null, 'Wallet health check'), h('p', { class: 'sub' }, 'Paste your receive addresses (never a seed phrase or private key). See reused addresses, coins that cost more to spend than they hold, and what tidying up would cost today.'),
      h('section', { class: 'card' }, box, h('div', { class: 'pager' }, h('button', { type: 'button', onclick: run }, 'Check'), h('button', { type: 'button', class: 'alt', onclick: () => { box.value = ''; store.set('health-list', []); out.replaceChildren(); } }, 'Clear'))), out);
    if (box.value) run();
  };

  // ---------- 5. Signed message verifier ----------
  pages.message = async (K, [a0], token) => {
    const { h, show, kv } = K;
    const addr = h('input', { class: 'mono', placeholder: 'Bitcoin address', autocomplete: 'off', spellcheck: 'false', value: a0 || '' });
    const msg = h('textarea', { rows: 3, class: 'field', placeholder: 'The exact message that was signed' });
    const sig = h('textarea', { rows: 3, class: 'mono field', placeholder: 'Signature (base64)', spellcheck: 'false' });
    const out = h('div', { 'aria-live': 'polite' });
    const check = async () => {
      let T; try { T = await lib(); } catch (e) { return out.replaceChildren(K.fail(e)); }
      const r = T.verifyMessage(addr.value.trim(), msg.value, sig.value.trim());
      out.replaceChildren(r.ok
        ? h('section', { class: 'card status ok' }, h('h2', null, '✓ Valid signature'), h('p', null, 'Whoever signed this message held the key for ', h('b', { class: 'mono' }, addr.value.trim()), ' when they signed it.'), kv([['Kind', r.method], ['Public key', h('span', { class: 'mono' }, r.publicKey)]]),
          h('p', { class: 'sub' }, 'A signature proves control of the address, not who the person is, and not that they still hold coins there. Ask for a new message with today’s date to be sure it is fresh.'))
        : h('section', { class: 'card status bad' }, h('h2', null, '✗ Not valid'), h('p', null, r.why), h('p', { class: 'sub' }, 'The message must match exactly, including spaces, capital letters and line breaks.')));
    };
    show(K.back(), h('h1', null, 'Check a signed message'), h('p', { class: 'sub' }, 'Someone says they own an address? Ask them to sign a message with it, then check it here. Useful against scammers. Works on this device; nothing is sent anywhere.'),
      h('section', { class: 'card form' }, h('label', null, 'Address', addr), h('label', null, 'Message', msg), h('label', null, 'Signature', sig), h('div', { class: 'pager' }, h('button', { type: 'button', onclick: check }, 'Check signature'))), out,
      h('section', { class: 'card' }, h('h2', null, 'What it checks'), h('ul', { class: 'blist' },
        h('li', null, 'Legacy signatures from Bitcoin Core, Electrum, Sparrow, Trezor, Ledger and most wallets (addresses starting 1, 3 and bc1q).'),
        h('li', null, 'BIP-322 simple signatures for SegWit (bc1q…) and Taproot (bc1p…) addresses, with or without the “smp” prefix.'),
        h('li', null, 'Multisig addresses and full BIP-322 proofs are not checked yet.'))));
    lib().catch(() => {});
  };

  // ---------- 6. Backup and inheritance planner ----------
  pages.backup = async (K) => {
    const { h, show } = K;
    const done = store.get('backup', {});
    const S = [
      ['Your seed phrase backup', [
        ['paper', 'The words are written by hand on paper or stamped in metal, in the right order.'],
        ['noshot', 'They are not in a photo, a cloud drive, an email, a notes app or a password manager online.'],
        ['test', 'I tested the backup: restored the wallet from the words (or the wallet’s check) and saw the same addresses.'],
        ['two', 'There are two copies, in two different safe places, so one fire or flood does not lose both.'],
        ['pass', 'If I use a passphrase (25th word), it is backed up separately from the 24 words.']]],
      ['Your setup', [
        ['hw', 'Larger amounts sit in a hardware wallet or multisig, not a phone app or an exchange.'],
        ['small', 'I keep spending money in a separate wallet, so my savings keys rarely touch the internet.'],
        ['update', 'I know which wallet app and version I use, and I check its official site for updates.']]],
      ['If something happens to me', [
        ['letter', 'I wrote a letter for my family: which wallet, where the backup is, who to ask for help. The letter does not contain the words.'],
        ['person', 'One trusted person knows the letter exists and where to find it.'],
        ['split', 'No single person or place has everything needed to take the coins without me, unless I chose that.'],
        ['review', 'I review this once a year and after any big change (new wallet, move, new family).']]]];
    const total = S.reduce((s, x) => s + x[1].length, 0);
    const bar = h('div', { class: 'meter' }, h('i')), score = h('b');
    const upd = () => { const c = S.flatMap(x => x[1]).filter(([k]) => done[k]).length; score.textContent = c + ' of ' + total + ' done'; bar.firstChild.style.width = (c / total * 100).toFixed(0) + '%'; store.set('backup', done); };
    const m = h('input', { type: 'number', min: 1, max: 15, value: 2 }), nn = h('input', { type: 'number', min: 1, max: 15, value: 3 }), mout = h('div', { 'aria-live': 'polite' });
    const plan = () => {
      const M = Math.max(1, Math.min(15, m.value | 0)), N = Math.max(1, Math.min(15, nn.value | 0));
      if (M > N) return mout.replaceChildren(h('p', { class: 'err' }, 'You cannot need more keys than you have.'));
      mout.replaceChildren(h('ul', { class: 'blist' },
        h('li', null, h('b', null, M + ' of ' + N + ': '), 'any ' + M + ' of your ' + N + ' keys can spend.'),
        h('li', null, N - M === 0 ? 'Lose any single key and the coins are gone for good.' : 'You can lose up to ' + (N - M) + (N - M === 1 ? ' key' : ' keys') + ' and still spend.'),
        h('li', null, M === 1 ? 'A thief needs only one key.' : 'A thief needs ' + M + ' keys, from ' + M + ' different places.'),
        h('li', null, 'Back up every key’s words, and also the wallet setup file (the “descriptor” or “output descriptor”). Without it, even all the keys can be hard to restore.'),
        M === 2 && N === 3 ? h('li', null, 'A common choice: one key at home, one in another building, one with a person or service you trust.') : null));
    };
    [m, nn].forEach(x => x.addEventListener('input', plan));
    show(K.back(), h('h1', null, 'Backup and inheritance planner'), h('p', { class: 'sub' }, 'A checklist to make sure your Bitcoin survives lost phones, fires, and you. There is no box for your words on purpose: never type a seed phrase into any website.'),
      h('section', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Your progress'), score), bar),
      ...S.map(([title, items]) => h('section', { class: 'card' }, h('h2', null, title), h('ul', { class: 'checks' }, items.map(([k, t]) => {
        const c = h('input', { type: 'checkbox', checked: Boolean(done[k]), onchange: e => { done[k] = e.target.checked; upd(); } });
        return h('li', null, h('label', null, c, h('span', null, t)));
      })))),
      h('section', { class: 'card' }, h('h2', null, 'Multisig planner'), h('p', { class: 'sub' }, 'With multisig, spending needs several keys. Choose a setup to see what it protects against.'), h('div', { class: 'calc' }, h('label', null, 'Keys needed to spend', m), h('label', null, 'Keys in total', nn)), mout),
      h('div', { class: 'pager' }, h('button', { type: 'button', class: 'alt', onclick: () => window.print() }, 'Print this checklist'), h('button', { type: 'button', class: 'alt', onclick: () => { for (const k in done) delete done[k]; show(); pages.backup(K); } }, 'Start again')),
      h('p', { class: 'sub' }, 'Your ticks are saved only on this device. This is general guidance, not legal or financial advice; for a will, speak to a lawyer where you live.'));
    upd(); plan();
  };

  // ---------- 7. Halving and difficulty clock ----------
  pages.clock = async (K, args, token) => {
    const { h, api, show, fail, n, kv } = K;
    show(K.back(), h('h1', null, 'Halving and difficulty clock'), h('p', { class: 'loading' }, 'Loading…'));
    let r; try { r = await api('network', {}, 20000); } catch (e) { return show(K.back(), h('h1', null, 'Halving and difficulty clock'), fail(e)); }
    if (token !== K.route.token) return;
    const d = r.data, tip = d.height, df = d.difficulty || {}, sec = df.averageBlockSeconds || 600;
    const era = Math.floor(tip / 210000), next = (era + 1) * 210000, left = next - tip, sub = 5000000000n >> BigInt(era);
    const startAt = Date.now(), etaH = left * sec, etaD = (df.remainingBlocks || 0) * sec;
    const big = h('div', { class: 'clock', 'aria-live': 'off' }), small = h('b');
    const draw = () => {
      const gone = (Date.now() - startAt) / 1000, s = Math.max(0, etaH - gone);
      const parts = [[Math.floor(s / 86400), 'days'], [Math.floor(s % 86400 / 3600), 'hours'], [Math.floor(s % 3600 / 60), 'minutes'], [Math.floor(s % 60), 'seconds']];
      big.replaceChildren(...parts.map(([v, l]) => h('div', null, h('b', null, String(v).padStart(l === 'days' ? 1 : 2, '0')), h('span', null, l))));
      small.textContent = dur(Math.max(0, etaD - gone));
    };
    draw(); K.route.timer = setInterval(() => { if (token !== K.route.token) return; draw(); }, 1000);
    const pct = (tip - era * 210000) / 210000 * 100;
    show(K.back(), h('h1', null, 'Halving and difficulty clock'), h('p', { class: 'sub' }, 'Live from the Bitcoin network. Times are estimates from the recent average of ' + sec.toFixed(0) + ' seconds per block, so they move as blocks come faster or slower.'),
      h('section', { class: 'card' }, h('h2', null, 'Next halving: block ' + n(next)), big,
        h('div', { class: 'meter' }, h('i', { style: 'width:' + pct.toFixed(2) + '%' })), h('p', { class: 'sub' }, pct.toFixed(1) + '% of this era done · ' + n(left) + ' blocks to go · about ' + new Date(startAt + etaH * 1000).toLocaleDateString(undefined, { dateStyle: 'long' })),
        kv([['New coins per block now', K.btc(sub)], ['After the halving', K.btc(sub >> 1n)], ['Halvings so far', n(era)], ['Current block', n(tip)]])),
      h('section', { class: 'card' }, h('h2', null, 'Next difficulty change'),
        h('div', { class: 'grid' }, K.stat('Estimated change', df.estimatedChangePercent === undefined ? '—' : (df.estimatedChangePercent >= 0 ? '+' : '') + df.estimatedChangePercent.toFixed(2) + '%', 'if blocks keep this pace'), K.stat('Blocks to go', n(df.remainingBlocks)), K.stat('In about', small), K.stat('Last change', df.previousChangePercent === undefined ? '—' : (df.previousChangePercent >= 0 ? '+' : '') + df.previousChangePercent.toFixed(2) + '%')),
        df.progressPercent !== undefined && df.progressPercent !== null ? h('div', { class: 'meter' }, h('i', { style: 'width:' + Math.min(100, df.progressPercent).toFixed(1) + '%' })) : null,
        h('p', { class: 'sub' }, 'Every 2,016 blocks the network makes mining harder or easier, so blocks keep coming about every 10 minutes. ' + (df.nextRetargetHeight ? 'The next change is at block ' + n(df.nextRetargetHeight) + '.' : ''))));
  };

  // ---------- 8. Whale watchlist ----------
  pages.watch = async (K, args, token) => {
    const { h, api, show, n, Amt, ago } = K;
    let list = store.get('watch', []).filter(x => x && typeOf(x.a)).slice(0, 15);
    const addr = h('input', { class: 'mono', placeholder: 'Bitcoin address to watch', autocomplete: 'off', spellcheck: 'false' }), label = h('input', { placeholder: 'Your label (optional)', maxlength: 40 });
    const rows = h('div'), status = h('p', { class: 'sub', 'aria-live': 'polite' }), log = h('ul', { class: 'rows' });
    const save = () => store.set('watch', list);
    const draw = () => rows.replaceChildren(list.length ? h('ul', { class: 'rows' }, list.map(x => h('li', null,
      h('div', null, h('b', null, x.label || 'Address'), h('div', { class: 'mono sub' }, x.a), h('div', { class: 'sub' }, x.bal !== undefined ? ['Balance ', Amt(x.bal), ' · ', n(x.txs), ' transactions', x.last ? ' · last active ' + ago(x.last) : ''] : 'Checking…')),
      h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/address/' + x.a }, 'Open'), h('button', { type: 'button', class: 'alt', onclick: () => { list = list.filter(y => y !== x); save(); draw(); } }, 'Remove'))))) : h('p', { class: 'empty' }, 'Nothing watched yet. Add an address above.'));
    const poll = async first => {
      for (const x of list) {
        if (token !== K.route.token) return;
        try {
          const s = (await api('address', { address: x.a }, 0)).data, txs = s.confirmedTxCount + s.pendingTxCount;
          if (x.txs !== undefined && txs > x.txs) {
            const t = (await api('address-txs', { address: x.a }, 0)).data.items[0];
            const quiet = x.last && Date.now() / 1000 - x.last > 180 * 86400 ? ' after ' + Math.round((Date.now() / 1000 - x.last) / 86400) + ' days quiet' : '';
            const what = t ? (BigInt(t.netSats) < 0n ? 'sent ' : 'received ') + K.amtText(String(BigInt(t.netSats) < 0n ? -BigInt(t.netSats) : BigInt(t.netSats))) : 'moved';
            const line = (x.label || x.a.slice(0, 10) + '…') + ' ' + what + quiet;
            log.prepend(h('li', null, h('div', null, h('b', null, line), h('div', { class: 'sub' }, new Date().toLocaleTimeString())), t ? h('a', { class: 'btn alt', href: '#/tx/' + t.txid }, 'View') : null));
            notify(quiet ? 'A quiet wallet woke up' : 'Watched wallet moved', line);
          }
          if (x.txs === undefined || txs !== x.txs) { const it = (await api('address-txs', { address: x.a }, 0)).data.items; const c = it.find(i => i.blockTime); x.last = c ? c.blockTime : x.last; }
          x.txs = txs; x.bal = s.balanceSats;
        } catch {}
      }
      save(); if (token === K.route.token) { draw(); status.textContent = list.length ? 'Checked at ' + new Date().toLocaleTimeString() + '. Checks every minute while this page is open.' : ''; }
    };
    const add = async e => {
      e.preventDefault(); const a = addr.value.trim();
      if (!typeOf(a)) { status.textContent = 'That is not a Bitcoin address.'; return; }
      if (list.some(x => x.a.toLowerCase() === a.toLowerCase())) { status.textContent = 'Already on your list.'; return; }
      if (list.length >= 15) { status.textContent = 'You can watch up to 15 addresses.'; return; }
      list.push({ a, label: label.value.trim().slice(0, 40) }); addr.value = ''; label.value = ''; save(); draw(); askNotify(); poll();
    };
    show(K.back(), h('h1', null, 'Whale watchlist'), h('p', { class: 'sub' }, 'Watch any addresses, like big wallets you have seen in Large transfers. Get an alert when one moves, or when a wallet quiet for 6 months wakes up.'),
      h('section', { class: 'card' }, h('form', { class: 'calc', onsubmit: add }, h('label', null, 'Address', addr), h('label', null, 'Label', label), h('button', null, 'Watch')), status), rows,
      h('section', { class: 'card' }, h('h2', null, 'Alerts'), log, h('p', { class: 'sub' }, 'Alerts work while this page is open (a background tab is fine). Your list is saved only on this device. Krutez does not know who owns an address; labels are your own.')));
    draw(); await poll(true);
    K.route.timer = setInterval(() => { if (!document.hidden) poll(); }, 60000);
  };

  // ---------- 9. Mining calculator ----------
  pages.mining = async (K, args, token) => {
    const { h, api, show, fail, n } = K;
    show(K.back(), h('h1', null, 'Mining calculator'), h('p', { class: 'loading' }, 'Loading live mining data…'));
    let r; try { r = await api('mining', {}, 300000); } catch (e) { return show(K.back(), h('h1', null, 'Mining calculator'), fail(e)); }
    if (!K.getPrice()) await K.tick();
    if (token !== K.route.token) return;
    const d = r.data, P = K.getPrice();
    const saved = store.get('mining', { th: 200, w: 3500, kwh: 0.06, pool: 2, n: 1 });
    const inp = (k, v, step, label) => { const i = h('input', { type: 'number', min: 0, step, value: v }); i.dataset.k = k; return [h('label', null, label, i), i]; };
    const [l1, th] = inp('th', saved.th, 'any', 'Hashrate per machine (TH/s)'), [l2, w] = inp('w', saved.w, 'any', 'Power per machine (watts)'), [l3, kwh] = inp('kwh', saved.kwh, 'any', 'Electricity price (USD per kWh)'), [l4, pool] = inp('pool', saved.pool, 'any', 'Pool fee (%)'), [l5, cnt] = inp('n', saved.n, 1, 'Number of machines');
    const out = h('div', { 'aria-live': 'polite' });
    const fmt = v => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 });
    const calc = () => {
      const T = Math.max(0, +th.value), W = Math.max(0, +w.value), E = Math.max(0, +kwh.value), F = Math.min(100, Math.max(0, +pool.value)), C = Math.max(1, Math.min(100000, Math.round(+cnt.value) || 1));
      store.set('mining', { th: T, w: W, kwh: E, pool: F, n: C });
      if (!d.subsidySats || !d.difficulty) return out.replaceChildren(h('p', { class: 'err' }, 'Live mining data is incomplete right now.'));
      const reward = (d.subsidySats + (d.feesPerBlockSats || 0)) / 1e8; // BTC per block
      const btcDay = T * 1e12 * C * 86400 / (d.difficulty * 2 ** 32) * reward * (1 - F / 100);
      const rev = btcDay * P, power = W * C / 1000 * 24 * E, profit = rev - power, be = W > 0 ? rev / (W * C / 1000 * 24) : 0;
      const hashprice = 1e15 * 86400 / (d.difficulty * 2 ** 32) * reward * P;
      out.replaceChildren(h('div', { class: 'grid' }, K.stat('Earned per day', btcDay.toFixed(8) + ' BTC', P ? fmt(rev) : ''), K.stat('Electricity per day', fmt(power)), K.stat('Profit per day', h('span', { class: profit >= 0 ? 'good' : 'badtx' }, fmt(profit)), fmt(profit * 30) + ' a month'), K.stat('Break-even power price', '$' + be.toFixed(3) + '/kWh')),
        h('p', { class: 'sub' }, 'Each machine earns its share of the ' + (reward).toFixed(4) + ' BTC per block (' + K.btc(BigInt(d.subsidySats)) + ' new coins plus about ' + K.btc(BigInt(d.feesPerBlockSats || 0)) + ' in fees, the average of the last ' + n(d.feeBlocks) + ' blocks). Network: ' + n(d.hashrateEhs) + ' EH/s. One PH/s earns about ' + fmt(hashprice) + ' a day (“hashprice”).'),
        h('p', { class: 'sub' }, 'Real results swing with luck, the BTC price, fees and the difficulty change every 2,016 blocks. This leaves out the machine’s price, cooling, repairs and taxes. Not financial advice.'));
    };
    [th, w, kwh, pool, cnt].forEach(i => i.addEventListener('input', calc));
    show(K.back(), h('h1', null, 'Mining calculator'), h('p', { class: 'sub' }, 'What a mining machine earns today, from live difficulty, price and fees. Use the numbers on your machine’s label.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, l1, l2, l3, l4, l5)), out);
    calc();
  };

  // ---------- 10. Sats converter ----------
  pages.convert = async (K, args, token) => {
    const { h, api, show } = K;
    let fx = {}; try { const r = await api('price', {}, 55000); fx = r.data.fx || {}; } catch {}
    if (!K.getPrice()) await K.tick();
    if (token !== K.route.token) return;
    const P = K.getPrice(), cur = [['btc', 'BTC', 1], ['sats', 'sats', 1], ['usd', 'USD', 1], ['eur', 'EUR', fx.EUR], ['gbp', 'GBP', fx.GBP]].filter(c => c[2] > 0 && (c[0] === 'btc' || c[0] === 'sats' || P));
    const fields = {};
    let busy = false;
    const setFrom = (k, raw) => {
      if (busy) return; busy = true;
      const s = String(raw).trim().replace(/,/g, '');
      let sats = null;
      if (k === 'btc' && /^\d{0,8}(\.\d{0,8})?$/.test(s) && s && s !== '.') { const [a, b = ''] = s.split('.'); sats = BigInt(a || '0') * 100000000n + BigInt(b.padEnd(8, '0')); }
      else if (k === 'sats' && /^\d{1,16}$/.test(s)) sats = BigInt(s);
      else if (['usd', 'eur', 'gbp'].includes(k) && /^\d{1,12}(\.\d{0,2})?$/.test(s)) { const usd = Number(s) / (k === 'usd' ? 1 : fx[k.toUpperCase()]); sats = BigInt(Math.round(usd / P * 1e8)); }
      if (sats !== null && sats <= 2100000000000000n) for (const [c, , rate] of cur) {
        if (c === k) continue;
        const usd = Number(sats) / 1e8 * P;
        fields[c].value = c === 'btc' ? K.btcPlain(sats) : c === 'sats' ? sats.toString() : (usd * (c === 'usd' ? 1 : rate)).toFixed(2);
      }
      busy = false;
    };
    for (const [k, label] of cur) { const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': label }); i.addEventListener('input', () => setFrom(k, i.value)); fields[k] = [h('label', null, label, i), i]; }
    const lab = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]])); for (const k in fields) fields[k] = fields[k][1];
    const common = [1000, 10000, 100000, 1000000, 10000000, 100000000];
    show(K.back(), h('h1', null, 'Sats converter'), h('p', { class: 'sub' }, 'Type in any box. 1 BTC = 100,000,000 sats. Prices are live' + (P ? ' (1 BTC = $' + P.toLocaleString('en-US', { maximumFractionDigits: 0 }) + ')' : '') + '.'),
      h('section', { class: 'card' }, h('div', { class: 'calc conv' }, Object.values(lab))),
      P ? h('section', { class: 'card' }, h('h2', null, 'Common amounts'), h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'sats'), h('th', null, 'BTC'), cur.filter(c => !['btc', 'sats'].includes(c[0])).map(c => h('th', null, c[1])))),
        h('tbody', null, common.map(s => h('tr', null, h('td', null, s.toLocaleString('en-US')), h('td', null, K.btcPlain(BigInt(s))), cur.filter(c => !['btc', 'sats'].includes(c[0])).map(c => h('td', null, (s / 1e8 * P * (c[0] === 'usd' ? 1 : c[2])).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 }))))))))) : h('p', { class: 'err' }, 'The live price is not available, so only BTC and sats can be converted right now.'));
    fields.btc.value = '0.001'; setFrom('btc', '0.001');
  };

  const LIST = [
    ['stuck', 'Fix a stuck payment', 'The exact fee to speed up a waiting transaction, by the sender (RBF) or the receiver (CPFP).'],
    ['timing', 'Best time to send', 'Cheapest hours of the week, and an alert when fees drop to your price.'],
    ['lightning', 'Read a Lightning invoice', 'Amount, description, who gets paid and expiry, checked before you pay.'],
    ['health', 'Wallet health check', 'Reused addresses, coins too small to spend, and what tidying up costs.'],
    ['message', 'Check a signed message', 'Prove someone controls an address. Legacy and BIP-322 signatures.'],
    ['backup', 'Backup and inheritance planner', 'A checklist for seed backups, multisig and your family.'],
    ['clock', 'Halving and difficulty clock', 'Live countdown to the next halving and difficulty change.'],
    ['watch', 'Whale watchlist', 'Alerts when watched addresses move or a quiet wallet wakes up.'],
    ['mining', 'Mining calculator', 'Daily earnings and break-even power price, from live network data.'],
    ['convert', 'Sats converter', 'BTC, sats, USD, EUR and GBP at the live price.']
  ];
  // Advanced tools planned for the paid plans in 2028 (from the shared feature list). Coming soon: not available yet.
  const SOON = [["Whole-wallet watch", "Pro", "Follow a whole wallet from its public key (xpub or descriptor): every address, the balance, and an alert on any move. Never a private key or seed phrase."], ["Portfolio and tax report", "Pro", "Cost, gains and losses for each year from your own transactions, with CSV and PDF files for an accountant. A record, not tax advice."], ["Transaction planner", "Pro", "Choose which coins to spend, see the fee and privacy effect, and get an unsigned transaction (PSBT) for your own wallet or hardware device to sign."], ["Fee forecast", "Pro", "An estimate of fees for the next 24 hours, and a reminder at the cheapest time for a payment you plan."], ["Coin age charts", "Pro", "How long coins have been still, by age group, and how many old coins woke up each day."], ["Large transfer history", "Pro", "Search and filter five years of large transfers, with change taken away, and export them."], ["Daily Bitcoin briefing", "Pro", "A short morning summary of large moves, fees, difficulty and your own alerts, with sources."], ["Inheritance check-in", "Pro", "A regular check that you are fine. If you miss it, a person you chose gets the letter of instructions you wrote. Krutez never holds keys or seed words."], ["API and webhooks", "Business", "Explorer data, whale alerts and address checks for your own software, with webhooks when something happens."], ["Team workspaces", "Business", "Shared watchlists and alerts, a role for each member, and a record of who changed what."], ["Payment monitoring for shops", "Business", "Watch many receive addresses, confirm payments and tell your shop system when they arrive."], ["Address screening reports", "Business", "Check many addresses at once against public sanctions lists and reported scams, with a dated report."]];
  return { pages, LIST, SOON, has: name => Object.prototype.hasOwnProperty.call(pages, name), title: name => (LIST.find(x => x[0] === name) || [])[1] };
})();
