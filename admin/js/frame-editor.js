// Menu and footer editor, laid out like the page builder. Nothing changes on the website until "Xuất bản"; the page on the right is drawn by the server from what is being edited.
// "saved": what is on the website; "from": the menu entry the first footer column copies, or null when that column has its own list.
let frameEdit = null;
let frameRows = [];       // every entry of every list, in the order drawn
let framePick = null;     // what the panel on the left edits: a part ("call") or an entry ("menu.2.0"); null: the list of everything
let frameTab = 'menu';
let frameSize = 1360;
let frameHistory = [];
let frameStep = 0;
let frameTimer;
let frameClosed = new WeakSet();

// What can be picked. "at": where it is on the page; "sample": the element its looks are read from; "looks": what the server accepts for it (FRAME_CSS).
const FRAME_PARTS = {
  header: { tab: 'menu', label: 'Thanh đầu trang', icon: 'fa-window-maximize', at: '.site-head', looks: ['background', 'padY'] },
  logo: { tab: 'menu', label: 'Logo', icon: 'fa-image', at: '.site-head .logo', sample: '.site-head .logo img', looks: ['width'] },
  menu: { tab: 'menu', label: 'Menu chính', icon: 'fa-bars', at: '#menu > ul', sample: '#menu > ul > li > :first-child', list: true, add: 'Thêm mục menu', looks: ['fontSize', 'weight', 'color', 'upper', 'gap'], hint: 'Áp dụng cho mọi mục của menu chính. Muốn đổi riêng một mục, hãy bấm vào mục đó.' },
  submenu: { tab: 'menu', label: 'Khung menu con', icon: 'fa-list', at: '#menu li > ul', sample: '#menu li li a', looks: ['fontSize', 'weight', 'color', 'background', 'radius'] },
  call: { tab: 'menu', label: 'Nút gọi', icon: 'fa-phone', at: '.site-head .call', fields: ['hotline'], looks: ['background', 'color', 'fontSize', 'radius', 'show'] },
  footer: { tab: 'footer', label: 'Nền footer', icon: 'fa-fill-drip', at: 'main ~ footer', sample: '.site-foot', looks: ['background', 'color'] },
  footTitles: { tab: 'footer', label: 'Tiêu đề các cột', icon: 'fa-heading', at: '.foot-col h2', looks: ['fontSize', 'color', 'upper'] },
  footLinks: { tab: 'footer', label: 'Chữ các liên kết', icon: 'fa-link', at: '.foot-links a', looks: ['fontSize', 'weight', 'color'] },
  services: { tab: 'footer', label: 'Cột 1', icon: 'fa-table-columns', at: '.foot-col:nth-child(1)', list: true, add: 'Thêm liên kết', fields: ['servicesTitle', 'from'], looks: [] },
  footLogo: { tab: 'footer', label: 'Logo footer', icon: 'fa-image', at: '.foot-brand .logo', sample: '.foot-brand .logo img', looks: ['width'] },
  social: { tab: 'footer', label: 'Mạng xã hội', icon: 'fa-share-nodes', at: '.social', fields: ['social'], looks: ['show'] },
  highlights: { tab: 'footer', label: 'Cột 2', icon: 'fa-table-columns', at: '.foot-col:nth-child(2)', list: true, add: 'Thêm liên kết', fields: ['highlightsTitle'], looks: ['show'] },
  support: { tab: 'footer', label: 'Cột 3', icon: 'fa-table-columns', at: '.foot-col:nth-child(3)', list: true, add: 'Thêm liên kết', fields: ['supportTitle'], looks: ['show'] },
  contact: { tab: 'footer', label: 'Hotline và email', icon: 'fa-phone', at: '.foot-direct', fields: ['hotline', 'email'], looks: [] },
  form: { tab: 'footer', label: 'Cột 4: mẫu đăng ký', icon: 'fa-table-columns', at: '.foot-col:nth-child(4)', fields: ['formTitle', 'options'], looks: ['show'] },
  formButton: { tab: 'footer', label: 'Nút đăng ký', icon: 'fa-hand-pointer', at: '.foot-submit', looks: ['background', 'color', 'fontSize', 'radius'] },
  offices: { tab: 'footer', label: 'Địa chỉ', icon: 'fa-location-dot', at: '.foot-offices', list: true, add: 'Thêm địa chỉ', fields: ['officesTitle'], looks: ['fontSize', 'show'] },
  company: { tab: 'footer', label: 'Giới thiệu', icon: 'fa-align-left', at: '.foot-company', sample: '.foot-company p', fields: ['company', 'about'], looks: ['fontSize', 'show'] },
  legal: { tab: 'footer', label: 'Dòng bản quyền', icon: 'fa-copyright', at: '.legal', sample: '.legal p', fields: ['legal'], looks: ['background', 'color', 'fontSize', 'align'] },
};
const FRAME_LISTS = Object.keys(FRAME_PARTS).filter((key) => FRAME_PARTS[key].list);
const ENTRY_LOOKS = ['fontSize', 'weight', 'color', 'background', 'radius', 'show'];

