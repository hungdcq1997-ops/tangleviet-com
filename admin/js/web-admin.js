// Admin screens, cut down from the Hoa Viếng handoff to the sections used in the first version.
let currentUser = null;
let lastApiError = '';
let allMedia = [], allPages = [], allUsers = [];

const ROLES = { super_admin: 'Quản trị viên', editor: 'Biên tập viên' };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function toast(msg, isErr) {
  const el = $('wpToast');
  el.textContent = msg;
  el.classList.toggle('error', Boolean(isErr));
  el.classList.add('open');
  clearTimeout(window._toastT);
  window._toastT = setTimeout(() => el.classList.remove('open'), 4000);
}

// Returns the reply, or null after telling the user what went wrong.
async function api(method, url, body) {
  lastApiError = 'Không kết nối được máy chủ.';
  try {
    const r = await fetch(url, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method });
    if (r.status === 401) {
      // Leaving now would lose the text being written.
      if (postDirty() || frameDirty()) toast('Phiên đăng nhập đã hết. Hãy đăng nhập lại ở một thẻ khác, rồi quay lại đây và lưu.', true);
      else location.href = '/login.html';
      return null;
    }
    const data = await r.json();
    if (r.ok) return data;
    lastApiError = data.error;
    if (data.conflict) {
      const replace = confirm(`${data.error}\n\nBấm OK để thay bằng bản của bạn (nội dung kia vẫn còn trong “Lịch sử”). Bấm Hủy để dừng lại.`);
      return replace ? await api(method, url, { ...body, rev: undefined }) : null;
    }
    toast(data.error, true);
  } catch { toast('Không kết nối được máy chủ. Vui lòng thử lại.', true); }
  return null;
}

function toggleWpDrawer(force) {
  const open = $('wpSidebar').classList.toggle('mobile-open', force);
  $('wpMobileOverlay').classList.toggle('open', open);
}

const LOADERS = { dashboard: loadDashboard, media: loadMedia, pages: loadPages, posts: loadPosts, redirections: loadRedirections, users: loadUsers };
function switchTab(tab) {
  if (!leavePost() || !leaveFrame()) return;
  post = null;
  frameEdit = null;
  history.replaceState(null, '', location.pathname);
  showSection(tab);
  LOADERS[tab]();
}
function showSection(tab, navTab = tab) {
  document.querySelectorAll('.wp-section').forEach((s) => s.classList.toggle('active', s.id === 'sec-' + tab));
  document.querySelectorAll('.wp-nav-item').forEach((n) => n.classList.toggle('active', n.dataset.tab === navTab));
  $('sec-' + tab).querySelectorAll('.seg').forEach(slideSeg);
  toggleWpDrawer(false);
}

