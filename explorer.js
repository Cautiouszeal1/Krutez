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

  async function overview(token) {
    loading('Loading the newest blocks…');
    const [bl, mp] = await Promise.allSettled([api('blocks', {}, 15000), api('mempool', {}, 10000)]);
    if (token !== route.token) return;
    if (bl.status === 'rejected') return show(fail(bl.reason));
    const blocks = bl.value.data.items, pool = mp.status === 'fulfilled' ? mp.value.data : null;
    tip = Math.max(tip, bl.value.data.tip || 0, blocks[0] ? blocks[0].height : 0);
    const hv = halving(tip), d = net && net.difficulty;
    const kids = [];
    kids.push(h('div', { class: 'grid' },
      stat('Block height', n(tip), blocks[0] ? 'Last block ' + ago(blocks[0].time) : ''),
      stat('Waiting transactions', pool ? n(pool.count) : '—', pool ? bytes(pool.vsize) + ' of virtual size' : ''),
      stat('Fee for the next block', net && net.fees ? rate(net.fees.fastest) : '—', net && net.fees ? 'About an hour: ' + rate(net.fees.hour) : ''),
      stat('Difficulty change', d && Number.isFinite(d.estimatedChangePercent) ? (d.estimatedChangePercent > 0 ? '+' : '') + d.estimatedChangePercent.toFixed(2) + '%' : '—', d ? 'Estimate, in ' + n(d.remainingBlocks) + ' blocks' : ''),
      stat('Next halving', n(hv.left) + ' blocks', 'At block ' + n(hv.next) + ', about ' + Math.round(hv.days).toLocaleString('en-US') + ' days')
    ));
    const chain = h('div', { class: 'chain', 'aria-label': 'Next and newest blocks' });
    if (pool && pool.nextBlocks) pool.nextBlocks.slice(0, 3).reverse().forEach((b, i, all) => chain.append(h('a', { class: 'cube next', href: '#/mempool' },
      h('span', null, i === all.length - 1 ? 'Next block' : 'In ' + (all.length - i) + ' blocks'), h('b', null, '~' + rate(b.medianFeeRate)),
      h('div', { class: 'fill' }, h('i', { style: 'width:' + Math.min(100, (b.vsize || 0) / 10000) + '%' })), h('span', null, n(b.txCount) + ' transactions'))));
    blocks.forEach(b => chain.append(h('a', { class: 'cube mined', href: '#/block/' + b.height },
      h('span', null, ago(b.time)), h('b', null, n(b.height)),
      h('div', { class: 'fill', title: (b.fullnessPercent ?? '?') + '% full' }, h('i', { style: 'width:' + Math.min(100, b.fullnessPercent || 0) + '%' })),
      h('span', null, n(b.txCount) + ' transactions'), h('span', null, b.miner || 'Miner not known'))));
    kids.push(h('section', { class: 'card' }, h('h2', null, 'Blocks'), h('p', { class: 'sub' }, 'Orange: blocks miners are likely to build next, from the waiting transactions. Dark: blocks already in the chain. The bar shows how full each block is.'), chain));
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
  const getVerifier = () => verifier || (verifier = window.KrutezVerify.load('verify.wasm').catch(e => { verifier = null; throw e; }));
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
        ['Hash', h('span', null, h('span', { class: 'id' }, b.hash), ' ', copy(b.hash))],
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
    kids.push(h('section', { class: 'card' }, h('h1', null, 'Transaction'), h('p', null, h('span', { class: 'id' }, t.txid), ' ', copy(t.txid)), h('p', null, state, ' ', t.blockTime ? h('span', { class: 'sub' }, when(t.blockTime) + ' · ' + ago(t.blockTime)) : null),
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
      h('section', { class: 'card' }, h('h1', null, 'Address'), h('p', null, h('span', { class: 'id' }, d.address), ' ', copy(d.address)),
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
    const hv = halving(tip);
    const conv = h('input', { type: 'text', inputmode: 'decimal', value: '0.001', 'aria-label': 'Amount in BTC' }), convOut = h('p', { 'aria-live': 'polite' });
    const doConv = () => { const s = conv.value.trim(); if (!/^\d{1,8}(\.\d{1,8})?$/.test(s) || Number(s) > 21e6) { convOut.textContent = 'Type an amount in BTC, up to 8 decimals.'; return; } const [w, fr = ''] = s.split('.'), sats = BigInt(w) * 100000000n + BigInt(fr.padEnd(8, '0')); convOut.textContent = sats.toLocaleString('en-US') + ' sats' + (price ? ' · ' + usdText(sats.toString()) : ''); };
    conv.addEventListener('input', doConv);
    const vbox = h('textarea', { rows: 4, class: 'mono', style: 'width:100%;padding:10px;border-radius:7px;border:1px solid var(--line);background:var(--field);color:var(--ink)', placeholder: 'Paste a raw transaction in hex (from your wallet, before or after sending)', 'aria-label': 'Raw transaction hex' });
    const vres = h('div', { class: 'res', 'aria-live': 'polite' });
    const vbtn = h('button', { type: 'button', onclick: async () => {
      vres.className = 'res'; vres.textContent = 'Checking on this device…';
      try { const v = await getVerifier(), raw = vbox.value.replace(/\s+/g, '').toLowerCase(), c = v.tx(raw); if (!c) return result(vres, false, 'That is not a complete raw transaction.'); result(vres, true, 'Worked out on this device. Nothing was sent anywhere.', 'txid  ' + c.txid, c.segwit ? 'wtxid ' + c.wtxid : 'Legacy (no SegWit)'); vres.append(h('p', null, link('tx', c.txid, 'Look it up on the blockchain →'))); }
      catch (e) { vres.className = 'res bad'; vres.textContent = e.message; }
    } }, 'Work out the ID');
    show(h('h1', null, 'Tools'),
      h('section', { class: 'card' }, h('h2', null, 'Fee calculator'), h('div', { class: 'calc' }, h('label', null, 'Payment type', type)), custom, out),
      h('section', { class: 'card' }, h('h2', null, 'Halving countdown'), kv([['Current block', n(tip)], ['Next halving', 'Block ' + n(hv.next)], ['Blocks to go', n(hv.left)], ['Estimated date', new Date(Date.now() + hv.left * 600000).toLocaleDateString(undefined, { dateStyle: 'long' }) + ' (at 10 minutes a block)'], ['New coins per block now', Amt(hv.subsidy.toString())], ['After the halving', Amt(hv.after.toString())]])),
      h('section', { class: 'card' }, h('h2', null, 'BTC to sats'), h('div', { class: 'calc' }, h('label', null, 'Amount in BTC', conv)), convOut),
      h('section', { class: 'verify' }, h('h3', null, 'Transaction ID from raw data'), h('p', { class: 'sub' }, 'Works out the ID of a raw transaction on this device, without sending it anywhere. Useful to check what your wallet is about to broadcast.'), vbox, h('p', null), vbtn, vres));
    calc(); doConv();
  }


  // ---------- world globe ----------
  // A dotted globe drawn on a canvas: land dots from Natural Earth, one bubble per country sized by the chosen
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
      if (!st.alive || !canvas.isConnected) { st.alive = false; ro.disconnect(); return; }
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
      start() { requestAnimationFrame(frame); }
    };
  }

  async function worldPage(token) {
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
    let cur = 'companies';
    const choose = id => {
      cur = id; const L = layers.find(l => l.id === id);
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
      if (!L.available) { G.set([], ''); list.replaceChildren(h('li', { class: 'empty' }, L.message)); about.textContent = ''; info.textContent = ''; return; }
      const items = L.items.slice(0, 40);
      G.set(items, L.unit);
      const top = items[0] ? items[0].value : 1;
      list.replaceChildren(...items.slice(0, 15).map((it, i) => {
        const bar = h('i', { style: 'width:0%' });
        const li = h('li', { 'data-code': it.code, tabindex: 0, role: 'button', onclick: () => pickRow(it), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickRow(it); } } },
          h('span', { class: 'rn' }, L.unit === 'rank' ? '#' + it.rank : i + 1), h('span', { class: 'rc' }, it.country), h('span', { class: 'rv' }, L.unit === 'rank' ? '' : fmtVal(it.value, L.unit)), h('span', { class: 'rb' }, bar));
        requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = (L.unit === 'rank' ? (21 - it.rank) / 20 * 100 : it.value / top * 100).toFixed(1) + '%'; }));
        return li;
      }));
      const tot = L.total ? ' Total: ' + fmtVal(L.total, L.unit) + (L.entities ? ' across ' + L.entities.toLocaleString('en-US') + (L.id === 'nodes' ? ' nodes' : L.id === 'companies' ? ' companies' : ' exchanges') : '') + '.' : '';
      const miss = L.unplacedValue > 0 ? ' Not on the map (no country given): ' + fmtVal(L.unplacedValue, L.unit) + '.' : '';
      about.replaceChildren(L.note + tot + miss + ' ', h('b', null, 'Source: ' + L.source), L.asOf ? ' · ' + new Date(L.asOf).toLocaleDateString(undefined, { dateStyle: 'medium' }) : L.fetchedAt ? ' · updated ' + ago(Date.parse(L.fetchedAt) / 1000) : '');
      if (items[0]) pickRow(items[0]);
    };
    const NAMES = { companies: 'Companies', futures: 'Futures', spot: 'Spot trading', nodes: 'Nodes', adoption: 'Everyday use' };
    layers.forEach(L => tabs.append(h('button', { type: 'button', role: 'tab', 'data-id': L.id, class: L.available ? '' : 'off', onclick: () => choose(L.id) }, NAMES[L.id] || L.title)));
    show(h('h1', null, 'Bitcoin around the world'),
      h('p', { class: 'sub' }, 'Where Bitcoin is held, traded and run, from live public data. Drag the globe to turn it, or tap a country.'),
      tabs,
      h('div', { class: 'world' }, h('div', { class: 'gwrap' }, canvas, info, lr.status === 'rejected' ? h('p', { class: 'sub' }, 'The map outline is not available right now, so only the countries are shown.') : null), h('div', null, list, about)));
    choose(layers.find(l => l.id === 'companies' && l.available) ? 'companies' : layers.find(l => l.available).id);
    G.start();
  }

  // ---------- news ----------
  const newsList = items => h('ul', { class: 'rows news' }, items.map(it => h('li', null, h('div', null, h('a', { href: it.url, target: '_blank', rel: 'noopener noreferrer' }, h('b', null, it.title)), h('div', { class: 'sub' }, it.source + ' · ' + ago(Date.parse(it.time) / 1000))))));
  async function newsPage(token) {
    loading('Loading Bitcoin news…');
    const r = await api('news', {}, 300000);
    if (token !== route.token) return;
    show(h('h1', null, 'Bitcoin news'), h('p', { class: 'sub' }, 'Latest headlines from ' + r.data.sources.filter(s => s.ok).map(s => s.name).join(', ') + '. Each link opens the publisher’s own page. Krutez does not write or check these stories.'), h('section', { class: 'card' }, newsList(r.data.items)));
  }

  // ---------- routing ----------
  const route = { token: 0, timer: 0 };
  const go = async () => {
    const token = ++route.token; clearInterval(route.timer);
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const [kind, id, extra] = parts;
    document.querySelectorAll('.bar nav a').forEach(a => a.removeAttribute('aria-current'));
    const top = ['mempool', 'tools', 'world', 'news'].includes(kind) ? kind : '', nav = document.querySelector('.bar nav a[href="#/' + top + '"]');
    if (nav && (!kind || top)) nav.setAttribute('aria-current', 'page');
    try {
      if (!kind) { document.title = 'Krutez Bitcoin explorer'; await overview(token); route.timer = setInterval(() => { if (!document.hidden && token === route.token) overview(token).catch(() => {}); }, 30000); }
      else if (kind === 'block' && id) { document.title = 'Block ' + id + ' · Krutez'; await blockPage(id, extra, token); }
      else if (kind === 'blocks') { document.title = 'Blocks · Krutez'; await blockList(id, token); }
      else if (kind === 'tx' && id) { document.title = 'Transaction ' + short(id) + ' · Krutez'; await txPage(id, token); }
      else if (kind === 'address' && id) { document.title = 'Address ' + short(id) + ' · Krutez'; await addressPage(id, extra, token); }
      else if (kind === 'mempool') { document.title = 'Mempool · Krutez'; await mempoolPage(token); route.timer = setInterval(() => { if (!document.hidden && token === route.token) mempoolPage(token).catch(() => {}); }, 15000); }
      else if (kind === 'world') { document.title = 'Bitcoin around the world · Krutez'; await worldPage(token); }
      else if (kind === 'news') { document.title = 'Bitcoin news · Krutez'; await newsPage(token); }
      else if (kind === 'tools') { document.title = 'Bitcoin tools · Krutez'; await toolsPage(token); }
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
  // Old style links like /explorer?tx=… still work.
  const qp = new URLSearchParams(location.search);
  for (const k of ['tx', 'block', 'address']) if (qp.get(k) && !location.hash) location.hash = '#/' + k + '/' + qp.get(k);
  window.addEventListener('hashchange', go);
  tick(); setInterval(() => { if (!document.hidden) tick(); }, 30000);
  go();
})();
