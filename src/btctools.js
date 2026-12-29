// Krutez Bitcoin tools that run only in the browser: signed-message checks and Lightning invoice reading.
// Nothing here talks to a server. Built into /btc-tools.js with esbuild (see build.sh).
import { secp256k1, schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';

// ---------- bytes ----------
const enc = new TextEncoder();
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => { if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('hex'); return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16)); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; };
const u64 = n => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; };
const varint = n => n < 0xfd ? Uint8Array.of(n) : n <= 0xffff ? Uint8Array.of(0xfd, n & 255, n >> 8) : cat(Uint8Array.of(0xfe), u32(n));
const varstr = b => cat(varint(b.length), b);
const dsha = b => sha256(sha256(b));
const hash160 = b => ripemd160(sha256(b));
const tagged = (tag, ...m) => { const t = sha256(enc.encode(tag)); return sha256(cat(t, t, ...m)); };

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const unb64 = s => {
  const t = String(s).replace(/\s+/g, '');
  if (!t || t.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) throw new Problem('The signature is not valid base64 text. Copy it again, exactly as your wallet shows it.');
  const out = []; let buf = 0, bits = 0;
  for (const c of t.replace(/=+$/, '')) { buf = (buf << 6) | B64.indexOf(c); bits += 6; if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); } }
  return Uint8Array.from(out);
};

class Problem extends Error {}

// ---------- addresses ----------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const unb58check = s => {
  let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) return null; n = n * 58n + BigInt(i); }
  const body = []; while (n > 0n) { body.unshift(Number(n & 255n)); n >>= 8n; }
  let z = 0; while (s[z] === '1') z++;
  const b = Uint8Array.from([...Array(z).fill(0), ...body]);
  if (b.length < 5) return null;
  const p = b.slice(0, -4); return same(dsha(p).slice(0, 4), b.slice(-4)) ? p : null;
};
const b58check = p => {
  const b = cat(p, dsha(p).slice(0, 4)); let n = 0n; for (const x of b) n = n * 256n + BigInt(x);
  let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x) break; s = '1' + s; } return s;
};
const CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const polymod = v => { let c = 1; for (const x of v) { const t = c >>> 25; c = ((c & 0x1ffffff) << 5) ^ x; [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => { if ((t >> i) & 1) c ^= g; }); } return c >>> 0; };
const hrpx = h => [...[...h].map(c => c.charCodeAt(0) >> 5), 0, ...[...h].map(c => c.charCodeAt(0) & 31)];
const convert = (data, from, to, pad) => {
  let acc = 0, bits = 0; const out = [], max = (1 << to) - 1;
  for (const v of data) { acc = ((acc << from) | v) & 0xffffff; bits += from; while (bits >= to) { bits -= to; out.push((acc >> bits) & max); } }
  if (pad) { if (bits) out.push((acc << (to - bits)) & max); } else if (bits >= from || ((acc << (to - bits)) & max)) return null;
  return out;
};
// Any bech32 or bech32m string. limit is 90 for addresses; Lightning invoices are longer.
const unbech = (s, limit = 90) => {
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return null;
  s = s.toLowerCase(); const p = s.lastIndexOf('1');
  if (p < 1 || p + 7 > s.length || s.length > limit) return null;
  const hrp = s.slice(0, p), d = [...s.slice(p + 1)].map(c => CH.indexOf(c));
  if (d.includes(-1) || [...hrp].some(c => c.charCodeAt(0) < 33 || c.charCodeAt(0) > 126)) return null;
  const pm = polymod([...hrpx(hrp), ...d]);
  return { hrp, data: d.slice(0, -6), variant: pm === 1 ? 'bech32' : pm === 0x2bc830a3 ? 'bech32m' : null };
};
const bech = (hrp, data, m) => { const v = [...hrpx(hrp), ...data, 0, 0, 0, 0, 0, 0], pm = polymod(v) ^ (m ? 0x2bc830a3 : 1); return hrp + '1' + [...data, ...[0, 1, 2, 3, 4, 5].map(i => (pm >> (5 * (5 - i))) & 31)].map(x => CH[x]).join(''); };
const segwitAddr = (ver, prog, hrp = 'bc') => bech(hrp, [ver, ...convert(prog, 8, 5, true)], ver > 0);