function openModal(title, html, wide = false) {
  $('genericModal').classList.toggle('wide', wide);
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = html;
  $('genericModal').classList.add('open');
  $('modalBody').querySelector('input:not([readonly]), button')?.focus();
}
function closeModal() {
  // Leaving a field is what saves it in the picture details, also when Esc closes the window.
  if ($('modalBody').contains(document.activeElement)) document.activeElement.blur();
  $('genericModal').classList.remove('open');
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// Slides the pill of a segmented control under the pressed button.
function slideSeg(bar) {
  const on = bar.querySelector('[aria-pressed=true]');
  if (!on?.offsetWidth) return;
  bar.style.setProperty('--x', `${on.offsetLeft}px`);
  bar.style.setProperty('--w', `${on.offsetWidth}px`);
  // Not on the first drawing: the pill would fly in from the corner.
  requestAnimationFrame(() => bar.classList.add('moves'));
}
window.addEventListener('resize', () => document.querySelectorAll('.seg').forEach(slideSeg));

// Overview
async function loadDashboard() {
  const [r, p, m] = await Promise.all([api('GET', '/api/cms/overview'), api('GET', '/api/cms/pages'), api('GET', '/api/cms/media')]);
  if (!r || !p || !m) return;
  allPages = p.pages;
  const s = r.stats;
  $('dashboardKpis').innerHTML = [['Trang', s.pagesCount, 'fa-file-lines', 'pages'], ['Bài viết', s.postsCount, 'fa-newspaper', 'posts'], ['Ảnh trong thư viện', s.mediaCount, 'fa-image', 'media'],
    ...(currentUser.role === 'super_admin' ? [['Tài khoản', s.usersCount, 'fa-users-gear', 'users']] : []),
    ['Sao lưu gần nhất', s.lastBackup ? s.lastBackup.split('-').reverse().join('/') : 'Chưa có', 'fa-database']]
    .map(([label, n, icon, tab]) => `<${tab ? `button type="button" onclick="switchTab('${tab}')"` : 'div'} class="kpi-card"><i class="fa-solid ${icon}" aria-hidden="true"></i><span class="kpi-label">${label}</span><span class="kpi-val ${tab ? '' : 'text'}">${n}</span></${tab ? 'button' : 'div'}>`).join('');

  const live = allPages.filter((x) => x.status !== 'trash');
  const count = (test) => live.filter(test).length;
  const todo = [
    ['Trang và bài viết chưa có từ khóa SEO', count((x) => !x.seo_keyword), 'fa-magnifying-glass', "switchTab('pages')"],
    ['Ảnh chưa có văn bản thay thế (Alt)', m.files.filter(noAlt).length, 'fa-image', "mediaFilter = 'noalt'; switchTab('media')"],
    ['Bài viết còn là bản nháp', count((x) => x.type === 'post' && x.status === 'draft'), 'fa-pen', "listFilter.post = 'draft'; switchTab('posts')"],
  ];
  const planned = count((x) => x.status === 'scheduled');
  const recent = [...live].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const card = (width, title, note, html) => `<section class="wp-card ${width}"><div class="wp-card-header"><h2 style="font:inherit;">${title}</h2><span class="card-note">${note}</span></div><div class="wp-card-body">${html}</div></section>`;
  $('dashboardCards').innerHTML = card('w7', 'Lượt sửa nội dung', '14 ngày qua', editBars(s.edits)) + card('w5', 'Điểm SEO', 'Trang và bài viết', seoDonut(live))
    + card('w7', 'Việc nên làm', planned ? `${planned} bài đang hẹn giờ đăng` : '', `<ul class="rows">${todo.map(([label, n, icon, go]) => `<li>${n
      ? `<button type="button" onclick="${go}"><i class="fa-solid ${icon}" aria-hidden="true"></i><span>${label}</span><b>${n}</b><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`
      : `<div class="row"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><span>${label}</span><b>Xong</b></div>`}</li>`).join('')}</ul>`)
    + card('w5', 'Sửa gần đây', '', `<ul class="rows">${recent.map((x) => `<li><button type="button" onclick="${x.type === 'post' ? `openPost(${x.id})` : `location.href = '/ux-builder.html?page=${encodeURIComponent(pagePath(x))}'`}"><span>${esc(x.title)}<small>${esc(x.author)} · ${localTime(x.updated_at)}</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button></li>`).join('')}</ul>`);
}
function editBars(edits) {
  const byDay = new Map(edits.map((e) => [e.day, e.n]));
  // The server counts days in Vietnam time.
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() + 7 * 3600e3 - (13 - i) * 864e5).toISOString().slice(0, 10))
    .map((day) => ({ label: day.slice(5).split('-').reverse().join('/'), n: byDay.get(day) || 0 }));
  const max = Math.max(...days.map((d) => d.n));
  if (!max) return '<p>Chưa có lần sửa nào trong 14 ngày qua.</p>';
  const peak = days.findIndex((d) => d.n === max);
  return `<ol class="bars">${days.map((d, i) => `<li style="--i:${i}; --h:${(d.n / max) * 100}%;"><b class="${d.n ? '' : 'none'}" style="height:var(--h);"></b>${i === peak ? `<span class="peak" aria-hidden="true">${d.n}</span>` : ''}<span class="tip">${d.label}: ${d.n} lượt</span></li>`).join('')}</ol>
    <div class="bar-days" aria-hidden="true">${days.map((d) => `<span>${d.label}</span>`).join('')}</div>`;
}
function seoDonut(items) {
  const groups = [['Tốt (trên 80)', 'var(--good)'], ['Khá (51–80)', 'var(--fair)'], ['Cần sửa (50 trở xuống)', 'var(--poor)'], ['Chưa đặt từ khóa', 'var(--line-strong)']].map(([label, color]) => ({ label, color, n: 0 }));
  for (const x of items) {
    const score = x.seo_keyword ? pageChecks(x).score : null;
    groups[score === null ? 3 : score > 80 ? 0 : score > 50 ? 1 : 2].n += 1;
  }
  const shown = groups.filter((g) => g.n);
  const gap = shown.length > 1 ? 1 : 0;
  let from = 0;
  const arcs = shown.map((g) => {
    const share = (g.n / items.length) * 100;
    const arc = `<circle cx="82" cy="82" r="74" pathLength="100" style="stroke:${g.color};" stroke-dasharray="${Math.max(share - gap, 0.5)} 100" stroke-dashoffset="${-from}"><title>${g.label}: ${g.n}</title></circle>`;
    from += share;
    return arc;
  }).join('');
  return `<div class="donut"><div class="donut-ring"><svg viewBox="0 0 164 164" aria-hidden="true">${arcs}</svg><p><strong>${items.length - groups[3].n}/${items.length}</strong>đã có từ khóa</p></div>
    <ul>${groups.map((g) => `<li style="--c:${g.color};">${g.label}<b>${g.n}</b></li>`).join('')}</ul></div>`;
}

