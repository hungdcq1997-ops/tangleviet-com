const SITE_URL = (process.env.SITE_URL || 'https://tangleviet.vn').replace(/\/$/, '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const docIcon = '<svg class="foot-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h4"/></svg>';
const chevIcon = '<svg class="foot-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const SOCIAL_ICONS = {
  Facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.6 1.6-1.6h1.7V3c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.3v3.2h2.8V21h3.4z"/></svg>',
  TikTok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.2v12.4a2.6 2.6 0 1 1-1.8-2.5V9.6a5.8 5.8 0 1 0 5 5.8V9.2a7.5 7.5 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6z"/></svg>',
  YouTube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.9 12 4.9 12 4.9s-6 0-7.7.4a2.7 2.7 0 0 0-1.9 1.9A28.7 28.7 0 0 0 2 12a28.7 28.7 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.4 7.7.4 7.7.4s6 0 7.7-.4a2.7 2.7 0 0 0 1.9-1.9A28.7 28.7 0 0 0 22 12a28.7 28.7 0 0 0-.4-4.8zM10 15.1V8.9l5.2 3.1-5.2 3.1z"/></svg>',
};
const vnFlag = '<svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#da251d"/><path d="M12 3.2l1.12 3.45h3.63l-2.94 2.13 1.12 3.45L12 10.1l-2.93 2.13 1.12-3.45-2.94-2.13h3.63z" fill="#ff0"/></svg>';
const logo = '<img src="/img/logo.webp" alt="Tang Lễ Việt" width="560" height="176">';
const LOOK_CSS = {
  color: (v) => `color:${v}`, background: (v) => `background:${v};border-color:${v}`, fontSize: (v) => `font-size:${v}px`, weight: (v) => `font-weight:${v}`, upper: (v) => `text-transform:${v}`,
  radius: (v) => `border-radius:${v}px`, gap: (v) => `gap:${v}px`, width: (v) => `width:min(${v}px,58vw)`, padY: (v) => `padding-block:${v}px`, align: (v) => `text-align:${v}`,
};
const lookCss = (look, keys = Object.keys(LOOK_CSS)) => keys.filter((key) => look[key] !== undefined).map((key) => LOOK_CSS[key](look[key])).join(';');
// Each part staff can restyle: [selector, the looks that go there]. "show" hides the first selector. "body" puts these above site.css.
const FRAME_CSS = {
  header: [['.site-head', ['background']], ['.site-head > .wrap', ['padY']]],
  logo: [['.site-head .logo img', ['width']]],
  menu: [['.site-head nav > ul > li > :first-child', ['fontSize', 'weight', 'color', 'upper']], ['.site-head nav > ul', ['gap']]],
  submenu: [['.site-head nav li ul', ['background', 'radius']], ['.site-head nav li li a', ['fontSize', 'weight', 'color']]],
  call: [['.site-head .btn.call', ['background', 'color', 'fontSize', 'radius', 'show']]],
  footer: [['.site-foot', ['background']], [':is(.site-foot h3, .site-foot label, .foot-direct, .foot-offices, .foot-company)', ['color']]],
  footTitles: [['.site-foot h2', ['fontSize', 'color', 'upper']]],
  footLinks: [['.site-foot :is(.foot-links, .foot-docs) a', ['fontSize', 'weight', 'color']]],
  footLogo: [['.foot-brand .logo img', ['width']]],
  social: [['.site-foot .social', ['show']]],
  highlights: [['.site-foot .foot-col:nth-child(2)', ['show']]],
  support: [['.site-foot .foot-col:nth-child(3)', ['show']]],
  form: [['.site-foot .foot-col:nth-child(4)', ['show']]],
  formButton: [['.site-foot .btn.foot-submit', ['background', 'color', 'fontSize', 'radius']]],
  offices: [['.site-foot .foot-offices', ['fontSize', 'show']]],
  company: [['.site-foot .foot-company', ['fontSize', 'show']]],
  legal: [['.site-foot .legal', ['background', 'align']], ['.site-foot .legal p', ['color', 'fontSize']]],
};
const HIDE = { hidden: ['', ''], desktop: ['@media (max-width:767px){', '}'], mobile: ['@media (min-width:768px){', '}'] };
function frameStyle(styles = {}) {
  const rules = Object.entries(FRAME_CSS).filter(([part]) => styles[part]).flatMap(([part, targets]) => targets.map(([selector, keys]) => {
    const look = styles[part];
    const css = lookCss(look, keys.filter((key) => key !== 'show'));
    const [open, close] = HIDE[look.show] || [];
    return `${css && (keys.includes('gap') ? `@media (min-width:1181px){body ${selector}{${css}}}` : `body ${selector}{${css}}`)}${keys.includes('show') && look.show ? `${open}html:not(.ux-editing) ${selector}{display:none!important}${close}` : ''}`;
  }));
  // The columns that are left share the width.
  const columns = 4 - ['highlights', 'support', 'form'].filter((part) => styles[part]?.show === 'hidden').length;
  if (columns < 4) rules.push(`@media (min-width:1181px){html:not(.ux-editing) .foot-top{grid-template-columns:repeat(${columns},1fr)}}`);
  return rules.length ? `<style id="frame-style">${rules.join('')}</style>\n` : '';
}
const SHOW_CLASS = { hidden: 'ux-hidden', desktop: 'ux-only-desktop', mobile: 'ux-only-mobile' };
// One entry's own look, as attributes of its link; with a background it becomes a button.
const lookAttrs = (look) => (look ? `${look.show ? ` class="${SHOW_CLASS[look.show]}"` : ''}${lookCss(look) ? ` style="${lookCss(look)}${look.background ? ';padding-inline:14px' : ''}"` : ''}` : '');
const anchor = (href, inner, look) => `<a href="${esc(href)}"${lookAttrs(look)}${/^https?:/.test(href) ? ' rel="noopener" target="_blank"' : ''}>${inner}</a>`;
const navItem = ([label, href, sub, look]) => `<li${look?.show ? ` class="${SHOW_CLASS[look.show]}"` : ''}>${href ? anchor(href, esc(label), look && { ...look, show: undefined }) : `<span tabindex="0"${lookAttrs(look && { ...look, show: undefined })}>${esc(label)}</span>`}${sub?.length ? `<ul>${sub.map(navItem).join('')}</ul>` : ''}</li>`;
const footList = (title, cls, icon, items) => (items.length ? `<h2>${esc(title)}</h2><ul class="${cls}">${items.map(([l, h, , look]) => `<li>${anchor(h, `${icon}<span>${esc(l)}</span>`, look)}</li>`).join('')}</ul>` : '');
// Inside a script element: "<" must not be able to close it.
const orgData = (frame) => JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Tang Lễ Việt', url: `${SITE_URL}/`,
  logo: `${SITE_URL}/img/logo.webp`, telephone: frame.hotline.replace(/[ .]/g, '').replace(/^0/, '+84'), email: frame.email, sameAs: frame.social.map(([, u]) => u).filter(Boolean),
}).replace(/</g, '\\u003c');

