// Lockout, stored passwords, server log, AI allowance and warning lists. The functions run here with a real Redis and pretend outside services.
const crypto=require('crypto'),cmd=require('./redis.js'),S=require('./test-wallets.js');
let ok=0,bad=0;const t=(k,c,x)=>{c?ok++:(bad++,console.log('FAIL',k,x===undefined?'':JSON.stringify(x).slice(0,400)))};
Object.assign(process.env,{KV_REST_API_URL:'http://db',KV_REST_API_TOKEN:'limits',SITE_HOSTS:'krutez.test',GROQ_API_KEY:'k'});
let shift=0;const D=Date;global.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+shift)}static now(){return D.now()+shift}};
let breaks=null,aiDown=false,tasks=0,lists={};const json=(b,s)=>new Response(typeof b==='string'?b:JSON.stringify(b),{status:s||200});
global.fetch=async(u,o)=>{u=String(u);
 if(u==='http://db/pipeline'){const r=[];for(const c of JSON.parse(o.body)){if(breaks&&breaks(c)){r.push({error:'ERR max requests limit exceeded'});continue}const v=await cmd(c);r.push(v&&v.error?{error:v.error}:{result:v})}return json(r)}
 if(u.includes('groq')){if(aiDown)return json({},500);tasks++;return json({choices:[{finish_reason:'stop',message:{content:'done'}}]})}
 if(u.includes('eth-phishing-detect'))return json({blacklist:lists.bad,whitelist:['good.example']});if(u.includes('ofac'))return json(lists.banned);return json({},404)};