// Images
let mediaFilter = 'all';
// Backgrounds and unused pictures need no text.
const noAlt = (f) => f.in_text && f.alts.some((w) => !w.alt);
async function loadMedia() {
  const r = await api('GET', `/api/cms/media${mediaFilter === 'removed' ? '?removed' : ''}`);
  if (!r) return;
  allMedia = r.files;
  renderMediaGrid();
}
function mediaShown(f) {
  if (mediaFilter === 'noalt' && !noAlt(f)) return false;
  return `${f.name} ${f.title} ${f.caption} ${f.alts.map((w) => `${w.alt} ${w.pages.join(' ')}`).join(' ')}`.toLowerCase().includes($('searchMedia').value.toLowerCase());
}
function renderMediaGrid() {
  renderMediaFilters();
  $('mediaGrid').innerHTML = allMedia.map((f, i) => (!mediaShown(f) ? '' : `
    <div class="media-tile">
      <button type="button" class="media-open" aria-label="Xem và sửa chi tiết ảnh ${esc(f.name)}" onclick="openMedia(${i})"><img src="${esc(f.url)}" alt="" loading="lazy"></button>
      <div class="media-tile-meta">
        <div class="media-tile-name" title="${esc(f.name)}">${esc(f.name)}</div>
        ${f.alts.map((w, n) => `<textarea class="wp-textarea media-tile-alt" maxlength="300" rows="3" aria-label="Văn bản thay thế của ${esc(f.name)}" placeholder="Mô tả ảnh (Alt)" onchange="saveAlt(${i}, ${n}, this)">${esc(w.alt)}</textarea>
        <div class="media-tile-pages">${esc(w.pages.join(', ')) || 'Chưa dùng ở trang nào'}</div>`).join('')}
        <div class="actions">${mediaFilter === 'removed' ? `<button type="button" class="wp-btn small" onclick="restoreMedia(${i})">Đưa lại vào thư viện</button>` : `
          <button type="button" class="wp-btn small" onclick="navigator.clipboard.writeText('${esc(f.url)}'); toast('Đã chép đường dẫn ảnh.')">Chép đường dẫn</button>
          <button type="button" class="wp-btn wp-btn-danger icon small" title="Xóa ảnh" aria-label="Xóa ảnh ${esc(f.name)}" onclick="deleteMedia(${i})"><i class="fa-solid fa-trash"></i></button>`}
        </div>
      </div>
    </div>`)).join('') || `<p>${mediaFilter === 'removed' ? 'Chưa có ảnh nào ở đây.' : 'Không tìm thấy ảnh.'}</p>`;
}
function renderMediaFilters() {
  const options = { all: 'Tất cả', noalt: 'Chưa có mô tả', removed: 'Đã xóa' };
  const n = { all: allMedia.length, noalt: allMedia.filter(noAlt).length };
  // The two lists come from the server separately, so only the open one can be counted.
  $('mediaFilters').innerHTML = Object.entries(options).map(([key, label]) => `<button type="button" aria-pressed="${mediaFilter === key}" onclick="setMediaFilter('${key}')">${label}${mediaFilter === 'removed' || key === 'removed' ? '' : `<small>${n[key]}</small>`}</button>`).join('');
  slideSeg($('mediaFilters'));
}
function setMediaFilter(key) {
  const reload = (key === 'removed') !== (mediaFilter === 'removed');
  mediaFilter = key;
  return reload ? loadMedia() : renderMediaGrid();
}
async function saveAlt(i, n, input) {
  const wording = allMedia[i].alts[n];
  const r = await api('PUT', '/api/cms/image-alts', { src: allMedia[i].url, old_alt: wording.alt, alt: input.value });
  if (!r) return;
  wording.alt = input.value = r.alt;
  renderMediaFilters();
  if ($('modalBody').contains(input)) renderMediaGrid();
  toast('✓ Đã lưu văn bản thay thế.');
}
const fileSize = (n) => (n < 1e6 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
function openMedia(i) {
  const f = allMedia[i];
  const prev = allMedia.findLastIndex((x, n) => n < i && mediaShown(x));
  const next = allMedia.findIndex((x, n) => n > i && mediaShown(x));
  const field = (id, label, control, hint = '') => `<div class="page-field"><div><label for="${id}">${label}</label></div>${control}${hint && `<small>${hint}</small>`}</div>`;
  const info = `onchange="saveMediaInfo(${i})"`;
  openModal('Chi tiết ảnh', `
    <div class="page-cols">
      <div><img class="media-preview" src="${esc(f.url)}" alt="${esc(f.alt)}" onload="$('mediaDims').textContent = this.naturalWidth + ' × ' + this.naturalHeight + ' pixel'"></div>
      <div class="page-seo media-details">
        <p>${f.site ? 'Ảnh có sẵn của website.' : `<strong>Tải lên lúc:</strong> ${localTime(f.mtime)}${f.uploaded_by && `<br><strong>Người tải lên:</strong> ${esc(f.uploaded_by)}`}`}
          <br><strong>Tên tệp:</strong> ${esc(f.name)}<br><strong>Loại tệp:</strong> ${esc(f.name.split('.').pop().toUpperCase())}
          <br><strong>Dung lượng:</strong> ${fileSize(f.size)}<br><strong>Kích thước:</strong> <span id="mediaDims">…</span></p>
        ${f.alts.map((w, n) => field(`mediaAlt${n}`, 'Văn bản thay thế (Alt)', `<textarea class="wp-textarea" id="mediaAlt${n}" maxlength="300" placeholder="Mô tả đúng những gì có trong ảnh" onchange="saveAlt(${i}, ${n}, this)">${esc(w.alt)}</textarea>`,
    `${w.pages.length ? `Đang dùng ở: ${esc(w.pages.join(', '))}. ` : ''}Để trống nếu ảnh chỉ để trang trí.`)).join('')}
        ${field('mediaTitle', 'Tiêu đề', `<input class="wp-input" id="mediaTitle" maxlength="300" value="${esc(f.title)}" ${info}>`, 'Giúp tìm ảnh trong thư viện.')}
        ${field('mediaCaption', 'Chú thích', `<textarea class="wp-textarea" id="mediaCaption" maxlength="500" ${info}>${esc(f.caption)}</textarea>`, 'Tự hiện dưới ảnh khi chèn ảnh vào bài viết. Bài đã có ảnh này không đổi.')}
        ${field('mediaDesc', 'Miêu tả', `<textarea class="wp-textarea" id="mediaDesc" maxlength="2000" ${info}>${esc(f.description)}</textarea>`, 'Ghi chú nội bộ, khách không thấy.')}
        ${field('mediaUrl', 'Đường dẫn tệp', `<div class="page-slug"><input class="wp-input" id="mediaUrl" readonly value="${esc(f.url)}"><button type="button" class="wp-btn" onclick="navigator.clipboard.writeText('${esc(f.url)}'); toast('Đã chép đường dẫn ảnh.')">Chép</button></div>`)}
      </div>
    </div>
    <div class="page-actions">
      <button type="button" class="wp-btn" ${prev < 0 ? 'disabled' : ''} onclick="openMedia(${prev})"><i class="fa-solid fa-chevron-left"></i> Ảnh trước</button>
      <button type="button" class="wp-btn" ${next < 0 ? 'disabled' : ''} onclick="openMedia(${next})">Ảnh sau <i class="fa-solid fa-chevron-right"></i></button>
      <small class="hide-sm">Tự động lưu khi bạn rời ô nhập.</small>
      ${mediaFilter === 'removed' ? '' : `<button type="button" class="wp-btn wp-btn-danger" onclick="deleteMedia(${i})">Xóa ảnh</button>`}
      <a class="wp-btn" href="${esc(f.url)}" download>Tải về</a>
      <button type="button" class="wp-btn wp-btn-primary" onclick="closeModal()">Xong</button>
    </div>`, true);
}
async function saveMediaInfo(i) {
  const f = allMedia[i];
  const r = await api('PUT', '/api/cms/media', { src: f.url, title: $('mediaTitle').value, caption: $('mediaCaption').value, description: $('mediaDesc').value });
  if (!r) return;
  Object.assign(f, { title: r.title, caption: r.caption, description: r.description });
  renderMediaGrid();
  toast('✓ Đã lưu thông tin ảnh.');
}
const readDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error(`Không đọc được tệp ${file.name}.`));
  reader.readAsDataURL(file);
});
async function uploadMediaFile(input, done = loadMedia) {
  const file = input.files[0];
  if (!file) return;
  const r = await api('POST', '/api/cms/media', { filename: file.name, dataUrl: await readDataUrl(file) });
  input.value = '';
  if (r) { toast('✓ Đã tải ảnh lên.'); done(r); }
}
// A picture, or every picture in a folder, on the computer that runs the hub.
async function addLocalMedia(path) {
  const r = await api('POST', '/api/cms/import', { path });
  if (!r) return;
  if (!r.files?.length) return toast('Không có ảnh nào ở đường dẫn này.', true);
  if (r.files.length > 1 && !confirm(`Thêm ${r.files.length} ảnh vào thư viện?`)) return;
  let added = 0;
  for (const file of r.files) {
    if (await api('POST', '/api/cms/media', { path: file })) added += 1;
  }
  toast(`Đã thêm ${added}/${r.files.length} ảnh.`, added < r.files.length);
  loadMedia();
}
// Choose a picture; onPick gets its address, its thumbnail and its saved description.
async function pickMedia(onPick) {
  const r = await api('GET', '/api/cms/media');
  if (!r) return;
  allMedia = r.files;
  window.mediaPicked = (i, button) => { closeModal(); onPick(allMedia[i].url, button.querySelector('img'), allMedia[i].alt, allMedia[i].caption); };
  openModal('Chọn ảnh', `
    <div style="display:flex; gap:8px; margin-bottom:12px;">
      <input class="wp-input" placeholder="Tìm ảnh..." aria-label="Tìm ảnh" oninput="const q = this.value.toLowerCase(); document.querySelectorAll('.pick-tile').forEach((t) => { t.hidden = !t.title.toLowerCase().includes(q); })">
      <label class="wp-btn wp-btn-primary" style="cursor:pointer; white-space:nowrap;"><i class="fa-solid fa-upload"></i> Tải ảnh mới<input type="file" class="sr" accept="image/*" id="mUpload"></label>
    </div>
    ${currentUser.role === 'super_admin' ? `<form class="local-path" style="margin-bottom:12px;" id="mLocal"><input class="wp-input" required aria-label="Đường dẫn ảnh trên máy" placeholder="Hoặc dán đường dẫn ảnh trên máy"><button class="wp-btn">Lấy ảnh</button></form>` : ''}
    <div class="pick-grid">${allMedia.map((f, i) => `<button type="button" class="pick-tile" title="${esc(`${f.name} ${f.title} ${f.alt}`)}" onclick="mediaPicked(${i}, this)"><img src="${esc(f.url)}" alt="${esc(f.alt || f.name)}" loading="lazy"></button>`).join('')}</div>`);
  const use = async (up) => {
    const img = new Image();
    img.src = up.url;
    await img.decode().catch(() => {});
    closeModal();
    onPick(up.url, img, '');
  };
  $('mUpload').onchange = (e) => uploadMediaFile(e.target, use);
  if ($('mLocal')) $('mLocal').onsubmit = async (e) => {
    e.preventDefault();
    const up = await api('POST', '/api/cms/media', { path: e.target.querySelector('input').value });
    if (up) use(up);
  };
}
async function deleteMedia(i) {
  const f = allMedia[i];
  if (!confirm(f.site ? `Xóa ảnh ${f.name} khỏi thư viện?\n\nCó thể lấy lại trong mục “Đã xóa”.` : `Xóa hẳn ảnh ${f.name}?\n\nKhông lấy lại được.`)) return;
  if (await api('DELETE', `/api/cms/media?src=${encodeURIComponent(f.url)}`)) { closeModal(); toast('✓ Đã xóa ảnh.'); loadMedia(); }
}
async function restoreMedia(i) {
  if (await api('PUT', '/api/cms/media', { src: allMedia[i].url, restore: true })) { toast('✓ Đã đưa ảnh lại vào thư viện.'); loadMedia(); }
}

