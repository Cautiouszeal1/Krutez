// Google Analytics for Krutez, through the Google tag GTM-K8Q38CXW.
// Nothing from Google loads until the visitor taps "Allow". "Decline" is remembered and nothing is ever loaded.
// Advertising features stay off either way.
(() => {
  'use strict';
  const ID = 'GTM-K8Q38CXW', KEY = 'krutez-consent';
  const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const set = v => { try { localStorage.setItem(KEY, v); } catch {} };

  const load = () => {
    if (window.__krutezTag) return;
    window.__krutezTag = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('js', new Date());
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + ID;
    document.head.appendChild(s);
  };

  const ask = () => {
    // Not on saved copies of a page (file://), such as the PDFs made from these pages.
    if (location.protocol === 'file:' || document.getElementById('kz-consent')) return;
    const box = document.createElement('div');
    box.id = 'kz-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Visit counting');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:620px;margin:0 auto;background:#2a2927;color:#eceae5;border-radius:12px;padding:16px 18px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-wrap:wrap;gap:12px;align-items:center';
    const text = document.createElement('p');
    text.style.cssText = 'margin:0;flex:1 1 300px';
    text.textContent = 'Can Krutez count your visit with Google Analytics? It shows us which pages help people. No ads and no selling of data. You can change this later in the footer.';
    const btn = (label, primary) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'font:inherit;font-weight:650;min-height:42px;padding:8px 16px;border-radius:7px;cursor:pointer;border:1.5px solid ' + (primary ? '#ff7a45;background:#ff7a45;color:#1d1c1a' : '#85827b;background:transparent;color:#eceae5');
      return b;
    };
    const yes = btn('Allow', true), no = btn('Decline', false);
    yes.addEventListener('click', () => { set('yes'); box.remove(); load(); });
    no.addEventListener('click', () => { set('no'); box.remove(); });
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px';
    row.append(no, yes);
    box.append(text, row);
    document.body.appendChild(box);
  };

  const choice = get();
  if (choice === 'yes') load();
  const start = () => {
    if (get() === null) ask();
    // Any element with data-consent opens the choice again.
    document.addEventListener('click', e => {
      const t = e.target.closest && e.target.closest('[data-consent]');
      if (!t) return;
      e.preventDefault();
      const was = get();
      try { localStorage.removeItem(KEY); } catch {}
      ask();
      // A reload removes Google's script after someone switches from Allow to Decline.
      if (was === 'yes') document.getElementById('kz-consent').querySelector('button').addEventListener('click', () => location.reload(), { once: true });
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
