// Krutez verifier: a small wrapper around verify.wasm (compiled from src/verify/verify.c).
// Works in the browser (window.KrutezVerify) and in Node (require), so the same code is tested and shipped.
// Every check runs on this device. Hashes are shown in the usual display order (byte-reversed).
(function (root) {
  'use strict';
  const HEX = /^(?:[0-9a-f]{2})*$/i;
  const toBytes = h => { if (typeof h !== 'string' || !HEX.test(h)) return null; const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; };
  const toHex = (b, rev) => { let s = ''; for (let i = 0; i < b.length; i++) { const x = rev ? b[b.length - 1 - i] : b[i]; s += (x < 16 ? '0' : '') + x.toString(16); } return s; };
  async function load(source) {
    const bytes = source instanceof ArrayBuffer || ArrayBuffer.isView(source) ? source : await (await fetch(source || 'verify.wasm')).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const x = instance.exports, cap = x.capacity();
    const mem = () => new Uint8Array(x.memory.buffer);
    const put = b => { if (!b || b.length > cap) return false; mem().set(b, x.input()); return true; };
    const out = (from, n) => mem().slice(x.output() + from, x.output() + from + n);
    return {
      sha256(h) { const b = toBytes(h); if (!put(b)) return null; x.sha256(b.length); return toHex(out(0, 32)); },
      sha256d(h) { const b = toBytes(h); if (!put(b)) return null; x.sha256d(b.length); return toHex(out(0, 32)); },
      // A block header (80 bytes). valid = its hash is at or below the target its own "bits" field sets.
      header(h) { const b = toBytes(h); if (!b || b.length !== 80 || !put(b)) return null; const r = x.header(); if (r < 0) return null; return { hash: toHex(out(0, 32), true), target: toHex(out(32, 32), true), valid: r === 1 }; },
      // A raw transaction. txid leaves out the SegWit signatures, wtxid includes them.
      tx(h) { const b = toBytes(h); if (!b || !put(b)) return null; const r = x.tx(b.length); if (r < 0) return null; return { txid: toHex(out(0, 32), true), wtxid: toHex(out(32, 32), true), segwit: r === 1 }; },
      // Txids in block order, display form. Returns the merkle root in display form.
      merkle(ids) {
        if (!Array.isArray(ids) || !ids.length || (ids.length + 1) * 32 > cap) return null;
        const b = new Uint8Array(ids.length * 32);
        for (let i = 0; i < ids.length; i++) { const one = toBytes(ids[i]); if (!one || one.length !== 32) return null; for (let j = 0; j < 32; j++) b[i * 32 + j] = one[31 - j]; }
        put(b); return x.merkle(ids.length) < 0 ? null : toHex(out(0, 32), true);
      }
    };
  }
  const api = { load };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.KrutezVerify = api;
})(typeof self !== 'undefined' ? self : this);