// Pages
const pagePath = (p) => (p.slug === 'trang-chu' ? '/' : `/${p.slug}/`);
const pageChecks = (p) => seoChecks({ keyword: p.seo_keyword, title: p.meta_title || p.title, desc: p.meta_desc, path: pagePath(p),
  html: (p.featured_image ? `<img alt="${esc(p.title)}">` : '') + (p.content_html || '') });
const scoreBadge = (n) => `<span class="rm-badge" style="background:${n > 80 ? '#15803D' : n > 50 ? '#B45309' : '#B91C1C'};">${n}/100</span>`;
const listFilter = { page: 'all', post: 'all' };
const listPage = { page: 1, post: 1 };
const PER_PAGE = 20;
const localTime = (s) => new Date(/Z$/.test(s) ? s : `${s.replace(' ', 'T')}Z`).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
async function loadList(type) {
  const r = await api('GET', '/api/cms/pages');
  if (!r) return;
  allPages = r.pages;
  renderList(type);
}
function loadPages() { return loadList('page'); }
function loadPosts() { return loadList('post'); }
const reloadList = (id) => loadList(allPages.find((p) => p.id === id)?.type || 'page');
function renderList(type) {
  const items = allPages.filter((p) => p.type === type);
  // Newest work on top; a page just added must not land on the last page of the list.
  if (type === 'post') items.reverse();
  else items.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const groups = { all: ['Tất cả', (p) => p.status !== 'trash'], published: ['Đã xuất bản', (p) => p.status === 'published'], draft: ['Bản nháp', (p) => p.status === 'draft'], ...(type === 'post' && { scheduled: ['Hẹn giờ', (p) => p.status === 'scheduled'] }), trash: ['Thùng rác', (p) => p.status === 'trash'] };
  $(`${type}Filters`).innerHTML = Object.entries(groups).map(([key, [label, test]]) =>
    `<button type="button" aria-pressed="${listFilter[type] === key}" onclick="listFilter.${type} = '${key}'; showListPage('${type}', 1)">${label}<small>${items.filter(test).length}</small></button>`).join('');
  slideSeg($(`${type}Filters`));
  // toSlug drops accents and capitals, so "goi dac biet" finds "Gói Đặc Biệt".
  const q = toSlug($(`${type}Search`).value);
  const found = items.filter(groups[listFilter[type]][1]).filter((p) => [p.title, p.slug, p.seo_keyword, p.author].some((v) => toSlug(v).includes(q)));
  const last = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const at = listPage[type] = Math.min(listPage[type], last);
  $(`${type}Pager`).innerHTML = `<span role="status">${found.length} mục</span>${last === 1 ? '' : `
    <button type="button" class="wp-btn small" ${at === 1 ? 'disabled' : ''} onclick="showListPage('${type}', ${at - 1})">Trang trước</button>
    <span>${at} / ${last}</span>
    <button type="button" class="wp-btn small" ${at === last ? 'disabled' : ''} onclick="showListPage('${type}', ${at + 1})">Trang sau</button>`}`;
  $(`${type}sTableBody`).innerHTML = found.slice((at - 1) * PER_PAGE, at * PER_PAGE).map((p) => `
    <tr>
      <td>
        <strong>${esc(p.title)}</strong>
        <div class="wp-row-actions">${p.status === 'trash' ? `
          <button onclick="restorePage(${p.id})">Khôi phục</button>
          <button class="del" onclick="deletePage(${p.id})">Xóa hẳn</button>` : `
          ${type === 'post' ? `<button onclick="openPost(${p.id})">Sửa</button>` : `<a href="/ux-builder.html?page=${encodeURIComponent(pagePath(p))}">Sửa giao diện</a>
          <button onclick="openPageModal(${p.id})">Tiêu đề &amp; SEO</button>`}
          <a href="${esc(pagePath(p))}" target="_blank">Xem</a>
          <button onclick="openVersions(${p.id})">Lịch sử</button>
          ${p.slug === 'trang-chu' ? '' : `<button class="del" onclick="deletePage(${p.id})">Xóa</button>`}`}
        </div>
      </td>
      <td class="hide-sm"><code>${esc(pagePath(p))}</code></td>
      <td class="hide-sm">${esc(p.author)}<br><small>${localTime(p.updated_at)}</small></td>
      <td>${{ draft: '<span class="chip">Bản nháp</span>', trash: '<span class="chip">Thùng rác</span>', scheduled: `<span class="chip wait">Hẹn giờ</span><br><small>${p.scheduled_at && localTime(p.scheduled_at)}</small>` }[p.status] || '<span class="chip good">Đã xuất bản</span>'}</td>
      <td>${p.seo_keyword ? `${scoreBadge(pageChecks(p).score)}<br><small>${esc(p.seo_keyword)}</small>` : p.status === 'trash' ? '' : `<button class="wp-btn small" onclick="${type === 'post' ? 'openPost' : 'openPageModal'}(${p.id})">Đặt từ khóa</button>`}</td>
    </tr>`).join('') || `<tr><td colspan="5">${q ? 'Không tìm thấy mục nào.' : 'Chưa có mục nào.'}</td></tr>`;
}
function showListPage(type, n) {
  listPage[type] = n;
  renderList(type);
  document.querySelector(`#sec-${type}s .wp-page-head`).scrollIntoView({ block: 'nearest' });
}
async function restorePage(id) {
  if (await api('PUT', `/api/cms/pages/${id}`, { title: allPages.find((p) => p.id === id).title, status: 'draft' })) { toast('✓ Đã khôi phục thành bản nháp.'); reloadList(id); }
}

