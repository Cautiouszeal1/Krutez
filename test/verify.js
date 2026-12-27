// Runs the WebAssembly verifier against the answers Python worked out independently (verify_vectors.py).
const fs = require('fs'), path = require('path');
const V = require('./vectors/verify.json');
const K = require('../verify-lib.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); } };
(async () => {
  const v = await K.load(fs.readFileSync(path.join(__dirname, '..', 'verify.wasm')));
  for (const c of V.sha256) { t('sha256 ' + c.hex.length / 2, v.sha256(c.hex) === c.sha256); t('sha256d ' + c.hex.length / 2, v.sha256d(c.hex) === c.sha256d); }
  for (const c of V.header) { const r = v.header(c.hex); t('header hash', r.hash === c.hash, [r, c]); t('header target', r.target === c.target, [r.target, c.target]); t('header valid ' + c.valid, r.valid === c.valid, r); }
  for (const c of V.tx) {
    const r = v.tx(c.hex);
    if (c.error) { t('broken tx refused', r === null); continue; }
    t('txid', r && r.txid === c.txid, [r, c.txid]); t('wtxid', r && r.wtxid === c.wtxid); t('segwit flag', r && r.segwit === c.segwit);
  }
  for (const c of V.merkle) t('merkle ' + c.txids.length, v.merkle(c.txids) === c.root);
  t('bad hex refused', v.tx('zz') === null && v.header('00') === null);
  console.log(`verify: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
