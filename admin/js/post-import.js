// "Nhập từ Excel": many posts from one spreadsheet. Uses the helpers in web-admin.js.
const toSlug = (s) => String(s ?? '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const IMPORT_COLUMNS = {
  title: ['tieu-de', 'tieu-de-bai-viet', 'ten-bai', 'ten-bai-viet', 'title'],
  content: ['noi-dung', 'noi-dung-bai-viet', 'content'],
  keyword: ['tu-khoa', 'tu-khoa-chinh', 'tu-khoa-seo', 'keyword', 'focus-keyword'],
  metaTitle: ['tieu-de-google', 'tieu-de-tren-google', 'tieu-de-seo', 'meta-title', 'seo-title'],
  metaDesc: ['mo-ta', 'mo-ta-google', 'mo-ta-tren-google', 'mo-ta-seo', 'meta-description', 'seo-description'],
  slug: ['duong-dan', 'slug', 'url'],
  images: ['media', 'anh', 'hinh', 'hinh-anh', 'anh-dai-dien', 'image', 'images'],
  date: ['ngay-dang', 'ngay', 'date'],
  time: ['lich-dang', 'gio-dang', 'gio', 'time'],
};
const importColumn = (header) => Object.keys(IMPORT_COLUMNS).find((key) => IMPORT_COLUMNS[key].includes(toSlug(header)));