// Earlier versions
async function openVersions(id) {
  const r = await api('GET', `/api/cms/versions/${id}`);
  if (!r) return;
  openModal('Lịch sử chỉnh sửa', `<p style="margin-bottom:12px;">Mỗi dòng là nội dung <strong>trước</strong> một lần sửa; đề xuất của AI là nội dung mới, chưa dùng. Khôi phục không làm mất bản hiện tại: bản đó sẽ được thêm vào danh sách này.</p>
    ${r.versions.map((v) => `<div class="version-row"><div><strong>${localTime(v.created_at)}</strong> · ${v.replaced_by === 'AI đề xuất' ? '<strong>Đề xuất của AI</strong>' : `${esc(v.replaced_by)} đã sửa`} · ${v.words} chữ<br><small>${esc(v.start)}…</small></div>
      <div class="actions"><a class="wp-btn" target="_blank" href="${esc(pagePath(allPages.find((p) => p.id === id) || post))}?version=${v.id}">Xem</a>
      <button class="wp-btn" onclick="restoreVersion(${v.id}, ${id})">Khôi phục</button></div></div>`).join('') || '<p>Chưa có bản cũ nào.</p>'}`);
}
async function restoreVersion(versionId, id) {
  if (!confirm('Thay nội dung hiện tại bằng bản này?')) return;
  const editing = post?.id === id;
  if (editing && !leavePost()) return;
  if (!await api('POST', `/api/cms/versions/${versionId}`, {})) return;
  closeModal();
  toast('✓ Đã khôi phục bản cũ.');
  if (editing) { post = null; openPost(id); } else reloadList(id);
}
function openPageModal(id) {
  const p = id ? allPages.find((x) => x.id === id) : { status: 'draft' };
  const home = p.slug === 'trang-chu';
  const field = (inputId, label, control, hint = '') => `<div class="page-field"><div><label for="${inputId}">${label}</label><small id="${inputId}Count"></small></div>${control}${hint && `<small id="${inputId}Hint">${hint}</small>`}</div>`;
  openModal(id ? 'Tiêu đề & SEO' : 'Thêm trang mới', `
    <form class="page-form" onsubmit="event.preventDefault(); savePage(${id || 'null'})" oninput="renderSeo(${id || 'null'})">
      <div class="page-cols">
        <div>
          <fieldset><legend>Thông tin trang</legend>
            ${field('mPageTitle', 'Tên trang', `<input class="wp-input" id="mPageTitle" required value="${esc(p.title)}">`)}
            ${field('mPageSlug', 'Đường dẫn', `<div class="page-slug"><span>tangleviet.vn/</span><input class="wp-input" id="mPageSlug" aria-describedby="mPageSlugHint" ${home ? 'readonly' : ''} placeholder="Để trống: tự tạo từ tên trang" value="${esc(p.slug)}"></div>`,
    home ? 'Không thể đổi. Khách mở Trang chủ tại tangleviet.vn/.' : id ? 'Trang đã lên Google thì không nên đổi. Nếu đổi, địa chỉ cũ sẽ tự chuyển sang địa chỉ mới.' : '')}
            ${field('mPageStatus', 'Trạng thái', `<select class="wp-select" id="mPageStatus" ${home ? 'disabled' : ''}><option value="published">Đã xuất bản</option><option value="draft" ${p.status === 'draft' ? 'selected' : ''}>Bản nháp (khách không thấy)</option></select>`)}
          </fieldset>
          <fieldset><legend>Hiển thị trên Google</legend>
            ${field('mPageKw', 'Từ khóa chính', `<input class="wp-input" id="mPageKw" aria-describedby="mPageKwHint" placeholder="Ví dụ: gói tang lễ 39 triệu" value="${esc(p.seo_keyword)}">`, 'Cụm từ khách sẽ tìm trên Google.')}
            ${field('mPageMeta', 'Tiêu đề trên Google', `<input class="wp-input" id="mPageMeta" aria-describedby="mPageMetaCount" placeholder="Để trống: dùng tên trang" value="${esc(p.meta_title)}">`)}
            ${field('mPageDesc', 'Mô tả trên Google', `<textarea class="wp-textarea" id="mPageDesc" aria-describedby="mPageDescCount" placeholder="Tóm tắt trang trong 1–2 câu">${esc(p.meta_desc)}</textarea>`)}
          </fieldset>
        </div>
        <div class="page-seo" id="seoPanel"></div>
      </div>
      <div class="page-actions"><button type="button" class="wp-btn" onclick="closeModal()">Hủy</button><button class="wp-btn wp-btn-primary">Lưu trang</button></div>
    </form>`, true);
  renderSeo(id);
}
function renderSeo(id) {
  const saved = allPages.find((x) => x.id === id) || {};
  const p = { ...saved, title: $('mPageTitle').value, slug: $('mPageSlug').value || 'trang-moi', meta_title: $('mPageMeta').value, meta_desc: $('mPageDesc').value, seo_keyword: $('mPageKw').value };
  $('mPageMetaCount').innerHTML = lengthCount((p.meta_title || p.title).length, 60);
  $('mPageDescCount').innerHTML = lengthCount(p.meta_desc.length, 160);
  const box = $('seoPanel');
  const { score, checks } = pageChecks(p);
  const todo = checks.filter((c) => !c.ok).sort((a, b) => b.max - a.max);
  const done = checks.filter((c) => c.ok);
  const list = (items) => `<ul>${items.map((c) => `<li><i class="fa-solid ${c.ok ? 'fa-circle-check' : 'fa-circle-xmark'}" aria-hidden="true"></i><span>${esc(c.text)}</span><small>${c.points}/${c.max} điểm</small></li>`).join('')}</ul>`;
  const showDone = box.querySelector('details')?.open;
  box.innerHTML = `<h3>Xem trước trên Google</h3>${googlePreview(p)}
    <h3>Điểm SEO ${p.seo_keyword.trim() ? scoreBadge(score) : ''}</h3>
    ${p.seo_keyword.trim() ? `${todo.length ? `<h4>Nên sửa (${todo.length})</h4>${list(todo)}` : '<p>Không còn mục nào cần sửa.</p>'}
    ${done.length ? `<details ${showDone ? 'open' : ''}><summary>Đã đạt (${done.length})</summary>${list(done)}</details>` : ''}` : '<p>Nhập từ khóa chính để xem điểm và những mục nên sửa.</p>'}`;
}
const lengthCount = (n, max) => `<span style="color:${n && n <= max ? '#15803D' : '#B91C1C'};">${n}/${max}</span>`;
function googlePreview(p) {
  const title = p.meta_title || p.title;
  return `<div style="padding:14px; border:1px solid #CBD5E1; border-radius:8px; background:#FFF; font-family:Arial,sans-serif;">
      <small style="overflow-wrap:anywhere;">${esc(SEO_SITE + pagePath(p))}</small>
      <div style="color:#1a0dab; font-size:19px; line-height:1.3; overflow-wrap:anywhere;">${esc(title.length > 60 ? title.slice(0, 60) + '…' : title)}</div>
      <div style="color:#4d5156; overflow-wrap:anywhere;">${esc(p.meta_desc.length > 160 ? p.meta_desc.slice(0, 160) + '…' : p.meta_desc) || 'Chưa có mô tả.'}</div>
    </div>`;
}
// Google preview, score and checks in the post editor.
function renderSeoPanel(box, p) {
  const title = p.meta_title || p.title;
  const { score, checks } = pageChecks(p);
  const closed = [...box.querySelectorAll('details:not([open])')].map((d) => d.dataset.group);
  box.innerHTML = `${googlePreview(p)}
    <p style="margin:8px 0;"><small>Độ dài tiêu đề ${lengthCount(title.length, 60)} · mô tả ${lengthCount(p.meta_desc.length, 160)} ký tự</small></p>
    ${p.seo_keyword.trim() ? `<p><strong>Điểm SEO</strong> ${scoreBadge(score)}</p>
    ${[...new Set(checks.map((c) => c.group))].map((g) => {
    const list = checks.filter((c) => c.group === g);
    const failed = list.filter((c) => !c.ok).length;
    return `<details class="seo-group" data-group="${g}" ${closed.includes(g) ? '' : 'open'}><summary><strong>${g}</strong> <span style="color:${failed ? '#B91C1C' : '#15803D'};">${failed ? `${failed} lỗi` : '✓ Tốt'}</span></summary><ul style="list-style:none; margin:0; padding:0;">${list.map((c) => `
      <li style="padding:3px 0;"><i class="fa-solid ${c.ok ? 'fa-circle-check' : 'fa-circle-xmark'}" style="color:${c.ok ? '#15803D' : '#B91C1C'};" aria-hidden="true"></i> <span class="sr">${c.ok ? 'Đạt:' : 'Chưa đạt:'}</span> ${esc(c.text)} <small>(${c.points}/${c.max})</small></li>`).join('')}</ul></details>`;
  }).join('')}` : '<p>Nhập từ khóa chính để xem điểm SEO.</p>'}`;
  return { score };
}
async function savePage(id) {
  const body = {
    title: $('mPageTitle').value, slug: $('mPageSlug').value, status: $('mPageStatus').value,
    meta_title: $('mPageMeta').value, meta_desc: $('mPageDesc').value, seo_keyword: $('mPageKw').value,
    rev: allPages.find((p) => p.id === id)?.rev,
  };
  // The page builder can only add blocks inside an existing section.
  if (!id) body.content_html = `<section class="ivory"><div class="wrap"><h1>${esc(body.title)}</h1><p>Nội dung trang.</p></div></section>`;
  if (await api(id ? 'PUT' : 'POST', id ? `/api/cms/pages/${id}` : '/api/cms/pages', body)) {
    if (!id) { listFilter.page = 'all'; listPage.page = 1; $('pageSearch').value = ''; }
    closeModal(); toast('✓ Đã lưu trang.'); loadPages();
  }
}
async function deletePage(id) {
  const { title, status } = allPages.find((p) => p.id === id);
  const forever = status === 'trash';
  if (!confirm(forever ? `Xóa hẳn “${title}”? Không thể khôi phục.` : `Chuyển “${title}” vào Thùng rác? Khách sẽ không mở được nữa, nhưng bạn có thể khôi phục sau.`)) return;
  if (await api('DELETE', `/api/cms/pages/${id}`)) { toast(forever ? 'Đã xóa hẳn.' : 'Đã chuyển vào Thùng rác.'); reloadList(id); }
}

