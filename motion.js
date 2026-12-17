/* Krutez motion. If this file does not load, or the visitor prefers less movement, the page stays still and complete. */
(() => {
  const d = document, root = d.documentElement, $ = i => d.getElementById(i), all = (s, e = d) => [...e.querySelectorAll(s)];
  const less = matchMedia('(prefers-reduced-motion:reduce)').matches; let still = false; try { still = localStorage.getItem('krutez-still') === '1'; } catch {}
  if (!less) {
    const b = d.createElement('button'); b.type = 'button'; b.id = 'still'; b.textContent = still ? 'Turn on movement' : 'Turn off movement';
    b.onclick = () => { try { localStorage.setItem('krutez-still', still ? '0' : '1'); } catch {} location.reload(); };
    const p = d.createElement('p'); p.style.flexBasis = '100%'; p.append(b); d.querySelector('footer').append(p);
  }
  if (less || still || !('IntersectionObserver' in window)) return;
  root.classList.add('mo');
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), el = (t, c) => { const e = d.createElement(t); if (c) e.className = c; return e; };
  const io = new IntersectionObserver(l => l.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target.classList.add('seen'); e.target.dispatchEvent(new Event('seen')); }), { rootMargin: '0px 0px -10% 0px' });
  const order = (p, s = ':scope > *') => all(s, p).forEach((c, i) => c.style.setProperty('--i', i));

  /* headings */
  const split = h => { let i = 0; const walk = n => { for (const c of [...n.childNodes]) { if (c.nodeType === 1) { walk(c); continue; } if (c.nodeType !== 3) continue; const f = d.createDocumentFragment(); c.data.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) return f.append(' '); const o = el('span', 'wd'), s = el('span'); s.textContent = w; s.style.setProperty('--i', i++); o.append(s); f.append(o); }); c.replaceWith(f); } }; walk(h); };
  all('body > section.band:not(#dashboard) h2, #transfers h1').forEach(h => { split(h); io.observe(h); });

  /* panels */
  all('.life,.how,.plans,.split,#temps,.earn,.uses,.ex,#creators ul').forEach(p => { p.classList.add('wipe'); order(p); io.observe(p); });
  const life = d.querySelector('.life'); if (life) life.append(el('i', 'walk'));
  const alloc = $('alloc'); if (alloc) { all('.al i', alloc).forEach((e, i) => e.style.setProperty('--i', i)); io.observe(alloc); }
  if ($('unlock')) io.observe($('unlock'));

  /* token numbers count up once */
  const facts = d.querySelector('.facts');
  if (facts) { facts.addEventListener('seen', () => all('b', facts).forEach(b => { const end = b.textContent, v = parseFloat(end.replace(/,/g, '')), dec = (end.split('.')[1] || '').replace(/\D/g, '').length, tail = end.replace(/[\d.,]/g, ''); if (!v) return; b.style.minWidth = b.offsetWidth + 'px'; const t0 = performance.now(), run = t => { const k = clamp((t - t0) / 1300), e = 1 - (1 - k) ** 4; b.textContent = k < 1 ? (v * e).toLocaleString('en', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + tail : end; if (k < 1) requestAnimationFrame(run); }; requestAnimationFrame(run); })); io.observe(facts); }

  /* explorer: a worked example, replaced by the first real lookup */
  const tx = $('txout');
  if (tx && !tx.childNodes.length) { const m = el('div', 'demo'); m.innerHTML = `<svg viewBox="0 0 920 236" aria-hidden="true"><circle cx="130" cy="96" r="90" fill="none" stroke="var(--ink)" stroke-width="3"/><circle cx="790" cy="96" r="90" fill="none" stroke="var(--ink)" stroke-width="3"/><text class="lab" x="130" y="224">Sender</text><text class="lab" x="790" y="224">Receiver</text><g class="c48"><circle cy="96" r="75" fill="#8d8980"/><text y="107">480</text></g><g class="c5"><circle cy="96" r="77" fill="#ff7a45"/><text y="107">500</text></g><g class="c2"><circle cy="96" r="30" fill="#ff7a45"/><text y="106" style="font-size:27px">20</text></g></svg><p>Example: a wallet spends 500 BTC. 480 comes back as change, so only 20 really moved.</p>`; tx.append(m); io.observe(m); }

  /* Defence: why the middle of an address matters */
  const sh = $('shout');
  if (sh && !sh.className) { const row = (n, a) => `<div class="cmp twin"><span>${n}</span>${a[0]}${[...a[1]].map((c, i) => `<mark style="--i:${i}">${c}</mark>`).join('')}${a[2]}</div>`, m = el('div'); m.innerHTML = `<p>Example: these two start and end the same, but they are different addresses.</p>${row('The real one', ['bc1q9vza', '2e8x573nczrlzms0wvx3gsq', 'jx7vgkx0l'])}${row('The look-alike', ['bc1q9vza', 'm4t0qk8ye5hw2c6ndz9luf7r', 'jx7vgkx0l'])}`; sh.append(m); io.observe(m); }

  /* live numbers, blocks, transfers: only what is new moves */
  const slide = (e, from, ms = 420) => e.animate([from, { transform: 'none', opacity: 1 }], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' });
  const watch = (e, f) => e && new MutationObserver(f).observe(e, { childList: true });
  all('#market .figs b').forEach(b => { let was = b.textContent; watch(b, () => { if (b.textContent === was) return; was = b.textContent; slide(b, { transform: 'translateY(.45em)', opacity: 0 }); }); });
  let top = ''; watch($('blocks'), () => { const k = $('blocks').querySelector('b')?.textContent; if (!k || k === top) return; const first = !top; top = k; [...$('blocks').children].forEach((c, i) => c.animate([{ transform: first ? 'translateY(24px)' : 'translateX(calc(-100% - 4px))', opacity: first || !i ? 0 : 1 }, { transform: 'none', opacity: 1 }], { duration: 600, delay: first ? i * 70 : 0, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' })); });
  let rows = null; watch($('feed'), () => { const l = all('[data-x]', $('feed')), now = new Set(l.map(b => b.dataset.x)); if (!l.length) return; l.forEach((b, i) => { if (rows && rows.has(b.dataset.x)) return; b.closest('li').animate([{ transform: 'translateY(-12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 450, delay: rows ? 0 : i * 45, fill: 'backwards', easing: 'ease-out' }); }); rows = now; });
  /* the chart is redrawn often, so a circle that is still growing picks up where it was */
  const born = new Map(); watch($('plot'), () => { const t = performance.now(), first = !born.size; let n = 0; all('circle[data-i]', $('plot')).forEach(e => { const k = e.dataset.i; if (!born.has(k)) born.set(k, t + (first ? Math.min(n++ * 9, 900) : 0)); const wait = born.get(k) - t; if (wait > -700) { e.classList.add('new'); e.style.animationDelay = wait + 'ms'; } }); });

  /* the road to 2040 */
  const rm = $('roadmap'), road = $('road'), li = [...road.children], pin = el('div', 'pin'), N = li.length, NS = 'http://www.w3.org/2000/svg';
  const tone = ['#ff7a45', '#e2521b', '#e2521b', '#e2521b', '#d7ab9d', '#b9b5ac', '#b9b5ac', '#b9b5ac'];
  rm.prepend(pin); [...rm.children].filter(c => c !== pin).forEach(c => pin.append(c));
  li.forEach((l, i) => { l.style.setProperty('--sc', i < 4 ? '#ff7a45' : tone[i]); all('ul li', l).forEach((x, k) => x.style.setProperty('--i', k)); });
  const dial = el('div', 'dial'), year = el('b'), stops = el('nav', 'stops'); dial.setAttribute('aria-hidden', 'true'); stops.setAttribute('aria-label', 'Roadmap stages');
  const C = 2 * Math.PI * 170, gap = 9, part = C / N - gap; const arc = (i, c) => { const a = d.createElementNS(NS, 'circle'); Object.entries({ cx: 200, cy: 200, r: 170, fill: 'none', stroke: c, 'stroke-width': 50, 'stroke-dasharray': `${part} ${C}`, transform: `rotate(${(i + gap / 2 / (C / N)) * 360 / N} 200 200)` }).forEach(([k, v]) => a.setAttribute(k, v)); return a; };
  const svg = d.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 400'); for (let i = 0; i < N; i++) svg.append(arc(i, '#3c3a36')); const fills = tone.map((c, i) => { const a = arc(i, c); a.style.strokeDasharray = `0 ${C}`; svg.append(a); return a; }); dial.append(svg, year);
  const names = li.map(l => l.querySelector('strong').textContent), list = el('div'), bar = el('i'), roll = el('u'); names.forEach((n, i) => { const b = el('button'); b.type = 'button'; b.textContent = n; b.onclick = () => { const r = rm.getBoundingClientRect(); scrollTo({ top: scrollY + r.top - 62 + (i + .45) / N * (rm.offsetHeight - pin.offsetHeight), behavior: 'smooth' }); }; list.append(b); }); stops.append(bar, roll, list); pin.append(dial, stops);
  const trace = el('i', 'trace'), coin = el('i', 'coin'); road.append(trace, coin);
  let pinned = null, cur = -1;
  const fit = () => { const p = innerWidth >= 900 && innerHeight >= 620 && root.dataset.size !== 'large'; if (p !== pinned) { pinned = p; rm.classList.toggle('pinned', p); cur = -1; } rm.style.height = p ? innerHeight - 62 + N * innerHeight * .58 + 'px' : ''; tick(); };
  const show = i => { const up = i > cur; cur = i; li.forEach((l, k) => { l.classList.toggle('cur', k === i); l.classList.toggle('past', k < i); }); all('button', list).forEach((b, k) => k === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')); year.textContent = names[i].replace(' to ', '\nto '); year.className = names[i].includes('to') ? 'span' : ''; year.animate([{ transform: `translateY(${up ? 30 : -30}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  const prog = el('i'); prog.id = 'prog'; d.querySelector('header').append(prog);
  const tick = () => { const H = root.scrollHeight - innerHeight; prog.style.transform = `scaleX(${H > 0 ? clamp(scrollY / H) : 0})`;
    const r = rm.getBoundingClientRect(); if (!r.height || r.bottom < -200 || r.top > innerHeight + 200) return;
    if (pinned) { const p = clamp((62 - r.top) / Math.max(1, rm.offsetHeight - pin.offsetHeight)) * N, i = Math.min(N - 1, Math.floor(p)); fills.forEach((a, k) => a.style.strokeDasharray = `${clamp(p - k) * part} ${C}`); bar.style.transform = `scaleX(${p / N})`; roll.style.transform = `translateX(${p / N * 100}%)`; if (i !== cur) show(i); }
    else { const q = road.getBoundingClientRect(), y = clamp(innerHeight * .55 - q.top, 0, q.height - 24); coin.style.transform = `translateY(${y}px)`; trace.style.transform = `scaleY(${y / q.height})`; li.forEach(l => l.classList.toggle('lit', l.offsetTop <= y + 6)); } };
  let queued = false; const ask = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; tick(); }); };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', fit); new MutationObserver(fit).observe(root, { attributes: true, attributeFilter: ['data-size'] }); new ResizeObserver(ask).observe(d.body); fit();
})();