const frameOutput = () => ({ ...frameEdit.frame, servicesFrom: frameEdit.frame.menu.indexOf(frameEdit.from) });
const isEmpty = (o) => !o || !Object.keys(o).length;
// While editing, entries get empty lists and looks; those are not a change.
const frameText = () => JSON.stringify(frameOutput(), (key, v) => {
  if (key === 'styles') return Object.fromEntries(Object.entries(v).filter(([, look]) => !isEmpty(look)));
  if (!Array.isArray(v) || !Array.isArray(v[2])) return v;
  return isEmpty(v[3]) ? v.slice(0, v[2].length ? 3 : 2) : v;
});
const frameDirty = () => Boolean(frameEdit) && frameText() !== frameEdit.saved;
const leaveFrame = () => !frameDirty() || confirm('Menu và footer có thay đổi chưa xuất bản. Bỏ các thay đổi này?');
window.addEventListener('beforeunload', (e) => { if (frameDirty()) e.preventDefault(); });

function openFrame(frame) {
  frame.styles ||= {};
  frameEdit.frame = frame;
  frameEdit.from = frame.menu[frame.servicesFrom] || null;
}
LOADERS.frame = async () => {
  const [r, list] = await Promise.all([api('GET', '/api/cms/frame'), api('GET', '/api/cms/pages')]);
  if (!r || !list) return;
  allPages = list.pages;
  $('framePages').innerHTML = allPages.filter((p) => p.status === 'published').map((p) => `<option value="${esc(pagePath(p))}">${p.type === 'post' ? 'Bài viết: ' : ''}${esc(p.title)}</option>`).join('');
  framePick = null;
  $('framePreview').removeAttribute('srcdoc');
  frameDrawn = false;
  startFrame(r);
};
function startFrame(r) {
  frameEdit = { rev: r.rev, previous: r.previous };
  openFrame(r.frame);
  frameEdit.saved = frameText();
  frameHistory = [frameEdit.saved];
  frameStep = 0;
  changedFrame();
}

// ---- After every edit. "redraw": also the panel on the left; not while typing in it.
function changedFrame(redraw = true) {
  listFrameRows();
  if (redraw) renderFrame();
  frameButtons();
  clearTimeout(frameTimer);
  frameTimer = setTimeout(() => { keepFrameStep(); drawFrame(); }, 200);
}
function keepFrameStep() {
  if (!frameEdit || frameText() === frameHistory[frameStep]) return;
  frameHistory = [...frameHistory.slice(0, frameStep + 1), frameText()].slice(-60);
  frameStep = frameHistory.length - 1;
  frameButtons();
}
function stepFrame(step) {
  keepFrameStep();
  if (!frameHistory[frameStep + step]) return;
  frameStep += step;
  openFrame(JSON.parse(frameHistory[frameStep]));
  listFrameRows();
  if (framePick && !FRAME_PARTS[framePick] && !pickedRow()) framePick = null;
  changedFrame();
}
function frameButtons() {
  const dirty = frameDirty();
  $('frameSave').disabled = !dirty;
  $('frameUndo').disabled = !frameStep && frameText() === frameHistory[0];
  $('frameRedo').disabled = frameStep >= frameHistory.length - 1;
  $('framePrevious').disabled = !frameEdit.previous;
}
function listFrameRows() {
  frameRows = [];
  for (const key of FRAME_LISTS) {
    if (key === 'services' && frameEdit.from) continue;
    (function walk(items, parent, path) {
      items.forEach((entry, i) => {
        frameRows.push({ entry, items, i, parent, key, path: `${path}.${i}`, depth: parent ? 1 : 0 });
        if (key === 'menu') walk(kids(entry), entry, `${path}.${i}`);
      });
    })(frameEdit.frame[key], null, key);
  }
}
const pickedRow = () => frameRows.find((r) => r.path === framePick);
const lookOf = () => (FRAME_PARTS[framePick] ? frameEdit.frame.styles[framePick] ||= {} : (kids(pickedRow().entry), pickedRow().entry[3] ||= {}));

