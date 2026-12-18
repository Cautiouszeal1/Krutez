// A very small Redis client for the tests. It talks to the server on port 6399.
const net=require('net'),s=net.connect(6399);let buf=Buffer.alloc(0);const wait=[];
const parse=(b,i)=>{const e=b.indexOf('\r\n',i);if(e<0)return;const l=b.toString('utf8',i+1,e),t=b[i];if(t==43)return[l,e+2];if(t==45)return[{error:l},e+2];if(t==58)return[+l,e+2];if(t==36){if(l=='-1')return[null,e+2];const n=+l;if(b.length<e+4+n)return;return[b.toString('utf8',e+2,e+2+n),e+4+n]}};
s.on('data',d=>{buf=Buffer.concat([buf,d]);let r;while(buf.length&&(r=parse(buf,0))){buf=buf.subarray(r[1]);wait.shift()(r[0])}});
module.exports=a=>new Promise(r=>{wait.push(r);s.write('*'+a.length+'\r\n'+a.map(x=>'$'+Buffer.byteLength(String(x))+'\r\n'+x+'\r\n').join(''))});
