// Krutez Security Centre: Bitcoin address validation, suspicious address warnings, transaction risk information,
// website safety checker, crypto scam education and a wallet security checklist.
// Warnings come only from real sources: the public US sanctions list of crypto addresses, a public list of
// phishing websites, the website itself, public domain registration records and, when the site owner sets a
// key, a browser threat list. Krutez never gives a risk score it cannot back up, and never says something is safe.
'use strict';
(() => {
  if (!window.KXT || !window.KD) return;
  const P = window.KXT.pages, { store, help } = window.KD;
  const load = (src, name) => new Promise((ok, bad) => {
    if (window[name]) return ok(window[name]);
    const s = document.createElement('script'); s.src = src; s.onload = () => window[name] ? ok(window[name]) : bad(new Error('A part of this page did not load. Refresh and try again.'));
    s.onerror = () => bad(new Error('A part of this page could not load. Check your connection.')); document.head.append(s);
  });
  const KT = () => load('/btc-tools.js', 'KT');
  const shield = async body => {
    let r; try { r = await fetch('/api/shield', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); } catch { throw new Error('The warning lists could not be reached. Check your connection.'); }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The warning lists are not available right now.'); return j;
  };
  const when = t => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const verdict = (h, cls, title, ...kids) => h('section', { class: 'card status ' + cls }, h('h2', null, title), ...kids);
  const limits = (h, ...lines) => h('section', { class: 'card' }, h('h2', null, 'What this can and cannot tell you'), h('ul', null, lines.map(l => h('li', null, l))));
  const TYPES = { p2pkh: ['Legacy (P2PKH)', 'Starts with 1. The original address type. Higher fees to spend from.'], p2sh: ['Script hash (P2SH)', 'Starts with 3. Often nested SegWit or a multisig wallet.'], p2wpkh: ['Native SegWit (P2WPKH)', 'Starts with bc1q. Lower fees. The most common type today.'], p2wsh: ['SegWit script (P2WSH)', 'Starts with bc1q and is longer. Usually a multisig or other script.'], p2tr: ['Taproot (P2TR)', 'Starts with bc1p. The newest type, used since 2021.'] };
  // Why an address-like text is not a valid mainnet Bitcoin address, as a plain sentence.
  const why = a => {
    if (/^(lnbc|lightning:|lnurl)/i.test(a)) return 'This is a Lightning invoice or code, not an on-chain address. Pay it from a Lightning wallet, or read it with the Lightning invoice tool.';
    if (/^0x[0-9a-f]{40}$/i.test(a)) return 'This is an Ethereum-style address (0x…). Sending bitcoin to it would lose the coins.';
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return 'This looks like a Tron address. It cannot receive bitcoin.';
    if (/^(tb1|bcrt1|[mn2])/.test(a)) return 'This looks like a Bitcoin test-network address. Real bitcoin sent to it is lost.';
    if (/^bc1/i.test(a) && a !== a.toLowerCase() && a !== a.toUpperCase()) return 'It mixes capital and small letters, which bc1 addresses never do. It has been changed or mistyped.';
    if (/^(bc1|[13])/i.test(a)) return a.length < 26 ? 'It is too short to be a Bitcoin address. Part of it may be missing.' : 'The built-in checksum does not match. At least one character is wrong or missing: copy it again from the source.';
    return 'It does not look like a Bitcoin address.';
  };

  // ---------- 23. Bitcoin address validation ----------
  P.validate = async (K, [pre]) => {
    const { h, show } = K;
    const inp = h('input', { type: 'text', value: pre ? decodeURIComponent(pre) : '', placeholder: 'Paste a Bitcoin address', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Bitcoin address' });
    const out = h('div', { 'aria-live': 'polite' });
    const run = async () => {
      const a = inp.value.trim().replace(/^bitcoin:/i, '').split('?')[0];
      if (!a) { out.replaceChildren(); return; }
      let kt; try { kt = await KT(); } catch (e) { out.replaceChildren(K.fail(e)); return; }
      let r = null; try { r = kt.readAddress(a); } catch { r = null; }
      if (!r || r.test) { out.replaceChildren(verdict(h, 'bad', '✗ Not a valid Bitcoin address', h('p', null, r && r.test ? 'This is a Bitcoin test-network address. Real bitcoin sent to it is lost.' : why(a)))); return; }
      const [name, note] = TYPES[r.type] || [r.type, ''];
      out.replaceChildren(verdict(h, 'ok', '✓ Valid Bitcoin address format', h('p', null, 'The checksum matches, so the address was not mistyped. Checked on this device.')),
        h('section', { class: 'card' }, h('table', { class: 'fees' }, h('tbody', null, [['Address', h('span', { class: 'mono' }, r.address)], ['Type', name], ['About this type', note], ['Network', 'Bitcoin mainnet'], ['Checksum', a.startsWith('bc1') || a.startsWith('BC1') ? 'Bech32' + (r.type === 'p2tr' ? 'm' : '') + ' checksum OK' : 'Base58Check checksum OK']].map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v))))),
          h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/address/' + r.address }, 'Balance and history'), h('a', { class: 'btn alt', href: '#/tools/risk/' + encodeURIComponent(r.address) }, 'Check warning lists'), h('a', { class: 'btn alt', href: '#/check' }, 'Before you send'))));
    };
    inp.addEventListener('input', run);
    show(K.back(), h('h1', null, 'Bitcoin address validation'), h('p', { class: 'sub' }, 'Checks an address\'s format and built-in checksum on your device, and explains any mistake.'),
      h('section', { class: 'card' }, inp, h('div', { class: 'chips' }, h('span', { class: 'sub' }, 'Examples: '), [['Native SegWit', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'], ['Legacy', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'], ['One wrong letter', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx']].map(([l, v]) => h('button', { type: 'button', class: 'chip', onclick: () => { inp.value = v; run(); } }, l)))), out,
      limits(h, 'A valid format only means the address was typed correctly and belongs to the Bitcoin network.', 'It does not prove who owns the address, that the owner is honest, or that it is the address you meant to pay. Scammers use valid addresses too.', 'Malware can swap a copied address for the attacker\'s. Always compare the first and last characters with the original.'),
      help(h, 'Paste an address. The result appears as you type.', 'If it is not valid, the message says why: a typo, a test-network address, or an address for another coin.'));
    if (pre) run();
  };

  // ---------- 24. Suspicious address warnings ----------
  P.risk = async (K, [pre]) => {
    const { h, show } = K;
    const inp = h('input', { type: 'text', value: pre ? decodeURIComponent(pre) : '', placeholder: 'Bitcoin address', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Address to check' });
    const out = h('div', { 'aria-live': 'polite' });
    const go = h('button', { type: 'button', onclick: async () => {
      const a = inp.value.trim().replace(/^bitcoin:/i, '').split('?')[0]; if (!a) return;
      let kt; try { kt = await KT(); } catch (e) { out.replaceChildren(K.fail(e)); return; }
      let r = null; try { r = kt.readAddress(a); } catch {}
      if (!r || r.test) { out.replaceChildren(verdict(h, 'bad', 'Not a valid Bitcoin address', h('p', null, why(a)))); return; }
      out.replaceChildren(h('p', { class: 'loading' }, 'Checking the warning lists…'));
      let s; try { s = await shield({ addresses: [r.address] }); } catch (e) { out.replaceChildren(K.fail(e)); return; }
      const L = s.addresses;
      if (!L) { out.replaceChildren(verdict(h, 'wait', 'Not checked', h('p', null, 'The sanctions list could not be loaded right now, so this address has not been checked against any warning list. Try again in a minute.'))); return; }
      const hit = L.bad.includes(r.address) || L.bad.includes(r.address.toLowerCase());
      out.replaceChildren(hit
        ? verdict(h, 'bad', '⚠ On a sanctions list', h('p', null, 'This address is on the US Treasury (OFAC) list of sanctioned crypto addresses. Sending to it may be illegal where you live. Do not send.'))
        : verdict(h, 'ok', 'No match on the list Krutez checks', h('p', null, 'This address is not on the US Treasury (OFAC) list of sanctioned crypto addresses. That is the only list this tool uses. It does not mean the address is safe.')),
        h('section', { class: 'card' }, h('table', { class: 'fees' }, h('tbody', null, [['Status', hit ? 'Listed' : 'Not listed'], ['Source', 'US Treasury OFAC sanctions list (crypto addresses), read from a public copy'], ['List size', L.size.toLocaleString('en-US') + ' addresses across several coins'], ['Last updated', when(L.read) + ' (Krutez refreshes it every 6 hours)'], ['Risk score', 'None. Krutez does not make up scores.']].map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v))))),
          h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/address/' + r.address }, 'Balance and history'), h('a', { class: 'btn alt', href: '#/tools/txrisk' }, 'Check a transaction'))));
    } }, 'Check');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    show(K.back(), h('h1', null, 'Suspicious address warnings'), h('p', { class: 'sub' }, 'Checks a Bitcoin address against the public list of sanctioned crypto addresses. Nothing you check is stored.'),
      h('section', { class: 'card' }, h('div', { class: 'row2' }, inp, go)), out,
      limits(h, 'Krutez checks one genuine source: the US Treasury (OFAC) sanctions list of crypto addresses. It has not been checked against any commercial threat database.', 'Most scam addresses are new and on no list. "Not listed" is not the same as "safe".', h('span', null, 'If someone pressures you to pay quickly, offers to double your money, or says they are support staff, stop. See ', h('a', { href: '#/tools/scams' }, 'Crypto scam education'), ' for the warning signs.')),
      help(h, 'Paste an address and tap Check.', 'The result names the list, when Krutez last downloaded it and what a match means.'));
    if (pre) go.click();
  };

  // ---------- 25. Transaction risk information ----------
  P.txrisk = async (K, [pre]) => {
    const { h, show } = K;
    const inp = h('input', { type: 'text', value: pre || '', placeholder: 'Transaction ID (64 characters)', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Transaction ID' });
    const out = h('div', { 'aria-live': 'polite' });
    const go = h('button', { type: 'button', onclick: async () => {
      const id = inp.value.trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(id)) { out.replaceChildren(h('p', { class: 'err' }, 'A transaction ID is 64 letters and numbers (0–9, a–f).')); return; }
      out.replaceChildren(h('p', { class: 'loading' }, 'Reading the transaction…'));
      let t, net;
      try { [t, net] = await Promise.all([K.api('tx', { txid: id }, 20000).then(r => r.data), K.api('network', {}, 20000).then(r => r.data).catch(() => null)]); } catch (e) { out.replaceChildren(K.fail(e)); return; }
      const addrs = [...new Set([...t.inputs.map(i => i.address), ...t.outputs.map(o => o.address)].filter(Boolean))].slice(0, 60);
      let listed = [], checked = 0, listInfo = null;
      for (let i = 0; i < addrs.length; i += 10) { try { const s = await shield({ addresses: addrs.slice(i, i + 10) }); if (s.addresses) { listed.push(...s.addresses.bad); checked += Math.min(10, addrs.length - i); listInfo = s.addresses; } } catch { break; } }
      const ind = [], dust = t.outputs.filter(o => BigInt(o.valueSats) > 0n && BigInt(o.valueSats) < 546n), fees = net && net.fees;
      if (listed.length) ind.push(['bad', 'Sanctioned address involved', listed.length + ' address(es) in this transaction are on the US Treasury (OFAC) sanctions list: ' + listed.join(', ') + '.']);
      if (t.coinbase) ind.push(['ok', 'New coins from mining', 'This is a block reward paid to a miner. It has no sender.']);
      if (!t.confirmed) ind.push(['warn', 'Not confirmed yet', 'Until it is in a block, the sender can still replace it' + (t.rbf ? ' (it signals replace-by-fee)' : ' in some cases') + '. Do not hand over goods for a large unconfirmed payment.']);
      else ind.push(t.confirmations >= 6 ? ['ok', t.confirmations.toLocaleString('en-US') + ' confirmations', 'Reversing it would be extremely hard.'] : ['warn', t.confirmations + ' confirmation' + (t.confirmations === 1 ? '' : 's'), 'Many services wait for 3 to 6 confirmations for large amounts.']);
      if (!t.confirmed && fees && t.feeRate && t.feeRate < fees.economy) ind.push(['warn', 'Very low fee', 'Its fee rate (' + t.feeRate + ' sat/vB) is below what miners are taking now (' + fees.economy + ' sat/vB). It may wait a long time or be dropped.']);
      if (dust.length) ind.push(['warn', 'Tiny outputs', dust.length + ' output(s) are under 546 sats. Unexpected tiny amounts in your wallet can be a "dusting" attempt to track you; many wallets let you freeze them.']);
      if (t.outputCount > 50) ind.push(['note', 'Many recipients', t.outputCount + ' outputs. Usually an exchange or service paying many people at once.']);
      if (t.inputCount > 50) ind.push(['note', 'Many inputs', t.inputCount + ' coins were combined. Common when a wallet tidies up small coins.']);
      if (t.outputs.some(o => o.toPayer)) ind.push(['note', 'Change back to a sending address', 'Some coins went back to an address that also paid. This reuses an address, which is worse for privacy.']);
      out.replaceChildren(verdict(h, listed.length ? 'bad' : 'wait', listed.length ? '⚠ Warning: sanctioned address involved' : 'Information, not a safety guarantee', h('p', null, listed.length ? 'Do not accept or send funds related to this transaction without legal advice.' : 'Krutez found the points below. No tool can prove a transaction is safe or who is behind it.')),
        h('section', { class: 'card' }, h('h2', null, 'Indicators'), h('ul', { class: 'rows' }, ind.map(([cls, title, text]) => h('li', { class: 'ind ' + cls }, h('div', null, h('b', null, title), h('div', { class: 'sub' }, text)))))),
        h('section', { class: 'card' }, h('table', { class: 'fees' }, h('tbody', null, [['Transaction', h('a', { class: 'mono', href: '#/tx/' + t.txid }, t.txid.slice(0, 16) + '…')], ['Inputs / outputs', t.inputCount + ' / ' + t.outputCount], ['Fee rate', t.feeRate ? t.feeRate + ' sat/vB' : '—'], ['Addresses checked against the sanctions list', listInfo ? checked + ' of ' + addrs.length + ' (list updated ' + when(listInfo.read) + ')' : 'Not checked: the list was not available']].map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v)))))));
    } }, 'Check');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    show(K.back(), h('h1', null, 'Transaction risk information'), h('p', { class: 'sub' }, 'Facts about a transaction that matter before you trust it: confirmations, fee, tiny "dust" outputs, and whether any address is on the sanctions list.'),
      h('section', { class: 'card' }, h('div', { class: 'row2' }, inp, go)), out,
      limits(h, 'This reads the public transaction and checks its addresses against one list (US Treasury OFAC). It cannot see who is behind an address.', 'A transaction with no warnings can still be part of a scam. A payment being confirmed does not mean the person you dealt with is honest.', 'Krutez never gives a risk score it cannot explain.'),
      help(h, 'Paste a transaction ID and tap Check.', 'Each indicator says what it means. Tap the transaction link for the full details.'));
    if (pre) go.click();
  };

  // ---------- 26. Website safety checker ----------
  P.site = async (K, [pre]) => {
    const { h, show } = K;
    const inp = h('input', { type: 'text', value: pre ? decodeURIComponent(pre) : '', placeholder: 'e.g. example.com or a full link', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', inputmode: 'url', 'aria-label': 'Website address' });
    const out = h('div', { 'aria-live': 'polite' });
    const go = h('button', { type: 'button', onclick: async () => {
      const v = inp.value.trim(); if (!v) return;
      go.disabled = true; out.replaceChildren(h('p', { class: 'loading' }, 'Connecting to the site and checking the lists…'));
      try {
        const [r, sh] = await Promise.all([K.api('site', { url: v }, 600000), (async () => { try { const host = new URL(/^[a-z]+:\/\//i.test(v) ? v : 'https://' + v).hostname; return await shield({ hosts: [host] }); } catch { return null; } })()]);
        const d = r.data, pb = d.probe, reg = d.registration, phish = sh && sh.sites ? sh.sites.bad.length > 0 : null;
        const signs = d.signs.slice(); if (phish) signs.unshift(['bad', 'This site is on a public list of crypto phishing websites. Do not connect a wallet or type anything.']);
        const worst = signs.some(s => s[0] === 'bad') ? 'bad' : signs.some(s => s[0] === 'warn') || !pb.https ? 'wait' : 'ok';
        const age = reg && reg.registered ? Math.floor((Date.now() - Date.parse(reg.registered)) / 864e5) : null;
        const ageText = age === null ? 'Not available for this domain' : age < 60 ? age + ' days' : age < 730 ? Math.round(age / 30.4) + ' months' : (age / 365.25).toFixed(1) + ' years';
        out.replaceChildren(verdict(h, worst, worst === 'bad' ? '⚠ Danger signs found' : worst === 'wait' ? 'Be careful: warning signs found' : 'No warning signs found', h('p', null, worst === 'ok' ? 'None of the checks below raised a warning. That does not prove the site is honest: always type addresses yourself and never enter a seed phrase on any website.' : 'Read the points below before you trust this site.')),
          signs.length ? h('section', { class: 'card' }, h('h2', null, 'Warning signs'), h('ul', { class: 'rows' }, signs.map(([cls, text]) => h('li', { class: 'ind ' + cls }, h('div', null, text))))) : null,
          h('section', { class: 'card' }, h('h2', null, 'Checks'), h('table', { class: 'fees' }, h('tbody', null, [
            ['Website', d.host],
            ['HTTPS', pb.https ? '✓ Answers securely (status ' + pb.status + ')' : '✗ ' + (pb.error || 'No secure connection')],
            ['Certificate', pb.cert ? (pb.cert.valid ? '✓ Trusted' : '✗ Not trusted') + (pb.cert.matchesName ? '' : ', issued for a different name') + ' · issued by ' + (pb.cert.issuer || 'unknown') + ' · valid until ' + new Date(pb.cert.to).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—'],
            ['Security header (HSTS)', pb.https ? (pb.hsts ? '✓ Present' : 'Not set') : '—'],
            ['Redirects to', pb.redirect || 'No redirect'],
            ['Domain age', ageText + (reg && reg.registered ? ' (registered ' + new Date(reg.registered).toLocaleDateString(undefined, { dateStyle: 'medium' }) + ')' : '')],
            ['Registrar', reg && reg.registrar ? reg.registrar : '—'],
            ['Crypto phishing list', phish === null ? 'Not checked: the list was not available' : phish ? '⚠ Listed' : '✓ Not listed (' + sh.sites.size.toLocaleString('en-US') + ' sites, updated ' + when(sh.sites.read) + ')'],
            ['Browser threat list', d.safeBrowsing ? (d.safeBrowsing.matches.length ? '⚠ Listed' : '✓ Not listed') : d.threatListConfigured ? 'Could not be checked right now' : 'Not configured on this server']
          ].map(([k, v2]) => h('tr', null, h('th', null, k), h('td', null, v2))))), h('p', { class: 'sub' }, 'Checked ' + when(r.meta.fetchedAt) + '. Results are kept for 10 minutes.')));
      } catch (e) { out.replaceChildren(K.fail(e)); }
      go.disabled = false;
    } }, 'Check');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    show(K.back(), h('h1', null, 'Website safety checker'), h('p', { class: 'sub' }, 'Before you connect a wallet or type anything: Krutez connects to the site, reads its certificate, checks how old the domain is and looks it up in a public list of crypto phishing sites.'),
      h('section', { class: 'card' }, h('div', { class: 'row2' }, inp, go)), out,
      limits(h, 'HTTPS and a valid certificate only mean the connection is private. Scam sites have them too.', 'A site can be new, or on no list yet, and still be a scam. An old, unlisted site can still be hacked.', 'Krutez only visits the site\'s front page and never runs its code.', 'Real wallets and exchanges never ask for your seed phrase on a website.'),
      help(h, 'Type a website name or paste a link, then tap Check.', 'Look at the domain age, the phishing list result and any warning signs.'));
    if (pre) go.click();
  };

  // ---------- 27. Crypto scam education ----------
  // Kept as data so it is easy to update. Reviewed December 2026.
  const SCAMS = [
    ['Fake investment schemes', 'Someone promises fixed daily or weekly returns, often through a "trading bot", "mining plan" or "arbitrage". Early withdrawals may work, to win trust. Then fees appear, withdrawals stop and the site vanishes.', ['Guaranteed or very high returns', 'Pressure to invest more or bring friends', 'A fee or "tax" before you can withdraw'], ['No real investment guarantees returns. If you cannot withdraw without paying more, assume the money is gone and stop paying.']],
    ['Romance and "pig butchering"', 'A friendly stranger, often met by "wrong number" message or on a dating app, builds a relationship over weeks, then shows you a trading site where they are "making a fortune".', ['A new online friend who talks about crypto profits', 'A trading site or app you have never heard of', 'Small early wins shown on screen'], ['Never move money to a platform recommended by someone you have not met in person.']],
    ['Phishing', 'Emails, texts or ads that copy a wallet, exchange or Krutez and lead to a fake website that asks you to "verify", "sync" or "validate" your wallet.', ['Urgent messages about a locked or hacked account', 'Links instead of asking you to open the app yourself', 'Any request for a seed phrase or private key'], ['Type addresses yourself or use bookmarks. Check a link with the website safety checker.']],
    ['Fake wallet apps and extensions', 'Copies of real wallets in app stores, browser extension stores or search ads. They steal your seed phrase as soon as you type it.', ['Few downloads or reviews, odd developer name', 'A search ad above the real site', 'Asks you to "import" an existing seed phrase straight away'], ['Download wallets only from the maker\'s own website, reached by typing its address.']],
    ['Impersonation', 'Scammers pose as support staff, exchanges, famous people, government agencies or even friends whose accounts were hacked.', ['"Support" that contacts you first, on social media or chat apps', 'Verified-looking accounts with slight spelling changes', 'Requests to move coins to a "safe" wallet'], ['Real support never contacts you first and never asks for keys or for coins to be moved.']],
    ['Giveaway scams', '"Send 0.1 BTC and get 0.2 back." Often in fake live streams using videos of well-known people.', ['Doubling offers', 'A countdown or "limited spots"', 'Comments from accounts saying it worked'], ['Nobody gives away free bitcoin in exchange for bitcoin. Sending is never returned.']],
    ['Fake airdrops and tokens', 'Free tokens appear in your wallet, or a site offers to "claim" them. Claiming asks you to sign something that gives the scammer your coins.', ['Unknown tokens you did not buy', 'A site that asks you to connect and sign to claim', 'Bitcoin has no "airdrop" step that needs your keys'], ['Ignore tokens you did not expect. Never sign what you do not understand.']],
    ['Recovery scams', 'After a loss, "recovery experts", "hackers" or fake lawyers and police offer to get your money back for an upfront fee.', ['They find you after you post about a loss', 'Upfront fees, or payment in crypto', 'Claims they can "trace and reverse" transactions'], ['Bitcoin payments cannot be reversed. Report to the police and your country\'s fraud agency; they never charge a fee.']],
    ['Address swapping and poisoning', 'Malware changes a copied address to the attacker\'s, or a scammer sends a tiny payment from an address that looks like one you use, hoping you copy it from your history.', ['A look-alike address in your history', 'A tiny unexpected payment'], ['Check the start and end of every address before you send, and copy from the real source, not your history.']],
    ['Fake jobs and tasks', 'Paid "tasks" such as rating products or apps. You are asked to deposit crypto to unlock bigger tasks or your earnings.', ['A job offered by message with no interview', 'You must pay to earn'], ['A real job never asks you to pay in crypto.']]
  ];
  P.scams = async K => {
    const { h, show } = K;
    const q = h('input', { type: 'search', placeholder: 'Search scams, e.g. airdrop', 'aria-label': 'Search scams' }), box = h('div');
    const draw = () => {
      const v = q.value.trim().toLowerCase();
      const list = SCAMS.filter(s => !v || JSON.stringify(s).toLowerCase().includes(v));
      box.replaceChildren(...(list.length ? list.map(([t, body, signs, tip], i) => h('details', { class: 'card lesson', open: !v && i === 0 ? true : Boolean(v) }, h('summary', null, h('b', null, t)), h('p', null, body), h('h3', null, 'Warning signs'), h('ul', null, signs.map(s => h('li', null, s))), h('h3', null, 'Protect yourself'), tip.map(x => h('p', null, x)))) : [h('p', { class: 'empty' }, 'Nothing matches.')]));
    };
    q.addEventListener('input', draw);
    show(K.back(), h('h1', null, 'Crypto scam education'), h('p', { class: 'sub' }, 'The scams that cost people the most, how to spot them and what to do. If something feels rushed or too good to be true, stop.'),
      h('section', { class: 'card status wait' }, h('h2', null, 'The three rules'), h('ol', null, h('li', null, 'Never share your seed phrase or private key with anyone, for any reason.'), h('li', null, 'Nobody can guarantee returns, double your coins or reverse a payment.'), h('li', null, 'If they contacted you first and there is a rush, it is almost always a scam.'))),
      h('section', { class: 'card' }, q), box,
      h('section', { class: 'card' }, h('h2', null, 'If you were scammed'), h('ul', null, h('li', null, 'Stop sending money, including any "fees" to get it back.'), h('li', null, 'Move any remaining coins to a new wallet with a new seed phrase, if your seed phrase may have been seen.'), h('li', null, 'Save messages, addresses and transaction IDs, and report to your local police and national fraud agency.'), h('li', null, 'Tell the exchange you paid from; it may be able to flag the receiving account.'), h('li', null, 'Ignore anyone who offers to recover the money for a fee.'))),
      h('section', { class: 'card' }, h('h2', null, 'Check before you act'), h('div', { class: 'pager' }, h('a', { class: 'btn alt', href: '#/tools/site' }, 'Website safety checker'), h('a', { class: 'btn alt', href: '#/tools/risk' }, 'Address warnings'), h('a', { class: 'btn alt', href: '#/tools/checklist' }, 'Wallet security checklist'), h('a', { class: 'btn alt', href: '#/tools/learn' }, 'Bitcoin lessons'))));
    draw();
  };

  // ---------- 28. Wallet security checklist ----------
  const CHECK = [
    ['Seed phrase', [['seed-paper', 'My seed phrase is written on paper or metal, not in a photo, note app, email or cloud drive.'], ['seed-private', 'I have never typed my seed phrase into a website, chat or form.'], ['seed-two', 'I keep a second copy in a different safe place.'], ['seed-test', 'I have tested restoring my wallet from the seed phrase (with a small amount first).'], ['seed-pass', 'If I use a passphrase (25th word), it is backed up separately.']]],
    ['Hardware wallet', [['hw-own', 'Savings are on a hardware wallet, not on an exchange or phone app.'], ['hw-source', 'I bought it from the maker directly, and it came sealed with no seed phrase included.'], ['hw-screen', 'I check every address and amount on the device\'s own screen before approving.'], ['hw-pin', 'It has a PIN, and the device firmware is up to date.']]],
    ['Two-factor authentication', [['2fa-exchange', 'Every exchange account uses two-factor authentication.'], ['2fa-app', 'I use an authenticator app or security key, not text messages.'], ['2fa-email', 'My email account has strong two-factor authentication too.'], ['2fa-backup', 'Two-factor backup codes are stored offline.']]],
    ['Phishing protection', [['ph-bookmark', 'I reach wallets and exchanges from bookmarks, not links or search ads.'], ['ph-support', 'I know real support never messages first or asks for my seed phrase.'], ['ph-check', 'I check unfamiliar sites with a website checker before connecting a wallet.']]],
    ['Backups', [['bk-where', 'Someone I trust knows my coins exist and how to find the instructions.'], ['bk-plan', 'I have an inheritance plan that does not reveal the seed phrase early.'], ['bk-descriptor', 'For multisig, I have backed up the wallet setup file (descriptor) as well as each seed.']]],
    ['Device security', [['dev-lock', 'My phone and computer have a screen lock and disk encryption.'], ['dev-apps', 'I install apps only from official stores or the maker\'s site.'], ['dev-remote', 'I never let anyone control my screen remotely for "help".'], ['dev-clip', 'I watch for address swapping: I compare addresses after pasting.']]],
    ['Software updates', [['up-os', 'My phone, computer and browser update automatically.'], ['up-wallet', 'My wallet apps are up to date, from the official source.']]],
    ['Transaction verification', [['tx-check', 'I check the first and last characters of every address before sending.'], ['tx-test', 'For a large payment to a new address, I send a small test first.'], ['tx-fee', 'I check the fee before sending, and know unconfirmed payments can be replaced.'], ['tx-urgent', 'I never send because someone says it is urgent.']]]
  ];
  P.checklist = async K => {
    const { h, show } = K;
    let done = store.get('checklist', {});
    const total = CHECK.reduce((a, [, items]) => a + items.length, 0);
    const bar = h('div', { class: 'meter ok' }, h('i')), count = h('p', { 'aria-live': 'polite' });
    const upd = () => { const n = Object.keys(done).filter(k => done[k]).length; bar.firstChild.style.width = (n / total * 100) + '%'; count.textContent = n + ' of ' + total + ' done' + (n === total ? '. Excellent.' : '.'); };
    const sections = CHECK.map(([title, items]) => h('section', { class: 'card' }, h('h2', null, title), items.map(([k, text]) => { const cb = h('input', { type: 'checkbox', checked: Boolean(done[k]) }); cb.addEventListener('change', () => { done[k] = cb.checked; store.set('checklist', done); upd(); }); return h('label', { class: 'check big' }, cb, ' ', text); })));
    show(K.back(), h('h1', null, 'Wallet security checklist'), h('p', { class: 'sub' }, 'Tick what you already do. Progress is saved only in this browser; nothing is sent to Krutez.'),
      h('section', { class: 'card' }, bar, count, h('button', { type: 'button', class: 'alt small', onclick: () => { if (!confirm('Clear all ticks?')) return; done = {}; store.set('checklist', done); sections.forEach(s => s.querySelectorAll('input').forEach(i => { i.checked = false; })); upd(); } }, 'Start again')),
      ...sections, h('p', null, h('a', { href: '#/tools/backup' }, 'Plan backups and inheritance →')));
    upd();
  };

  window.KXT.LIST.push(
    ['validate', 'Bitcoin address validation', 'Checks format and checksum, and explains what validation proves.'],
    ['risk', 'Suspicious address warnings', 'Is an address on the public sanctions list? Source and date shown.'],
    ['txrisk', 'Transaction risk information', 'Confirmations, fee, dust and listed addresses in one view.'],
    ['site', 'Website safety checker', 'HTTPS, certificate, domain age and phishing list, before you trust a site.'],
    ['scams', 'Crypto scam education', 'The common scams, their warning signs and how to protect yourself.'],
    ['checklist', 'Wallet security checklist', 'Seed phrase, hardware wallet, 2FA and more. Saved in your browser.']
  );
})();