// ---- The page on the right
let frameDrawn = false;
async function drawFrame() {
  if (!frameEdit) return;
  const r = await api('POST', '/api/cms/frame', frameOutput());
  if (!r || !frameEdit) return;
  const view = $('framePreview');
  if (!frameDrawn) { view.srcdoc = r.html; return; }
  // Only the menu and footer are put in again, so the page does not blink or jump.
  const [doc, next] = [view.contentDocument, new DOMParser().parseFromString(r.html, 'text/html')];
  const open = doc.getElementById('menu').classList.contains('open');
  doc.getElementById('frame-style')?.remove();
  const style = next.getElementById('frame-style');
  if (style) doc.querySelector('link[href="/css/site.css"]').after(style);
  doc.querySelector('.site-head').replaceWith(next.querySelector('.site-head'));
  doc.getElementById('menu').classList.toggle('open', open);
  while (doc.querySelector('main').nextSibling) doc.querySelector('main').nextSibling.remove();
  while (next.querySelector('main').nextSibling) doc.body.append(next.querySelector('main').nextSibling);
  markFrame();
}
$('framePreview').addEventListener('load', () => {
  const doc = $('framePreview').contentDocument;
  if (!doc?.querySelector('.site-head')) return;
  frameDrawn = true;
  doc.head.insertAdjacentHTML('beforeend', `<style>
    [data-ux-hover] { outline: 2px dashed #FF8A52 !important; outline-offset: -1px; cursor: pointer !important; }
    [data-ux-selected] { outline: 2px solid #C2470C !important; outline-offset: 1px; }
    .site-head li[data-open] > ul { visibility: visible !important; opacity: 1 !important; }
    .site-head .ux-hidden, .site-foot .ux-hidden { opacity: .35; }
    main { opacity: .55; }
  </style>`);
  doc.addEventListener('mouseover', (e) => {
    doc.querySelector('[data-ux-hover]')?.removeAttribute('data-ux-hover');
    const key = frameKeyAt(e.target);
    if (key) frameElement(key).setAttribute('data-ux-hover', '1');
  });
  doc.addEventListener('submit', (e) => e.preventDefault());
  doc.addEventListener('click', (e) => {
    e.preventDefault();
    if (e.target.closest('.menu-btn')) return doc.getElementById('menu').classList.toggle('open');
    const key = frameKeyAt(e.target);
    if (key) pickFrame(key, false);
  });
  fitFrame();
  markFrame(true);
});
// The element of a part, or of an entry: found by its place in the list.
function frameElement(key) {
  const doc = $('framePreview').contentDocument;
  if (FRAME_PARTS[key]) return doc.querySelector(FRAME_PARTS[key].at);
  const [list, i, j] = key.split('.');
  const nth = (n) => `li:nth-child(${Number(n) + 1})`;
  if (list === 'menu') return doc.querySelector(`#menu > ul > ${nth(i)}${j === undefined ? '' : ` > ul > ${nth(j)}`} > :first-child`);
  return doc.querySelector(list === 'offices' ? `.foot-offices ${nth(i)}` : `${FRAME_PARTS[list].at} > ul ${nth(i)} a`);
}
// The smallest thing that can be edited at this spot.
function frameKeyAt(target) {
  const keys = [...Object.keys(FRAME_PARTS).filter((key) => key !== 'footTitles' && key !== 'footLinks'), ...frameRows.map((r) => r.path)];
  let best = null;
  for (const key of keys) {
    const el = frameElement(key);
    if (el?.contains(target) && (!best || best.el.contains(el))) best = { key, el };
  }
  return best?.key;
}
function markFrame(jump = false) {
  const doc = $('framePreview').contentDocument;
  if (!frameDrawn || !doc) return;
  doc.querySelector('[data-ux-selected]')?.removeAttribute('data-ux-selected');
  doc.querySelectorAll('[data-open]').forEach((el) => el.removeAttribute('data-open'));
  const root = doc.documentElement;
  root.style.scrollBehavior = 'auto';
  if (jump && !framePick) doc.defaultView.scrollTo(0, frameTab === 'menu' ? 0 : root.scrollHeight);
  if (!framePick) return;
  if (frameTab === 'menu') {
    if (/^(menu|submenu)/.test(framePick) && frameSize < 1181) doc.getElementById('menu').classList.add('open');
    if (framePick === 'submenu') doc.querySelector('#menu li:has(ul)')?.setAttribute('data-open', '1');
  }
  const el = frameElement(framePick);
  if (framePick.startsWith('menu.')) el?.closest('#menu > ul > li').setAttribute('data-open', '1');
  el?.setAttribute('data-ux-selected', '1');
  if (jump) el?.scrollIntoView({ block: 'nearest' });
}
// Wide enough for the computer menu, also when the space here is not.
function fitFrame() {
  const [view, area] = [$('framePreview'), $('frameCanvas')];
  if (!area.clientWidth) return;
  const width = frameSize === 1360 ? Math.max(1360, area.clientWidth) : frameSize;
  const scale = Math.min(1, area.clientWidth / width);
  view.style.width = `${width}px`;
  view.style.height = `${area.clientHeight / scale}px`;
  view.style.transform = `scale(${scale})`;
}
new ResizeObserver(fitFrame).observe($('frameCanvas'));
function setFrameSize(size) {
  frameSize = size;
  if (frameDrawn) $('framePreview').contentDocument.getElementById('menu').classList.remove('open');
  fitFrame();
  renderFrame();
  setTimeout(() => markFrame(true), 50);
}
function toggleFrameSidebar() {
  const closed = $('frameSidebar').classList.toggle('collapsed');
  $('sec-frame').querySelector('.ux-collapse-handle i').className = `fa-solid fa-chevron-${closed ? 'right' : 'left'}`;
}

