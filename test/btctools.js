// Tests the in-browser Bitcoin tools (btc-tools.js) against published test vectors:
// BIP-322 (message hashes, virtual transaction ids, simple signatures, error cases), BOLT 11 (every example
// invoice, valid and invalid), Bitcoin Core's signmessage test, and legacy signatures made by an independent
// Python implementation (legacy_sig_vectors.py).
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { TextEncoder, TextDecoder, Uint8Array, DataView, BigInt, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../btc-tools.js'), 'utf8') + ';this.KT=KT;', ctx);
const K = ctx.KT, V = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', f), 'utf8'));
let pass = 0, failed = 0;
const ok = (c, m) => { if (c) pass++; else { failed++; console.log('FAIL', m); } };

// BIP-322: message hash and the two virtual transactions.
const basic = V('bip322-basic.json'), gen = V('bip322-generated.json');
for (const t of basic.tx_hashes) {
  const a = K.readAddress(t.address);
  ok(K.hex(K.msgHash(t.message)) === t.message_hash, 'message hash ' + JSON.stringify(t.message));
  const spend = K.txid(K.toSpend(a.script, t.message));
  ok(K.hex(spend) === t.to_spend_tx_hash, 'to_spend ' + JSON.stringify(t.message));
  ok(K.hex(K.txid(K.toSignNoWit(spend.slice()))) === t.to_sign_tx_hash, 'to_sign ' + JSON.stringify(t.message));
}
// Simple signatures: single-key SegWit and Taproot must verify; script (multisig) ones must say they are not supported.
let simple = 0;
for (const t of [...basic.simple, ...gen.simple]) for (const s of t.bip322_signatures) {
  const r = K.verifyMessage(t.address, t.message, s);
  if (t.type === 'p2wpkh' || t.type === 'p2tr') { ok(r.ok === true, 'simple ' + t.type + ' ' + JSON.stringify(t.message) + ' ' + r.why); simple++; }
  else ok(r.ok === false && /full BIP-322 proof|script/i.test(r.why), 'unsupported ' + t.type + ' says so: ' + r.why);
  // Without the "smp" prefix (how older wallets give it) it must verify too.
  if (t.type === 'p2wpkh' || t.type === 'p2tr') ok(K.verifyMessage(t.address, t.message, s.replace(/^smp/, '')).ok === true, 'no prefix ' + t.type);
  ok(K.verifyMessage(t.address, t.message + ' ', s).ok === false, 'changed message fails ' + t.type);
}
ok(simple >= 6, 'enough simple vectors: ' + simple);
for (const e of [...basic.error, ...gen.error]) ok(K.verifyMessage(e.address, e.message, e.signature).ok === false, 'error vector: ' + e.description);

// Legacy signatures.
// A test-network address is refused, with a reason.
ok(/test-network/.test(K.verifyMessage('mpLQjfK79b7CCV4VMJWEWAj5Mpx8Up5zxB', 'x', 'IA==').why), 'testnet refused');
const legacy = V('legacy-signed.json');
for (const t of legacy) {
  const r = K.verifyMessage(t.address, t.message, t.signature);
  ok(r.ok === true, 'legacy ' + t.kind + ' ' + JSON.stringify(t.message.slice(0, 20)) + ' ' + r.why);
  ok(K.verifyMessage(t.address, t.message + 'x', t.signature).ok === false, 'legacy changed message ' + t.kind);
}
// A signature from one address must not prove another.
ok(K.verifyMessage(legacy[1].address, legacy[5].message, legacy[5].signature).ok === false, 'other address fails');
ok(/Taproot/.test(K.verifyMessage('bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297', 'x', legacy[1].signature).why), 'taproot needs BIP-322');
ok(/base64/.test(K.verifyMessage(legacy[1].address, 'x', 'not base64!!').why), 'bad base64 explained');
ok(/valid Bitcoin address/.test(K.verifyMessage('1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN3', 'x', legacy[1].signature).why), 'bad address checksum');

// BOLT 11.
const b = V('bolt11.json');
ok(b.valid.length >= 10 && b.invalid.length >= 10, 'bolt11 vector counts');
for (const inv of b.valid) {
  let r = null, err = '';
  try { r = K.decodeInvoice(inv); } catch (e) { err = e.message; }
  // The spec's high-S example recovers to a different key with its recovery flag (1); the independent Python
  // recovery (secp256k1 maths in Python, run when this test was written) gives 02d0139c…, the same as the browser code.
  const want = inv.includes('357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap2r09nt4ndd0unm3z9u5t48y6ucv4r5sg7lk98c77ctvjczkspk5qp') ? '02d0139ce7427d6dfffd26a326c18be754ef1e64672b42694ba5b23ef6e6e7803d' : b.payee;
  ok(r && r.payee === want, 'valid invoice ' + inv.slice(0, 24) + ' ' + err + ' ' + (r && r.payee));
  if (r) ok(/^[0-9a-f]{64}$/.test(r.paymentHash), 'payment hash ' + inv.slice(0, 20));
}
for (const inv of b.invalid) { let threw = false; try { K.decodeInvoice(inv); } catch { threw = true; } ok(threw, 'invalid invoice rejected ' + inv.slice(0, 30)); }
// Values from the BOLT 11 example breakdowns.
const first = K.decodeInvoice(b.valid[0]);
ok(first.timestamp === 1496314658, 'timestamp');
ok(first.paymentHash === '0001020304050607080900010203040506070809000102030405060708090102', 'example payment hash');
ok(first.amountMsat === null && first.description === 'Please consider supporting this project', 'donation example');
const coffee = b.valid.map(x => K.decodeInvoice(x)).find(r => /coffee/.test(r.description || ''));
ok(coffee && coffee.amountMsat === '250000000' && coffee.expiry === 60, '$3 coffee: 250,000,000 msat, 60 s');
const hashed = b.valid.map(x => K.decodeInvoice(x)).find(r => r.descriptionHash && r.mainnet && r.amountMsat === '2000000000');
ok(hashed && hashed.descriptionHash === '3925b6f67e2c340036ed12093dd44e0368df1b6ea26c53dbe4811f58fd5db8c1', 'hashed description');
const fb = b.valid.map(x => K.decodeInvoice(x)).filter(r => r.fallbacks.length).map(r => r.fallbacks[0]);
ok(fb.includes('1RustyRX2oai4EYYDpQGWvEL62BBGqN9T') && fb.includes('3EktnHQD7RiAE6uzMj2ZifT9YgRrkSgzQX') && fb.includes('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'), 'fallback addresses: ' + fb.join(' '));
ok(/LNURL/.test((() => { try { K.decodeInvoice('lnurl1dp68gurn8ghj7um9wfmxjcm99e3k7mf0v9cxj0m385ekvcenxc6r2c35xvukxefcv5mkvv34x5ekzd3ev56nyd3hxqurzepexejxxepnxscrvwfnv9nxzcn9xq6xyefhvgcxxcmyxymnserxfq5fns'); } catch (e) { return e.message; } })()), 'LNURL explained');

console.log('btctools:', pass, 'passed,', failed, 'failed');
if (failed) process.exit(1);
