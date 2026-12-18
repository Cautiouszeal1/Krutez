// Proves that a person controls a wallet, from a message their wallet signed.
import { secp256k1, schnorr } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { segwit, b58check, b58decode, toB58check, toSegwit, hex, unhex, readAddress, toChecksum } from './addr.js';
const enc = s => new TextEncoder().encode(s), cat = (...a) => Uint8Array.from(a.flatMap(x => [...x]));
const h160 = b => ripemd160(sha256(b)), dsha = b => sha256(sha256(b));
const tagged = (t, b) => { const h = sha256(enc(t)); return sha256(cat(h, h, b)); };
const le = (n, l) => Uint8Array.from({ length: l }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255), vi = n => n < 253 ? [n] : [253, n & 255, n >> 8];
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const bytes = (v, n = 4000) => { if (typeof v !== 'string' || v.length > n) throw Error('signature'); if (/^0x[0-9a-f]+$/i.test(v) || /^[0-9a-f]{128,130}$/i.test(v)) return unhex(v); if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) throw Error('signature'); return Uint8Array.from(Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64')); };
const recover = (rs, rec, h) => secp256k1.Signature.fromBytes(rs, 'compact').addRecoveryBit(rec).recoverPublicKey(h);

const evm = (address, message, sig) => {
  const s = unhex(sig), m = enc(message); if (s.length !== 65) return false;
  const v = s[64] >= 27 ? s[64] - 27 : s[64]; if (v > 1) return false;
  const p = recover(s.slice(0, 64), v, keccak_256(cat(enc('\x19Ethereum Signed Message:\n' + m.length), m))).toBytes(false);
  return '0x' + hex(keccak_256(p.slice(1)).slice(12)) === address.toLowerCase();
};
const sol = (address, message, sig) => { const s = bytes(sig), k = b58decode(address); return s.length === 64 && k.length === 32 && ed25519.verify(s, enc(message), k, { zip215: false }); }; // the strict check, which refuses the few addresses that nobody can own

/* the older "Bitcoin Signed Message" format */
const legacy = (address, message, s) => {
  const m = enc(message), head = enc('\x18Bitcoin Signed Message:\n'), h = dsha(cat(head, vi(m.length), m));
  if (s[0] < 27 || s[0] > 42) return false;
  const P = recover(s.slice(1), (s[0] - 27) & 3, h), c = P.toBytes(true), k = h160(c);
  return [toB58check([0, ...k]), toB58check([0, ...h160(P.toBytes(false))]), toB58check([5, ...h160(cat([0, 20], k))]), toSegwit(0, k)].includes(/^bc1/i.test(address) ? address.toLowerCase() : address)
    || (() => { const w = segwit(address); if (!w || w.version !== 1) return false; const x = c.slice(1), P2 = schnorr.utils.lift_x(BigInt('0x' + hex(x))).add(secp256k1.Point.BASE.multiply(BigInt('0x' + hex(tagged('TapTweak', x))) % secp256k1.Point.Fn.ORDER)); return eq(P2.toBytes(true).slice(1), w.program); })();
};
/* BIP-322 "simple" signatures for single-key SegWit and Taproot addresses */
const simple = (address, message, s) => {
  const w = segwit(address); if (!w) return false;
  const st = []; let i = 0; const len = () => { const n = s[i++]; if (n === 253) { const r = s[i] | s[i + 1] << 8; i += 2; return r; } if (n > 253 || n === undefined) throw Error('witness'); return n; };
  for (let n = len(); n > 0; n--) { const l = len(); if (i + l > s.length) throw Error('witness'); st.push(s.slice(i, i + l)); i += l; }
  if (i !== s.length) return false;
  const spk = cat([w.version ? 0x50 + w.version : 0, w.program.length], w.program), mh = tagged('BIP0322-signed-message', enc(message));
  const spend = cat(le(0, 4), [1], new Uint8Array(32), [255, 255, 255, 255], [34, 0, 32], mh, le(0, 4), [1], le(0, 8), [spk.length], spk, le(0, 4));
  const prev = cat(dsha(spend), le(0, 4)), seq = le(0, 4), out = cat(le(0, 8), [1, 0x6a]);
  if (w.version === 0 && w.program.length === 20) {
    const [sig, pub] = st; if (st.length !== 2 || pub.length !== 33 || !eq(h160(pub), w.program) || sig[sig.length - 1] !== 1) return false;
    const code = cat([0x19, 0x76, 0xa9, 0x14], w.program, [0x88, 0xac]);
    const h = dsha(cat(le(0, 4), dsha(prev), dsha(seq), prev, code, le(0, 8), seq, dsha(out), le(0, 4), le(1, 4)));
    return secp256k1.verify(sig.slice(0, -1), h, pub, { prehash: false, format: 'der', lowS: true });
  }
  if (w.version === 1) {
    const [sig] = st; if (st.length !== 1 || (sig.length !== 64 && !(sig.length === 65 && sig[64] === 1))) return false;
    const t = sig.length === 65 ? 1 : 0;
    const h = tagged('TapSighash', cat([0, t], le(0, 4), le(0, 4), sha256(prev), sha256(le(0, 8)), sha256(cat([spk.length], spk)), sha256(seq), sha256(out), [0], le(0, 4)));
    return schnorr.verify(sig.slice(0, 64), h, w.program);
  }
  return false;
};
const btc = (address, message, sig) => { const s = bytes(String(sig).replace(/^smp/, '')); return s.length === 65 && s[0] >= 27 && s[0] <= 42 ? legacy(address, message, s) : simple(address, message, s); };

const CHAIN = { btc: 'Bitcoin', evm: 'Ethereum', sol: 'Solana' };
const wallet = (chain, address) => { const a = CHAIN[chain] && typeof address === 'string' && address.length < 100 ? readAddress(address) : null; return a && a.ok && a.chain === CHAIN[chain] ? (chain === 'evm' ? a.address.toLowerCase() : a.address) : null; };
const verify = (chain, address, message, signature) => { try { return { btc, evm, sol }[chain](address, message, signature) === true; } catch { return false; } };
export { wallet, verify, readAddress, toChecksum };