// Excel stores a date as a day number and a time as a part of a day; typed dates are read day first. Returns what a date-time field needs.
function importTime(date, time) {
  let y, m, d, rest = '';
  let minutes = 8 * 60;
  const readTime = (v) => {
    const typed = typeof v === 'string' && v.match(/(\d{1,2})\s*[:hg]\s*(\d{2})?/i);
    if (typed) minutes = Number(typed[1]) * 60 + Number(typed[2] || 0);
    else if (typeof v === 'number' && v % 1) minutes = Math.round((v % 1) * 1440);
  };
  if (typeof date === 'number') {
    const day = new Date(Date.UTC(1899, 11, 30) + Math.floor(date) * 864e5);
    [y, m, d] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
    readTime(date);
  } else {
    const text = String(date ?? '');
    const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    const local = !iso && text.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
    if (iso) [y, m, d] = iso.slice(1).map(Number);
    else if (local) [d, m, y] = local.slice(1).map(Number);
    else return '';
    rest = text.replace((iso || local)[0], ' ');
    readTime(rest);
  }
  readTime(time);
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d || m > 12 || minutes >= 1440) return '';
  const two = (n) => String(n).padStart(2, '0');
  return `${y}-${two(m)}-${two(d)}T${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

// Plain text from a cell: blank lines split paragraphs, "•" lines become a list, "## " a subheading. HTML is kept as it is.
function importHtml(text) {
  if (/<(p|h[2-4]|ul|ol|div|br|table)\b[^>]*>/i.test(text)) return text;
  const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const out = [];
  let lines = [], items = [];
  const flush = () => {
    if (lines.length) out.push(`<p>${lines.join('<br>')}</p>`);
    if (items.length) out.push(`<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`);
    lines = []; items = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^(#{2,4})\s+(.+)/);
    const item = line.match(/^(?:[•▪◦●‣✔✅☑]\uFE0F?\s*|[-*+]\s+)(.+)/u);
    if (!line) flush();
    else if (heading) { flush(); out.push(`<h${heading[1].length}>${safe(heading[2])}</h${heading[1].length}>`); }
    else if (item) { if (lines.length) flush(); items.push(safe(item[1])); }
    else { if (items.length) flush(); lines.push(safe(line)); }
  }
  flush();
  return out.join('\n');
}

// The posts of the first sheet that has a content column, or null.
function importPosts(sheets) {
  for (const { rows } of sheets) {
    const head = rows.slice(0, 10).findIndex((r) => r.some((c) => importColumn(c) === 'content'));
    if (head < 0) continue;
    const at = {};
    rows[head].forEach((c, i) => { const key = importColumn(c); if (key && !(key in at)) at[key] = i; });
    const posts = rows.slice(head + 1).map((r) => {
      const cell = (key) => (key in at ? r[at[key]] : null) ?? '';
      const text = (key) => String(cell(key)).trim();
      let title = text('title'), content = text('content');
      if (!title && content && !/^</.test(content)) {
        // No title column: the first line is the title, without the emoji in front. A long first line stays in the text too.
        const first = content.split('\n')[0];
        title = first.replace(/^#+\s*/, '').replace(/^[^\p{L}\p{N}“"'(]+/u, '').trim();
        if (title.length > 110) title = `${title.slice(0, 100).replace(/\s+\S*$/, '')}…`;
        else content = content.slice(first.length).trim();
      }
      return {
        title, slug: text('slug').replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, ''), keyword: text('keyword'), metaTitle: text('metaTitle'), metaDesc: text('metaDesc'),
        html: importHtml(content), when: importTime(cell('date'), cell('time')), badDate: Boolean(text('date')) && !importTime(cell('date'), cell('time')),
        images: text('images').split(/[\n,;|]+/).map((s) => s.trim()).filter(Boolean), empty: !text('content'),
      };
    }).filter((p) => !p.empty);
    return posts;
  }
  return null;
}

const imageKey = (name) => name.normalize('NFC').toLowerCase().split(/[\\/]/).pop();
const noExtension = (key) => key.replace(/\.[a-z0-9]+$/, '');
// The exact name first; then the same name with another ending, because a sheet often says .jpg for a .png file.
function findImage(name, files) {
  const key = imageKey(name);
  return files.find((f) => imageKey(f.name) === key) || files.find((f) => noExtension(imageKey(f.name)) === noExtension(key));
}

let importList = [], importFiles = [], importRunning = false;
let importFolderChosen = false; // by hand, so a new Excel file must not replace it

async function openImport() {
  if (!leavePost()) return;
  post = null;
  history.replaceState(null, '', location.pathname);
  const r = await api('GET', '/api/cms/pages');
  if (!r) return;
  allPages = r.pages;
  showSection('import', 'posts');
  renderImport();
}
async function readExcel(body) {
  if (importRunning) return;
  const r = await api('POST', '/api/cms/import', body);
  if (!r) return;
  const posts = r.sheets && importPosts(r.sheets);
  if (!posts) return toast(r.sheets ? 'Không thấy cột “Nội dung” trong tệp Excel.' : 'Đây không phải tệp Excel.', true);
  importList = posts.map((p) => ({ ...p, on: true }));
  // The pictures are usually next to the Excel file, so look there without being asked.
  if (r.folder && !importFolderChosen) { $('importImagePath').value = r.folder; await readImageFolder(r.folder, false); }
  renderImport();
}
async function readImageFolder(path, chosen = true) {
  if (importRunning) return;
  const r = await api('POST', '/api/cms/import', { path });
  if (!r) return;
  if (!r.files) return toast('Hãy dán đường dẫn của thư mục ảnh.', true);
  importFiles = r.files.map((file) => ({ name: file, path: file }));
  importFolderChosen = chosen;
  renderImport();
}
function pickImageFolder(input) {
  if (importRunning) return;
  importFiles = [...input.files].filter((f) => /\.(jpe?g|png|webp|gif)$/i.test(f.name)).map((file) => ({ name: file.name, file }));
  importFolderChosen = true;
  input.value = '';
  renderImport();
}

const importImages = (p) => p.images.map((name) => ({ name, found: /^\/(img|uploads)\//.test(name) ? { url: name } : findImage(name, importFiles) }));
const importSlug = (p) => p.slug || `tin-tuc/${toSlug(p.title) || 'ten-bai-viet'}`;
const extraImages = (p, urls) => urls.slice(1).map((url) => `\n<figure><img src="${esc(url)}" alt="${esc(p.title)}" loading="lazy"></figure>`).join('');
function importAsPost(p) {
  const urls = importImages(p).filter((i) => i.found).map(() => '/img/logo.webp');
  return { title: p.title, slug: importSlug(p), seo_keyword: p.keyword, meta_title: p.metaTitle, meta_desc: p.metaDesc, featured_image: urls[0] || '', content_html: p.html + extraImages(p, urls) };
}
const importScore = (p, i) => (p.keyword.trim() ? `<button type="button" class="link-btn" aria-label="Xem chi tiết điểm SEO" onclick="showImportSeo(${i})">${scoreBadge(pageChecks(importAsPost(p)).score)}</button>` : 'Cần từ khóa');
function showImportSeo(i) {
  openModal('Chi tiết SEO', `<h3 style="margin-bottom:12px;">${esc(importList[i].title)}</h3><div id="importSeo"></div>`);
  renderSeoPanel($('importSeo'), importAsPost(importList[i]));
}
const importWhen = (p) => (p.when && new Date(p.when) > new Date() ? '' : p.badDate && !p.when ? 'Không đọc được ngày: sẽ là bản nháp' : p.when ? 'Đã qua giờ: sẽ là bản nháp' : 'Chưa có ngày: sẽ là bản nháp');
const slugTaken = (p) => allPages.some((x) => x.slug === importSlug(p) || x.slug === `tin-tuc/${importSlug(p)}`);
const importResult = (p) => (p.id ? `<strong style="color:#15803D;">✓ ${p.result}</strong><br><button type="button" class="link-btn" onclick="openPost(${p.id})">Sửa bài</button>` : p.result ? esc(p.result) : slugTaken(p) ? '<span style="color:#B91C1C;">Đường dẫn đã có bài khác</span>' : '');

function changeImport(i, field, value) {
  const p = importList[i];
  p[field] = value;
  if (field === 'when') $(`importWhen${i}`).textContent = importWhen(p);
  $(`importScore${i}`).innerHTML = importScore(p, i);
  $(`importResult${i}`).innerHTML = importResult(p);
  importSummary();
}
function importSummary() {
  const chosen = importList.filter((p) => p.on && !p.id);
  const missing = importList.reduce((n, p) => n + importImages(p).filter((x) => !x.found).length, 0);
  $('importSummary').textContent = `${importList.length} bài trong tệp, đang chọn ${chosen.length}. ${importFiles.length} ảnh trong thư mục${missing ? `, còn thiếu ${missing} ảnh` : ''}.`;
  $('importDraftBtn').disabled = $('importScheduleBtn').disabled = importRunning || !chosen.length;
}
function renderImport() {
  $('importResults').hidden = !importList.length;
  $('importBody').innerHTML = importList.map((p, i) => {
    const lock = p.id || importRunning ? 'disabled' : '';
    return `<tr>
      <td><input type="checkbox" aria-label="Chọn bài ${i + 1}" ${p.on ? 'checked' : ''} ${lock} onchange="changeImport(${i}, 'on', this.checked)"></td>
      <td><textarea class="wp-textarea import-title" rows="2" maxlength="300" aria-label="Tiêu đề bài ${i + 1}" ${lock} oninput="changeImport(${i}, 'title', this.value)">${esc(p.title)}</textarea></td>
      <td><input class="wp-input" aria-label="Từ khóa chính bài ${i + 1}" placeholder="Từ khóa chính" value="${esc(p.keyword)}" ${lock} oninput="changeImport(${i}, 'keyword', this.value)"></td>
      <td>${importImages(p).map(({ name, found }) => `<div style="color:${found ? '#15803D' : '#B91C1C'};">${found ? '✓' : '✗ Thiếu:'} ${esc(imageKey(found?.name || name))}</div>`).join('') || 'Không có'}</td>
      <td><input type="datetime-local" class="wp-input" aria-label="Ngày giờ đăng bài ${i + 1}" value="${p.when}" ${lock} onchange="changeImport(${i}, 'when', this.value)"><small id="importWhen${i}">${importWhen(p)}</small></td>
      <td id="importScore${i}">${importScore(p, i)}</td>
      <td id="importResult${i}">${importResult(p)}</td>
    </tr>`;
  }).join('');
  importSummary();
}

async function importOne(p, schedule) {
  if (!p.title.trim()) throw new Error('Chưa có tiêu đề.');
  p.urls ||= [];
  const found = importImages(p).filter((x) => x.found).map((x) => x.found);
  // Kept on the row, so trying again after an error does not store the same picture twice.
  for (const image of found.slice(p.urls.length)) {
    const up = image.url ? image : await api('POST', '/api/cms/media', image.path ? { path: image.path } : { filename: image.file.name, dataUrl: await readDataUrl(image.file) });
    if (!up) throw new Error(`Ảnh ${imageKey(image.name)}: ${lastApiError}`);
    p.urls.push(up.url);
  }
  const timed = schedule && p.when && new Date(p.when) > new Date();
  const r = await api('POST', '/api/cms/pages', { ...importAsPost(p), type: 'post', slug: p.slug, featured_image: p.urls[0] || '', content_html: p.html + extraImages(p, p.urls),
    status: timed ? 'scheduled' : 'draft', scheduled_at: timed ? new Date(p.when).toISOString() : undefined });
  if (!r) throw new Error(lastApiError);
  p.id = r.id;
  p.result = timed ? 'Đã hẹn giờ' : 'Bản nháp';
}
async function runImport(schedule) {
  if (importRunning) return;
  const chosen = importList.filter((p) => p.on && !p.id);
  const missing = chosen.filter((p) => importImages(p).some((x) => !x.found)).length;
  if (missing && !confirm(`${missing} bài còn thiếu ảnh. Vẫn nhập, và thêm ảnh sau?`)) return;
  importRunning = true;
  for (const p of chosen) {
    p.result = 'Đang nhập…';
    renderImport();
    try { await importOne(p, schedule); } catch (e) { p.result = `Chưa nhập được. ${e.message}`; }
  }
  importRunning = false;
  renderImport();
  const failed = chosen.filter((p) => !p.id).length;
  toast(`Đã nhập ${chosen.length - failed} bài${failed ? `, ${failed} bài bị lỗi` : ''}.`, failed > 0);
}
if (typeof module !== 'undefined') module.exports = { importTime, importHtml, importPosts, findImage };
