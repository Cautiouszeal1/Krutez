// Krutez everyday tools: currency converter, QR code generator, password generator, percentage calculator,
// unit converter, file converter, time zone converter, basic calculator and scientific calculator.
// The maths lives in daily-lib.js (window.KDL), which the tests check. Everything runs on the visitor's device,
// except exchange rates, which come from Krutez's server. Nothing typed here is stored on Krutez.
'use strict';
(() => {
  if (!window.KXT || !window.KD || !window.KDL) return;
  const P = window.KXT.pages, L = window.KDL, { store, help } = window.KD;
  const fmtNum = (v, max = 6) => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: max }) : '—';
  const parse = s => { const t = String(s).trim().replace(/,/g, ''); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN; };
  const download = (h, blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };

  // ---------- 14. Currency converter ----------
  const NAMES = { USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', CAD: 'Canadian dollar', AUD: 'Australian dollar', JPY: 'Japanese yen', CHF: 'Swiss franc', CNY: 'Chinese yuan', INR: 'Indian rupee', SGD: 'Singapore dollar', HKD: 'Hong Kong dollar', NZD: 'New Zealand dollar', SEK: 'Swedish krona', NOK: 'Norwegian krone', DKK: 'Danish krone', KRW: 'South Korean won', MXN: 'Mexican peso', BRL: 'Brazilian real', ZAR: 'South African rand', PLN: 'Polish złoty', TRY: 'Turkish lira', AED: 'UAE dirham', BTC: 'Bitcoin' };
  P.currency = async (K, _, token) => {
    const { h, show } = K;
    show(K.back(), h('h1', null, 'Currency converter'), h('p', { class: 'loading' }, 'Loading exchange rates…'));
    const [fx, pr] = await Promise.allSettled([K.api('fx', {}, 3600000), K.api('price', {}, 60000)]);
    if (token !== K.route.token) return;
    if (fx.status !== 'fulfilled') { show(K.back(), h('h1', null, 'Currency converter'), K.fail(fx.reason), h('p', { class: 'sub' }, 'Krutez never shows old or made-up rates as live. Try again in a few minutes.')); return; }
    const rates = { ...fx.value.data.rates }, btcUsd = pr.status === 'fulfilled' && pr.value.data.usd > 0 ? pr.value.data.usd : null;
    if (btcUsd) rates.BTC = 1 / btcUsd;
    const codes = Object.keys(rates);
    const sel = (v, label) => h('select', { 'aria-label': label }, codes.map(c => h('option', { value: c, selected: c === v }, c + ' · ' + NAMES[c])));
    const saved = store.get('fx-pair', ['USD', 'EUR']);
    const amt = h('input', { type: 'text', inputmode: 'decimal', value: '100', autocomplete: 'off', 'aria-label': 'Amount' }), from = sel(codes.includes(saved[0]) ? saved[0] : 'USD', 'From'), to = sel(codes.includes(saved[1]) ? saved[1] : 'EUR', 'To');
    const res = h('div', { 'aria-live': 'polite' }), table = h('div');
    const calc = () => {
      store.set('fx-pair', [from.value, to.value]);
      const v = parse(amt.value);
      if (!Number.isFinite(v) || v < 0 || v > 1e15) { res.replaceChildren(h('p', { class: 'err' }, 'Type an amount, for example 250.')); return; }
      const r = rates[to.value] / rates[from.value], out = v * r, dp = to.value === 'BTC' ? 8 : to.value === 'JPY' || to.value === 'KRW' ? 0 : 2;
      res.replaceChildren(h('p', { class: 'big' }, fmtNum(v, 8) + ' ' + from.value + ' = ', h('b', null, out.toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: dp === 8 ? 0 : dp }) + ' ' + to.value)),
        h('p', { class: 'sub' }, '1 ' + from.value + ' = ' + fmtNum(r, r < 0.01 ? 8 : 6) + ' ' + to.value + ' · 1 ' + to.value + ' = ' + fmtNum(1 / r, 1 / r < 0.01 ? 8 : 6) + ' ' + from.value));
      table.replaceChildren(h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('thead', null, h('tr', null, h('th', null, fmtNum(v, 8) + ' ' + from.value + ' in'), h('th', null, 'Amount'))),
        h('tbody', null, codes.filter(c => c !== from.value).map(c => h('tr', null, h('td', null, c + ' · ' + NAMES[c]), h('td', { class: 'num' }, fmtNum(v * rates[c] / rates[from.value], c === 'BTC' ? 8 : 2))))))));
    };
    [amt, from, to].forEach(e => e.addEventListener('input', calc));
    const swap = h('button', { type: 'button', class: 'alt', 'aria-label': 'Swap currencies', onclick: () => { const a = from.value; from.value = to.value; to.value = a; calc(); } }, '⇄ Swap');
    show(K.back(), h('h1', null, 'Currency converter'), h('p', { class: 'sub' }, 'Convert between major currencies and Bitcoin.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Amount', amt), h('label', null, 'From', from), h('label', null, 'To', to)), h('p', null, swap), res,
        h('p', { class: 'sub' }, 'Currency rates: daily reference rates for ' + new Date(fx.value.data.date + 'T12:00:00Z').toLocaleDateString(undefined, { dateStyle: 'medium' }) + ', published once each working day' + (fx.value.meta.stale ? ' (the newest rates could not be fetched, so these are the last ones Krutez had)' : '') + '. Bitcoin: ' + (btcUsd ? 'live price, checked ' + new Date(pr.value.meta.fetchedAt).toLocaleTimeString() + '.' : 'not available right now.') + ' Banks and exchanges add their own margin, so the rate you get will differ.')),
      h('section', { class: 'card' }, h('h2', null, 'All currencies'), table),
      help(h, 'Type an amount and choose the two currencies. The result updates as you type.', 'Reference rates are mid-market rates for information. They are not the rate a bank or exchange will give you.'));
    calc();
  };

  // ---------- 15. QR code generator ----------
  P.qrmake = async K => {
    const { h, show } = K;
    const kind = h('select', { 'aria-label': 'What to encode' }, [['text', 'Text'], ['url', 'Website link'], ['contact', 'Contact card'], ['wifi', 'Wi-Fi network'], ['email', 'Email']].map(([v, t]) => h('option', { value: v }, t)));
    const f = {
      text: h('textarea', { rows: 3, maxlength: 400, placeholder: 'Any text' }), url: h('input', { type: 'url', placeholder: 'https://example.com' }),
      name: h('input', { type: 'text', maxlength: 60, placeholder: 'Full name' }), phone: h('input', { type: 'tel', maxlength: 30, placeholder: '+1 555 123 4567' }), cemail: h('input', { type: 'email', maxlength: 80, placeholder: 'name@example.com' }), org: h('input', { type: 'text', maxlength: 60, placeholder: 'Company (optional)' }),
      ssid: h('input', { type: 'text', maxlength: 32, placeholder: 'Network name' }), wpass: h('input', { type: 'text', maxlength: 63, placeholder: 'Password' }), wsec: h('select', null, h('option', { value: 'WPA' }, 'WPA/WPA2/WPA3'), h('option', { value: 'nopass' }, 'No password')),
      to: h('input', { type: 'email', maxlength: 80, placeholder: 'name@example.com' }), subj: h('input', { type: 'text', maxlength: 80, placeholder: 'Subject (optional)' })
    };
    const groups = {
      text: h('div', null, h('label', null, 'Text', f.text)), url: h('div', null, h('label', null, 'Link', f.url)),
      contact: h('div', { class: 'calc' }, h('label', null, 'Name', f.name), h('label', null, 'Phone', f.phone), h('label', null, 'Email', f.cemail), h('label', null, 'Company', f.org)),
      wifi: h('div', { class: 'calc' }, h('label', null, 'Network name', f.ssid), h('label', null, 'Security', f.wsec), h('label', null, 'Password', f.wpass)),
      email: h('div', { class: 'calc' }, h('label', null, 'To', f.to), h('label', null, 'Subject', f.subj))
    };
    const color = h('input', { type: 'color', value: '#1d1c1a', 'aria-label': 'Colour' });
    const preview = h('div', { class: 'qrbox', 'aria-live': 'polite' }), msg = h('p', { 'aria-live': 'polite' }), dl = h('div', { class: 'pager' });
    const esc = s => s.replace(/([\\;,:"])/g, '\\$1'), vesc = s => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
    const payload = () => {
      switch (kind.value) {
        case 'text': { const t = f.text.value; if (!t.trim()) throw new Error('Type some text.'); return t; }
        case 'url': { let u = f.url.value.trim(); if (!u) throw new Error('Type a link.'); if (!/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; try { const x = new URL(u); if (!['http:', 'https:'].includes(x.protocol) || !x.hostname.includes('.')) throw 0; } catch { throw new Error('That is not a valid web link.'); } return u; }
        case 'contact': { if (!f.name.value.trim()) throw new Error('Type a name.'); if (f.cemail.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.cemail.value)) throw new Error('That email address is not valid.'); return ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + vesc(f.name.value.trim()), f.org.value.trim() && 'ORG:' + vesc(f.org.value.trim()), f.phone.value.trim() && 'TEL:' + vesc(f.phone.value.trim()), f.cemail.value.trim() && 'EMAIL:' + vesc(f.cemail.value.trim()), 'END:VCARD'].filter(Boolean).join('\n'); }
        case 'wifi': { if (!f.ssid.value) throw new Error('Type the network name.'); if (f.wsec.value !== 'nopass' && f.wpass.value.length < 8) throw new Error('Wi-Fi passwords have at least 8 characters.'); return 'WIFI:T:' + f.wsec.value + ';S:' + esc(f.ssid.value) + ';' + (f.wsec.value === 'nopass' ? '' : 'P:' + esc(f.wpass.value) + ';') + ';'; }
        case 'email': { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.to.value.trim())) throw new Error('Type a valid email address.'); return 'mailto:' + f.to.value.trim() + (f.subj.value.trim() ? '?subject=' + encodeURIComponent(f.subj.value.trim()) : ''); }
      }
    };
    let svgText = '';
    const draw = () => {
      Object.entries(groups).forEach(([k, g]) => { g.hidden = k !== kind.value; });
      preview.replaceChildren(); dl.replaceChildren(); msg.textContent = ''; msg.className = '';
      let data; try { data = payload(); } catch (e) { msg.textContent = e.message; msg.className = 'sub'; return; }
      if (new TextEncoder().encode(data).length > 400) { msg.className = 'err'; msg.textContent = 'That is too long for one QR code (400 bytes at most).'; return; }
      try { svgText = window.KrutezQR.svg(data, { color: color.value }); } catch { msg.className = 'err'; msg.textContent = 'That is too long for one QR code.'; return; }
      const img = h('img', { class: 'qr', alt: 'QR code preview', width: 260, height: 260, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText) });
      preview.append(img);
      dl.append(h('button', { type: 'button', onclick: () => {
        const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), im = new Image();
        im.onload = () => { g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, 1024, 1024); c.toBlob(b => download(h, b, 'krutez-qr.png'), 'image/png'); };
        im.src = img.src;
      } }, 'Download PNG'), h('button', { type: 'button', class: 'alt', onclick: () => download(h, new Blob([svgText], { type: 'image/svg+xml' }), 'krutez-qr.svg') }, 'Download SVG'));
      if (kind.value === 'wifi') msg.replaceChildren(h('span', { class: 'sub' }, 'Anyone who scans this code can join your network.'));
    };
    [kind, color, ...Object.values(f)].forEach(e => e.addEventListener('input', draw));
    show(K.back(), h('h1', null, 'QR code generator'), h('p', { class: 'sub' }, 'Make a QR code for text, a link, a contact card, Wi-Fi or an email. Made on your device; nothing is sent anywhere. For a Bitcoin payment code, use ', h('a', { href: '#/request' }, 'Request a payment'), '.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Type', kind), h('label', null, 'Colour', color)), ...Object.values(groups), msg, preview, dl),
      help(h, 'Choose a type and fill in the boxes. The code updates as you type.', 'Download PNG for documents and printing, or SVG for sharp results at any size.', 'Use a dark colour on the white background so phones can read it.'));
    draw();
  };

  // ---------- 16. Password generator ----------
  P.password = async K => {
    const { h, show } = K;
    const len = h('input', { type: 'range', min: 8, max: 64, value: 20, 'aria-label': 'Length' }), lenOut = h('b', null, '20');
    const box = k => h('input', { type: 'checkbox', checked: k !== 'noAmbiguous' });
    const o = { lower: box('lower'), upper: box('upper'), digits: box('digits'), symbols: box('symbols'), noAmbiguous: box('noAmbiguous') };
    const out = h('output', { class: 'pw mono', 'aria-live': 'polite' }), meter = h('div', { class: 'meter' }, h('i')), label = h('p', { class: 'sub' });
    const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0];
    const gen = () => {
      lenOut.textContent = len.value;
      try {
        const r = L.password({ length: +len.value, lower: o.lower.checked, upper: o.upper.checked, digits: o.digits.checked, symbols: o.symbols.checked, noAmbiguous: o.noAmbiguous.checked }, rnd);
        const [word, cls] = L.strength(r.bits);
        out.textContent = r.value; out.className = 'pw mono'; meter.className = 'meter ' + cls; meter.firstChild.style.width = Math.min(100, r.bits / 128 * 100) + '%';
        label.textContent = word + ' · about ' + r.bits + ' bits of randomness.';
      } catch (e) { out.textContent = e.message; out.className = 'pw err'; label.textContent = ''; }
    };
    [len, ...Object.values(o)].forEach(e => e.addEventListener('input', gen));
    const copy = h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(out.textContent); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; } setTimeout(() => { copy.textContent = 'Copy'; }, 1500); } }, 'Copy');
    show(K.back(), h('h1', null, 'Password generator'), h('p', { class: 'sub' }, 'Strong random passwords, made on your device with your browser\'s secure random generator. Nothing is sent or stored.'),
      h('section', { class: 'card' }, out, meter, label, h('div', { class: 'pager' }, h('button', { type: 'button', class: 'alt', onclick: gen }, 'Generate new'), copy)),
      h('section', { class: 'card' }, h('label', null, 'Length: ', lenOut, len), h('label', { class: 'check' }, o.lower, ' Lowercase (a–z)'), h('label', { class: 'check' }, o.upper, ' Uppercase (A–Z)'), h('label', { class: 'check' }, o.digits, ' Numbers (0–9)'), h('label', { class: 'check' }, o.symbols, ' Symbols (!@#…)'), h('label', { class: 'check' }, o.noAmbiguous, ' Leave out look-alike characters (I, l, 1, O, 0, o)')),
      h('p', { class: 'warnline' }, 'Never use a password generator for a Bitcoin seed phrase. Seed phrases must come from your wallet.'),
      help(h, 'Move the slider to set the length and tick the kinds of characters to use.', 'Tap Generate new for another one, then Copy. Store it in a password manager.', 'Strength is the number of bits of randomness: 80 or more is very strong.'));
    gen();
  };

  // ---------- 17. Percentage calculator ----------
  P.percent = async K => {
    const { h, show } = K;
    const row = (title, a, b, mid, tail, fn, fmt) => {
      const x = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': title + ' first value', value: a }), y = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': title + ' second value', value: b }), r = h('output', { 'aria-live': 'polite' });
      const run = () => { const v1 = parse(x.value), v2 = parse(y.value); if (!Number.isFinite(v1) || !Number.isFinite(v2)) { r.textContent = '—'; r.className = ''; return; } try { r.textContent = fmt(fn(v1, v2)); r.className = ''; } catch (e) { r.textContent = e.message; r.className = 'err'; } };
      [x, y].forEach(e => e.addEventListener('input', run)); run();
      return h('section', { class: 'card pcrow' }, h('h2', null, title), h('p', { class: 'pcline' }, mid[0], x, mid[1], y, tail, ' = ', h('b', null, r)));
    };
    const n = v => fmtNum(v, 6), p = v => (v > 0 ? '+' : '') + fmtNum(v, 4) + '%', pp = v => fmtNum(v, 4) + '%';
    show(K.back(), h('h1', null, 'Percentage calculator'), h('p', { class: 'sub' }, 'Type in any box; answers update as you type.'),
      row('Percentage of a number', '15', '200', ['What is ', '% of '], '', L.percent.of, n),
      row('What percent is it?', '30', '120', ['', ' is what % of '], '', L.percent.whatPercent, pp),
      row('Percentage change', '80', '100', ['From ', ' to '], '', L.percent.change, p),
      row('Increase by a percentage', '250', '12', ['', ' increased by '], '%', L.percent.increase, n),
      row('Decrease by a percentage', '250', '12', ['', ' decreased by '], '%', L.percent.decrease, n),
      row('Percentage difference', '40', '60', ['Between ', ' and '], '', L.percent.difference, pp),
      row('Original value', '112', '12', ['', ' after a change of '], '%, the original was', L.percent.original, n),
      help(h, 'Percentage change compares a new value with an old one. Percentage difference compares two values with no before and after, using their average.', 'Original value works backwards: if a price is 112 after a 12% rise, it was 100 before. Use a negative percentage for a fall.'));
  };

  // ---------- 18. Unit converter ----------
  P.units = async K => {
    const { h, show } = K;
    const cats = Object.keys(L.UNITS), label = { length: 'Length', weight: 'Weight', temperature: 'Temperature', area: 'Area', volume: 'Volume', speed: 'Speed', data: 'Data storage' };
    const cat = h('select', { 'aria-label': 'Category' }, cats.map(c => h('option', { value: c }, label[c])));
    const from = h('select', { 'aria-label': 'From unit' }), to = h('select', { 'aria-label': 'To unit' }), val = h('input', { type: 'text', inputmode: 'decimal', value: '1', 'aria-label': 'Value' });
    const res = h('div', { 'aria-live': 'polite' }), all = h('div');
    const DEF = { length: ['km', 'mi'], weight: ['kg', 'lb'], temperature: ['c', 'f'], area: ['m2', 'ft2'], volume: ['l', 'gal'], speed: ['kmh', 'mph'], data: ['GB', 'GiB'] };
    const fill = () => { const U = L.UNITS[cat.value].units; [from, to].forEach((s, i) => s.replaceChildren(...Object.entries(U).map(([k, [n]]) => h('option', { value: k, selected: k === DEF[cat.value][i] }, n)))); };
    const calc = () => {
      const v = parse(val.value), U = L.UNITS[cat.value].units;
      if (!Number.isFinite(v)) { res.replaceChildren(h('p', { class: 'err' }, 'Type a number.')); all.replaceChildren(); return; }
      try {
        const r = L.convertUnit(cat.value, v, from.value, to.value);
        res.replaceChildren(h('p', { class: 'big' }, fmtNum(v, 10) + ' ' + U[from.value][0] + ' = ', h('b', null, L.tidy(r) + ' ' + U[to.value][0])));
        all.replaceChildren(h('div', { class: 'tw' }, h('table', { class: 'fees' }, h('tbody', null, Object.entries(U).filter(([k]) => k !== from.value).map(([k, [n2]]) => h('tr', null, h('td', null, n2), h('td', { class: 'num' }, L.tidy(L.convertUnit(cat.value, v, from.value, k)))))))));
      } catch (e) { res.replaceChildren(h('p', { class: 'err' }, e.message)); all.replaceChildren(); }
    };
    cat.addEventListener('input', () => { fill(); calc(); }); [from, to, val].forEach(e => e.addEventListener('input', calc));
    show(K.back(), h('h1', null, 'Unit converter'), h('p', { class: 'sub' }, 'Length, weight, temperature, area, volume, speed and data storage.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Category', cat), h('label', null, 'Value', val), h('label', null, 'From', from), h('label', null, 'To', to)), h('p', null, h('button', { type: 'button', class: 'alt', onclick: () => { const a = from.value; from.value = to.value; to.value = a; calc(); } }, '⇄ Swap')), res),
      h('section', { class: 'card' }, h('h2', null, 'In every unit'), all),
      help(h, 'Choose a category, type a value and pick the units.', 'US cups, pints and gallons differ from UK ones; both gallons are listed.', 'Data: KB, MB, GB use 1,000 steps (as drive makers do); KiB, MiB, GiB use 1,024 (as many computers do).'));
    fill(); calc();
  };

  // ---------- 19. File converter ----------
  // Only conversions the browser can do reliably. Files never leave the device.
  const MAXF = 25 * 1048576;
  P.files = async K => {
    const { h, show } = K;
    const mode = h('select', { 'aria-label': 'Conversion' }, [['img', 'Image → PNG, JPEG or WebP'], ['pdf', 'Images → one PDF'], ['csv2json', 'CSV → JSON'], ['json2csv', 'JSON → CSV'], ['json', 'JSON → tidy or minified']].map(([v, t]) => h('option', { value: v }, t)));
    const file = h('input', { type: 'file', multiple: false, 'aria-label': 'Choose file' });
    const imgFmt = h('select', { 'aria-label': 'Output format' }, h('option', { value: 'image/png' }, 'PNG'), h('option', { value: 'image/jpeg' }, 'JPEG'), h('option', { value: 'image/webp' }, 'WebP'));
    const quality = h('input', { type: 'range', min: 40, max: 100, value: 90, 'aria-label': 'Quality' }), jsonMode = h('select', { 'aria-label': 'JSON style' }, h('option', { value: 'pretty' }, 'Tidy (indented)'), h('option', { value: 'min' }, 'Minified'));
    const opts = h('div', { class: 'calc' }), status = h('div', { 'aria-live': 'polite' }), go = h('button', { type: 'button' }, 'Convert');
    const ACCEPT = { img: 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml', pdf: 'image/png,image/jpeg', csv2json: '.csv,text/csv,text/plain', json2csv: '.json,application/json', json: '.json,application/json' };
    const setup = () => {
      file.accept = ACCEPT[mode.value]; file.multiple = mode.value === 'pdf'; file.value = ''; status.replaceChildren();
      opts.replaceChildren(...(mode.value === 'img' ? [h('label', null, 'Convert to', imgFmt), h('label', null, 'Quality (JPEG and WebP)', quality)] : mode.value === 'json' ? [h('label', null, 'Style', jsonMode)] : []));
    };
    mode.addEventListener('input', setup);
    const done = (blob, name, note) => status.replaceChildren(h('section', { class: 'card status ok' }, h('h2', null, '✓ Converted'), h('p', null, name + ' · ' + (blob.size / 1024).toFixed(1) + ' KB' + (note ? ' · ' + note : '')), h('p', null, h('button', { type: 'button', onclick: () => download(h, blob, name) }, 'Download'))));
    const bad = m => status.replaceChildren(h('p', { class: 'err', role: 'alert' }, m));
    // A data: URL, because the site's security policy allows data: images but not blob: ones.
    const loadImg = f => new Promise((ok, no) => { const fr = new FileReader(); fr.onerror = () => no(new Error(f.name + ' could not be read.')); fr.onload = () => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error(f.name + ' could not be read as an image.')); im.src = fr.result; }; fr.readAsDataURL(f); });
    const base = f => f.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'file';
    go.addEventListener('click', async () => {
      const files = [...file.files];
      if (!files.length) return bad('Choose a file first.');
      if (files.some(f => f.size > MAXF)) return bad('Files must be 25 MB or smaller.');
      status.replaceChildren(h('p', { class: 'loading' }, 'Converting on this device…'));
      try {
        if (mode.value === 'img') {
          const f = files[0]; if (!/^image\//.test(f.type)) throw new Error('That is not an image file.');
          const im = await loadImg(f), w = im.naturalWidth || 1024, hh = im.naturalHeight || 1024;
          if (w * hh > 40e6) throw new Error('That image is too large to convert in the browser.');
          const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d');
          if (imgFmt.value === 'image/jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, hh); } // JPEG has no transparency
          g.drawImage(im, 0, 0, w, hh);
          const blob = await new Promise(ok => c.toBlob(ok, imgFmt.value, +quality.value / 100));
          if (!blob || blob.type !== imgFmt.value) throw new Error('This browser cannot save ' + imgFmt.selectedOptions[0].text + ' images. Try PNG.');
          done(blob, base(f) + '.' + { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[imgFmt.value], w + '×' + hh + (imgFmt.value === 'image/jpeg' ? ', transparent areas made white' : ''));
        } else if (mode.value === 'pdf') {
          if (files.length > 50) throw new Error('Choose up to 50 images.');
          if (!window.PDFLib) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/pdf-lib/pdf-lib.min.js'; s.onload = ok; s.onerror = () => no(new Error('The PDF maker could not load. Check your connection.')); document.head.append(s); });
          const doc = await window.PDFLib.PDFDocument.create();
          for (const f of files) {
            const bytes = new Uint8Array(await f.arrayBuffer()), png = bytes[0] === 0x89 && bytes[1] === 0x50, jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
            if (!png && !jpg) throw new Error(f.name + ' is not a PNG or JPEG image.');
            const im = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes), page = doc.addPage([im.width, im.height]); page.drawImage(im, { x: 0, y: 0, width: im.width, height: im.height });
          }
          const out = await doc.save(); done(new Blob([out], { type: 'application/pdf' }), (files.length === 1 ? base(files[0]) : 'images') + '.pdf', files.length + (files.length === 1 ? ' page' : ' pages'));
        } else {
          const f = files[0], text = await f.text();
          if (mode.value === 'csv2json') { const data = L.csvToJson(text); done(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), base(f) + '.json', data.length + ' rows'); }
          else {
            let data; try { data = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON: ' + e.message); }
            if (mode.value === 'json2csv') { const csv = L.jsonToCsv(data); done(new Blob([csv], { type: 'text/csv' }), base(f) + '.csv', (Array.isArray(data) ? data.length : 1) + ' rows'); }
            else done(new Blob([jsonMode.value === 'min' ? JSON.stringify(data) : JSON.stringify(data, null, 2)], { type: 'application/json' }), base(f) + (jsonMode.value === 'min' ? '.min' : '') + '.json');
          }
        }
      } catch (e) { bad(e.message); }
    });
    show(K.back(), h('h1', null, 'File converter'), h('p', { class: 'sub' }, 'Convert images, make a PDF from images, and switch between CSV and JSON. Files are converted in your browser and never uploaded. Up to 25 MB each.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Conversion', mode)), file, opts, h('p', null, go), status),
      help(h, 'Choose a conversion, pick the file (or several images for a PDF), then tap Convert and Download.', 'Images to PDF puts each image on its own page at its own size, in the order you picked them.', 'Only conversions the browser can do reliably are offered. Office documents are not supported yet.'));
    setup();
  };

  // ---------- 20. Time zone converter ----------
  const ZONES = ['UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Toronto', 'America/Sao_Paulo', 'America/Mexico_City', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Zurich', 'Europe/Istanbul', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Pacific/Auckland', 'Africa/Johannesburg', 'Africa/Cairo'];
  P.tz = async K => {
    const { h, show } = K;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    let all = ZONES; try { if (Intl.supportedValuesOf) all = Intl.supportedValuesOf('timeZone'); } catch {}
    if (!all.includes('UTC')) all = ['UTC', ...all];
    const zsel = (v, label) => h('select', { 'aria-label': label }, all.map(z => h('option', { value: z, selected: z === v }, z.replace(/_/g, ' '))));
    const now = new Date(), pad = x => String(x).padStart(2, '0');
    const date = h('input', { type: 'date', value: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) }), time = h('input', { type: 'time', value: pad(now.getHours()) + ':' + pad(now.getMinutes()) });
    const from = zsel(local, 'From time zone');
    let targets = store.get('tz-list', ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo']).filter(z => all.includes(z)).slice(0, 12);
    const add = zsel('Asia/Singapore', 'Add a time zone'), out = h('div', { 'aria-live': 'polite' });
    const calc = () => {
      let t; try { t = L.wallToUtc(date.value, time.value, from.value); } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const dayOf = z => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
      const baseDay = dayOf(from.value);
      out.replaceChildren(h('ul', { class: 'rows tzlist' }, [from.value, ...targets.filter(z => z !== from.value)].map(z => {
        const d = dayOf(z), diff = Math.round((Date.parse(d) - Date.parse(baseDay)) / 864e5), off = L.zoneOffsetMin(z, t), offS = 'UTC' + (off >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(off) / 60)) + ':' + pad(Math.abs(off) % 60);
        return h('li', null, h('div', null, h('b', null, z.replace(/_/g, ' ')), z === from.value ? ' (from)' : '', h('div', { class: 'sub' }, offS)),
          h('div', { class: 'tzt' }, h('b', null, new Intl.DateTimeFormat(undefined, { timeZone: z, hour: '2-digit', minute: '2-digit' }).format(new Date(t))), h('div', { class: 'sub' }, new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t)), diff ? h('span', { class: 'tag warn' }, diff > 0 ? ' Next day' : ' Previous day') : null)),
          z !== from.value ? h('button', { type: 'button', class: 'alt small', 'aria-label': 'Remove ' + z, onclick: () => { targets = targets.filter(x => x !== z); store.set('tz-list', targets); calc(); } }, 'Remove') : h('span'));
      })));
    };
    [date, time, from].forEach(e => e.addEventListener('input', calc));
    const addBtn = h('button', { type: 'button', class: 'alt', onclick: () => { if (!targets.includes(add.value) && targets.length < 12) { targets.push(add.value); store.set('tz-list', targets); calc(); } } }, 'Add');
    show(K.back(), h('h1', null, 'Time zone converter'), h('p', { class: 'sub' }, 'Compare a time across places. Daylight saving is handled by your browser\'s time zone data.'),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Date', date), h('label', null, 'Time', time), h('label', null, 'In time zone', from)), h('p', null, h('button', { type: 'button', class: 'alt small', onclick: () => { const n2 = new Date(); date.value = n2.getFullYear() + '-' + pad(n2.getMonth() + 1) + '-' + pad(n2.getDate()); time.value = pad(n2.getHours()) + ':' + pad(n2.getMinutes()); from.value = local; calc(); } }, 'Now'))),
      h('section', { class: 'card' }, out, h('div', { class: 'calc' }, h('label', null, 'Add a time zone', add)), addBtn),
      help(h, 'Set the date, time and the time zone it is in. Each place shows its local time.', '"Next day" or "Previous day" means the date is different there.', 'Your list of places is saved in this browser.'));
    calc();
  };

  // ---------- 21. Basic calculator ----------
  const keypad = (h, keys, press) => h('div', { class: 'keys' }, keys.map(k => h('button', { type: 'button', class: 'key' + (/[=]/.test(k) ? ' eq' : /^[+\-×÷]$/.test(k) ? ' op' : /^(C|⌫)$/.test(k) ? ' fn' : ''), onclick: () => press(k) }, k)));
  P.calc = async K => {
    const { h, show } = K;
    let cur = '0', prev = null, op = null, fresh = true;
    const disp = h('output', { class: 'calcdisp', 'aria-live': 'polite' }, '0'), hist = h('div', { class: 'sub calchist' });
    const apply = (a, b, o) => { switch (o) { case '+': return a + b; case '−': return a - b; case '×': return a * b; case '÷': if (b === 0) throw new Error('Cannot divide by zero'); return a / b; } return b; };
    const showV = () => { disp.textContent = cur; };
    const press = k => {
      try {
        if (/^[0-9]$/.test(k)) { cur = fresh || cur === '0' ? k : (cur.replace(/[^0-9]/g, '').length < 15 ? cur + k : cur); fresh = false; }
        else if (k === '.') { if (fresh) { cur = '0.'; fresh = false; } else if (!cur.includes('.')) cur += '.'; }
        else if (k === 'C') { cur = '0'; prev = null; op = null; fresh = true; hist.textContent = ''; }
        else if (k === '⌫') { cur = fresh ? cur : cur.length > 1 ? cur.slice(0, -1) : '0'; if (cur === '-') cur = '0'; }
        else if (k === '±') { cur = cur.startsWith('-') ? cur.slice(1) : cur === '0' ? '0' : '-' + cur; }
        else if (k === '%') { cur = L.tidy(Number(cur) / 100); }
        else if (['+', '−', '×', '÷'].includes(k)) { if (op && !fresh) { prev = apply(prev, Number(cur), op); cur = L.tidy(prev); } else prev = Number(cur); op = k; fresh = true; hist.textContent = L.tidy(prev) + ' ' + k; }
        else if (k === '=') { if (op) { const b = Number(cur), r = apply(prev, b, op); hist.textContent = L.tidy(prev) + ' ' + op + ' ' + L.tidy(b) + ' ='; cur = L.tidy(r); prev = null; op = null; fresh = true; } }
      } catch (e) { cur = '0'; prev = null; op = null; fresh = true; hist.textContent = e.message; }
      showV();
    };
    const keyMap = { '/': '÷', '*': '×', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', '.': '.', ',': '.', '%': '%' };
    const onKey = e => { if (e.target.closest('input,textarea,select')) return; const k = /^[0-9]$/.test(e.key) ? e.key : keyMap[e.key]; if (k) { e.preventDefault(); press(k); } };
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', () => document.removeEventListener('keydown', onKey), { once: true });
    show(K.back(), h('h1', null, 'Calculator'), h('section', { class: 'card calcbox' }, hist, disp, keypad(h, ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '='], press)),
      h('p', { class: 'sub' }, 'You can also type on a keyboard: numbers, + − * /, Enter for equals, Backspace and Esc.'), h('p', null, h('a', { href: '#/tools/scical' }, 'Need more? Scientific calculator →')));
  };

  // ---------- 22. Scientific calculator ----------
  P.scical = async K => {
    const { h, show } = K;
    const inp = h('input', { type: 'text', class: 'mono sciin', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: 'e.g. sin(30) + sqrt(2)^3', 'aria-label': 'Calculation' });
    const out = h('output', { class: 'calcdisp', 'aria-live': 'polite' }, '0'), err = h('p', { class: 'err', 'aria-live': 'polite' });
    let angle = store.get('sci-angle', 'deg'), last = 0;
    const histList = h('ul', { class: 'rows' }); let hist = [];
    const ang = h('div', { class: 'units', role: 'group', 'aria-label': 'Angle unit' }, ['deg', 'rad'].map(a => h('button', { type: 'button', 'aria-pressed': String(a === angle), onclick: e => { angle = a; store.set('sci-angle', a); ang.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); live(); } }, a === 'deg' ? 'Degrees' : 'Radians')));
    const live = () => { err.textContent = ''; const s = inp.value.replace(/\bans\b/g, '(' + last + ')'); if (!s.trim()) { out.textContent = '0'; return; } try { out.textContent = L.tidy(L.evaluate(s, { angle })); } catch (e) { out.textContent = '…'; } };
    const equals = () => {
      const s = inp.value.trim(); if (!s) return;
      try { const v = L.evaluate(s.replace(/\bans\b/g, '(' + last + ')'), { angle }); last = v; out.textContent = L.tidy(v); hist.unshift([s, L.tidy(v)]); hist = hist.slice(0, 10);
        histList.replaceChildren(...hist.map(([a, b]) => h('li', null, h('button', { type: 'button', class: 'linkish mono', onclick: () => { inp.value = a; live(); inp.focus(); } }, a), h('b', { class: 'mono' }, '= ' + b)))); }
      catch (e) { err.textContent = e.message; }
    };
    inp.addEventListener('input', live); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); equals(); } });
    const ins = t => { const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a; inp.value = inp.value.slice(0, a) + t + inp.value.slice(b); const p = a + t.length - (t.endsWith('()') ? 1 : 0); inp.focus(); inp.setSelectionRange(p, p); live(); };
    const K2 = [['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['√', 'sqrt('], ['xʸ', '^'], ['(', '('], [')', ')'], ['asin', 'asin('], ['acos', 'acos('], ['atan', 'atan('], ['∛', 'cbrt('], ['x²', '^2'], ['n!', '!'], ['mod', ' mod '], ['ln', 'ln('], ['log', 'log('], ['eˣ', 'exp('], ['π', 'pi'], ['e', 'e'], ['|x|', 'abs('], ['ans', 'ans'],
      ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-'], ['0', '0'], ['.', '.'], [',', ','], ['+', '+']];
    show(K.back(), h('h1', null, 'Scientific calculator'), h('p', { class: 'sub' }, 'Type a calculation or use the keys. Brackets, powers, roots, trigonometry, logarithms, factorials and constants.'),
      h('section', { class: 'card calcbox sci' }, ang, inp, out, err,
        h('div', { class: 'keys sci' }, K2.map(([t, v]) => h('button', { type: 'button', class: 'key' + (/^[0-9.]$/.test(t) ? '' : ' fn'), onclick: () => ins(v) }, t))),
        h('div', { class: 'keys two' }, h('button', { type: 'button', class: 'key fn', onclick: () => { inp.value = ''; live(); inp.focus(); } }, 'Clear'), h('button', { type: 'button', class: 'key fn', onclick: () => { inp.value = inp.value.slice(0, -1); live(); inp.focus(); } }, '⌫'), h('button', { type: 'button', class: 'key eq', onclick: equals }, '='))),
      h('section', { class: 'card' }, h('h2', null, 'History'), histList),
      help(h, 'Examples: 2^10, sqrt(2), sin(30) in degrees, log(1000), 5!, 17 mod 5, root(27,3), nCr(10,3). "ans" is the last answer.', 'log is base 10 and ln is the natural logarithm. A trailing % divides by 100.', 'Your input is read by Krutez\'s own calculator parser, never run as code.'));
    live(); inp.focus();
  };

  window.KXT.LIST.push(
    ['currency', 'Currency converter', 'Major currencies and Bitcoin, with the rate date shown.'],
    ['qrmake', 'QR code generator', 'Text, links, contacts, Wi-Fi or email. Download PNG or SVG.'],
    ['password', 'Password generator', 'Strong random passwords, made on your device.'],
    ['percent', 'Percentage calculator', 'Percent of, change, increase, decrease, difference and original value.'],
    ['units', 'Unit converter', 'Length, weight, temperature, area, volume, speed and data.'],
    ['files', 'File converter', 'Images to PNG, JPEG, WebP or PDF, and CSV to JSON. In your browser.'],
    ['tz', 'Time zone converter', 'One time in many places, with next-day warnings.'],
    ['calc', 'Calculator', 'A simple calculator that works with your keyboard.'],
    ['scical', 'Scientific calculator', 'Trigonometry, logs, powers, roots, factorials and constants.']
  );
})();
