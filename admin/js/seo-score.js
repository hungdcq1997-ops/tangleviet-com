// On-page SEO checks that give the same score as Rank Math 1.0.285 (GPL plugin) does in WordPress for a Vietnamese site.
// Its quirks are copied on purpose, so do not "fix" them here: accents are ignored (gói = gọi), a keyword also matches inside a longer word,
// and a price like 39.000.000 is one word. One exception: accents typed as separate characters still match here; in WordPress they do not until retyped.
// "Keyword used before" is left out: it has no points.
const SEO_SITE = 'https://tangleviet.vn';

// imageAlt: the alternative text of the featured image; leave it out when there is none.
function seoChecks({ keyword, title, desc, path, html, imageAlt }) {
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const SYMBOLS = '\\u0080-\\u00bf\\u00d7\\u00f7\\u2000-\\u2bff\\u2e00-\\u2e7f';
  const strip = (s) => s.replace(/<\/?[a-z][^>]*>/g, '').replace(/\[\/?[^<>&/[\]\0- =]+( [^\]]+)?\]/g, '').replace(/&\S+?;/g, '').replace(/--|\u2014/g, ' ');
  // Rank Math has two ways to split words: one to look for the keyword, one to count the length.
  const words = (s) => strip(fold(s)).replace(new RegExp(`[${SYMBOLS}]`, 'g'), '').split(/\s+/)
    .map((w) => w.replace(/^[-()_[\]"'.?!:;,+&<>]+|[-()_[\]"'.?!:;,+&<>]+$/g, '')).filter(Boolean);
  const countWords = (s) => s.replace(/<\/?[a-z][^>]*>/g, ' ').replace(/&\S+?;/g, '').replace(/--|\u2014/g, ' ')
    .replace(new RegExp(`[!-/:-@[-\`{-~${SYMBOLS}]`, 'g'), '').split(/\s+/).filter(Boolean).length;
  const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const escape = (s) => s.replace(/[\\^$*+?.()|[\]{}]/g, '\\$&');
  // Several keywords can be separated by commas: the first is the main one, all of them count for density.
  const keywords = String(keyword || '').split(',').map(words).filter((k) => k.length);
  const kwWords = keywords[0] || [];
  const kw = kwWords.join(' ');
  const hasKw = kw !== '';
  const has = (list) => hasKw && list.join(' ').includes(kw);

  // WordPress keeps each block on its own line; the editor here does not, so words of two blocks would stick together.
  const text = fold(String(html || '').replace(/<\/?(p|div|li|ul|ol|h\d|br|section|article|figure|figcaption|table|tr|td|th|details|summary|blockquote|header|footer|d[tdl])\b/gi, ' $&')
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'")
    .replace(/&\S+?;/g, '').replace(/\s+/g, ' ').trim());
  const body = words(text);
  const length = countWords(text);
  const found = hasKw ? (body.join(' ').match(new RegExp(keywords.map((k) => escape(k.join(' '))).join('|'), 'g')) || []).length : 0;
  const density = length ? Number(((found / length) * 100).toFixed(2)) : 0;
  const all = (re, group = 1) => [...text.matchAll(re)].map((m) => m[group]);
  const count = (re) => (text.match(re) || []).length;
  const galleries = count(/\[gallery( [^\]]+?)?\]/g);
  const images = count(/<img\b[^>]*>/g) + galleries + (imageAlt === undefined ? 0 : 1);
  // Any embedded frame counts as a video, even a map; so does a plain link to YouTube or Vimeo.
  const videos = count(/<(?:iframe|video)\b[^>]*>|\[video( [^\]]+?)?\]|(?:vimeo\.com|youtu(?:be\.com|\.be|be\.googleapis\.com))\//g);
  const altPattern = hasKw && new RegExp([...new Set(kwWords)].map(escape).join('.*'));
  // Links: "/" alone, "#..." and tel:/mailto: are not counted.
  const links = [...text.matchAll(/<a [^>]*href=(["'])([a-z/][^"']+)[^>]*>/g)].map(([tag, , href]) => ({
    host: href.match(/^(?:https?:)?\/\/([^/?#]+)/)?.[1], other: /^(?!https?:)[a-z][a-z0-9+.-]*:/.test(href), nofollow: /rel=/.test(tag) && /nofollow/.test(tag) }));
  const isOwn = (l) => !l.host || l.host.includes('tangleviet.vn');
  const external = links.filter((l) => !l.other && !isOwn(l));
  const internal = links.filter((l) => !l.other && isOwn(l));
  const paragraphs = all(/<p\b[^>]*>(.*?)<\/p>/g);
  const longest = Math.max(0, ...(paragraphs.length ? paragraphs : [text]).map(countWords));
  const titleLine = words(title).join(' ');
  const kwAt = hasKw ? titleLine.indexOf(kw) : -1;
  // Rank Math also gives these points when the keyword is anywhere between two subheadings.
  const inHeading = all(/<h[2-6]\b[^>]*>(.*?)<\/h[2-6]>/g).some((h) => has(words(h)));
  const nearHeading = hasKw && new RegExp(`<h[2-6][^>]*>.*?${kwWords.map(escape).join('[\\s\\W]+')}.*?</h[2-6]>`).test(text);
  const url = SEO_SITE + path;

  // Rank Math skips the address, outside link and title number checks on the home page.
  const home = path === '/';
  const checks = [];
  const add = (group, max, points, good, bad) => checks.push({ group, max, points: points === true ? max : Number(points), ok: Boolean(points), text: points ? good : bad });
  const BASIC = 'SEO cơ bản', MORE = 'Bổ sung', TITLE = 'Tiêu đề', READ = 'Nội dung dễ đọc';
  add(BASIC, 38, has(words(title)), 'Tiêu đề Google có từ khóa chính.', 'Thêm từ khóa chính vào tiêu đề Google.');
  add(BASIC, 2, has(words(desc)), 'Mô tả Google có từ khóa chính.', 'Thêm từ khóa chính vào mô tả Google.');
  if (!home) add(BASIC, 5, hasKw && slug(url).includes(slug(kw)), 'Đường dẫn có từ khóa chính.', 'Đường dẫn chưa có từ khóa chính. Trang đã lên Google thì không nên đổi đường dẫn.');
  add(BASIC, 3, has(body.length > 400 ? body.slice(0, Math.floor(body.length / 10)) : body), 'Từ khóa chính có ở đầu nội dung.', 'Dùng từ khóa chính trong 10% đầu của nội dung.');
  add(BASIC, 3, has(body), 'Nội dung có từ khóa chính.', 'Dùng từ khóa chính trong nội dung.');
  add(BASIC, 8, [[2500, 8], [2000, 5], [1500, 4], [1000, 3], [600, 2]].find(([n]) => length >= n)?.[1] || 0,
    `Nội dung dài ${length} chữ${length < 2500 ? ' (từ 2500 chữ được điểm tối đa)' : ''}.`, `Nội dung dài ${length} chữ, nên có ít nhất 600.`);
  add(MORE, 3, nearHeading, inHeading ? 'Tiêu đề phụ có từ khóa chính.' : 'Đã đủ điểm, nhưng chưa tiêu đề phụ nào có từ khóa chính. Nên thêm.', 'Thêm từ khóa chính vào một tiêu đề phụ.');
  add(MORE, 2, hasKw && (galleries > 0 || fold(imageAlt).includes(kw) || all(/<img[^>]*\salt=(["'])(.*?)\1/g, 2).some((alt) => altPattern.test(alt))), 'Có ảnh dùng từ khóa chính trong văn bản thay thế.', 'Thêm từ khóa chính vào văn bản thay thế của một ảnh phù hợp.');
  const densityText = `Mật độ từ khóa ${density.toFixed(2)}% (${found} lần)`;
  add(MORE, 6, density < 0.5 || density > 2.5 ? 0 : density < 0.75 ? 2 : density >= 0.76 && density < 1 ? 3 : 6, `${densityText}.`, `${densityText}, nên khoảng 1%.`);
  if (!home) add(MORE, 4, url.length <= 75, `Đường dẫn dài ${url.length} ký tự.`, `Đường dẫn dài ${url.length} ký tự, nên từ 75 trở xuống. Trang đã lên Google thì không nên đổi.`);
  if (!home) add(MORE, 4, external.length > 0, 'Có liên kết ra website khác.', 'Thêm liên kết đến một nguồn uy tín bên ngoài.');
  if (!home) add(MORE, 2, external.some((l) => !l.nofollow), 'Có liên kết ngoài dạng dofollow.', 'Chưa có liên kết ngoài dạng dofollow.');
  add(MORE, 5, internal.length > 0, 'Có liên kết đến trang khác trên website.', 'Thêm liên kết đến trang khác trên website.');
  add(TITLE, 3, kwAt >= 0 && kwAt < Math.floor(titleLine.length / 2), 'Từ khóa chính nằm ở đầu tiêu đề Google.', 'Đưa từ khóa chính lên đầu tiêu đề Google.');
  if (!home) add(TITLE, 1, /\d/.test(title), 'Tiêu đề Google có số.', 'Thêm một con số vào tiêu đề Google.');
  add(READ, 3, body.length > 0 && longest <= 120, 'Các đoạn văn ngắn gọn.', body.length ? `Có đoạn dài ${longest} chữ, nên tách nhỏ (tối đa 120).` : 'Trang chưa có nội dung.');
  add(READ, 6, Math.min(6, ([0, 1, 2, 4][images] ?? 6) + Math.min(2, videos)), `Có ${images} ảnh, ${videos} video hoặc khung nhúng.`, 'Thêm ảnh hoặc video.');
  // 5 points for Rank Math's paid Content AI, 2 for a table of contents plugin: WordPress counts them in the total even when they are not used.
  add('Chỉ có trên WordPress', home ? 5 : 7, 0, '', 'Điểm cho công cụ riêng của Rank Math (Content AI, mục lục). Không cần sửa ở đây.');
  const sum = (key) => checks.reduce((n, c) => n + c[key], 0);
  return { score: Math.round((sum('points') / sum('max')) * 100), checks };
}
if (typeof module !== 'undefined') module.exports = seoChecks;