// What kind of Bitcoin address this is, and the script that locks coins to it.
function readAddress(a) {
  const s = String(a || '').trim();
  if (/^(bc1|tb1|bcrt1)/i.test(s)) {
    const d = unbech(s); if (!d || !['bc', 'tb', 'bcrt'].includes(d.hrp) || !d.data.length) return null;
    const ver = d.data[0], prog = convert(d.data.slice(1), 5, 8, false);
    if (!prog || ver > 16 || prog.length < 2 || prog.length > 40) return null;
    if ((ver === 0) !== (d.variant === 'bech32') || !d.variant) return null;
    const p = Uint8Array.from(prog);
    const type = ver === 0 ? (p.length === 20 ? 'p2wpkh' : p.length === 32 ? 'p2wsh' : null) : ver === 1 && p.length === 32 ? 'p2tr' : 'future';
    if (!type) return null;
    return { type, test: d.hrp !== 'bc', program: p, script: cat(Uint8Array.of(ver ? 0x50 + ver : 0, p.length), p), address: s.toLowerCase() };
  }
  const p = unb58check(s); if (!p || p.length !== 21) return null;
  const v = p[0], h = p.slice(1);
  if (v === 0 || v === 111) return { type: 'p2pkh', test: v === 111, program: h, script: cat(Uint8Array.of(0x76, 0xa9, 20), h, Uint8Array.of(0x88, 0xac)), address: s };
  if (v === 5 || v === 196) return { type: 'p2sh', test: v === 196, program: h, script: cat(Uint8Array.of(0xa9, 20), h, Uint8Array.of(0x87)), address: s };
  return null;
}

// ---------- signed messages ----------
// Legacy signatures (BIP-137 / Bitcoin Core signmessage): 65 bytes, first byte says how to rebuild the key.
const legacyHash = m => dsha(cat(varstr(enc.encode('\x18Bitcoin Signed Message:\n')), varstr(enc.encode(m))));
function verifyLegacy(addr, message, sig) {
  const head = sig[0];
  if (head < 27 || head > 42) throw new Problem('This signature has a header byte Bitcoin wallets do not use.');
  const rec = (head - 27) & 3, compressed = head >= 31;
  let pub;
  try { pub = secp256k1.Signature.fromBytes(sig.slice(1), 'compact').addRecoveryBit(rec).recoverPublicKey(legacyHash(message)).toBytes(compressed); }
  catch { return { ok: false, why: 'The signature does not belong to this message.' }; }
  const h = hash160(pub);
  let ok = false, how = '';
  if (addr.type === 'p2pkh') { ok = same(h, addr.program); how = 'legacy signature'; }
  else if (addr.type === 'p2sh' && compressed) { ok = same(hash160(cat(Uint8Array.of(0, 20), h)), addr.program); how = 'legacy signature (wrapped SegWit)'; }
  else if (addr.type === 'p2wpkh' && compressed) { ok = same(h, addr.program); how = 'legacy signature (SegWit)'; }
  else if (addr.type === 'p2tr') return { ok: false, why: 'Taproot addresses (bc1p…) can only be proven with a BIP-322 signature, not this older kind.' };
  return ok ? { ok: true, method: how, publicKey: hex(pub) } : { ok: false, why: 'The signature is valid maths, but it was made by a different key than this address.' };
}

