// attack tests against the running server
process.env.SITE_HOSTS='127.0.0.1:8200';const http=require('http'),S=require('./test-wallets.js'),G=require('../api/_lib/guard.js');
let ok=0,bad=0,n=0;const t=(k,c,x)=>{c?ok++:(bad++,console.log('FAIL',k,JSON.stringify(x)))};
const raw=(path,{method='POST',host='127.0.0.1:8200',origin='http://127.0.0.1:8200',body='',cookie='',ip}={})=>new Promise(r=>{const q=http.request({port:8200,path,method,headers:{host,...(origin?{origin}:{}),cookie,'content-type':'application/json','x-test-ip':ip||'s'+n++,'content-length':Buffer.byteLength(body)}},a=>{let b='';a.on('data',d=>b+=d).on('end',()=>{let j;try{j=JSON.parse(b)}catch{}r({s:a.statusCode,j,c:(a.headers['set-cookie']||[''])[0].split(';')[0],h:a.headers})})});q.end(body)});
const A=(b,o={})=>raw('/api/account',{...o,body:JSON.stringify(b)}),me=c=>raw('/api/account',{method:'GET',origin:'',cookie:c});
(async()=>{const u='sec'+Date.now().toString(36),pw='correct horse battery';
 for(const[p,b]of[['account',{action:'login',name:'abc',password:'x'}],['agent',{mode:'create',job:'x'}],['shield',{hosts:['a.b']}]]){
  t(p+' other origin',(await raw('/api/'+p,{origin:'https://evil.example',body:JSON.stringify(b)})).s===403);t(p+' no origin',(await raw('/api/'+p,{origin:'',body:JSON.stringify(b)})).s===403);
  t(p+' fake host',(await raw('/api/'+p,{host:'evil.example',origin:'https://evil.example',body:JSON.stringify(b)})).s===403);}
 t('old deployment host',(await A({action:'challenge',chain:'evm',address:'0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'},{host:'krutez-abc.vercel.app',origin:'https://krutez-abc.vercel.app'})).s===403);
 t('broken json',(await raw('/api/account',{body:'{"a'})).s===400);t('array body',(await raw('/api/account',{body:'[]'})).s===400);t('huge body',(await A({action:'login',name:'abc',password:'x',pad:'x'.repeat(5e5)})).s===400);
 for(const a of['constructor','__proto__','toString'])t('action '+a,(await A({action:a})).s===400);
 const a=await A({action:'signup',name:u,password:pw});t('signup',a.s===200&&a.c,a);
 const b=await A({action:'login',name:u,password:pw});t('second device',b.s===200);
 // stored data cannot carry code or wrong types
 const evil='<img src=x onerror=alert(1)>';const sv=await A({action:'save',rev:0,data:{watch:[{a:['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'],n:evil}],agents:[{id:evil,type:'size',btc:evil,cool:evil,years:evil,hook:'https://evil.example',name:'x'}],ai:[],book:[{a:['x'.repeat(30)],n:'b'}],alerts:[{id:['a'.repeat(64)],t:evil}]}},{cookie:a.c});
 const r=(await me(a.c)).j;t('types cleaned',sv.s===200&&!r.data.watch.length&&!r.data.book.length&&r.data.agents[0].id===0&&r.data.agents[0].btc===0&&r.data.agents[0].hook===undefined&&r.data.alerts[0].id==='',r);
 t('fraction rev',(await A({action:'save',rev:1.5,data:{}},{cookie:a.c})).j.rev===2);
 // same moment saves: one wins
 const two=await Promise.all([1,2,3,4].map(()=>A({action:'save',rev:2,data:{}},{cookie:a.c})));t('one save wins',two.filter(x=>x.s===200).length===1&&two.filter(x=>x.s===409).length===3,two.map(x=>x.s));
 // log out others
 const o=await A({action:'logoutall'},{cookie:a.c});t('logoutall',o.s===200&&o.c&&o.c!==a.c);t('other device out',(await me(b.c)).j.user===null);t('old cookie out',(await me(a.c)).j.user===null);t('this device in',(await me(o.c)).j.user===u);t('needs login',(await A({action:'logoutall'})).s===401);
 t('old password still works',(await A({action:'login',name:u,password:pw})).s===200);
 // two password changes at once: exactly one is applied and its password is the one that works
 const P=['first new password','other new password','third new password'],q=await Promise.all(P.map(p=>A({action:'password',current:pw,password:p},{cookie:o.c}))),win=q.map(x=>x.s===200);t('one password wins',win.filter(Boolean).length===1,q.map(x=>x.s));
 for(let i=0;i<3;i++)t('password '+i,((await A({action:'login',name:u,password:P[i]})).s===200)===win[i]);
 // recovery code used twice at once
 const code=a.j.code,R=await Promise.all([1,2].map(i=>A({action:'recover',name:u,code,password:'recovered password '+i})));t('code works once',R.filter(x=>x.s===200).length===1,R.map(x=>x.s));t('code is spent',(await A({action:'recover',name:u,code,password:'recovered password 9'})).s===401);
 const w=R.findIndex(x=>x.s===200);t('delete',(await A({action:'remove',current:'recovered password '+(w+1)},{cookie:R[w].c})).s===200);t('gone',(await me(R[w].c)).j.user===null);t('save after delete',(await A({action:'save',rev:0,data:{}},{cookie:R[w].c})).s===401);
 // login message
 for(const x of S.wallets()){const c=await A({action:'challenge',chain:x.chain,address:x.address}),m=c.j.message;t('msg '+x.n,m.startsWith('127.0.0.1:8200 wants you to sign in with your ')&&m.split('\n')[1]===(x.chain==='evm'?m.split('\n')[1]:x.address)&&/\nNonce: [0-9a-f]{32}\n/.test(m)&&/\nExpiration Time: /.test(m),m);if(x.chain==='evm')t('checksum',/[A-F]/.test(m.split('\n')[1])&&m.split('\n')[1].toLowerCase()===x.address.toLowerCase(),m);
  const forged=x.sign(m.replace('127.0.0.1:8200','evil.example'));t('signed for another site '+x.n,(await A({action:'wallet',id:c.j.id,signature:forged})).s===401)}
 const c=await A({action:'challenge',chain:S.wallets()[0].chain,address:S.wallets()[0].address}),sg=S.wallets()[0].sign(c.j.message),tw=await Promise.all([1,2,3].map(()=>A({action:'wallet',id:c.j.id,signature:sg})));t('one use at once',tw.filter(x=>x.s===200).length===1,tw.map(x=>x.s));
 // guessing
 let l;for(let i=0;i<9;i++)l=await A({action:'login',name:'victim_x',password:'guess'+i},{ip:'same'});t('guess limit',l.s===429);
 const ip=a=>G.ip({headers:{'x-real-ip':a}});t('ipv6 block',ip('2001:db8:1:2::1')===ip('2001:0db8:1:2:ffff:1:2:3')&&ip('2001:db8:1:3::1')!==ip('2001:db8:1:2::1')&&ip('1.2.3.4')==='1.2.3.4'&&ip('::ffff:1.2.3.4')==='1.2.3.4',[ip('2001:db8:1:2::1'),ip('2001:0db8:1:2:ffff:1:2:3')]);
 const h=(await raw('/',{method:'GET',origin:''})).h;const csp=h['content-security-policy'].replace(" 'wasm-unsafe-eval'",'');t('only WebAssembly may compile, not eval',/script-src 'self' 'wasm-unsafe-eval' /.test(h['content-security-policy']));t('headers',/script-src 'self'( https:\/\/www\.googletagmanager\.com)?;/.test(csp)&&!/unsafe-(inline|eval)/.test(csp.split('style-src')[0])&&h['x-frame-options']==='DENY'&&h['permissions-policy']);
 console.log('security: passed',ok,'failed',bad);process.exit(bad?1:0)})();
