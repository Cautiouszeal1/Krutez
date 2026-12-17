// Address checks shared by the website and the server. No network, no secrets.
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', B32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
export const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
export const unhex = s => { s = s.replace(/^0x/i, ''); if (s.length % 2 || !/^[0-9a-f]*$/i.test(s)) throw Error('hex'); return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16)); };
export const b58decode = s => {
  if (!s || s.length > 120) return null;
  const out = [0];
  for (const c of s) { let v = B58.indexOf(c); if (v < 0) return null; for (let i = 0; i < out.length; i++) { v += out[i] * 58; out[i] = v & 255; v >>= 8; } while (v) { out.push(v & 255); v >>= 8; } }
  let z = 0; while (s[z] === '1') z++;
  let n = out.length; while (n && !out[n - 1]) n--;
  return Uint8Array.from([...Array(z).fill(0), ...out.slice(0, n).reverse()]);
};
export const b58encode = b => {
  const d = []; for (const x of b) { let v = x; for (let i = 0; i < d.length; i++) { v += d[i] * 256; d[i] = v % 58; v = Math.floor(v / 58); } while (v) { d.push(v % 58); v = Math.floor(v / 58); } }
  let z = 0; while (z < b.length && !b[z]) z++;
  return '1'.repeat(z) + d.reverse().map(i => B58[i]).join('');
};
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const b58check = s => { const d = b58decode(s); if (!d || d.length < 5) return null; const p = d.slice(0, -4); return same(sha256(sha256(p)).slice(0, 4), d.slice(-4)) ? p : null; };
export const toB58check = p => b58encode(Uint8Array.from([...p, ...sha256(sha256(Uint8Array.from(p))).slice(0, 4)]));
const poly = v => { let c = 1; for (const x of v) { const t = c >>> 25; c = ((c & 0x1ffffff) << 5) ^ x; [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => { if ((t >> i) & 1) c ^= g; }); } return c >>> 0; };
const hrpx = h => [...[...h].map(c => c.charCodeAt(0) >> 5), 0, ...[...h].map(c => c.charCodeAt(0) & 31)];
const regroup = (d, f, t, pad) => { let a = 0, n = 0; const o = [], m = (1 << t) - 1; for (const v of d) { a = ((a << f) | v) & 0xfffff; n += f; while (n >= t) { n -= t; o.push((a >> n) & m); } } if (pad) { if (n) o.push((a << (t - n)) & m); } else if (n >= f || ((a << (t - n)) & m)) return null; return o; };
/* a Bitcoin segwit address, or null */
export const segwit = s => {
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return null;
  s = s.toLowerCase(); if (!s.startsWith('bc1') || s.length > 90) return null;
  const d = [...s.slice(3)].map(c => B32.indexOf(c)); if (d.length < 8 || d.includes(-1)) return null;
  const k = poly([...hrpx('bc'), ...d]), v = d[0];
  if (v > 16 || k !== (v === 0 ? 1 : 0x2bc830a3)) return null;
  const p = regroup(d.slice(1, -6), 5, 8, false);
  if (!p || p.length < 2 || p.length > 40 || (v === 0 && p.length !== 20 && p.length !== 32) || (v === 1 && p.length !== 32)) return null;
  return { version: v, program: Uint8Array.from(p) };
};
export const toSegwit = (v, p) => { const d = [v, ...regroup(p, 8, 5, true)], k = poly([...hrpx('bc'), ...d, 0, 0, 0, 0, 0, 0]) ^ (v ? 0x2bc830a3 : 1); return 'bc1' + [...d, ...[0, 1, 2, 3, 4, 5].map(i => (k >> (5 * (5 - i))) & 31)].map(x => B32[x]).join(''); };
export const toChecksum = a => { const l = a.slice(2).toLowerCase(), h = hex(keccak_256(new TextEncoder().encode(l))); return '0x' + [...l].map((c, i) => parseInt(h[i], 16) > 7 ? c.toUpperCase() : c).join(''); };
/* {ok, chain, kind, why} for any address-like text */
export const readAddress = raw => {
  const s = String(raw || '').trim(), no = (chain, why) => ({ ok: false, chain, why, address: s });
  if (/^bc1/i.test(s)) { const w = segwit(s); if (!w) return no('Bitcoin', 'The built-in check code does not match, so at least one character is wrong.'); return { ok: true, chain: 'Bitcoin', kind: w.version === 1 ? 'Taproot' : w.version === 0 ? 'SegWit' : 'Future type', address: s.toLowerCase() }; }
  if (/^(tb1|bcrt1|[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$)/.test(s)) { if (/^tb1|^bcrt1/.test(s) || b58check(s)) return no('Bitcoin', 'This is a test-network address. Real Bitcoin sent here is lost.'); }
  if (/^0x/i.test(s)) {
    if (!/^0x[0-9a-f]{40}$/i.test(s)) return no('Ethereum', /^0x[0-9a-f]{64}$/i.test(s) ? 'This has 64 characters, so it is a transaction ID or a private key, not an address.' : 'An Ethereum address has exactly 40 letters and numbers after 0x.');
    const b = s.slice(2), mixed = b !== b.toLowerCase() && b !== b.toUpperCase();
    if (mixed && toChecksum(s) !== '0x' + b) return no('Ethereum', 'The capital letters do not match the built-in check, so at least one character is wrong.');
    return { ok: true, chain: 'Ethereum', kind: mixed ? 'Checked by its capital letters' : 'No built-in check, because it is all one case', weak: !mixed, address: '0x' + b };
  }
  if (/^[13]/.test(s) && s.length <= 35 && s.length >= 25) { const p = b58check(s); if (p && p.length === 21 && (p[0] === 0 || p[0] === 5)) return { ok: true, chain: 'Bitcoin', kind: p[0] ? 'Script (starts with 3)' : 'Legacy (starts with 1)', address: s }; return no('Bitcoin', 'The built-in check code does not match, so at least one character is wrong.'); }
  if (/^T/.test(s) && s.length === 34) { const p = b58check(s); return p && p.length === 21 && p[0] === 0x41 ? { ok: true, chain: 'Tron', kind: 'Standard', address: s } : no('Tron', 'The built-in check code does not match, so at least one character is wrong.'); }
  if (s.length >= 32 && s.length <= 44) { const d = b58decode(s); if (d && d.length === 32) return { ok: true, chain: 'Solana', kind: 'Solana has no built-in check code', weak: true, address: s }; }
  return no('', 'This does not look like a Bitcoin, Ethereum, Solana or Tron address.');
};