// ---- The panel on the left: everything, or what is picked
function showFrameTab(tab) { frameTab = tab; framePick = null; renderFrame(); markFrame(true); }
function pickFrame(key, jump = true) {
  framePick = key;
  if (key) frameTab = FRAME_PARTS[key.split('.')[0]].tab;
  // The settings do not reach a footer made of staff's own code.
  if (frameTab === 'footer' && frameEdit.frame.footerHtml) framePick = null;
  renderFrame();
  markFrame(jump);
}
function renderFrame() {
  $('frameTab').value = frameTab;
  $('sec-frame').querySelectorAll('[data-size]').forEach((b) => { b.classList.toggle('active', Number(b.dataset.size) === frameSize); b.setAttribute('aria-pressed', Number(b.dataset.size) === frameSize); });
  $('frameBody').innerHTML = framePick ? framePanel() : frameTree();
}
const miniButton = (icon, label, action) => `<button type="button" class="tree-mini-btn" title="${label}" aria-label="${label}" onclick="event.stopPropagation(); ${action}"><i class="fa-solid ${icon}"></i></button>`;
function frameTree() {
  if (frameTab === 'footer' && frameEdit.frame.footerHtml) {
    return `<p class="hint">Footer đang dùng mã riêng. Bấm nút mã HTML ở trên để sửa hoặc tải mã khác lên.</p>
      <button type="button" class="ux-add-btn" onclick="frameEdit.frame.footerHtml = ''; changedFrame()"><i class="fa-solid fa-rotate-left"></i> Dùng lại footer có sẵn</button>`;
  }
  const row = (r) => {
    const n = frameRows.indexOf(r);
    const under = r.key === 'menu' ? kids(r.entry) : [];
    const closed = frameClosed.has(r.entry);
    const label = `${esc(r.entry[0] || '(chưa có tên)')}${r.entry[3]?.show === 'hidden' ? ' (Ẩn)' : ''}`;
    return `<div class="tree-child-row" draggable="true" data-row="${n}" onclick="pickFrame('${r.path}')">
        ${under.length ? `<button type="button" class="tree-caret" aria-expanded="${!closed}" aria-label="Mở hoặc thu gọn menu con" onclick="event.stopPropagation(); toggleFrameRow(${n})"><i class="fa-solid fa-caret-${closed ? 'right' : 'down'}"></i></button>` : '<i class="fa-solid fa-grip-vertical" style="opacity:.45; font-size:11px;" aria-hidden="true"></i>'}
        <span class="tree-label">${label}</span>
        <span class="tree-actions">${miniButton('fa-gear', 'Chỉnh sửa', `pickFrame('${r.path}')`)}${miniButton('fa-copy', 'Nhân bản', `copyFrameRow(${n})`)}${miniButton('fa-trash', 'Xóa', `deleteFrameRow(${n})`)}</span></div>
      ${under.length && !closed ? `<div class="tree-children open">${frameRows.filter((x) => x.parent === r.entry).map(row).join('')}</div>` : ''}`;
  };
  return `<p class="hint">Bấm vào menu hoặc footer bên phải để sửa. Kéo thả để đổi thứ tự.</p>${Object.entries(FRAME_PARTS).filter(([, part]) => part.tab === frameTab).map(([key, part]) => `
    <div class="tree-group"><div class="tree-row" onclick="pickFrame('${key}')">
      <div class="tree-left"><i class="fa-solid ${part.icon}" style="width:16px; opacity:.7;" aria-hidden="true"></i><span class="tree-type">${part.label}</span><span class="tree-label">${esc(frameEdit.frame[`${key}Title`] || '')} ${frameEdit.frame.styles[key]?.show === 'hidden' ? '(Ẩn)' : ''}</span></div>
      <div class="tree-actions">${part.list && !(key === 'services' && frameEdit.from) ? miniButton('fa-plus', part.add, `openFrameAdd('${key}')`) : ''}${miniButton('fa-gear', 'Chỉnh sửa', `pickFrame('${key}')`)}</div></div>
      ${part.list ? `<div class="tree-children open">${key === 'services' && frameEdit.from ? `<p class="hint">Lấy theo menu “${esc(frameEdit.from[0])}”.</p>` : frameRows.filter((r) => r.key === key && !r.parent).map(row).join('')}</div>` : ''}</div>`).join('')}
    ${frameTab === 'menu' ? '<button type="button" class="ux-add-btn" onclick="openFrameAdd(\'menu\')"><i class="fa-solid fa-plus"></i> Thêm mục menu</button>' : ''}`;
}
function toggleFrameRow(n) { const { entry } = frameRows[n]; if (!frameClosed.delete(entry)) frameClosed.add(entry); renderFrame(); }

const panelHead = (label, small, buttons = '') => `<div class="insp-head"><button type="button" class="ux-icon-btn" title="Quay lại danh sách" aria-label="Quay lại danh sách" onclick="pickFrame(null)"><i class="fa-solid fa-chevron-left"></i></button>
  <div style="flex:1; min-width:0;"><div style="font-weight:800; font-size:14px;">${label}</div><div style="font-size:11px; color:var(--ux-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${small}</div></div>${buttons}</div>`;