// Redirects
async function loadRedirections() {
  const r = await api('GET', '/api/cms/redirections');
  if (!r) return;
  $('redirsTableBody').innerHTML = r.redirections.map((x) => `
    <tr><td><code>${esc(x.source_path)}</code></td><td><code>${esc(x.target_url)}</code></td><td>${x.http_code}</td><td data-label="Lượt truy cập">${x.hits}</td>
      <td><button class="wp-btn wp-btn-danger small" onclick="deleteRedir(${x.id})">Xóa</button></td></tr>`).join('');
}
function openRedirModal() {
  openModal('Thêm chuyển hướng', `
    <form style="display:grid; gap:12px;" onsubmit="event.preventDefault(); saveRedir()">
      <label><strong>Đường dẫn cũ</strong><input class="wp-input" id="mRSrc" placeholder="/trang-cu/" required></label>
      <label><strong>Chuyển tới</strong><input class="wp-input" id="mRTgt" placeholder="/trang-moi/" required></label>
      <label><strong>Loại</strong><select class="wp-select" id="mRCode"><option value="301">Vĩnh viễn (301)</option><option value="302">Tạm thời (302)</option></select></label>
      <button class="wp-btn wp-btn-primary">Lưu</button>
    </form>`);
}
async function saveRedir() {
  const body = { source_path: $('mRSrc').value, target_url: $('mRTgt').value, http_code: Number($('mRCode').value) };
  if (await api('POST', '/api/cms/redirections', body)) { closeModal(); toast('✓ Đã lưu chuyển hướng.'); loadRedirections(); }
}
async function deleteRedir(id) {
  if (confirm('Xóa chuyển hướng này?') && await api('DELETE', `/api/cms/redirections/${id}`)) loadRedirections();
}

