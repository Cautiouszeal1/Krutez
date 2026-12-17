const V=require('../api/_lib/verify.js'),fs=require('fs');let ok=0,bad=0;const t=(n,c)=>{c?ok++:(bad++,console.log('FAIL',n))};
for(const f of['basic','generated']){const d=JSON.parse(fs.readFileSync(`${__dirname}/vectors/${f}-test-vectors.json`));
 for(const v of d.simple)for(const s of v.bip322_signatures){const single=v.type==='p2wpkh'||v.type==='p2tr';t(v.type+' '+v.message,V.verify('btc',v.address,v.message,s)===single);t('wrong msg',!V.verify('btc',v.address,v.message+'x',s));t('no prefix',V.verify('btc',v.address,v.message,s.replace(/^smp/,''))===single)}
 for(const v of d.error)t('error '+v.description,!V.verify('btc',v.address,v.message,v.signature))}
console.log('ok',ok,'bad',bad)
process.on('exit',()=>{if(bad)process.exitCode=1});
