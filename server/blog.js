// The news page and the frame around each post. The HTML is in site/views; {{name}} marks what is filled in here.
const fs = require('node:fs');
const path = require('node:path');
const { TOPICS, topicFromTitle } = require('../admin/js/topics');
const { esc, SOCIAL_ICONS } = require('./layout');

const NEWS_URL = '/tin-tuc/';
const PER_PAGE = 9;
const TOP = 5; // One large post and four beside it.

// One pass, so "{{...}}" or "$&" written in a post is left alone.
const view = (name, data) => fs.readFileSync(path.join(__dirname, '../site/views', `${name}.html`), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => data[key]);
const shorten = (s, max) => (s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, '')}...` : s);
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const topicUrl = ([slug]) => `${NEWS_URL}?chu-de=${slug}`;

// Every field that is shown is already safe HTML.
function fromPost(p) {
  const text = textOf(p.content_html);
  const at = p.published_at || p.scheduled_at || p.updated_at;
  return {
    url: `/${p.slug}/`, image: esc(p.featured_image), title: esc(p.title), text: esc(shorten(p.meta_desc || text, 130)), topic: TOPICS.find(([slug]) => slug === p.topic) || topicFromTitle(p.title),
    date: new Date(`${at.replace(' ', 'T')}Z`).toLocaleDateString('sv', { timeZone: 'Asia/Ho_Chi_Minh' }), minutes: Math.ceil(text.split(' ').length / 200),
  };
}
const LIST = /<ul class="news">([\s\S]*?)<\/ul>/;
// Cards written into the news page itself: posts of the old website. They have no date.
const fromCards = (newsHtml) => (LIST.exec(newsHtml)?.[1].match(/<li\b[\s\S]*?<\/li>/g) || []).map((li) => {
  const find = (pattern) => pattern.exec(li)?.[1] || '';
  const title = find(/<h\d[^>]*>([\s\S]*?)<\/h\d>/).replace(/<[^>]+>/g, '');
  return { url: find(/<a\b[^>]*\bhref="([^"]*)"/), image: find(/<img\b[^>]*\bsrc="([^"]*)"/), title, text: find(/<p\b[^>]*>([\s\S]*?)<\/p>/), topic: topicFromTitle(title) };
}).filter((c) => c.url && c.title);
const allItems = (newsHtml, posts) => {
  const own = posts.map(fromPost);
  return [...own, ...fromCards(newsHtml).filter((c) => !own.some((p) => p.url === c.url))];
};

const meta = (p) => (p.date ? `<time datetime="${p.date}">${p.date.split('-').reverse().join('/')}</time> <span aria-hidden="true">•</span> ${p.minutes} phút đọc` : '');
const picture = (p, lazy = true) => `<span class="blog-pic">${p.image ? `<img src="${p.image}" alt="" ${lazy ? 'loading="lazy"' : 'fetchpriority="high"'}>` : ''}</span>`;
const metaLine = (p) => (p.date ? `<p class="blog-meta">${meta(p)}</p>` : '');
const chip = (p) => `<span class="blog-chip">${p.topic[1]}</span>`;
const card = (p) => `<li><a href="${p.url}">${picture(p)}${chip(p)}<h3>${p.title}</h3></a><p>${p.text}</p>${metaLine(p)}</li>`;
const small = (p) => `<li><a href="${p.url}">${picture(p)}<span><strong>${p.title}</strong><span class="blog-meta">${meta(p) || p.topic[1]}</span></span></a></li>`;
const usedTopics = (items) => TOPICS.filter((t) => items.some((p) => p.topic === t));

function newsBody(newsHtml, posts, query) {
  const all = allItems(newsHtml, posts);
  if (!all.length) return newsHtml;
  const topic = TOPICS.find(([slug]) => slug === query.get('chu-de'));
  // With only a few posts the list repeats them, so it is never empty.
  const list = topic ? all.filter((p) => p.topic === topic) : all.length > TOP ? all.slice(TOP) : all;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(query.get('trang'))) || 1));
  const [first, ...latest] = all.slice(0, TOP);
  const link = (n, label, attrs = '') => `<li><a href="${NEWS_URL}?${topic ? `chu-de=${topic[0]}&amp;` : ''}trang=${n}#bai-viet"${attrs}>${label}</a></li>`;
  // First, last and the pages around this one. With a gap on both sides, phones have no room for the neighbours.
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n > 0 && n <= pages);
  const isNear = (n) => page > 3 && page < pages - 2 && Math.abs(n - page) === 1;
  const numbers = shown.map((n, i) => (i && n - shown[i - 1] > 1 ? '<li class="gap" aria-hidden="true">…</li>' : '')
    + link(n, n, n === page ? ' aria-current="page"' : isNear(n) ? ' class="near"' : '')).join('');
  const html = view('tin-tuc', {
    top: topic || page > 1 ? '' : `<div class="blog-top"><article class="blog-first"><a href="${first.url}">${picture(first, false)}<div>${chip(first)}<h2>${first.title}</h2><p>${first.text}</p>${metaLine(first)}</div></a></article>
${latest.length ? `<section><h2>Bài viết mới</h2><ul class="blog-latest">${latest.map(small).join('')}</ul></section>` : ''}</div>`,
    heading: topic ? topic[1] : 'Tất cả bài viết',
    topics: [`<li><a href="${NEWS_URL}#bai-viet"${topic ? '' : ' aria-current="true"'}>Tất cả</a></li>`, ...usedTopics(all).map((t) => `<li><a href="${topicUrl(t)}#bai-viet"${t === topic ? ' aria-current="true"' : ''}>${t[1]}</a></li>`)].join(''),
    cards: list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card).join(''),
    pager: pages < 2 ? '' : `<nav aria-label="Trang"><ul class="blog-pager">${page > 1 ? link(page - 1, '←', ' aria-label="Trang trước"') : ''}${numbers}${page < pages ? link(page + 1, '→', ' aria-label="Trang sau"') : ''}</ul></nav>`,
  });
  return newsHtml.replace(LIST, () => html);
}

// Posts store only their text.
function postBody(post, newsHtml, posts, frame) {
  const p = fromPost(post);
  const all = allItems(newsHtml, posts);
  const others = all.filter((o) => o.url !== p.url);
  const related = [...others.filter((o) => o.topic === p.topic), ...others.filter((o) => o.topic !== p.topic)].slice(0, 5);
  return view('bai-viet', {
    title: p.title, topic: p.topic[1], topicUrl: topicUrl(p.topic), meta: meta(p), content: post.content_html,
    picture: p.image ? `<figure class="post-photo"><img src="${p.image}" alt="${p.title}" fetchpriority="high"></figure>` : '',
    hotline: esc(frame.hotline), tel: `tel:${esc(frame.hotline.replace(/[ .]/g, ''))}`, formTitle: esc(frame.formTitle),
    related: related.length ? `<section class="post-related"><h2>Bài viết liên quan</h2><ul class="post-topics">${related.map((o) => `<li><a href="${o.url}">${o.title}</a></li>`).join('')}</ul></section>` : '',
    latest: others.length ? `<section><h2>Bài viết mới</h2><ul class="blog-latest">${others.slice(0, 4).map(small).join('')}</ul></section>` : '',
    social: frame.social.filter(([, u]) => u).map(([n, u]) => `<li><a href="${esc(u)}" rel="noopener" target="_blank" aria-label="${n}">${SOCIAL_ICONS[n]}</a></li>`).join(''),
    topics: usedTopics([p, ...all]).map((t) => `<li><a href="${topicUrl(t)}">${t[1]}</a></li>`).join(''),
  });
}

module.exports = { newsBody, postBody };
