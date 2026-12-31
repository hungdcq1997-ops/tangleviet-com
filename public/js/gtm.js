// Starts Google Tag Manager, Analytics, Google Ads, Facebook Pixel and ChatGPT Pixel with the IDs of "Mã chuyển đổi" (server/tracking.js).
// In a file because the page's security policy allows no scripts inside the page.
{
  const list = (ids) => (ids || '').split(', ').filter(Boolean);
  const load = (src) => document.head.append(Object.assign(document.createElement('script'), { async: true, src }));
  const { gtm, analytics, ads, facebook, chatgpt } = document.currentScript.dataset;
  window.dataLayer ||= [];
  for (const id of list(gtm)) {
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    load(`https://www.googletagmanager.com/gtm.js?id=${id}`);
  }
  const google = [...list(analytics), ...list(ads)];
  if (google.length) {
    // Google reads the "arguments" object itself, not an array.
    window.gtag ||= function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    for (const id of google) window.gtag('config', id);
    load(`https://www.googletagmanager.com/gtag/js?id=${google[0]}`);
  }
  if (facebook) {
    if (!window.fbq) {
      const fbq = function (...args) { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); };
      Object.assign(fbq, { push: fbq, loaded: true, version: '2.0', queue: [] });
      window.fbq = window._fbq = fbq;
      load('https://connect.facebook.net/en_US/fbevents.js');
    }
    for (const id of list(facebook)) window.fbq('init', id);
    window.fbq('track', 'PageView');
  }
  if (chatgpt) {
    if (!window.oaiq) {
      window.oaiq = function () { window.oaiq.q.push(arguments); };
      window.oaiq.q = [];
      load('https://bzrcdn.openai.com/sdk/oaiq.min.js');
    }
    for (const pixelId of list(chatgpt)) window.oaiq('init', { pixelId });
    window.oaiq('measure', 'page_viewed', { type: 'contents' });
  }
}