const panelGroup = (title, body) => (body ? `<div class="insp-group"><div class="insp-group-title">${title}</div>${body}</div>` : '');
const panelField = (id, label, control, note = '') => `<div class="insp-field"><label for="${id}">${label}</label>${control}${note && `<small>${note}</small>`}</div>`;

function framePanel() {
  const part = FRAME_PARTS[framePick];
  if (part) {
    return `${panelHead(part.label, esc(frameEdit.frame[`${framePick}Title`] || ''))}${part.hint ? `<p class="hint">${part.hint}</p>` : ''}
      ${panelGroup('Nội dung', (part.fields || []).map(frameField).join(''))}${part.list && !(framePick === 'services' && frameEdit.from) ? `<button type="button" class="ux-add-btn" style="margin:0 0 14px;" onclick="openFrameAdd('${framePick}')"><i class="fa-solid fa-plus"></i> ${part.add}</button>` : ''}${lookFields(part.looks)}${panelEnd()}`;
  }
  const r = pickedRow();
  const n = frameRows.indexOf(r);
  const address = r.key === 'offices';
  const move = (icon, label, action) => `<button type="button" class="ux-btn-ghost" ${action ? `onclick="${action}"` : 'disabled'}><i class="fa-solid ${icon}"></i> ${label}</button>`;
  return `${panelHead(address ? 'Địa chỉ' : r.parent ? 'Mục menu con' : r.key === 'menu' ? 'Mục menu' : 'Liên kết', esc(r.entry[0]), `
      <button type="button" class="ux-icon-btn" title="Nhân bản" aria-label="Nhân bản" onclick="copyFrameRow(${n})"><i class="fa-regular fa-copy"></i></button><button type="button" class="ux-icon-btn" title="Xóa" aria-label="Xóa" style="color:#F87171;" onclick="deleteFrameRow(${n})"><i class="fa-solid fa-trash"></i></button>`)}
    ${panelGroup('Nội dung', panelField('fName', 'Tên', `<input class="ux-input" id="fName" maxlength="200" value="${esc(r.entry[0])}" oninput="editFrameRow(0, this.value)">`)
      + (address ? panelField('fLink', 'Địa chỉ', `<input class="ux-input" id="fLink" maxlength="300" value="${esc(r.entry[1])}" oninput="editFrameRow(1, this.value)">`)
        : panelField('fLink', 'Liên kết', `<input class="ux-input" id="fLink" maxlength="500" list="framePages" placeholder="${kids(r.entry).length ? 'Để trống: chỉ mở menu con' : 'Chọn trang, bài viết hoặc dán liên kết'}" value="${esc(r.entry[1])}" oninput="editFrameRow(1, this.value)" onchange="finishFrameLink(this)"><div id="fLinkNote">${frameLinkNote(r.entry[1])}</div>`)))}
    ${r.key === 'menu' && !r.parent ? `<button type="button" class="ux-add-btn" style="margin:0 0 14px;" onclick="openFrameAdd('${r.path}')"><i class="fa-solid fa-plus"></i> Thêm mục con</button>` : ''}
    ${panelGroup('Vị trí', `<div class="insp-two">${move('fa-arrow-up', 'Đưa lên', r.i ? `shiftFrameRow(${n}, -1)` : '')}${move('fa-arrow-down', 'Đưa xuống', r.i < r.items.length - 1 ? `shiftFrameRow(${n}, 1)` : '')}
      ${r.key !== 'menu' ? '' : r.parent ? move('fa-outdent', 'Ra menu chính', `outdentFrameRow(${n})`) : move('fa-indent', 'Vào menu con', r.i && !kids(r.entry).length ? `indentFrameRow(${n})` : '')}</div>`)}
    ${address ? '' : lookFields(ENTRY_LOOKS)}${panelEnd()}`;
}
const panelEnd = () => '<button type="button" class="ux-btn-update" style="width:100%; height:34px;" onclick="pickFrame(null)">Xong</button>';

function frameField(key) {
  const { frame, from } = frameEdit;
  const id = `f-${key}`;
  const input = (label, note) => panelField(id, label, `<input class="ux-input" id="${id}" maxlength="500" value="${esc(frame[key])}" oninput="editFrame('${key}', this.value)">`, note);
  const area = (label, note, value, set) => panelField(id, label, `<textarea class="ux-textarea" id="${id}" maxlength="2000" oninput="${set}">${esc(value)}</textarea>`, note);
  if (key === 'hotline') return input('Số hotline', 'Dùng cho nút gọi ở đầu trang, nút gọi nổi và footer. Số nằm trong nội dung trang, bài viết và trong ảnh không tự đổi.');
  if (key === 'email') return input('Email');
  if (key === 'company') return input('Tên');
  if (key === 'legal') return input('Nội dung');
  if (key === 'about') return area('Giới thiệu', 'Đặt chữ giữa hai dấu ** để in đậm, ví dụ: **tận tâm**.', frame.about, "editFrame('about', this.value)");
  if (key === 'options') return area('Các lựa chọn “Nội dung tư vấn”', 'Mỗi dòng một lựa chọn.', frame.options.join('\n'), "editFrame('options', this.value.split('\\n'))");
  if (key === 'social') return frame.social.map(([name, href], i) => panelField(`f-s${i}`, name, `<input class="ux-input" id="f-s${i}" maxlength="500" value="${esc(href)}" placeholder="Để trống: ẩn biểu tượng" oninput="frameEdit.frame.social[${i}][1] = this.value; changedFrame(false)">`)).join('');
  if (key === 'from') {
    return panelField(id, 'Danh sách liên kết', `<select class="ux-select" id="${id}" onchange="setFrameFrom(this.value); changedFrame()">${frame.menu.map((entry, i) => (kids(entry).length ? `<option value="${i}" ${entry === from ? 'selected' : ''}>Giống menu “${esc(entry[0])}”</option>` : '')).join('')}<option value="-1" ${from ? '' : 'selected'}>Danh sách riêng</option></select>`,
      from ? 'Sửa tên và liên kết ở phần Menu, footer sẽ tự đổi theo.' : '');
  }
  return input('Tiêu đề');
}