// Posts store only their text; the frame around it is added here.
const postBody = (post) => `<link rel="stylesheet" href="/css/pages.css">
<section class="lp-section"><article class="wrap article">
<h1>${esc(post.title)}</h1>
${post.featured_image ? `<figure><img src="${esc(post.featured_image)}" alt="${esc(post.title)}" fetchpriority="high"></figure>` : ''}
${post.content_html}
</article></section>`;
const shorten = (s, max) => (s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, '')}...` : s);
// New posts go before the cards written into the news page itself.
function addPostCards(newsHtml, posts) {
  const cards = posts.filter((p) => !newsHtml.includes(`href="/${p.slug}/"`)).map((p) => {
    const text = p.meta_desc || p.content_html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    return `<li class="card"><a href="/${p.slug}/">${p.featured_image ? `<img src="${esc(p.featured_image)}" alt="" width="900" height="600" loading="lazy">` : ''}<h2>${esc(p.title)}</h2></a><p>${esc(shorten(text, 90))}</p></li>`;
  });
  return newsHtml.replace(/<ul class="news">/, (m) => m + cards.join(''));
}

const builtInFooter = (f, tel) => `<footer class="site-foot"><div class="wrap">
<div class="foot-top">
<div class="foot-col">${footList(f.servicesTitle, 'foot-links', chevIcon, f.menu[f.servicesFrom]?.[2]?.map((entry) => entry.slice(0, 2)) || f.services)}
<div class="foot-brand"><a class="logo" href="/">${logo}</a><ul class="social">${f.social.filter(([, u]) => u).map(([n, u]) => `<li><a class="social-${n.toLowerCase()}" href="${esc(u)}" rel="noopener" target="_blank" aria-label="${n}" title="${n}">${SOCIAL_ICONS[n]}</a></li>`).join('')}</ul></div></div>
<div class="foot-col">${footList(f.highlightsTitle, 'foot-docs', docIcon, f.highlights)}</div>
<div class="foot-col">${footList(f.supportTitle, 'foot-links', chevIcon, f.support)}
<div class="foot-direct"><p><strong>Hotline 24/7:</strong> <a href="${tel}">${esc(f.hotline)}</a></p><p><strong>Email:</strong> <a href="mailto:${esc(f.email)}">${esc(f.email)}</a></p></div></div>
<div class="foot-col"><h2>${esc(f.formTitle)}</h2><form class="enquiry foot-form" id="dang-ky-footer">
<label>Họ và tên: <i>*</i><input name="name" autocomplete="name" required></label>
<label>Số điện thoại <i>*</i><span class="phone-wrap"><span class="flag-vn">${vnFlag}</span><input name="phone" type="tel" autocomplete="tel" placeholder="0912 345 678" required></span></label>
<label>Nội dung tư vấn<select name="service"><option value="">Chọn dịch vụ</option>${f.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>
<label>Nội dung:<textarea name="message" rows="3"></textarea></label>
<button class="btn foot-submit" type="submit">Đăng ký ngay</button>
</form></div>
</div>
<div class="foot-mid"><h2>${esc(f.officesTitle)}</h2>
<ul class="foot-offices">${f.offices.map(([n, a]) => `<li><strong>${esc(n)}:</strong> ${esc(a)}</li>`).join('')}</ul>
<div class="foot-company"><div><h3>${esc(f.company)}</h3>
${f.about.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`).join('\n')}</div>
<img src="/img/bo-cong-thuong.webp" alt="Đã thông báo Bộ Công Thương" width="400" height="151" loading="lazy"></div></div>
</div><div class="legal"><div class="wrap"><p>${esc(f.legal)}</p></div></div></footer>`;

// The number drawn in the picture nut-goi.webp: with another hotline, a plain button takes its place.
const CALL_PICTURE = 'tel:0868037040';

// "f": the menu and footer, from frame.js.
function renderPage(f, { title, description = '', path = null, body, image = '/img/home/goi-tieu-chuan.webp', type = 'website', rev = 0, editing = false, measure = false }) {
  const tel = `tel:${f.hotline.replace(/[ .]/g, '')}`;
  const canonical = path === null ? '' : `<link rel="canonical" href="${SITE_URL}${path}">
<meta property="og:type" content="${type}"><meta property="og:locale" content="vi_VN"><meta property="og:site_name" content="Tang Lễ Việt">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${SITE_URL}${path}">
<meta property="og:image" content="${SITE_URL}${esc(image)}">`;
  return `<!DOCTYPE html>
<html lang="vi"${editing ? ` class="ux-editing" data-rev="${rev}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical}
<link rel="icon" type="image/png" href="/img/favicon.png?v=2">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png?v=2">
<link rel="preload" href="/fonts/roboto-vietnamese.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/roboto-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css">
${frameStyle(f.styles)}<script type="application/ld+json">${orgData(f)}</script>
</head>
<body>
<a class="skip" href="#noi-dung">Chuyển đến nội dung</a>
<header class="site-head"><div class="wrap">
<button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu"><span class="sr">Menu</span></button>
<a class="logo" href="/">${logo}</a>
<nav id="menu" aria-label="Menu chính"><ul>${f.menu.map(navItem).join('')}</ul></nav>
<a class="btn call" href="${tel}">${esc(f.hotline)}</a>
</div></header>
<main id="noi-dung">
${body}
</main>
${f.footerHtml || builtInFooter(f, tel)}
<div class="floating">${tel === CALL_PICTURE ? `<a href="${tel}"><img src="/img/home/nut-goi.webp" alt="Gọi ngay 0868 037 040" width="400" height="124"></a>` : `<a class="btn float-call" href="${tel}">Gọi ${esc(f.hotline)}</a>`}<a href="https://zalo.me/1891822324530498248" rel="noopener" target="_blank"><img src="/img/home/nut-zalo-oa.webp" alt="Hỗ trợ Zalo OA" width="400" height="126"></a></div>
${editing ? '' : `<script src="/js/site.js" defer></script>${measure ? '<script src="/js/web-vitals.js" defer></script><script src="/js/speed.js" defer></script>' : ''}`}
</body>
</html>`;
}

const notFound = (frame) => renderPage(frame, {
  title: 'Trang chưa sẵn sàng | Tang Lễ Việt',
  body: `<section class="ivory"><div class="wrap center"><h1>Trang này chưa sẵn sàng</h1><p>Nội dung đang được cập nhật. Quý khách cần tư vấn, vui lòng gọi <a href="tel:${esc(frame.hotline.replace(/[^\d+]/g, ''))}">${esc(frame.hotline)}</a>.</p><p><a class="btn" href="/">Về Trang chủ</a></p></div></section>`,
});

const sitemap = (pages) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE_URL}${p.path}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>
`;

module.exports = { FRAME_CSS, renderPage, notFound, postBody, addPostCards, sitemap, SITE_URL };
