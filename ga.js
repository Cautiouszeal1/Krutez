// Google Analytics for Krutez, through the Google tag GTM-K8Q38CXW.
// Loads for every visitor on the live site. Advertising features stay off. The privacy page says Krutez uses it.
(() => {
  'use strict';
  const ID = 'GTM-K8Q38CXW';
  // Not on saved copies of a page (file://), such as the PDFs made from these pages.
  if (location.protocol === 'file:' || window.__krutezTag) return;
  window.__krutezTag = true;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('js', new Date());
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtm.js?id=' + ID;
  document.head.appendChild(s);
  try { localStorage.removeItem('krutez-consent'); } catch {}
})();