// BIP-322 "simple": the signature is the witness of a virtual transaction that spends from the address.
const msgHash = m => tagged('BIP0322-signed-message', enc.encode(m));
const ZERO32 = new Uint8Array(32);
function toSpend(script, message) {
  return cat(u32(0), Uint8Array.of(1), ZERO32, u32(0xffffffff), varstr(cat(Uint8Array.of(0, 32), msgHash(message))), u32(0),
    Uint8Array.of(1), u64(0), varstr(script), u32(0));
}
const txid = raw => dsha(raw).reverse();
function toSignNoWit(spendId) { // the virtual transaction, without its witness, so its id is comparable to the BIP's vectors
  return cat(u32(0), Uint8Array.of(1), spendId.slice().reverse(), u32(0), Uint8Array.of(0), u32(0), Uint8Array.of(1), u64(0), varstr(Uint8Array.of(0x6a)), u32(0));
}
function readWitness(b) {
  let i = 0; const rd = () => { const x = b[i++]; if (x === undefined) throw new Problem('The signature is cut short.'); if (x < 0xfd) return x; if (x === 0xfd) { const v = b[i] | (b[i + 1] << 8); i += 2; return v; } throw new Problem('The signature is too large.'); };
  const n = rd(), items = [];
  for (let k = 0; k < n; k++) { const l = rd(); if (i + l > b.length) throw new Problem('The signature is cut short.'); items.push(b.slice(i, i + l)); i += l; }
  if (i !== b.length) throw new Problem('The signature has extra bytes at the end.');
  return items;
}
function sighashV0(spendId, scriptCode, type) { // BIP-143, one input, one OP_RETURN output, all amounts zero
  const outpoint = cat(spendId.slice().reverse(), u32(0));
  const pre = cat(u32(0), dsha(outpoint), dsha(u32(0)), outpoint, varstr(scriptCode), u64(0), u32(0), dsha(cat(u64(0), varstr(Uint8Array.of(0x6a)))), u32(0), u32(type));
  return dsha(pre);
}
function sighashTaproot(spendId, script, type) { // BIP-341 key-path spend, no annex
  const outpoint = cat(spendId.slice().reverse(), u32(0));
  const base = type & 0x80 ? null : cat(sha256(outpoint), sha256(u64(0)), sha256(varstr(script)), sha256(u32(0)));
  if (type & 0x80) throw new Problem('This signature uses a signing mode BIP-322 does not allow.');
  const outs = (type & 3) === 2 || (type & 3) === 3 ? new Uint8Array(0) : sha256(cat(u64(0), varstr(Uint8Array.of(0x6a))));
  return tagged('TapSighash', Uint8Array.of(0, type), u32(0), u32(0), base, outs, Uint8Array.of(0), u32(0));
}
const derSig = s => { const type = s[s.length - 1]; return { der: s.slice(0, -1), type }; };
function verify322(addr, message, wit) {
  const spend = txid(toSpend(addr.script, message));
  if (addr.type === 'p2wpkh' || addr.type === 'p2sh') {
    if (wit.length !== 2 || wit[1].length !== 33) return { ok: false, why: addr.type === 'p2sh' ? 'Only single-key wrapped SegWit (3…) addresses can be checked here.' : 'This is not a single-key SegWit signature.' };
    const pub = wit[1], h = hash160(pub);
    if (addr.type === 'p2sh' && !same(hash160(cat(Uint8Array.of(0, 20), h)), addr.program)) return { ok: false, why: 'The key in this signature does not belong to this address.' };
    if (addr.type === 'p2wpkh' && !same(h, addr.program)) return { ok: false, why: 'The key in this signature does not belong to this address.' };
    const { der, type } = derSig(wit[0]);
    if (type !== 1) return { ok: false, why: 'BIP-322 signatures must sign everything (SIGHASH_ALL).' };
    const hash = sighashV0(spend, cat(Uint8Array.of(0x76, 0xa9, 20), h, Uint8Array.of(0x88, 0xac)), 1);
    let ok = false; try { ok = secp256k1.verify(der, hash, pub, { prehash: false, format: 'der', lowS: false }); } catch {}
    return ok ? { ok: true, method: 'BIP-322 signature', publicKey: hex(pub) } : { ok: false, why: 'The signature does not match this message and address.' };
  }
  if (addr.type === 'p2tr') {
    if (wit.length !== 1 || (wit[0].length !== 64 && wit[0].length !== 65)) return { ok: false, why: 'Only Taproot key signatures can be checked here, not script spends.' };
    const s = wit[0], type = s.length === 65 ? s[64] : 0;
    if (s.length === 65 && type === 0) return { ok: false, why: 'This signature is not encoded correctly.' };
    if (![0, 1].includes(type)) return { ok: false, why: 'BIP-322 signatures must sign everything.' };
    let ok = false; try { ok = schnorr.verify(s.slice(0, 64), sighashTaproot(spend, addr.script, type), addr.program); } catch {}
    return ok ? { ok: true, method: 'BIP-322 signature (Taproot)', publicKey: hex(addr.program) } : { ok: false, why: 'The signature does not match this message and address.' };
  }
  return { ok: false, why: addr.type === 'p2wsh' ? 'Multi-signature and script addresses (long bc1q…) need a full BIP-322 proof, which this tool does not check yet.' : 'This address type cannot be checked here.' };
}