// Staff accounts
async function loadUsers() {
  const r = await api('GET', '/api/cms/users');
  if (!r) return;
  allUsers = r.users;
  $('usersTableBody').innerHTML = allUsers.map((u) => `
    <tr><td><strong>${esc(u.username)}</strong></td><td>${esc(u.full_name)}</td><td>${esc(u.email) || '-'}</td><td>${ROLES[u.role]}</td>
      <td><button class="wp-btn small" onclick="openUserModal(${u.id})">Sửa</button>
        ${u.id === currentUser.id ? '' : `<button class="wp-btn wp-btn-danger small" onclick="deleteUser(${u.id})">Xóa</button>`}</td></tr>`).join('');
}
function openUserModal(id) {
  const u = id ? allUsers.find((x) => x.id === id) : { role: 'editor' };
  openModal(id ? 'Sửa tài khoản' : 'Thêm tài khoản', `
    <form style="display:grid; gap:12px;" autocomplete="off" onsubmit="event.preventDefault(); saveUser(${id || 'null'})">
      <label><strong>Tên đăng nhập</strong><input class="wp-input" id="mUsrName" autocomplete="off" required value="${esc(u.username)}" ${id ? 'readonly' : ''}></label>
      <label><strong>Họ và tên</strong><input class="wp-input" id="mUsrFull" value="${esc(u.full_name)}"></label>
      <label><strong>Email</strong><input class="wp-input" id="mUsrEmail" type="email" value="${esc(u.email)}"></label>
      <label><strong>Mật khẩu ${id ? '(để trống nếu không đổi)' : '(ít nhất 10 ký tự)'}</strong><input type="password" class="wp-input" id="mUsrPass" autocomplete="new-password" minlength="10" ${id ? '' : 'required'}></label>
      <label><strong>Quyền</strong><select class="wp-select" id="mUsrRole">
        <option value="editor">Biên tập viên: chỉ sửa nội dung và ảnh</option>
        <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>Quản trị viên: toàn quyền</option>
      </select></label>
      <button class="wp-btn wp-btn-primary">Lưu tài khoản</button>
    </form>`);
}
async function saveUser(id) {
  const body = { username: $('mUsrName').value, full_name: $('mUsrFull').value, email: $('mUsrEmail').value, password: $('mUsrPass').value, role: $('mUsrRole').value };
  if (await api(id ? 'PUT' : 'POST', id ? `/api/cms/users/${id}` : '/api/cms/users', body)) { closeModal(); toast('✓ Đã lưu tài khoản.'); loadUsers(); }
}
async function deleteUser(id) {
  if (confirm('Xóa tài khoản này?') && await api('DELETE', `/api/cms/users/${id}`)) loadUsers();
}

