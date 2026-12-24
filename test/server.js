// Local stand-in for the host: real Redis behind a REST pipeline, plus the site and its functions.
const http=require('http'),fs=require('fs'),path=require('path'),ROOT=path.join(__dirname,'..');
const cmd=require('./redis.js');
const body=q=>new Promise(r=>{let b='';q.on('data',d=>b+=d).on('end',()=>r(b))});
http.createServer(async(q,r)=>{const o=[];for(const c of JSON.parse(await body(q))){const v=await cmd(c);o.push(v&&v.error?{error:v.error}:{result:v})}r.end(JSON.stringify(o))}).listen(8201);
if(!process.env.NODB){process.env.KV_REST_API_URL='http://127.0.0.1:8201';process.env.KV_REST_API_TOKEN='t'}
process.env.SITE_HOSTS='127.0.0.1:8200';const HD=JSON.parse(fs.readFileSync(ROOT+'/vercel.json')).headers[0].headers.filter(h=>h.key!=='Strict-Transport-Security').map(h=>[h.key,h.value.replace('; upgrade-insecure-requests','')]);
const fn={account:require('../api/account.js'),agent:require('../api/agent.js'),shield:require('../api/shield.js'),btc:require('../api/btc.js')};
http.createServer(async(q,r)=>{for(const[k,v]of HD)r.setHeader(k,v);const u=new URL(q.url,'http://x');const m=/^\/api\/(\w+)$/.exec(u.pathname);if(m){const b=await body(q);try{q.body=b?JSON.parse(b):undefined}catch{}q.query=Object.fromEntries(u.searchParams);q.headers['x-real-ip']=q.headers['x-test-ip']||'9.9.9.9';r.status=c=>{r.statusCode=c;return r};r.json=j=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(j))};return fn[m[1]](q,r)}
 const f=path.join(ROOT,u.pathname=='/'?'index.html':path.normalize(u.pathname));fs.readFile(f,(e,d)=>{if(e){r.statusCode=404;return r.end()}r.setHeader('content-type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png'}[path.extname(f)]||'application/octet-stream');r.end(d)})}).listen(8200,()=>console.log('up'));
