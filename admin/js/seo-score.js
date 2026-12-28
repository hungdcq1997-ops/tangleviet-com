// On-page SEO checks with the same points as Rank Math's content analysis for non-English sites (GPL plugin, read Dec 2026).
// Left out: its Table of Contents and Content AI checks (7 points only its own plugins can give) and "keyword used before", which has no points.
// Different on purpose: Vietnamese accents count (gói is not gọi), and a subheading must hold the whole keyword itself.
const SEO_SITE = 'https://tangleviet.vn';

function seoChecks({ keyword, title, desc, path, html }) {
  const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const words = (s) => norm(s).match(/[\p{L}\p{N}]+/gu) || [];
  const toText = (s) => s.replace(/<br\b[^>]*>|<\/?(p|div|li|h\d|section|td|tr|summary)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const slug = (s) => norm(s).replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Compared as padded word lists, so "tang" does not match inside another word.
  const line = (list) => ` ${list.join(' ')} `;
  // Several keywords can be separated by commas: the first is the main one, all of them count for density.
  const keywords = String(keyword || '').split(',').map(words).filter((k) => k.length);
  const kwWords = keywords[0] || [];
  const kw = line(kwWords);
  const hasKw = kw.trim() !== '';
  const has = (s) => hasKw && line(words(s)).includes(kw);

  const body = words(toText(html));
  const found = body.filter((_, i) => keywords.some((k) => k.every((w, j) => body[i + j] === w))).length;
  const density = body.length ? Number(((found / body.length) * 100).toFixed(2)) : 0;
  const all = (re) => [...html.matchAll(re)].map((m) => m[1]);
  const alts = all(/<img\b[^>]*\salt="([^"]*)"/gi);
  const images = (html.match(/<img\b/gi) || []).length;
  const videos = (html.match(/<video\b|<iframe\b[^>]*(youtu\.?be|vimeo)/gi) || []).length;
  const links = [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>/gi)].map(([tag, href]) => ({ href, nofollow: /\srel="[^"]*nofollow/i.test(tag) }));
  const own = /^https?:\/\/([^/]*\.)?tangleviet\.vn(\/|$)/;
  const external = links.filter((l) => /^https?:\/\//.test(l.href) && !own.test(l.href));
  // A link to the home page alone does not count.
  const internal = links.filter((l) => /^\/[^/]/.test(l.href) || own.test(l.href));
  const longest = Math.max(0, ...all(/<p\b[^>]*>([\s\S]*?)<\/p>/gi).map((p) => words(toText(p)).length));
  const titleLine = line(words(title));
  const kwAt = hasKw ? titleLine.indexOf(kw) : -1;
  const inOrder = (alt) => { let i = 0; for (const w of words(alt)) if (w === kwWords[i]) i += 1; return hasKw && i === kwWords.length; };
  const url = SEO_SITE + path;

  // Rank Math skips the address, outside link and title number checks on the home page.
  const home = path === '/';
  const checks = [];
  const add = (group, max, points, good, bad) => checks.push({ group, max, points: points === true ? max : Number(points), ok: Boolean(points), text: points ? good : bad });
  const BASIC = 'SEO cơ bản', MORE = 'Bổ sung', TITLE = 'Tiêu đề', READ = 'Nội dung dễ đọc';
  add(BASIC, 38, has(title), 'Tiêu đề Google có từ khóa chính.', 'Thêm từ khóa chính vào tiêu đề Google.');
  add(BASIC, 2, has(desc), 'Mô tả Google có từ khóa chính.', 'Thêm từ khóa chính vào mô tả Google.');
  if (!home) add(BASIC, 5, hasKw && slug(path).includes(slug(kw)), 'Đường dẫn có từ khóa chính.', 'Đường dẫn chưa có từ khóa chính. Trang đã lên Google thì không nên đổi đường dẫn.');
  add(BASIC, 3, has((body.length > 400 ? body.slice(0, Math.floor(body.length / 10)) : body).join(' ')), 'Từ khóa chính có ở đầu nội dung.', 'Dùng từ khóa chính trong 10% đầu của nội dung.');
  add(BASIC, 3, found > 0, 'Nội dung có từ khóa chính.', 'Dùng từ khóa chính trong nội dung.');
  add(BASIC, 8, [[2500, 8], [2000, 5], [1500, 4], [1000, 3], [600, 2]].find(([n]) => body.length >= n)?.[1] || 0,
    `Nội dung dài ${body.length} chữ${body.length < 2500 ? ' (từ 2500 chữ được điểm tối đa)' : ''}.`, `Nội dung dài ${body.length} chữ, nên có ít nhất 600.`);
  add(MORE, 3, all(/<h[2-6]\b[^>]*>([\s\S]*?)<\/h[2-6]>/gi).some((h) => has(toText(h))), 'Tiêu đề phụ có từ khóa chính.', 'Thêm từ khóa chính vào một tiêu đề phụ.');
  add(MORE, 2, alts.some(inOrder), 'Có ảnh dùng từ khóa chính trong văn bản thay thế.', 'Thêm từ khóa chính vào văn bản thay thế của một ảnh phù hợp.');
  const densityText = `Mật độ từ khóa ${density.toFixed(2)}% (${found} lần)`;
  add(MORE, 6, density < 0.5 || density > 2.5 ? 0 : density < 0.75 ? 2 : density < 1 ? 3 : 6, `${densityText}.`, `${densityText}, nên khoảng 1%.`);
  if (!home) add(MORE, 4, url.length <= 75, `Đường dẫn dài ${url.length} ký tự.`, `Đường dẫn dài ${url.length} ký tự, nên từ 75 trở xuống. Trang đã lên Google thì không nên đổi.`);
  if (!home) add(MORE, 4, external.length > 0, 'Có liên kết ra website khác.', 'Thêm liên kết đến một nguồn uy tín bên ngoài.');
  if (!home) add(MORE, 2, external.some((l) => !l.nofollow), 'Có liên kết ngoài dạng dofollow.', 'Chưa có liên kết ngoài dạng dofollow.');
  add(MORE, 5, internal.length > 0, 'Có liên kết đến trang khác trên website.', 'Thêm liên kết đến trang khác trên website.');
  add(TITLE, 3, kwAt >= 0 && kwAt < Math.floor((titleLine.length - 2) / 2), 'Từ khóa chính nằm ở đầu tiêu đề Google.', 'Đưa từ khóa chính lên đầu tiêu đề Google.');
  if (!home) add(TITLE, 1, /\d/.test(title), 'Tiêu đề Google có số.', 'Thêm một con số vào tiêu đề Google.');
  add(READ, 3, body.length > 0 && longest <= 120, 'Các đoạn văn ngắn gọn.', body.length ? `Có đoạn dài ${longest} chữ, nên tách nhỏ (tối đa 120).` : 'Trang chưa có nội dung.');
  add(READ, 6, Math.min(6, ([0, 1, 2, 4][images] ?? 6) + Math.min(2, videos)), `Có ${images} ảnh, ${videos} video.`, 'Thêm ảnh hoặc video.');
  const sum = (key) => checks.reduce((n, c) => n + c[key], 0);
  return { score: Math.round((sum('points') / sum('max')) * 100), checks };
}
if (typeof module !== 'undefined') module.exports = seoChecks;