const account=require('../api/account.js'),agent=require('../api/agent.js'),shield=require('../api/shield.js');
const run=async(fn,b,{ip='1.1.1.1',cookie='',method='POST'}={})=>{const r={h:{}},res={setHeader:(k,v)=>{r.h[k.toLowerCase()]=v},status:c=>{r.s=c;return res},json:j=>{r.j=j;return res}};await fn({method,headers:{host:'krutez.test',origin:'https://krutez.test','x-real-ip':ip,cookie},body:b},res);return r};
const A=(b,o)=>run(account,b,o),all=r=>[].concat(r.h['set-cookie']||[]).map(c=>c.split(';')[0]),jar=r=>all(r).filter(c=>!c.endsWith('=')).join('; '),only=(r,n)=>all(r).find(c=>c.startsWith(n+'='))||'';
const log=[],say=console.error;console.error=(...a)=>log.push(a.map(x=>x&&x.stack||String(x)).join(' '));
const clear=k=>cmd(['EVAL',"for _,k in ipairs(redis.call('KEYS',ARGV[1])) do redis.call('DEL',k) end return 1",0,k]);
(async()=>{const pw='a good long password',u='lim'+D.now().toString(36);await clear('kz:r:*');await clear('krutez:*'); // forget the limits of an earlier run
 // Strangers can't lock the owner out
 const a=await A({action:'signup',name:u,password:pw},{ip:'9.0.0.1'}),mark=only(a,'__Host-krutez-known');t('signup gives a mark',a.s===200&&mark.length>70&&/HttpOnly; Secure; SameSite=Lax/.test(a.h['set-cookie'][1]),a);
 let last;for(let ip=1;ip<=10;ip++)for(let i=0;i<8;i++)last=await A({action:'login',name:u,password:'wrong '+i},{ip:'5.5.5.'+ip});t('strangers are stopped after 60 tries',last.s===429&&/recovery code/.test(last.j.error),last.j);
 t('a new browser waits too',(await A({action:'login',name:u,password:pw},{ip:'9.0.0.2'})).s===429);
 const back=await A({action:'login',name:u,password:pw},{ip:'5.5.5.1',cookie:mark});t('the owner gets in with a browser used before, even from the same address',back.s===200,back);
 for(const[n,m]of[['changed',mark.slice(0,-2)+(mark.endsWith('A')?'BB':'AA')],['empty id','__Host-krutez-known=.'+mark.split('.')[1]],['made up','__Host-krutez-known='+'A'.repeat(22)+'.'+'A'.repeat(43)]])t('a mark that is '+n+' does not count',(await A({action:'login',name:u,password:pw},{ip:'9.0.0.3',cookie:m})).s===429);
 const other=await A({action:'signup',name:u+'b',password:pw},{ip:'9.0.0.4'});t('a mark for another account does not count',(await A({action:'login',name:u,password:pw},{ip:'9.0.0.5',cookie:only(other,'__Host-krutez-known')})).s===429);
 for(let i=0;i<25;i++)await A({action:'recover',name:u,code:'WRONG',password:pw},{ip:'6.6.6.'+(i%5)});
 const rec=await A({action:'recover',name:u,code:a.j.code,password:pw+'2'},{ip:'9.0.0.6'});t('the recovery code still works',rec.s===200&&rec.j.code!==a.j.code,rec);
 t('and cancels old marks',(await A({action:'login',name:u,password:pw+'2'},{ip:'9.0.0.7',cookie:mark})).s===429);
 const m2=only(rec,'__Host-krutez-known');for(let i=0;i<20;i++)last=await A({action:'login',name:u,password:'wrong '+i},{ip:'9.0.1.'+i,cookie:m2});t('a marked browser has 20 tries',last.s===401);t('and no more',(await A({action:'login',name:u,password:pw+'2'},{ip:'9.0.1.99',cookie:m2})).s===429);
 const out=await A({action:'logout'},{cookie:jar(rec)});t('logging out keeps the mark',all(out).join()==='__Host-krutez=');const gone=await A({action:'remove',current:pw},{cookie:jar(other)});t('deleting the account clears both',gone.s===200&&all(gone).join()==='__Host-krutez=,__Host-krutez-known=',gone);
 // Passwords saved with the older setting
 const o='old'+D.now().toString(36),weak=(x,s)=>crypto.scryptSync(x,s,32,{N:32768,r:8,p:1,maxmem:2**27}).toString('hex');await cmd(['SET','kz:u:'+o,JSON.stringify({salt:'ab12',hash:weak(pw,'ab12'),rsalt:'cd34',rhash:weak('ABCDEFGHJKMNPQRSTVWX','cd34'),v:'v1',created:1})]);
 t('old hash, wrong password',(await A({action:'login',name:o,password:'not the password'},{ip:'8.0.0.1'})).s===401);t('old hash still opens',(await A({action:'login',name:o,password:pw},{ip:'8.0.0.1'})).s===200);const now=JSON.parse(await cmd(['GET','kz:u:'+o]));t('and is replaced by a stronger one',/^3\.[0-9a-f]{64}$/.test(now.hash)&&now.salt!=='ab12'&&now.rhash===weak('ABCDEFGHJKMNPQRSTVWX','cd34')&&now.v==='v1',now);
 t('new hash opens',(await A({action:'login',name:o,password:pw},{ip:'8.0.0.1'})).s===200);t('new hash is the stated setting',now.hash==='3.'+crypto.scryptSync(pw,now.salt,32,{N:32768,r:8,p:3,maxmem:2**27}).toString('hex'));const oc=await A({action:'recover',name:o,code:'abcde-fghjk-mnpqr-stvwx',password:pw+'3'},{ip:'8.0.0.1'});t('old recovery code works',oc.s===200,oc);
 // The server log never holds stored secrets
 const rec2=JSON.parse(await cmd(['GET','kz:u:'+o]));log.length=0;breaks=c=>c[0]==='GET'&&String(c[1]).startsWith('kz:d:');const e=await A({action:'login',name:o,password:pw+'3'},{ip:'8.0.0.2'});breaks=null;t('database fault is reported',e.s===503&&log.length===1&&/max requests/.test(log[0]),[e,log]);t('log has no hash or salt',![rec2.hash,rec2.salt,rec2.rhash,rec2.rsalt].some(x=>log.join().includes(x.split('.').pop())),log);
 // A wallet opens only the account of its own address
 const w=S.wallets().find(x=>x.chain==='evm'),wn='w_'+crypto.createHash('sha256').update('evm:'+w.address.toLowerCase()).digest('hex').slice(0,16),sign=async()=>{const c=await A({action:'challenge',chain:'evm',address:w.address},{ip:'7.0.0.1'});return A({action:'wallet',id:c.j.id,signature:w.sign(c.j.message)},{ip:'7.0.0.1'})};
 await cmd(['SET','kz:u:'+wn,JSON.stringify({wallet:{chain:'evm',address:'0x'+'99'.repeat(20)},v:'v1',created:1})]);const no=await sign();t('record of another wallet is refused',no.s===409&&!no.h['set-cookie'],no);await cmd(['DEL','kz:u:'+wn]);const yes=await sign();t('own wallet opens',yes.s===200&&yes.j.wallet.address===w.address.toLowerCase(),yes);
 // Two accounts in two tabs
 const p1=await A({action:'signup',name:u+'c',password:pw},{ip:'7.0.0.2'}),mix=await A({action:'save',user:u,rev:0,data:{watch:[]}},{cookie:jar(p1)});t('data for another account is refused',mix.s===401);t('own data is saved',(await A({action:'save',user:u+'c',rev:0,data:{watch:[]}},{cookie:jar(p1)})).s===200);
 // People on one mobile network share an address
 const net=[];for(let i=0;i<31;i++)net.push((await A({action:'signup',name:u+'n'+i,password:pw},{ip:'41.0.0.1'})).s);t('30 people on one network can sign up in an hour',net.slice(0,30).every(x=>x===200)&&net[30]===429,net);
 // AI tasks: a few visitors can't use up everybody's
 const job={mode:'run',agent:{name:'n',goal:'g'},input:'x'},G=(ip,cookie)=>run(agent,job,{ip,cookie});shift=36e5-(D.now()%36e5)+6e4;/* one minute past an hour */if(new Date().getUTCHours()>15)shift+=10*36e5;/* and well before midnight UTC */
 for(let ip=1;ip<=10;ip++)for(let i=0;i<8;i++)last=await G('7.7.7.'+ip);t('visitors get a quarter of their share in one hour',tasks===10&&last.s===429&&/this hour/.test(last.j.error)&&/Log in/.test(last.j.error),[tasks,last.j]);
 const in1=await G('7.7.7.1',jar(p1));t('someone with an account can still use it, from the same address too',in1.s===200&&in1.j.left===7,in1);t('a made-up login does not help',(await G('7.7.8.1','__Host-krutez='+'A'.repeat(43))).s===429);
 shift+=36e5;t('visitors can use it again in the next hour',(await G('7.7.9.1')).s===200);
 for(let i=0;i<9;i++)last=await G('7.7.5.5');t('a network that has used its 8 tasks is told to log in',last.s===429&&/for your network/.test(last.j.error)&&/Log in/.test(last.j.error),last.j);
 for(let h=0;h<4;h++){for(let i=0;i<11;i++)last=await G('7.8.'+h+'.'+i);shift+=36e5}t('visitors stop at half of the day',tasks===41&&/for today/.test((await G('7.9.0.1')).j.error),tasks);
 for(let i=0;i<9;i++)last=await G('7.7.7.1',jar(p1));t('an account has 8 tasks',last.s===429&&tasks===48,[tasks,last.j]);
 const many=[];for(let i=0;i<5;i++)many.push(jar(await A({action:'signup',name:u+'m'+i,password:pw},{ip:'7.1.0.'+i})));const before=tasks;for(const c of many)for(let i=0;i<8;i++)await G('7.2.0.1',c);t('one address can use three accounts at most',tasks-before===24,tasks-before);
 aiDown=true;const f=await G('7.3.0.1',many[4]);aiDown=false;t('a failed task is given back',f.s===503&&(await G('7.3.0.1',many[4])).j.left===7,f);
 // Warning lists
 const site=i=>'bad-'+i+'.example',L=(hosts=['bad-5.example'])=>run(shield,{hosts},{ip:'4.4.'+(D.now()%250)+'.'+Math.floor(Math.random()*250)}),wait=ms=>new Promise(r=>setTimeout(r,ms));log.length=0;
 lists={bad:Array.from({length:60000},(_,i)=>site(i)),banned:Array.from({length:300},(_,i)=>'bc1q'+String(i).padStart(38,'0')).join('\n')};let l=await L();t('good list works',l.j.sites&&l.j.sites.bad.join()==='bad-5.example',l);t('short address list is refused',l.j.addresses===null&&/address list is not used/.test(log.join()),[l.j.addresses,log]);
 const full=lists.bad;for(const[n,b,re]of[['shrinks a lot',full.slice(0,40000),/went from 60000 to 40000/],['is far too short',['bad-5.example'],/to 1 entries/],['grows a lot',[...full,...Array.from({length:40000},(_,i)=>'x'+site(i))],/to 100000/],['calls a real website bad',[...full,'krutez.com'],/calls krutez.com a scam/]]){log.length=0;lists.bad=b;shift+=7*36e5;await L();await wait(150);l=await L();t('a list that '+n+' is refused, and the old one stays',l.j.sites.size===60000&&re.test(log.join()),[l.j.sites.size,log])}
 lists.bad=[...full,'new-scam.example'];shift+=7*36e5;await L();await wait(150);l=await L(['new-scam.example']);t('a normal update is used',l.j.sites.size===60001&&l.j.sites.bad.length===1,l.j);
 console.log('limits: passed',ok,'failed',bad);process.exit(bad?1:0)})().catch(x=>{say(x);process.exit(1)});
