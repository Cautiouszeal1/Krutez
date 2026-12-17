{
const all=s=>[...document.querySelectorAll(s)];
const put=async(b,t)=>{let ok=true;try{await navigator.clipboard.writeText(t)}catch{const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}const w=b.dataset.w??=b.textContent;b.textContent=ok?'Copied':'Copy failed';setTimeout(()=>b.textContent=w,1600)};
const topic=d=>[...d.querySelectorAll('summary>*')].map(x=>x.textContent);const full=d=>[...topic(d).slice(0,1),...[...d.querySelectorAll('.txt p')].map(x=>x.textContent),'Facts:',...[...d.querySelectorAll('.fx li')].map(l=>'- '+l.querySelector('span').textContent+' ('+l.querySelector('a').textContent+': '+l.querySelector('a').href+')')].join('\n\n');
all('[data-copy]').forEach(b=>b.onclick=()=>put(b,b.closest('.cp').querySelector('.tx').textContent));
all('[data-post]').forEach(b=>b.onclick=()=>put(b,b.previousElementSibling.textContent));
all('[data-topic]').forEach(b=>b.onclick=()=>put(b,full(b.closest('details'))));
let g='',last=-1,cur;const pick=()=>{const l=all((g===''?'.grp':`.grp[data-i="${g}"]`)+' details.topic');let i;do i=Math.floor(Math.random()*l.length);while(i===last);last=i;cur=l[i];const[t,a]=topic(cur);document.getElementById('pt').textContent=t;document.getElementById('pa').textContent=a};
document.getElementById('pick').hidden=false;pick();document.getElementById('next').onclick=pick;document.getElementById('open').onclick=()=>{cur.open=true;cur.scrollIntoView({block:'start'});cur.querySelector('summary').focus({preventScroll:true})};
all('.fil button').forEach(b=>b.onclick=()=>{g=b.dataset.g;last=-1;all('.fil button').forEach(x=>x.setAttribute('aria-pressed',x===b));all('.grp').forEach(x=>x.hidden=g!==''&&x.dataset.i!==g);pick()});
}