// Check a signed message. Accepts legacy (65-byte) signatures and BIP-322 simple signatures, with or without the "smp" prefix.
function verifyMessage(address, message, signature) {
  const addr = readAddress(address);
  if (!addr) return { ok: false, why: 'That is not a valid Bitcoin address. Check every character.' };
  if (addr.test) return { ok: false, why: 'This is a test-network address, not real Bitcoin.' };
  let s = String(signature || '').trim();
  if (!s) return { ok: false, why: 'Paste the signature.' };
  if (/^(ful|pof)/.test(s)) return { ok: false, why: 'This is a full BIP-322 proof. This tool checks simple signatures, which is what most wallets make.' };
  const simple = s.startsWith('smp'); if (simple) s = s.slice(3);
  let b; try { b = unb64(s); } catch (e) { return { ok: false, why: e.message }; }
  try {
    if (!simple && b.length === 65 && b[0] >= 27 && b[0] <= 42) return { ...verifyLegacy(addr, String(message), b), type: addr.type };
    return { ...verify322(addr, String(message), readWitness(b)), type: addr.type };
  } catch (e) { return { ok: false, why: e instanceof Problem ? e.message : 'The signature could not be read.' }; }
}

// ---------- Lightning invoices (BOLT 11) ----------
const NETS = { bc: 'Bitcoin', tb: 'Bitcoin testnet', tbs: 'Bitcoin signet', bcrt: 'Bitcoin regtest' };
const MULT = { m: 100000000n, u: 100000n, n: 100n }; // millisatoshis per unit of 1
const toInt = g => g.reduce((n, x) => n * 32 + x, 0);
function decodeInvoice(text) {
  let s = String(text || '').trim();
  if (/^lightning:/i.test(s)) s = s.slice(10);
  if (/^lnurl/i.test(s)) throw new Problem('This is an LNURL code, not an invoice. Open it in a Lightning wallet to get the invoice.');
  if (/^lno1/i.test(s)) throw new Problem('This is a BOLT 12 offer. This tool reads BOLT 11 invoices (they start with lnbc).');
  const d = unbech(s, 7089);
  if (!d || d.variant !== 'bech32') throw new Problem('This is not a valid Lightning invoice. A character may be wrong or missing.');
  const m = d.hrp.match(/^ln(bcrt|tbs|bc|tb)(\d*)([munp]?)$/);
  if (!m) throw new Problem('This does not start like a Lightning invoice (lnbc…).');
  let msat = null;
  if (m[2]) {
    if (m[2].length > 1 && m[2][0] === '0') throw new Problem('The amount in this invoice is written wrongly.');
    const v = BigInt(m[2]);
    if (!m[3]) msat = v * 100000000000n;
    else if (m[3] === 'p') { if (v % 10n) throw new Problem('The amount in this invoice is smaller than a millisatoshi.'); msat = v / 10n; }
    else msat = v * MULT[m[3]];
  } else if (m[3]) throw new Problem('The amount in this invoice is written wrongly.');
  const data = d.data;
  if (data.length < 7 + 104) throw new Problem('This invoice is too short.');
  const sig5 = data.slice(-104), body = data.slice(0, -104);
  const out = { network: NETS[m[1]], mainnet: m[1] === 'bc', amountMsat: msat === null ? null : msat.toString(), timestamp: toInt(body.slice(0, 7)), expiry: 3600, minFinalCltv: 18, fallbacks: [], routes: 0, features: [] };
  let i = 7; const seen = {};
  const FIXED = { 1: 52, 16: 52, 23: 52, 19: 53 };
  while (i < body.length) {
    if (i + 3 > body.length) throw new Problem('This invoice is cut short.');
    const t = body[i], len = body[i + 1] * 32 + body[i + 2], f = body.slice(i + 3, i + 3 + len);
    if (f.length !== len) throw new Problem('This invoice is cut short.');
    i += 3 + len;
    seen[t] = (seen[t] || 0) + 1;
    if (FIXED[t] && len !== FIXED[t]) throw new Problem('A field in this invoice has the wrong length, so it is broken. Do not pay it.');
    const bytes = () => { const r = convert(f, 5, 8, false) || convert(f, 5, 8, true).slice(0, Math.floor(len * 5 / 8)); return Uint8Array.from(r); };
    switch (t) {
      case 1: out.paymentHash = hex(bytes()); break;
      case 16: out.paymentSecret = hex(bytes()); break;
      case 13: if (out.description === undefined) { try { out.description = new TextDecoder('utf-8', { fatal: true }).decode(bytes()); } catch { throw new Problem('The description in this invoice is not valid text.'); } } break;
      case 23: out.descriptionHash = hex(bytes()); break;
      case 19: out.payee = hex(bytes()); break;
      case 6: out.expiry = toInt(f); break;
      case 24: out.minFinalCltv = toInt(f); break;
      case 3: out.routes++; break;
      case 5: { // feature bits, lowest bit last
        const bits = []; f.slice().reverse().forEach((g, k) => { for (let j = 0; j < 5; j++) if ((g >> j) & 1) bits.push(k * 5 + j); });
        const KNOWN = { 8: 'Variable-size onion', 14: 'Payment secret', 16: 'Multi-part payments', 24: 'Route blinding', 48: 'Payment metadata' };
        const bad = bits.filter(b => b % 2 === 0 && !KNOWN[b]);
        if (bad.length) throw new Problem('This invoice needs a feature (bit ' + bad[0] + ') that wallets do not know yet. Do not pay it.');
        out.features = [...new Set(bits.map(b => KNOWN[b - (b % 2)]).filter(Boolean))];
        break;
      }
      case 9: {
        const v = f[0], p = Uint8Array.from(convert(f.slice(1), 5, 8, false) || []), hrp = m[1] === 'bc' ? 'bc' : m[1] === 'bcrt' ? 'bcrt' : 'tb';
        if (v === 17 && p.length === 20) out.fallbacks.push(b58check(cat(Uint8Array.of(m[1] === 'bc' ? 0 : 111), p)));
        else if (v === 18 && p.length === 20) out.fallbacks.push(b58check(cat(Uint8Array.of(m[1] === 'bc' ? 5 : 196), p)));
        else if (v <= 16 && p.length >= 2 && p.length <= 40) out.fallbacks.push(segwitAddr(v, p, hrp));
        break;
      }
      default: break;
    }
  }
  if (seen[1] !== 1) throw new Problem(seen[1] ? 'This invoice has more than one payment hash, so it is broken. Do not pay it.' : 'This invoice has no payment hash, so it cannot be paid.');
  if (seen[16] !== 1) throw new Problem(seen[16] ? 'This invoice has more than one payment secret, so it is broken. Do not pay it.' : 'This invoice has no payment secret. Wallets today refuse invoices without one.');
  if (!seen[13] === !seen[23]) throw new Problem(seen[13] ? 'This invoice has both a description and a description hash. It must have only one.' : 'This invoice has no description, which every invoice must have.');
  // The signature covers the human-readable part and the data, packed into bytes.
  const sig = Uint8Array.from(convert(sig5, 5, 8, false) || []);
  if (sig.length !== 65 || sig[64] > 3) throw new Problem('The signature in this invoice is broken.');
  const signed = sha256(cat(enc.encode(d.hrp), Uint8Array.from(convert(body, 5, 8, true))));
  let rs; try { rs = secp256k1.Signature.fromBytes(sig.slice(0, 64), 'compact'); } catch { throw new Problem('The signature in this invoice is broken.'); }
  if (out.payee) {
    let ok = false; try { ok = secp256k1.verify(sig.slice(0, 64), signed, unhex(out.payee), { prehash: false, lowS: true }); } catch {}
    if (!ok) throw new Problem('The signature does not match the node named in this invoice. Do not pay it.');
    out.signedBy = 'named';
  } else {
    try { out.payee = hex(rs.addRecoveryBit(sig[64]).recoverPublicKey(signed).toBytes(true)); } catch { throw new Problem('The signature in this invoice is broken.'); }
    out.signedBy = 'recovered';
  }
  out.expiresAt = out.timestamp + out.expiry;
  return out;
}

export { verifyMessage, decodeInvoice, readAddress, segwitAddr, Problem, hex, unhex, msgHash, toSpend, toSignNoWit, txid, legacyHash, b58check };
