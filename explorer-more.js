// More free Krutez tools, added to the explorer's tool list: QR check, Lightning address check, price impact,
// time machine, exchange reserve checker, community bot and Bitcoin lessons. Built with DOM nodes, never HTML strings.
// Krutez never asks for keys or seed phrases, and nothing typed here is stored on Krutez.
'use strict';
(() => {
  if (!window.KXT) return;
  const P = window.KXT.pages;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('krutez-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('krutez-' + k, JSON.stringify(v)); } catch {} }
  };
  const load = (src, name) => new Promise((ok, bad) => {
    if (window[name]) return ok(window[name]);
    const s = document.createElement('script'); s.src = src; s.onload = () => window[name] ? ok(window[name]) : bad(new Error('A part of this page did not load. Refresh and try again.'));
    s.onerror = () => bad(new Error('A part of this page could not load. Check your connection.')); document.head.append(s);
  });
  const KT = () => load('/btc-tools.js', 'KT');
  const usd = (v, d) => { const f = d ?? (Math.abs(v) < 100 ? 2 : 0); return '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: f, minimumFractionDigits: f }); };
  const btc = sats => { const v = BigInt(sats), w = v / 100000000n, f = (v % 100000000n).toString().padStart(8, '0').replace(/0+$/, ''); return w.toLocaleString('en-US') + (f ? '.' + f : '') + ' BTC'; };
  const day = t => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const verdict = (h, cls, title, ...kids) => h('section', { class: 'card status ' + cls }, h('h2', null, title), ...kids);
  const examples = (h, list, pick) => h('div', { class: 'chips' }, h('span', { class: 'sub' }, 'Try: '), list.map(([label, v]) => h('button', { type: 'button', class: 'chip', onclick: () => pick(v) }, label)));

  // ---------- bech32, for LNURL codes (BIP-173) ----------
  const CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const polymod = v => { const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]; let c = 1; for (const x of v) { const b = c >> 25; c = (c & 0x1ffffff) << 5 ^ x; for (let i = 0; i < 5; i++) if (b >> i & 1) c ^= G[i]; } return c; };
  const lnurlDecode = s => {
    s = s.toLowerCase(); const p = s.lastIndexOf('1'); if (p < 1 || s.slice(0, p) !== 'lnurl') return null;
    const d = [...s.slice(p + 1)].map(c => CH.indexOf(c)); if (d.some(x => x < 0) || d.length < 7) return null;
    const hrp = s.slice(0, p), ex = [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31)];
    if (polymod([...ex, ...d]) !== 1) return null;
    let acc = 0, bits = 0; const out = [];
    for (const x of d.slice(0, -6)) { acc = acc << 5 | x; bits += 5; while (bits >= 8) { bits -= 8; out.push(acc >> bits & 255); } }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(out)); } catch { return null; }
  };

  // ---------- what a scanned or pasted code is ----------
  const WORDS = /^([a-z]{3,8}\s+){11,23}[a-z]{3,8}$/;
  const classify = raw => {
    const t = String(raw || '').trim().slice(0, 4000), low = t.toLowerCase();
    if (!t) return { kind: 'empty' };
    if (WORDS.test(low)) { const n = low.split(/\s+/).length; if ([12, 15, 18, 21, 24].includes(n)) return { kind: 'seed', words: n }; }
    if (/^[5KLc9][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(t) || /^[xyzt]prv[1-9A-HJ-NP-Za-km-z]{100,112}$/.test(t)) return { kind: 'private' };
    if (/^[xyztuv]pub[1-9A-HJ-NP-Za-km-z]{100,112}$/.test(t)) return { kind: 'xpub' };
    if (/^bitcoin:/i.test(t)) {
      const [a, q = ''] = t.slice(8).split('?'), p = new URLSearchParams(q);
      return { kind: 'uri', address: decodeURIComponent(a || ''), amount: p.get('amount'), label: p.get('label'), message: p.get('message'), lightning: p.get('lightning') };
    }
    if (/^(lightning:)?(lnbc|lntb|lntbs|lnbcrt|lnsb)[0-9a-z]+$/i.test(t)) return { kind: 'invoice', text: t };
    if (/^(lightning:)?lnurl1[0-9a-z]+$/i.test(t)) { const url = lnurlDecode(t.replace(/^lightning:/i, '')); return url ? { kind: 'lnurl', url } : { kind: 'broken', what: 'Lightning link (LNURL)' }; }
    if (/^(lightning:)?[a-z0-9._+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i.test(t)) return { kind: 'lnaddr', address: t.replace(/^lightning:/i, '') };
    if (/^(bc1|tb1|bcrt1)[0-9a-z]{8,90}$/i.test(t) || /^[123mn][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(t)) return { kind: 'address', address: t };
    if (/^https?:\/\//i.test(t)) { let host = ''; try { host = new URL(t).hostname; } catch {} return { kind: 'web', host, https: /^https:/i.test(t) }; }
    return { kind: 'text', text: t };
  };

  // Turns a classification into a clear verdict card. Shared by the QR check and its paste box.
  const explain = async (K, c, out, token) => {
    const { h, kv } = K;
    const price = K.getPrice();
    const addrCard = async (a, amountBtc, extra = []) => {
      const lib = await KT();
      const r = lib.readAddress(a);
      if (!r) return verdict(h, 'bad', '✗ Do not send: this address is broken', h('p', null, 'One character is wrong or missing, so the address fails its built-in check. Ask for the address again, and copy it instead of typing it.'));
      const warn = [];
      if (r.test) warn.push('This is a test-network address, not real Bitcoin. Real bitcoin sent here would be lost.');
      if (r.type === 'future') warn.push('This uses a newer address type that some wallets cannot send to yet.');
      let sats = null;
      if (amountBtc !== null && amountBtc !== undefined) { if (/^\d{1,8}(\.\d{1,8})?$/.test(amountBtc)) { const [w, f = ''] = amountBtc.split('.'); sats = BigInt(w) * 100000000n + BigInt(f.padEnd(8, '0')); } else warn.push('The amount in this code could not be read, so ignore it and check the amount with the person you are paying.'); }
      return verdict(h, warn.length ? 'wait' : 'ok', warn.length ? '⚠ Check before you send' : '✓ A valid Bitcoin address',
        warn.length ? h('ul', { class: 'blist warnlist' }, warn.map(w => h('li', null, w))) : h('p', null, 'The address passes its built-in check. Still compare the first and last characters with what the person you are paying sees.'),
        kv([['Address', h('span', null, h('span', { class: 'mono' }, r.address), K.copy(r.address))], ['Type', { p2pkh: 'Legacy (1…)', p2sh: 'Script (3…)', p2wpkh: 'SegWit (bc1q…)', p2wsh: 'SegWit script or multisig', p2tr: 'Taproot (bc1p…)', future: 'Newer type' }[r.type]],
          sats !== null && ['Amount asked', h('span', null, btc(sats), price ? ' (about ' + usd(Number(sats) / 1e8 * price) + ')' : '')], ...extra]),
        r.test ? null : h('p', null, h('a', { class: 'btn alt', href: '#/address/' + r.address }, 'See this address on the explorer')));
    };
    const invoiceCard = async text => {
      const lib = await KT();
      let d; try { d = lib.decodeInvoice(text); } catch (e) { return verdict(h, 'bad', '✗ Do not pay this invoice', h('p', null, e.message, ' A single changed character breaks an invoice, so this one may have been altered or cut short.')); }
      const left = d.expiresAt - Date.now() / 1000, warn = [];
      if (!d.mainnet) warn.push('It is for ' + d.network + ', not real Bitcoin.');
      if (left <= 0) warn.push('It has expired. Ask for a new invoice.');
      if (d.amountMsat === null) warn.push('It has no amount, so you choose how much to send. Agree the amount first.');
      const sats = d.amountMsat === null ? null : BigInt(d.amountMsat) / 1000n;
      return verdict(h, left <= 0 || !d.mainnet ? 'bad' : warn.length ? 'wait' : 'ok', left <= 0 ? '✗ Expired Lightning invoice' : !d.mainnet ? '✗ Test-network invoice' : '✓ A valid Lightning invoice',
        warn.length ? h('ul', { class: 'blist warnlist' }, warn.map(w => h('li', null, w))) : h('p', null, 'Signed, not expired, and for real Bitcoin.'),
        kv([['Amount', sats === null ? 'Any amount' : h('span', null, btc(sats), price ? ' (about ' + usd(Number(sats) / 1e8 * price) + ')' : '')], ['For', d.description !== undefined ? '“' + d.description + '”' : 'No description text'], ['Expires', K.when(d.expiresAt)]]),
        h('p', null, h('a', { class: 'btn alt', href: '#/tools/lightning' }, 'See every detail')));
    };
    let card;
    switch (c.kind) {
      case 'seed': card = verdict(h, 'bad', '⛔ This is a seed phrase. Stop.', h('p', null, 'These ' + c.words + ' words are the master key to a wallet. Anyone who sees them can take every coin in it, from anywhere, and it cannot be undone.'), h('ul', { class: 'blist' }, h('li', null, 'Never scan, type, photograph or send it to anyone, including support staff. Real companies never ask for it.'), h('li', null, 'If someone asked you to scan it, it is a scam.'), h('li', null, 'If it was exposed, move your coins to a new wallet with a new seed phrase now.')), h('p', { class: 'sub' }, 'Krutez did not keep or send these words, and does not show them back.')); break;
      case 'private': card = verdict(h, 'bad', '⛔ This is a private key. Stop.', h('p', null, 'A private key can spend the coins it controls. Anyone who has it can take them. Never share it or paste it into a website. If it was exposed, move the coins to a new wallet now.'), h('p', { class: 'sub' }, 'Krutez did not keep or send it.')); break;
      case 'xpub': card = verdict(h, 'wait', '⚠ This is a wallet’s public key (xpub)', h('p', null, 'It cannot spend coins, but it reveals every address and the full balance of a wallet. Share it only with software you trust, never with strangers.')); break;
      case 'uri': card = await addrCard(c.address, c.amount, [c.label && ['Label', c.label], c.message && ['Message', c.message]]); if (c.lightning) card = h('div', null, card, await invoiceCard(c.lightning)); break;
      case 'address': card = await addrCard(c.address, null); break;
      case 'invoice': card = await invoiceCard(c.text); break;
      case 'lnaddr': case 'lnurl': {
        const what = c.kind === 'lnaddr' ? 'Lightning address' : 'Lightning link (LNURL)';
        const go = h('button', { type: 'button', onclick: () => { location.hash = '#/tools/lnaddr/' + encodeURIComponent(c.kind === 'lnaddr' ? c.address : c.url); } }, 'Check this ' + (c.kind === 'lnaddr' ? 'Lightning address' : 'Lightning server'));
        let host = ''; try { host = c.kind === 'lnaddr' ? c.address.split('@')[1] : new URL(c.url).hostname; } catch {}
        card = verdict(h, 'wait', 'A ' + what, h('p', null, 'It points to ', h('b', null, host || 'an unknown server'), '. That server will create the invoice when you pay.'), c.kind === 'lnurl' && !/^https:/i.test(c.url) ? h('p', { class: 'err' }, 'Warning: it does not use a secure https link.') : null, h('p', null, go)); break;
      }
      case 'web': card = verdict(h, 'wait', '⚠ This code opens a website', h('p', null, 'It goes to ', h('b', null, c.host || 'an unknown site'), c.https ? '.' : ', without a secure connection.'), h('p', null, 'Krutez cannot tell whether a website is real. Fake payment and “support” pages are common: type the address of a site you know instead of following a code.')); break;
      case 'broken': card = verdict(h, 'bad', '✗ A broken ' + c.what, h('p', null, 'Its built-in check fails, so it was cut short or changed. Do not use it.')); break;
      default: card = verdict(h, 'wait', 'Not a Bitcoin payment code', h('p', null, 'It says:'), h('p', { class: 'mono field' }, c.text.slice(0, 300)), h('p', { class: 'sub' }, 'It is not an address, an invoice or a Lightning address.'));
    }
    if (token === K.route.token) out.replaceChildren(card);
  };

  // ---------- 1. QR check ----------
  P.qr = async (K, args, token) => {
    const { h, show } = K;
    const out = h('div', { 'aria-live': 'polite' });
    const video = h('video', { class: 'qrcam', playsinline: '', muted: '', hidden: true });
    const status = h('p', { class: 'sub' });
    let stream = null, timer = null;
    const stop = () => { clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; camBtn.textContent = 'Scan with camera'; };
    const done = text => { stop(); status.textContent = ''; box.value = text; explain(K, classify(text), out, token).catch(e => out.replaceChildren(K.fail(e))); };
    const detectFrom = async src => {
      if ('BarcodeDetector' in window) { try { const d = new window.BarcodeDetector({ formats: ['qr_code'] }); const r = await d.detect(src); if (r[0] && r[0].rawValue) return r[0].rawValue; } catch {} }
      const jsQR = await load('/jsqr.js', 'jsQR');
      const w = src.videoWidth || src.naturalWidth || src.width, hgt = src.videoHeight || src.naturalHeight || src.height; if (!w || !hgt) return null;
      const s = Math.min(1, 800 / Math.max(w, hgt)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(hgt * s);
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, c.width, c.height);
      const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      return r && r.data ? r.data : null;
    };
    const camBtn = h('button', { type: 'button', onclick: async () => {
      if (stream) return stop();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status.textContent = 'This browser cannot use the camera. Choose a photo instead.'; return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch { status.textContent = 'Camera access was not allowed. You can choose a photo of the code instead.'; return; }
      video.srcObject = stream; video.hidden = false; await video.play().catch(() => {}); camBtn.textContent = 'Stop camera'; status.textContent = 'Point the camera at the QR code.';
      const tick = async () => { if (!stream || token !== K.route.token) return stop(); try { const v = await detectFrom(video); if (v) return done(v); } catch (e) { status.textContent = e.message; } timer = setTimeout(tick, 250); };
      tick();
    } }, 'Scan with camera');
    const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'vh', 'aria-label': 'Choose a photo of a QR code' });
    file.addEventListener('change', () => {
      const f = file.files && file.files[0]; if (!f) return;
      // A data: URL, because the site's security policy allows data: images but not blob: ones.
      const img = new Image(), fr = new FileReader();
      img.onload = async () => { try { const v = await detectFrom(img); v ? done(v) : (status.textContent = 'No QR code found in that photo. Try a sharper, closer picture.'); } catch (e) { status.textContent = e.message; } };
      img.onerror = () => { status.textContent = 'That file is not a picture Krutez can read.'; };
      fr.onload = () => { img.src = fr.result; }; fr.onerror = () => { status.textContent = 'That file could not be read.'; };
      if (f.size > 20 * 1048576) status.textContent = 'That picture is too large.'; else fr.readAsDataURL(f);
      file.value = '';
    });
    const box = h('textarea', { rows: 3, class: 'mono field', placeholder: 'Or paste what the code says (an address, invoice or link)', spellcheck: 'false', 'aria-label': 'Text from a QR code' });
    box.addEventListener('input', () => { clearTimeout(box.t); box.t = setTimeout(() => { const v = box.value.trim(); v ? explain(K, classify(v), out, token).catch(e => out.replaceChildren(K.fail(e))) : out.replaceChildren(); }, 300); });
    window.addEventListener('hashchange', stop, { once: true });
    show(K.back(), h('h1', null, 'Check a QR code before you pay'), h('p', { class: 'sub' }, 'Scan a payment code and see what it really is: an address, a Lightning invoice, a test-network code, an expired invoice, or something you should never scan. Everything is read on this device.'),
      h('section', { class: 'card' }, h('div', { class: 'row2' }, camBtn, h('label', { class: 'btn alt' }, 'Choose a photo', file)), video, status, box),
      out,
      h('section', { class: 'card' }, h('h2', null, 'What Krutez checks'), h('ul', { class: 'blist' }, h('li', null, 'Bitcoin addresses: broken, test-network or valid'), h('li', null, 'Lightning invoices: amount, expiry and network'), h('li', null, 'Lightning addresses and LNURL links: which server they use'), h('li', null, 'Danger: seed phrases and private keys, which must never be scanned'), h('li', null, 'Codes that only open a website'))));
    if (args[0]) { box.value = decodeURIComponent(args[0]); box.dispatchEvent(new Event('input')); }
  };

  // ---------- 2. Lightning address check ----------
  P.lnaddr = async (K, [arg], token) => {
    const { h, show, api, kv } = K;
    const q = h('input', { value: arg ? decodeURIComponent(arg) : '', placeholder: 'name@wallet.com or an LNURL code', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Lightning address' });
    const out = h('div', { 'aria-live': 'polite' });
    show(K.back(), h('h1', null, 'Check a Lightning address'), h('p', { class: 'sub' }, 'Before you send to name@domain, see whether it works, how much it can receive and which server handles the payment. Krutez only asks the server for its public details. No payment is made.'),
      h('section', { class: 'card' }, h('form', { class: 'row2', onsubmit: e => { e.preventDefault(); const v = q.value.trim(); if (v) location.hash = '#/tools/lnaddr/' + encodeURIComponent(v); } }, q, h('button', null, 'Check'))), out);
    if (!arg) return;
    let v = decodeURIComponent(arg).trim().replace(/^lightning:/i, ''), params;
    if (/^lnurl1/i.test(v)) { const u = lnurlDecode(v); if (!u) return out.replaceChildren(verdict(h, 'bad', '✗ This LNURL code is broken', h('p', null, 'Its built-in check fails. Ask for the code again.'))); params = { url: u }; }
    else if (/^https:\/\//i.test(v)) params = { url: v };
    else params = { address: v };
    out.replaceChildren(h('p', { class: 'loading' }, 'Asking the Lightning server…'));
    let r; try { r = await api('lnurlp', params, 60000); } catch (e) { if (token === K.route.token) out.replaceChildren(verdict(h, 'bad', '✗ This Lightning address does not work right now', h('p', null, e.message), h('p', { class: 'sub' }, 'Do not send until the person confirms their address. A typo in the name or domain is the most common cause.'))); return; }
    if (token !== K.route.token) return;
    const d = r.data, price = K.getPrice(), warn = [];
    if (!d.callbackSameSite && d.callbackHost) warn.push('Payments are handled by ' + d.callbackHost + ', not ' + d.host + '. Some wallets work this way, but make sure you expected it.');
    if (d.minSats && d.maxSats && d.minSats > d.maxSats) warn.push('Its limits make no sense (the minimum is above the maximum), so payments will fail.');
    const sat = s => s === null ? '—' : Number(s).toLocaleString('en-US') + ' sats' + (price ? ' (' + usd(s / 1e8 * price) + ')' : '');
    out.replaceChildren(verdict(h, warn.length ? 'wait' : 'ok', warn.length ? '⚠ It works, with something to check' : '✓ This Lightning address works',
      warn.length ? h('ul', { class: 'blist warnlist' }, warn.map(w => h('li', null, w))) : h('p', null, 'Its server answered with a valid payment request.'),
      kv([['Website', d.host], ['Payments handled by', d.callbackHost || '—'], ['Can receive', sat(d.minSats) + ' to ' + sat(d.maxSats)], d.description && ['Says', '“' + d.description + '”'], d.identifier && ['Name on the server', d.identifier], ['Message with payment', d.commentChars ? 'Up to ' + d.commentChars + ' characters' : 'Not allowed'], ['Checked', K.when(Date.parse(d.checkedAt) / 1000)]])),
      h('p', { class: 'sub' }, 'A working address proves the server is online, not who runs it. If a stranger sends you an address, confirm it another way first.'));
  };

  // ---------- 3. Price impact calculator ----------
  const pc = v => v < 0.01 ? 'under 0.01%' : 'about ' + v.toFixed(2) + '%';
  P.impact = async (K, args, token) => {
    const { h, show, api } = K;
    const amt = h('input', { type: 'text', inputmode: 'decimal', value: String(store.get('impact-amt', 50000)), 'aria-label': 'Amount in US dollars' });
    let side = store.get('impact-side', 'buy');
    const sideBtns = h('div', { class: 'seg', role: 'group', 'aria-label': 'Buy or sell' });
    const out = h('div', { 'aria-live': 'polite' }), foot = h('p', { class: 'sub' });
    show(K.back(), h('h1', null, 'Price impact calculator'), h('p', { class: 'sub' }, 'How far would the price move if you bought or sold this much at once on each exchange? Worked out from the real orders waiting near the price.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Amount (US$)', amt), h('label', null, 'Action', sideBtns))), out, foot);
    out.replaceChildren(h('p', { class: 'loading' }, 'Reading order books…'));
    let rows; try { const r = await api('exchanges', {}, 120000); rows = r.data.items; foot.textContent = 'Estimate: assumes the orders within 2% of the price are spread evenly. Real books are uneven, fees are extra, and big orders are usually split up. ' + r.meta.source + '.'; } catch (e) { if (token === K.route.token) out.replaceChildren(K.fail(e)); return; }
    const draw = () => {
      const v = Number(String(amt.value).replace(/[,\s$]/g, ''));
      if (!(v > 0) || v > 1e10) return out.replaceChildren(h('p', { class: 'err' }, 'Type an amount in dollars, like 50000.'));
      store.set('impact-amt', v); store.set('impact-side', side);
      const list = rows.filter(t => !t.unusual).map(t => {
        const depth = side === 'buy' ? t.depthUp2Usd : t.depthDown2Usd; if (!depth) return null;
        const move = v / depth * 2; // % the price moves, if the 2% band were evenly filled
        return { t, depth, move, avg: move / 2 };
      }).filter(Boolean).sort((a, b) => a.move - b.move).slice(0, 15);
      if (!list.length) return out.replaceChildren(h('p', { class: 'err' }, 'No order-book depth is available right now.'));
      const best = list[0];
      out.replaceChildren(
        verdict(h, best.move <= 0.5 ? 'ok' : best.move <= 2 ? 'wait' : 'bad', best.move > 2 ? 'Too big for any single order book' : 'Best: ' + best.t.exchange + ', ' + pc(best.move) + ' move',
          h('p', null, best.move > 2 ? 'Even the deepest book has less than ' + usd(best.depth) + ' within 2% of the price. An order this size would push through all of it. Large traders split orders over time or use an OTC desk.' : 'You would pay on average ' + pc(best.avg) + ' ' + (side === 'buy' ? 'more' : 'less') + ' than the current price, roughly ' + usd(v * best.avg / 100) + ' on ' + usd(v) + '.')),
        h('section', { class: 'card' }, h('div', { class: 'tw' }, h('table', { class: 'fees' },
          h('thead', null, h('tr', null, h('th', null, 'Exchange'), h('th', null, 'Market'), h('th', null, (side === 'buy' ? 'Sell orders' : 'Buy orders') + ' within 2%'), h('th', null, 'Price move'), h('th', null, 'Extra cost'))),
          h('tbody', null, list.map(x => h('tr', null, h('td', null, x.t.exchange), h('td', null, x.t.pair), h('td', null, usd(x.depth)), h('td', { class: x.move > 2 ? 'neg' : '' }, x.move > 2 ? 'more than 2%' : pc(x.move)), h('td', null, x.move > 2 ? '—' : usd(v * x.avg / 100)))))))));
    };
    const setSide = s => { side = s; sideBtns.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === s))); draw(); };
    sideBtns.append(h('button', { type: 'button', 'data-s': 'buy', onclick: () => setSide('buy') }, 'Buy'), h('button', { type: 'button', 'data-s': 'sell', onclick: () => setSide('sell') }, 'Sell'));
    amt.addEventListener('input', () => { clearTimeout(amt.t); amt.t = setTimeout(draw, 250); });
    setSide(side);
  };

  // ---------- 4. Bitcoin time machine ----------
  const MOMENTS = [['Bitcoin begins', '2009-01-03'], ['Pizza day', '2010-05-22'], ['First halving', '2012-11-28'], ['First $1,000', '2013-11-27'], ['2017 peak', '2017-12-17'], ['2021 peak', '2021-11-10'], ['All-time high', '2025-10-06']];
  P.time = async (K, [arg], token) => {
    const { h, show, api, kv, n } = K;
    const today = new Date().toISOString().slice(0, 10);
    const d = h('input', { type: 'date', min: '2009-01-03', max: today, value: arg || '2017-12-17', 'aria-label': 'Day' });
    const out = h('div', { 'aria-live': 'polite' });
    const go = v => { if (v) location.hash = '#/tools/time/' + v; };
    show(K.back(), h('h1', null, 'Bitcoin time machine'), h('p', { class: 'sub' }, 'Pick any day since Bitcoin began. See the price, the last block of that day and what the network looked like then.'),
      h('section', { class: 'card' }, h('form', { class: 'row2', onsubmit: e => { e.preventDefault(); go(d.value); } }, d, h('button', null, 'Go')), examples(h, MOMENTS, go)), out);
    if (!arg) return;
    out.replaceChildren(h('p', { class: 'loading' }, 'Travelling back…'));
    let r; try { r = await api('timemachine', { date: arg }, 3600000); } catch (e) { if (token === K.route.token) out.replaceChildren(K.fail(e)); return; }
    if (token !== K.route.token) return;
    const x = r.data, b = x.block, e = x.era, nice = new Date(arg + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const kids = [h('h2', { class: 'grp' }, nice)];
    if (x.price) {
      const mult = x.priceNow ? x.priceNow / x.price : null;
      kids.push(h('section', { class: 'card' }, h('div', { class: 'grid' }, K.stat('Price that day', usd(x.price, x.price < 10 ? 2 : 0), x.priceWeekly ? 'Nearest weekly price, ' + day(x.priceDay) : null), x.priceNow ? K.stat('Price now', usd(x.priceNow)) : null,
        mult ? K.stat('Since then', mult >= 1 ? '×' + (mult >= 100 ? Math.round(mult).toLocaleString('en-US') : mult.toFixed(1)) : '−' + ((1 - mult) * 100).toFixed(0) + '%', mult >= 1 ? '$100 then is ' + usd(100 * mult) + ' now' : '$100 then is ' + usd(100 * mult) + ' now') : null),
        h('p', { class: 'sub' }, 'Past prices do not predict future ones.')));
    } else kids.push(h('section', { class: 'card' }, h('p', null, 'Bitcoin had no market price yet on this day. The first prices appeared in July 2010.')));
    if (b) kids.push(h('section', { class: 'card' }, h('h2', null, 'Last block of the day'), kv([['Block', h('a', { href: '#/block/' + b.height }, n(b.height))], b.time && ['Found', K.when(b.time)], b.txCount !== null && ['Transactions in it', n(b.txCount)], b.sizeBytes && ['Size', (b.sizeBytes / 1e6).toFixed(2) + ' MB'], b.miner && ['Found by', b.miner], b.medianFeeRate !== null && b.medianFeeRate !== undefined && ['Typical fee', K.rate(b.medianFeeRate)]])));
    if (e) kids.push(h('section', { class: 'card' }, h('h2', null, 'The network then'), kv([['New bitcoin per block', btc(e.rewardSats)], ['Halvings so far', String(e.halvings)], ['Bitcoin in existence', btc(e.supplySats) + ' (' + e.minedPercent + '% of 21 million)']])));
    out.replaceChildren(...kids);
  };

  // ---------- 5. Exchange reserve checker ----------
  P.reserves = async (K, args, token) => {
    const { h, show, api, n } = K;
    const box = h('textarea', { rows: 5, class: 'mono field', placeholder: 'Paste up to 20 Bitcoin addresses, one per line', spellcheck: 'false', 'aria-label': 'Addresses' });
    box.value = store.get('reserve-list', '');
    const out = h('div', { 'aria-live': 'polite' });
    const run = async () => {
      const v = box.value.trim(); if (!v) return out.replaceChildren(h('p', { class: 'err' }, 'Paste at least one address.'));
      store.set('reserve-list', v); out.replaceChildren(h('p', { class: 'loading' }, 'Adding up the coins…'));
      let r; try { r = await api('reserves', { list: v }); } catch (e) { if (token === K.route.token) out.replaceChildren(K.fail(e)); return; }
      if (token !== K.route.token) return;
      const d = r.data, price = K.getPrice(), items = d.items.slice().sort((a, b) => (b.ok ? Number(BigInt(b.balanceSats)) : -1) - (a.ok ? Number(BigInt(a.balanceSats)) : -1));
      const total = BigInt(d.totalSats), empty = items.filter(x => x.ok && x.balanceSats === '0').length;
      const csv = () => { const rows = [['address', 'balance_btc', 'transactions', 'last_active_utc'], ...items.filter(x => x.ok).map(x => [x.address, (Number(BigInt(x.balanceSats)) / 1e8).toFixed(8), x.txCount, x.lastActive ? new Date(x.lastActive * 1000).toISOString() : ''])]; const a = h('a', { href: URL.createObjectURL(new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' })), download: 'krutez-reserves.csv' }); a.click(); };
      out.replaceChildren(
        h('section', { class: 'card' }, h('div', { class: 'grid' }, K.stat('Total held now', btc(total), price ? 'about ' + usd(Number(total) / 1e8 * price) : null), K.stat('Addresses checked', n(d.checked) + (d.failed ? ' · ' + d.failed + ' failed' : '')), K.stat('Empty addresses', n(empty)))),
        h('section', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Each address'), h('button', { type: 'button', class: 'alt', onclick: csv }, 'Download CSV')),
          h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, 'Address'), h('th', null, 'Holds'), h('th', null, 'Transactions'), h('th', null, 'Last active'))),
            h('tbody', null, items.map(x => x.ok ? h('tr', null, h('td', { class: 'mono' }, h('a', { href: '#/address/' + x.address }, x.address.slice(0, 10) + '…' + x.address.slice(-6))), h('td', null, btc(x.balanceSats)), h('td', null, n(x.txCount)), h('td', null, x.lastActive ? day(x.lastActive) : '—')) : h('tr', null, h('td', { class: 'mono' }, x.address.slice(0, 16) + '…'), h('td', { colspan: 3, class: 'neg' }, x.error))))))),
        h('p', { class: 'sub' }, 'This shows what these addresses hold right now. It cannot show what an exchange owes its customers, so on its own it is not a full proof of reserves. Krutez does not say who owns these addresses.'));
    };
    show(K.back(), h('h1', null, 'Exchange reserve checker'), h('p', { class: 'sub' }, 'Exchanges sometimes publish the addresses that hold customers’ coins. Paste them here to add up what is really there, and see when each was last active.'),
      h('section', { class: 'card' }, box, h('p', null, h('button', { type: 'button', onclick: run }, 'Add them up'))), out);
  };

  // ---------- 6. Community bot ----------
  // Posts whale transfers and big price moves to a Discord or Telegram group, from this browser, while the page is open.
  P.bot = async (K, args, token) => {
    const { h, show, api } = K;
    const cfg = store.get('bot', { discord: '', tg: '', chat: '', minBtc: 1000, move: 5 });
    const f = (k, label, ph, type = 'text') => { const i = h('input', { type, value: cfg[k] ?? '', placeholder: ph, autocomplete: 'off', spellcheck: 'false', 'aria-label': label }); i.addEventListener('change', () => { cfg[k] = type === 'number' ? Number(i.value) : i.value.trim(); store.set('bot', cfg); }); return h('label', null, label, i); };
    const log = h('ol', { class: 'blist botlog' }), state = h('p', { class: 'sub' });
    const say = t => { log.prepend(h('li', null, new Date().toLocaleTimeString() + ' · ' + t)); while (log.children.length > 30) log.lastChild.remove(); };
    const post = async text => {
      const sent = [];
      if (/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(cfg.discord)) { try { const r = await fetch(cfg.discord, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, username: 'Krutez' }) }); sent.push(r.ok ? 'Discord ✓' : 'Discord ✗ (' + r.status + ')'); } catch { sent.push('Discord ✗'); } }
      if (/^\d{5,12}:[\w-]{30,50}$/.test(cfg.tg) && /^(-?\d{3,20}|@[\w]{4,40})$/.test(cfg.chat)) { try { const r = await fetch('https://api.telegram.org/bot' + cfg.tg + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: cfg.chat, text, disable_web_page_preview: true }) }); sent.push(r.ok ? 'Telegram ✓' : 'Telegram ✗ (' + r.status + ')'); } catch { sent.push('Telegram ✗'); } }
      return sent.length ? sent.join(' · ') : 'Nowhere to post yet: add a Discord webhook or a Telegram bot.';
    };
    let timer = null, seen = new Set(), lastMove = 0, first = true;
    const loop = async () => {
      if (token !== K.route.token) return stopBot();
      try {
        const r = await api('whales', { minBtc: String(Math.max(1, Math.min(100000, Number(cfg.minBtc) || 1000))), blocks: '1', limit: '20' });
        for (const w of r.data.items) {
          if (seen.has(w.txid)) continue; seen.add(w.txid);
          if (first) continue; // don't post what happened before the bot started
          const amt = w.sentToOthersSats || w.totalOutSats, p = K.getPrice();
          const msg = '🐋 ' + btc(amt) + (p ? ' (' + usd(Number(BigInt(amt)) / 1e8 * p) + ')' : '') + ' moved in block ' + Number(w.blockHeight).toLocaleString('en-US') + '\nhttps://krutez.com/explorer#/tx/' + w.txid;
          say('Whale: ' + btc(amt) + ' · ' + await post(msg));
        }
        first = false;
        const m = await api('market', {}, 60000), ch = m.data.change && m.data.change.h24;
        if (Number.isFinite(ch) && Math.abs(ch) >= (Number(cfg.move) || 5) && Date.now() - lastMove > 6 * 3600e3) {
          lastMove = Date.now();
          const msg = (ch > 0 ? '📈' : '📉') + ' Bitcoin is ' + (ch > 0 ? 'up ' : 'down ') + Math.abs(ch).toFixed(2) + '% in 24 hours, at ' + usd(m.data.priceUsd) + '\nhttps://krutez.com/markets';
          say('Price move: ' + ch.toFixed(2) + '% · ' + await post(msg));
        }
        state.textContent = 'Running. Last check ' + new Date().toLocaleTimeString() + '. Keep this page open.';
      } catch (e) { state.textContent = 'Last check failed: ' + e.message + ' Trying again in a minute.'; }
      timer = setTimeout(loop, 60000);
    };
    const startBot = () => { if (timer) return; first = true; seen = new Set(); say('Bot started. It posts new events from now on.'); startBtn.textContent = 'Stop bot'; loop(); };
    const stopBot = () => { clearTimeout(timer); timer = null; startBtn.textContent = 'Start bot'; state.textContent = 'Stopped.'; };
    const startBtn = h('button', { type: 'button', onclick: () => timer ? stopBot() : startBot() }, 'Start bot');
    window.addEventListener('hashchange', stopBot, { once: true });
    show(K.back(), h('h1', null, 'Whale bot for your community'), h('p', { class: 'sub' }, 'Post Krutez whale alerts and big price moves into your Discord server or Telegram group. Free, no account. The bot runs in this browser tab, so keep the page open (a spare phone or computer works well).'),
      h('section', { class: 'card' }, h('h2', null, '1. Where to post'),
        h('div', { class: 'calc one' }, f('discord', 'Discord webhook', 'https://discord.com/api/webhooks/…')), h('p', { class: 'sub' }, 'In Discord: Server settings → Integrations → Webhooks → New webhook → Copy URL.'),
        h('div', { class: 'calc' }, f('tg', 'Telegram bot token', '123456789:AA…'), f('chat', 'Telegram chat ID', '-1001234567890 or @yourchannel')),
        h('p', { class: 'sub' }, 'In Telegram: create a bot with @BotFather, add it to your group as an admin, then paste its token and the group’s chat ID. These stay on this device and go only to Discord or Telegram, never to Krutez.')),
      h('section', { class: 'card' }, h('h2', null, '2. What to post'), h('div', { class: 'calc' }, f('minBtc', 'Whale size (BTC)', '1000', 'number'), f('move', 'Price move in 24 h (%)', '5', 'number'))),
      h('section', { class: 'card' }, h('h2', null, '3. Run it'), h('div', { class: 'row2' }, h('button', { type: 'button', class: 'alt', onclick: async () => say('Test · ' + await post('✅ Krutez bot connected. Whale alerts and big price moves will appear here.\nhttps://krutez.com')) }, 'Send a test message'), startBtn), state, log),
      h('p', { class: 'sub' }, 'Always-on bots that run without an open page need a server and are planned with the paid plans. The bot only reads public data and posts messages; it never trades.'));
  };

  // ---------- 7. Bitcoin lessons ----------
  const LESSONS = [
    { id: 'block', t: 'What is a block?', body: ['Bitcoin payments are collected into blocks. About every 10 minutes, a miner adds a new block to the chain, and every payment inside it gets its first confirmation.', 'Each block points to the one before it, so changing an old payment would mean redoing every block after it. That is why more confirmations make a payment safer.'],
      live: async K => { const r = await K.api('blocks', {}, 30000); const b = r.data.items ? r.data.items[0] : r.data[0]; return b ? 'Right now: block ' + b.height.toLocaleString('en-US') + ' was found ' + K.ago(b.time) + ' with ' + (b.txCount || 0).toLocaleString('en-US') + ' payments in it.' : null; },
      quiz: [['About how often is a new block found?', ['Every second', 'About every 10 minutes', 'Once a day'], 1], ['Why do more confirmations make a payment safer?', ['Changing it would mean redoing every later block', 'The fee goes up', 'The bank checks it'], 0]] },
    { id: 'fees', t: 'Why do fees go up and down?', body: ['Each block has limited space. When many people want to send at once, they compete by offering higher fees, and miners pick the best-paying payments first.', 'The fee depends on how much space your payment takes (in vB), not on how much bitcoin it moves. Sending 0.01 BTC can cost the same as sending 100 BTC.'],
      live: async K => { const r = await K.api('mempool', {}, 30000); const f = r.data.fees; return f ? 'Right now: ' + (r.data.count || 0).toLocaleString('en-US') + ' payments are waiting. The next block needs about ' + f.fastest + ' sat/vB; within an hour, about ' + f.hour + ' sat/vB.' : null; },
      quiz: [['What does the fee depend on?', ['How much bitcoin you send', 'How much block space the payment uses', 'The time of day only'], 1], ['When are fees usually higher?', ['When many people send at once', 'When the price is low', 'On Sundays always'], 0]] },
    { id: 'change', t: 'What is “change”?', body: ['Bitcoin works like banknotes. If you have a 1 BTC coin and pay 0.2 BTC, your wallet spends the whole coin and sends 0.8 BTC back to you as change.', 'So the blockchain may show “1 BTC moved” when only 0.2 BTC really changed hands. Krutez removes change that returns to the sender, so whale alerts are not inflated.'],
      live: async K => { const r = await K.api('whales', { minBtc: '100', blocks: '1', limit: '5' }, 60000); const w = r.data.items.find(x => x.detailed && x.returnedToSenderSats && x.returnedToSenderSats !== '0'); return w ? 'Right now: a transfer of ' + btc(w.totalOutSats) + ' sent ' + btc(w.returnedToSenderSats) + ' back to the sender as change.' : null; },
      quiz: [['You pay 0.2 BTC from a 1 BTC coin. What happens to the rest?', ['It is lost', 'It comes back to you as change', 'The miner keeps it'], 1], ['Why can a whale alert look bigger than it is?', ['Change returning to the sender is counted', 'Prices are in cents', 'Blocks are counted twice'], 0]] },
    { id: 'supply', t: 'Why only 21 million?', body: ['New bitcoin is created only as a reward for finding blocks. Every 210,000 blocks, about every four years, that reward halves. This is called the halving.', 'Because the reward keeps halving, the total can never pass 21 million. The last fraction will be mined around the year 2140.'],
      live: async K => { const r = await K.api('market', {}, 60000); return r.data.minedPercent ? 'Right now: ' + r.data.minedPercent + '% of all bitcoin that will ever exist has been mined.' : null; },
      quiz: [['What happens at a halving?', ['The price halves', 'The reward for a new block halves', 'Fees halve'], 1], ['What is the most bitcoin that can ever exist?', ['21 million', '100 million', 'There is no limit'], 0]] },
    { id: 'safe', t: 'Keeping your bitcoin safe', body: ['Your seed phrase (12 or 24 words) is the master key to your wallet. Anyone who sees it can take everything. Write it on paper, keep it private, and never type it into a website.', 'Real support staff, exchanges and apps never ask for it. Before paying, check the address and, for Lightning, the invoice. Krutez Defence can check both.'],
      live: null,
      quiz: [['Someone from “support” asks for your seed phrase. What do you do?', ['Send it so they can help', 'Refuse: it is a scam', 'Send half of it'], 1], ['Where should a seed phrase be kept?', ['In a photo on your phone', 'Written down, kept private and offline', 'In a chat with a friend'], 1]] },
  ];
  P.learn = async (K, [open], token) => {
    const { h, show } = K;
    const done = store.get('lessons', {});
    const items = LESSONS.map(L => {
      const liveP = h('p', { class: 'livefact' }), res = h('p', { 'aria-live': 'polite' });
      const quiz = L.quiz.map(([q, opts, right], qi) => h('fieldset', { class: 'quiz' }, h('legend', null, q), opts.map((o, oi) => h('button', { type: 'button', class: 'alt', onclick: e => {
        const fs = e.target.closest('fieldset'); fs.querySelectorAll('button').forEach((b, i) => { b.disabled = true; b.classList.toggle('right', i === right); b.classList.toggle('wrong', i === oi && oi !== right); });
        fs.dataset.ok = String(oi === right);
        const all = [...e.target.closest('.lesson').querySelectorAll('fieldset')];
        if (all.every(f => f.dataset.ok)) { const score = all.filter(f => f.dataset.ok === 'true').length; res.textContent = score === all.length ? '✓ Lesson complete. Well done.' : score + ' of ' + all.length + ' right. Read it again and retry any time.'; if (score === all.length) { done[L.id] = true; store.set('lessons', done); mark.textContent = '✓'; } }
      } }, o))));
      const mark = h('span', { class: 'done' }, done[L.id] ? '✓' : '');
      const det = h('details', { class: 'card lesson', open: open === L.id }, h('summary', null, h('b', null, L.t), ' ', mark), L.body.map(p => h('p', null, p)), liveP, ...quiz, res);
      const fill = () => { if (L.live && !liveP.textContent) L.live(K).then(t => { if (t) liveP.textContent = t; }).catch(() => {}); };
      det.addEventListener('toggle', () => { if (det.open) fill(); }); if (det.open) fill();
      return det;
    });
    const count = Object.keys(done).filter(k => done[k]).length;
    show(K.back(), h('h1', null, 'Bitcoin lessons'), h('p', { class: 'sub' }, 'Five short lessons that use live Bitcoin data instead of made-up examples. Each ends with two quick questions. ' + count + ' of ' + LESSONS.length + ' complete.'), ...items);
  };

  window.KXT.LIST.push(
    ['qr', 'Check a QR code', 'Scan a payment code before you pay: address, invoice, test network, or a seed phrase you must never scan.'],
    ['lnaddr', 'Check a Lightning address', 'Does name@domain work, how much can it receive, and which server handles it?'],
    ['impact', 'Price impact calculator', 'How far the price would move if you bought or sold this much on each exchange.'],
    ['time', 'Bitcoin time machine', 'Any day since 2009: the price, the last block and the network then.'],
    ['reserves', 'Exchange reserve checker', 'Add up what a list of published exchange addresses really holds.'],
    ['bot', 'Whale bot for your community', 'Post whale alerts and big price moves to Discord or Telegram.'],
    ['learn', 'Bitcoin lessons', 'Five short lessons with live data and quick questions.']
  );
})();