// Your own account
function showMe() {
  $('topUserName').textContent = currentUser.full_name;
  $('topUserInitial').textContent = currentUser.full_name.trim().split(/\s+/).at(-1)[0].toUpperCase();
}
function openProfile() {
  openModal('Tài khoản của tôi', `
    <form style="display:grid; gap:12px;" onsubmit="event.preventDefault(); saveProfile()">
      <label><strong>Tên đăng nhập</strong><input class="wp-input" readonly autocomplete="username" value="${esc(currentUser.username)}"></label>
      <label><strong>Họ và tên</strong><input class="wp-input" id="myName" maxlength="100" value="${esc(currentUser.full_name)}"></label>
      <label><strong>Email</strong><input class="wp-input" id="myEmail" type="email" value="${esc(currentUser.email)}"></label>
      <p><strong>Đổi mật khẩu</strong> (để trống nếu không đổi). Các thiết bị khác của bạn sẽ bị đăng xuất.</p>
      <label><strong>Mật khẩu hiện tại</strong><input type="password" class="wp-input" id="myPass" autocomplete="current-password"></label>
      <label><strong>Mật khẩu mới (ít nhất 10 ký tự)</strong><input type="password" class="wp-input" id="myNew" autocomplete="new-password" minlength="10"></label>
      <label><strong>Nhập lại mật khẩu mới</strong><input type="password" class="wp-input" id="myNew2" autocomplete="new-password"></label>
      <button class="wp-btn wp-btn-primary">Lưu</button>
    </form>`);
}
async function saveProfile() {
  if ($('myNew').value !== $('myNew2').value) return toast('Hai ô mật khẩu mới chưa giống nhau.', true);
  if ($('myPass').value && !$('myNew').value) return toast('Hãy nhập mật khẩu mới.', true);
  const r = await api('POST', '/api/auth/profile', { full_name: $('myName').value, email: $('myEmail').value, password: $('myPass').value, new_password: $('myNew').value });
  if (!r) return;
  currentUser = r.user;
  showMe();
  toast($('myNew').value ? '✓ Đã đổi mật khẩu.' : '✓ Đã lưu tài khoản.');
  closeModal();
  if ($('sec-users').classList.contains('active')) loadUsers();
}

// Waits for post-editor.js, which loads after this file.
document.addEventListener('DOMContentLoaded', async () => {
  const session = await api('GET', '/api/auth/session');
  if (!session) return;
  currentUser = session.user;
  showMe();
  $('topUserRole').textContent = ROLES[currentUser.role];
  document.querySelectorAll('[data-admin]').forEach((el) => { el.hidden = currentUser.role !== 'super_admin'; });
  if (currentUser.role === 'super_admin') { refreshEnquiries(); refreshSpeed(); }
  const wanted = location.hash.match(/^#bai-viet-(\d+|moi)$/)?.[1];
  if (wanted) openPost(Number(wanted) || null);
  else if (location.hash === '#menu-footer') switchTab('frame');
  else loadDashboard();
});
