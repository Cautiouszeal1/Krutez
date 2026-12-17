// Local stand-in for the host: real Redis behind a REST pipeline, plus the site and its functions.
const http=require('http'),net=require('net'),fs=require('fs'),path=require('path'),ROOT=path.join(__dirname,'..');
const s=net.connect(6399);let buf=Buffer.alloc(0),wait=[];
const parse=(b,i)=>{const e=b.indexOf('\r\n',i);if(e<0)return;const l=b.toString('utf8',i+1,e),t=b[i];if(t==43)return[l,e+2];if(t==45)return[{error:l},e+2];if(t==58)return[+l,e+2];if(t==36){if(l=='-1')return[null,e+2];const n=+l;if(b.length<e+4+n)return;return[b.toString('utf8',e+2,e+2+n),e+4+n]}};
s.on('data',d=>{buf=Buffer.concat([buf,d]);let r;while(buf.length&&(r=parse(buf,0))){buf=buf.subarray(r[1]);wait.shift()(r[0])}});
const cmd=a=>new Promise(r=>{wait.push(r);s.write('*'+a.length+'\r\n'+a.map(x=>'$'+Buffer.byteLength(String(x))+'\r\n'+x+'\r\n').join(''))});
const body=q=>new Promise(r=>{let b='';q.on('data',d=>b+=d).on('end',()=>r(b))});
http.createServer(async(q,r)=>{const o=[];for(const c of JSON.parse(await body(q))){const v=await cmd(c);o.push(v&&v.error?{error:v.error}:{result:v})}r.end(JSON.stringify(o))}).listen(8201);
if(!process.env.NODB){process.env.KV_REST_API_URL='http://127.0.0.1:8201';process.env.KV_REST_API_TOKEN='t'}
process.env.SITE_HOSTS='127.0.0.1:8200';const HD=JSON.parse(fs.readFileSync(ROOT+'/vercel.json')).headers[0].headers.filter(h=>h.key!=='Strict-Transport-Security').map(h=>[h.key,h.value.replace('; upgrade-insecure-requests','')]);
const fn={account:require('../api/account.js'),agent:require('../api/agent.js'),shield:require('../api/shield.js')};
http.createServer(async(q,r)=>{for(const[k,v]of HD)r.setHeader(k,v);const u=new URL(q.url,'http://x');const m=/^\/api\/(\w+)$/.exec(u.pathname);if(m){const b=await body(q);try{q.body=b?JSON.parse(b):undefined}catch{}q.headers['x-real-ip']=q.headers['x-test-ip']||'9.9.9.9';r.status=c=>{r.statusCode=c;return r};r.json=j=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(j))};return fn[m[1]](q,r)}
 const f=path.join(ROOT,u.pathname=='/'?'index.html':path.normalize(u.pathname));fs.readFile(f,(e,d)=>{if(e){r.statusCode=404;return r.end()}r.setHeader('content-type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png'}[path.extname(f)]||'application/octet-stream');r.end(d)})}).listen(8200,()=>console.log('up'));
