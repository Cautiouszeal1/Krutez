// Registers the Krutez service worker (installable app, offline pages) and shows an Install button where the browser allows it.
(() => {
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  let ask = null;
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); ask = e;
    document.querySelectorAll('[data-install]').forEach(b => { b.hidden = false; b.onclick = async () => { b.hidden = true; ask.prompt(); try { await ask.userChoice; } catch {} ask = null; }; });
  });
  addEventListener('appinstalled', () => document.querySelectorAll('[data-install]').forEach(b => { b.hidden = true; }));
})();