// The controls for the looks, showing what is on the page now.
const toHex = (css) => { const [r, g, b, a] = (css.match(/[\d.]+/g) || []).map(Number); return a === 0 || b === undefined ? '#ffffff' : `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`; };
function lookFields(looks) {
  if (!looks.length) return '';
  const look = lookOf();
  const part = FRAME_PARTS[framePick];
  const el = frameDrawn ? (part?.sample && $('framePreview').contentDocument.querySelector(part.sample)) || frameElement(framePick) : null;
  const now = el ? $('framePreview').contentDocument.defaultView.getComputedStyle(el) : {};
  const px = (v, none) => Math.round(parseFloat(v)) || none;
  const range = (key, label, min, max, value) => panelField(`l-${key}`, `${label} <span id="v-${key}">${value}px</span>`, `<input type="range" class="ux-range" id="l-${key}" min="${min}" max="${max}" value="${value}" oninput="$('v-${key}').textContent = this.value + 'px'; setLook('${key}', Number(this.value))">`);
  const color = (key, label, value) => panelField(`l-${key}`, label, `<input type="color" id="l-${key}" value="${look[key] || value}" oninput="setLook('${key}', this.value)">`);
  const choose = (key, label, options, value) => panelField(`l-${key}`, label, `<select class="ux-select" id="l-${key}" onchange="setLook('${key}', this.value)">${options.map(([v, text]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${text}</option>`).join('')}</select>`);
  const control = {
    fontSize: () => range('fontSize', 'Cỡ chữ', 10, 32, look.fontSize ?? px(now.fontSize, 15)),
    weight: () => choose('weight', 'Độ đậm', [['400', 'Thường'], ['500', 'Vừa'], ['700', 'Đậm']], look.weight || (now.fontWeight >= 600 ? '700' : now.fontWeight || '400')),
    upper: () => choose('upper', 'Kiểu viết', [['uppercase', 'CHỮ IN HOA'], ['none', 'Chữ thường']], look.upper || (now.textTransform === 'uppercase' ? 'uppercase' : 'none')),
    align: () => `<div class="insp-field"><label>Canh lề</label><div class="align-btns">${[['left', 'Trái'], ['center', 'Giữa'], ['right', 'Phải']].map(([v, label]) => `<button type="button" class="align-btn" aria-label="${label}" aria-pressed="${(look.align || now.textAlign) === v}" onclick="setLook('align', '${v}'); renderFrame()"><i class="fa-solid fa-align-${v}"></i></button>`).join('')}</div></div>`,
    color: () => color('color', 'Màu chữ', toHex(now.color || '')),
    background: () => color('background', 'Màu nền', toHex((framePick === 'submenu' ? $('framePreview').contentDocument?.defaultView.getComputedStyle(frameElement('submenu') || el) : now).backgroundColor || '')),
    radius: () => range('radius', 'Bo góc', 0, 50, look.radius ?? Math.min(50, px(now.borderTopLeftRadius, 0))),
    gap: () => range('gap', 'Khoảng cách giữa các mục', 4, 50, look.gap ?? 22),
    width: () => range('width', 'Chiều rộng', 100, 360, look.width ?? px(now.width, 260)),
    padY: () => range('padY', 'Khoảng trống trên và dưới', 0, 40, look.padY ?? 0),
    show: () => choose('show', 'Hiển thị', [['', 'Hiện trên mọi thiết bị'], ['desktop', 'Chỉ trên máy tính'], ['mobile', 'Chỉ trên điện thoại'], ['hidden', 'Ẩn']], look.show || ''),
  };
  const group = (keys) => keys.filter((key) => looks.includes(key)).map((key) => control[key]()).join('');
  return `${panelGroup('Kiểu chữ', group(['fontSize', 'weight', 'upper', 'align', 'color']))}${panelGroup('Khung và nền', group(['background', 'radius', 'gap', 'width', 'padY']))}${panelGroup('Hiển thị', group(['show']))}
    <button type="button" class="ux-btn-ghost" id="resetLook" style="width:100%; margin-bottom:8px;" ${isEmpty(look) ? 'disabled' : ''} onclick="resetLook()"><i class="fa-solid fa-eraser"></i> Bỏ kiểu riêng, dùng kiểu gốc</button>`;
}
function setLook(key, value) {
  const look = lookOf();
  if (value === '') delete look[key]; else look[key] = value;
  $('resetLook').disabled = isEmpty(look);
  changedFrame(false);
}
async function resetLook() {
  const look = lookOf();
  for (const key of Object.keys(look)) delete look[key];
  clearTimeout(frameTimer);
  keepFrameStep();
  // The controls read the page, so it is drawn first.
  await drawFrame();
  changedFrame();
}

// ---- Adding: a page or post that exists, or something else
let frameAddTo = '';
function openFrameAdd(path) {
  if (path === 'offices') return addFrameEntry(['Chi nhánh mới', ''], path);
  frameAddTo = path;
  const tile = (icon, label, entry) => `<button type="button" class="add-tile" onclick='addFrameEntry(${JSON.stringify(entry).replace(/'/g, '&#39;')})'><i class="fa-solid ${icon}"></i><span>${label}</span></button>`;
  const parent = frameRows.find((r) => r.path === path);
  $('frameBody').innerHTML = `${panelHead(parent ? 'Thêm mục con' : FRAME_PARTS[path].add, parent ? `Trong “${esc(parent.entry[0])}”` : FRAME_PARTS[path].label)}
    <div class="add-cat-title">Liên kết</div><div class="add-grid">${tile('fa-link', 'Liên kết', ['Mục mới', '/'])}${path === 'menu' ? tile('fa-list', 'Nhóm có menu con', ['Nhóm mới', '', [['Mục con mới', '/']]]) : ''}
      ${tile('fa-phone', 'Gọi hotline', [`Gọi ${frameEdit.frame.hotline}`, `tel:${frameEdit.frame.hotline.replace(/[ .]/g, '')}`])}${tile('fa-comment-dots', 'Zalo OA', ['Zalo OA', 'https://zalo.me/1891822324530498248'])}</div>
    <div class="add-cat-title">Trang và bài viết</div><input class="ux-input" type="search" placeholder="Tìm trang, bài viết..." aria-label="Tìm trang, bài viết" oninput="listFrameAdd(this.value)" style="margin-bottom:8px;"><div id="frameAddList"></div>`;
  listFrameAdd('');
}
function listFrameAdd(text) {
  const words = toSlug(text);
  const found = allPages.filter((p) => p.status === 'published' && toSlug(p.title).includes(words));
  $('frameAddList').innerHTML = found.slice(0, 40).map((p) => `<button type="button" class="add-page" onclick="const p = allPages.find((x) => x.id === ${p.id}); addFrameEntry([p.title, pagePath(p)])">${p.type === 'post' ? '<i class="fa-solid fa-newspaper"></i>' : '<i class="fa-solid fa-file-lines"></i>'} ${esc(p.title)}</button>`).join('') || '<p class="hint">Không tìm thấy trang nào.</p>';
}
function addFrameEntry(entry, path = frameAddTo) {
  const parent = frameRows.find((r) => r.path === path)?.entry;
  (parent ? kids(parent) : frameEdit.frame[path]).push(entry);
  pickEntry(entry);
}

