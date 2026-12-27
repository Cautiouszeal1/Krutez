// Home page extras: the scrolling news strip. Headlines only; each link opens the publisher's page.
(() => {
  const box = document.getElementById('hnews'), track = document.getElementById('htrack');
  if (!box || !track) return;
  fetch('/api/btc?op=news', { signal: AbortSignal.timeout(12000) }).then(r => r.json()).then(j => {
    if (!j.ok || !j.data.items.length) return;
    const items = j.data.items.slice(0, 12);
    const make = hide => items.map(it => {
      const a = document.createElement('a'), s = document.createElement('span');
      a.href = it.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = it.title;
      s.textContent = ' · ' + it.source; a.append(s);
      if (hide) { a.setAttribute('aria-hidden', 'true'); a.tabIndex = -1; }
      return a;
    });
    track.replaceChildren(...make(false), ...make(true));
    track.style.animationDuration = Math.max(45, items.length * 7) + 's';
    box.hidden = false;
  }).catch(() => {});
})();