// ---- Changes to the lists. The entry stays picked at its new place.
function pickEntry(entry) {
  listFrameRows();
  framePick = frameRows.find((r) => r.entry === entry)?.path || null;
  changedFrame();
}
// From the list of everything the list stays open; from an entry's own panel that entry stays open.
const afterMove = (entry) => (framePick ? pickEntry(entry) : changedFrame());
function shiftFrameRow(n, step) { const { entry, items, i } = frameRows[n]; items.splice(i + step, 0, ...items.splice(i, 1)); afterMove(entry); }
function indentFrameRow(n) { const { entry, items, i } = frameRows[n]; kids(items[i - 1]).push(...items.splice(i, 1)); afterMove(entry); }
function outdentFrameRow(n) { const { entry, items, i, parent } = frameRows[n]; const { menu } = frameEdit.frame; menu.splice(menu.indexOf(parent) + 1, 0, ...items.splice(i, 1)); afterMove(entry); }
function copyFrameRow(n) {
  const { entry, items, i } = frameRows[n];
  const copy = structuredClone(entry);
  items.splice(i + 1, 0, copy);
  afterMove(copy);
  toast('✓ Đã nhân bản.');
}
function deleteFrameRow(n) {
  const { entry, items, i } = frameRows[n];
  const under = kids(entry).length;
  if (under && !confirm(`Xóa “${entry[0]}” và ${under} mục con khỏi menu?\n\nCác trang vẫn còn trên website.`)) return;
  if (entry === frameEdit.from) setFrameFrom(-1);
  items.splice(i, 1);
  framePick = null;
  changedFrame();
}
// A footer column that stops following the menu keeps the links it had.
function setFrameFrom(value) {
  const { frame, from } = frameEdit;
  if (from && Number(value) < 0) frame.services = kids(from).map(([name, path]) => [name, path]);
  frameEdit.from = frame.menu[value] || null;
}
function editFrame(key, value) { frameEdit.frame[key] = value; changedFrame(false); }
function editFrameRow(field, value) { pickedRow().entry[field] = value; changedFrame(false); }
function frameLinkNote(path) {
  if (!path.startsWith('/')) return '';
  const page = allPages.find((p) => pagePath(p) === path.replace(/[?#].*/, ''));
  if (page?.status === 'published') return '';
  return `<small class="link-note">${page && page.status !== 'trash' ? 'Trang này chưa xuất bản, khách chưa xem được.' : 'Chưa có trang này trên website mới.'}</small>`;
}
// "Liên hệ" and "https://tangleviet.vn/lien-he" both become "/lien-he/".
function finishFrameLink(input) {
  const v = input.value.trim();
  input.value = !v || /^(tel:|mailto:|#)/.test(v) ? v : cleanPath(v);
  $('fLinkNote').innerHTML = frameLinkNote(input.value);
  editFrameRow(1, input.value);
}

async function saveFrame() {
  const r = await api('PUT', '/api/cms/frame', { frame: frameOutput(), rev: frameEdit.rev });
  if (!r) return;
  startFrame(r);
  toast('✓ Đã xuất bản. Mọi trang và bài viết đã dùng menu, footer mới.');
}
function previousFrame() {
  openFrame(structuredClone(frameEdit.previous));
  framePick = null;
  changedFrame();
  toast('Đây là bản trước. Bấm “Xuất bản” để dùng lại, hoặc “Hoàn tác” để quay về.');
}

function openFrameCode() {
  if (frameTab === 'menu') {
    return openCodeBox({
      title: 'Mã của menu', hint: 'Danh sách HTML: mỗi mục là một <li>, danh sách nằm trong là menu con. Website chỉ đổi khi bạn bấm “Xuất bản”.', code: listToCode(frameEdit.frame.menu), file: 'menu', notes: listNotes,
      apply(code) {
        // The website's menu has two levels: deeper entries move up into the second one.
        const flat = (items = []) => items.flatMap(([name, href, under]) => [[name, href], ...flat(under)]);
        const menu = codeToList(code).map(([name, href, under]) => (under?.length ? [name, href, flat(under)] : [name, href]));
        if (!menu.length) return listNotes(code)[0];
        // Code has no looks: entries that keep their name keep theirs.
        const looks = new Map(frameRows.filter((r) => r.key === 'menu' && r.entry[3]).map(({ entry }) => [entry[0], entry[3]]));
        for (const entry of menu.flatMap((e) => [e, ...kids(e)])) if (looks.has(entry[0])) entry[3] = looks.get(entry[0]);
        const { from } = frameEdit;
        const same = from && menu.findIndex((entry) => entry[2] && (entry[0] === from[0] || (from[1] && entry[1] === from[1])));
        if (from && !menu[same]) setFrameFrom(-1, false);
        frameEdit.frame.menu = menu;
        frameEdit.from = menu[same] || null;
        changedFrame();
      },
    });
  }
  const current = $('framePreview').contentDocument?.querySelector('main ~ footer')?.cloneNode(true);
  current?.querySelectorAll('*').forEach((el) => el.removeAttribute('data-ux-selected'));
  current?.removeAttribute('data-ux-selected');
  return openCodeBox({
    title: 'Mã HTML của footer', hint: 'Mã ở đây thay toàn bộ footer trên mọi trang và bài viết. Website chỉ đổi khi bạn bấm “Xuất bản”.', code: frameEdit.frame.footerHtml || current?.outerHTML || '', file: 'footer', notes: codeNotes,
    apply(code) {
      const doc = parseCode(code);
      doc.querySelectorAll('script').forEach((el) => el.remove());
      const footer = [...doc.querySelectorAll('footer')].at(-1);
      if (!footer && wholePage(code)) return 'Mã này là cả một trang web nhưng không có phần <footer>.';
      const inner = doc.body.innerHTML.trim();
      if (!footer && !inner) return 'Mã này không có nội dung.';
      const styles = codeStyles(doc) + (footer ? [...doc.body.querySelectorAll('style')].filter((el) => !footer.contains(el)).map((el) => `${el.outerHTML}\n`).join('') : '');
      frameEdit.frame.footerHtml = styles + (footer ? footer.outerHTML : `<footer class="site-foot"><div class="wrap">${inner}</div></footer>`);
      changedFrame();
    },
  });
}

enableDrag($('sec-frame'), {
  rowOf: (el) => frameRows[el.dataset.row],
  zones: (from, to) => from.key === to.key && from.entry !== to.entry && !(kids(from.entry).length && to.depth) && (to.key === 'menu' && !to.depth && !kids(from.entry).length ? 'inside' : 'beside'),
  drop: (from, to, zone) => { placeEntry(from, to, zone, !kids(from.entry).length && !frameClosed.has(to.entry)); changedFrame(); },
});
