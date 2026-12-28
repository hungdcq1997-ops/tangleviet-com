// Page builder, adapted from the Hoa Viếng handoff. Publishing saves the finished page HTML.
let currentPath = '/';
let pageEdits = {};       // { uxId: { html, text, src, href, target, styles:{}, visibility, hover, deleted } }
let customBlocks = [];    // [{ uxId, parentUxId, position, html, label, type }]
let sectionOrder = [];    // ['sec-0', 'sec-1', ...]
let pageCode = null;      // code that replaces the whole page, under the edits above
let undoStack = [];
let redoStack = [];
let selectedUxId = null;
let expandedSections = new Set(['sec-0']);
let mediaCallback = null;
let draggedSecId = null;

const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stateJson = () => JSON.stringify({ pageEdits, customBlocks, sectionOrder, pageCode });

function showToast(msg, isErr) {
  const t = document.getElementById('uxToast');
  t.textContent = msg;
  t.style.background = isErr ? '#DC2626' : '#16A34A';
  t.style.display = 'block';
  clearTimeout(window._uxT);
  window._uxT = setTimeout(() => { t.style.display = 'none'; }, 2800);
}

function snapshotHistory() {
  if (undoStack.at(-1) !== stateJson()) undoStack.push(stateJson());
  if (undoStack.length > 30) undoStack.shift();
  redoStack = [];
}
function stepHistory(from, to, doneMsg, emptyMsg) {
  const now = stateJson();
  while (from.at(-1) === now) from.pop();
  if (!from.length) return showToast(emptyMsg, true);
  to.push(now);
  ({ pageEdits, customBlocks, sectionOrder, pageCode } = JSON.parse(from.pop()));
  selectedUxId = null;
  reloadCanvasOnly();
  showToast(doneMsg);
}
const undoAction = () => stepHistory(undoStack, redoStack, 'Đã hoàn tác.', 'Không còn thao tác để hoàn tác.');
const redoAction = () => stepHistory(redoStack, undoStack, 'Đã làm lại.', 'Không còn thao tác để làm lại.');

function getFrameDoc() {
  const f = document.getElementById('uxCanvasFrame');
  return f && (f.contentDocument || f.contentWindow.document);
}

function toggleSidebar() {
  const sb = document.getElementById('uxSidebar');
  sb.classList.toggle('collapsed');
  const icon = document.querySelector('#uxCollapseBtn i');
  icon.className = sb.classList.contains('collapsed') ? 'fa-solid fa-chevron-right' : 'fa-solid fa-chevron-left';
}

function setBreakpoint(w, btn) {
  document.getElementById('uxCanvasFrame').style.width = w;
  document.querySelectorAll('.ux-float-bar .ux-float-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

let initialState = '';
function clearState() {
  pageEdits = {}; customBlocks = []; sectionOrder = []; pageCode = null;
  undoStack = []; redoStack = []; selectedUxId = null;
  initialState = stateJson();
}
clearState();
const hasUnpublished = () => stateJson() !== initialState;

function loadTargetPage(pathVal) {
  if (hasUnpublished() && !confirm('Có thay đổi chưa xuất bản. Bỏ các thay đổi này?')) {
    document.getElementById('uxPageSelect').value = currentPath;
    return;
  }
  currentPath = pathVal || '/';
  clearState();
  reloadCanvasOnly();
}
window.addEventListener('beforeunload', (e) => { if (hasUnpublished()) e.preventDefault(); });

function reloadCanvasOnly() {
  const f = document.getElementById('uxCanvasFrame');
  f.src = currentPath + (currentPath.includes('?') ? '&' : '?') + 'ux_builder=1&_t=' + Date.now();
}

// =========================================================================
// INITIALIZE CANVAS INTERACTION (HOVER OUTLINE, CLICK TO SELECT, REPLAY)
// =========================================================================
document.getElementById('uxCanvasFrame').addEventListener('load', async function () {
  const doc = getFrameDoc();
  if (!doc) return;

  // Inject blue hover/selection outline CSS inside iframe
  const style = doc.createElement('style');
  style.id = 'ux-builder-canvas-css';
  style.textContent = `
    [data-ux-hover="1"] { outline: 2px dashed #FF8A52 !important; outline-offset: -1px !important; cursor: pointer !important; }
    [data-ux-selected="1"] { outline: 2px solid #C2470C !important; outline-offset: -1px !important; }
    #ux-canvas-tag {
      position: fixed; z-index: 999999; background: #C2470C; color: #fff;
      font: 700 11px/1 system-ui, sans-serif; padding: 4px 8px; border-radius: 3px;
      pointer-events: none; display: none; box-shadow: 0 2px 8px rgba(0,0,0,0.25);
    }
    .ux-hidden { opacity: 0.25 !important; outline: 2px dotted #DC2626 !important; }
  `;
  doc.head.appendChild(style);

  const tag = doc.createElement('div');
  tag.id = 'ux-canvas-tag';
  doc.body.appendChild(tag);

  // Assign deterministic ux-ids
  const root = doc.querySelector('main') || doc.body;
  // The page's own rules keep scripts in it from running.
  if (pageCode !== null) root.innerHTML = pageCode;
  const sections = Array.from(root.children).filter(el => ['SECTION', 'DIV', 'ARTICLE'].includes(el.tagName) && !el.id?.startsWith('ux-'));
  sections.forEach((sec, sIdx) => {
    if (!sec.dataset.uxId) sec.dataset.uxId = `sec-${sIdx}`;
    editableIn(sec).forEach((el, eIdx) => { el.dataset.uxId = `sec-${sIdx}-el-${eIdx}`; });
  });

  replayStateOnDoc(doc);
  bindCanvasEvents(doc, tag);
  renderElementTree();
});

const HOVERS = ['zoom', 'blur', 'grayscale', 'fade'];
const rootOrder = (root) => Array.from(root.children).filter(el => el.dataset && el.dataset.uxId).map(el => el.dataset.uxId);

function replayStateOnDoc(doc) {
  const root = doc.querySelector('main') || doc.body;

  // 1. Custom blocks
  customBlocks.forEach(blk => {
    if (doc.querySelector(`[data-ux-id="${blk.uxId}"]`)) return;
    const wrap = doc.createElement('div');
    wrap.innerHTML = blk.html;
    const node = wrap.firstElementChild;
    if (!node) return;
    node.dataset.uxId = blk.uxId;
    node.dataset.uxCustom = '1';
    const parent = blk.parentUxId ? doc.querySelector(`[data-ux-id="${blk.parentUxId}"]`) : root;
    const after = blk.afterUxId && doc.querySelector(`[data-ux-id="${blk.afterUxId}"]`);
    if (after) after.after(node);
    else if (parent) {
      if (blk.position === 'top' && parent.firstChild) parent.insertBefore(node, parent.firstChild);
      else parent.appendChild(node);
    }
  });

  // 2. Section order
  sectionOrder.forEach(uxId => {
    const el = doc.querySelector(`[data-ux-id="${uxId}"]`);
    if (el && el.parentElement === root) root.appendChild(el);
  });

  // 3. Per-element edits
  Object.entries(pageEdits).forEach(([uxId, ed]) => {
    const el = doc.querySelector(`[data-ux-id="${uxId}"]`);
    if (!el) return;
    if (ed.deleted) { el.remove(); return; }
    if (ed.html !== undefined) el.innerHTML = ed.html;
    if (ed.text !== undefined) el.textContent = ed.text;
    if (ed.src !== undefined && el.tagName === 'IMG') el.src = ed.src;
    if (ed.alt !== undefined) el.alt = ed.alt;
    if (ed.href !== undefined && el.tagName === 'A') el.setAttribute('href', ed.href);
    if (ed.target !== undefined && el.tagName === 'A') el.setAttribute('target', ed.target);
    if (ed.styles) {
      Object.entries(ed.styles).forEach(([k, v]) => { if (v !== '' && v != null) el.style[k] = v; });
    }
    // Only when changed here: a page can already have hidden parts from an earlier publish.
    if (ed.visibility) el.classList.remove('ux-hidden', 'ux-only-desktop', 'ux-only-mobile');
    if (ed.hover) el.classList.remove(...HOVERS.map((h) => 'ux-hover-' + h));
    if (ed.visibility === 'hidden') el.classList.add('ux-hidden');
    if (ed.visibility === 'desktop') el.classList.add('ux-only-desktop');
    if (ed.visibility === 'mobile') el.classList.add('ux-only-mobile');
    if (ed.hover && ed.hover !== 'none') el.classList.add('ux-hover-' + ed.hover);
  });
}

const KIND_LABEL = { Image: 'Ảnh', Button: 'Nút', Text: 'Chữ', Section: 'Khối' };
const TEXT_TAGS = 'h1,h2,h3,h4,p';
const hasOwnText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
// Headings, text, pictures and links, plus list items, prices and other boxes that hold text directly.
function editableIn(sec) {
  return [...sec.querySelectorAll('*')].filter((el) => {
    if (el.matches('img,a,button')) return true;
    if (el.closest('svg,label,select') || el.parentElement.closest(`${TEXT_TAGS},a,button`)) return false;
    if (el.matches(TEXT_TAGS)) return true;
    for (let p = el.parentElement; p && p !== sec; p = p.parentElement) if (hasOwnText(p)) return false;
    return hasOwnText(el);
  });
}

function getElementKind(el) {
  if (!el) return 'Element';
  const t = el.tagName;
  if (t === 'IMG') return 'Image';
  if (t === 'A' || t === 'BUTTON') return 'Button';
  if (el.matches(TEXT_TAGS) || hasOwnText(el)) return 'Text';
  return 'Section';
}

function getElementShortLabel(el) {
  if (!el) return '';
  if (el.tagName === 'IMG') return escHtml((el.alt || el.getAttribute('src') || 'Ảnh').split('/').pop().slice(0, 22));
  const h = el.querySelector && el.querySelector('h1,h2,h3,h4');
  const txt = (h ? h.textContent : el.textContent || '').replace(/\s+/g, ' ').trim();
  return escHtml(txt.slice(0, 26) || el.id || el.dataset.uxId);
}

function bindCanvasEvents(doc, tag) {
  let hoveredEl = null;

  doc.addEventListener('mouseover', e => {
    const target = e.target.closest('[data-ux-id]');
    if (hoveredEl && hoveredEl !== target) hoveredEl.removeAttribute('data-ux-hover');
    hoveredEl = target;
    if (target) {
      target.setAttribute('data-ux-hover', '1');
      const rect = target.getBoundingClientRect();
      tag.textContent = `${KIND_LABEL[getElementKind(target)]} • ${getElementShortLabel(target)}`;
      tag.style.left = Math.max(4, rect.left) + 'px';
      tag.style.top = Math.max(4, rect.top - 22) + 'px';
      tag.style.display = 'block';
    } else {
      tag.style.display = 'none';
    }
  });

  doc.addEventListener('click', e => {
    // Never follow a link here: publishing would save another page's content over this one.
    e.preventDefault();
    e.stopPropagation();
    const target = e.target.closest('[data-ux-id]');
    if (!target) return;
    selectElement(target.dataset.uxId, true);
  }, true);
}

// =========================================================================
// VIEW 1: ELEMENT TREE (WITH DRAG & DROP REORDERING)
// =========================================================================
function renderElementTree() {
  const doc = getFrameDoc();
  if (!doc) return;
  const root = doc.querySelector('main') || doc.body;
  const topSections = Array.from(root.children).filter(el => el.dataset && el.dataset.uxId);

  let html = `<div style="font-size:11px; color:#A7AAAD; margin-bottom:8px; display:flex; justify-content:space-between;">
    <span><i class="fa-solid fa-grip-vertical"></i> Kéo thả để đổi thứ tự khối</span>
    <span>${topSections.length} khối</span>
  </div>`;

  topSections.forEach(sec => {
    const sid = sec.dataset.uxId;
    const isOpen = expandedSections.has(sid);
    const isSel = selectedUxId === sid;
    const isHidden = sec.classList.contains('ux-hidden');
    const children = Array.from(sec.querySelectorAll('[data-ux-id]')).slice(0, 60);

    html += `
      <div class="tree-node" draggable="true" data-sec-id="${sid}"
        ondragstart="onSecDragStart(event,'${sid}')"
        ondragover="onSecDragOver(event)"
        ondragleave="onSecDragLeave(event)"
        ondrop="onSecDrop(event,'${sid}')">
        <div class="tree-row ${isSel ? 'selected' : ''}" onclick="selectElement('${sid}', true)">
          <div class="tree-left">
            <span class="tree-caret" onclick="event.stopPropagation(); toggleSecExpand('${sid}')">
              <i class="fa-solid fa-caret-${isOpen ? 'down' : 'right'}"></i>
            </span>
            <i class="fa-solid fa-grip-vertical" style="opacity:0.45; font-size:11px;"></i>
            <span class="tree-type">${KIND_LABEL[getElementKind(sec)]}</span>
            <span class="tree-label">${getElementShortLabel(sec)} ${isHidden ? '(Ẩn)' : ''}</span>
          </div>
          <div class="tree-actions" onclick="event.stopPropagation()">
            <button class="tree-mini-btn" title="Chỉnh sửa" onclick="selectElement('${sid}', true)"><i class="fa-solid fa-gear"></i></button>
            <button class="tree-mini-btn" title="Nhân bản" onclick="duplicateElement('${sid}')"><i class="fa-regular fa-copy"></i></button>
            <button class="tree-mini-btn" title="Xóa" onclick="deleteElement('${sid}')"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
        <div class="tree-children ${isOpen ? 'open' : ''}">
          ${children.map(ch => {
            const cid = ch.dataset.uxId;
            return `<div class="tree-child-row ${selectedUxId === cid ? 'selected' : ''}" onclick="selectElement('${cid}', true)">
              <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                <strong>${KIND_LABEL[getElementKind(ch)]}</strong> · ${getElementShortLabel(ch)}
              </span>
              <i class="fa-solid fa-gear" style="font-size:11px; opacity:0.7;"></i>
            </div>`;
          }).join('')}
          <button type="button" class="ux-add-btn" style="margin:4px 0 6px; padding:5px; font-size:11.5px;" onclick="openAddElementsDrawer('${sid}')">
            + Thêm vào khối này
          </button>
        </div>
      </div>`;
  });

  html += `<button type="button" class="ux-add-btn" onclick="openAddElementsDrawer(null)">
    <i class="fa-solid fa-plus"></i> Thêm phần tử
  </button>`;

  document.getElementById('uxSidebarBody').innerHTML = html;
}

function toggleSecExpand(sid) {
  if (expandedSections.has(sid)) expandedSections.delete(sid);
  else expandedSections.add(sid);
  renderElementTree();
}

// Drag & Drop Section Reorder
function onSecDragStart(e, sid) { draggedSecId = sid; e.dataTransfer.effectAllowed = 'move'; }
function onSecDragOver(e) { e.preventDefault(); e.currentTarget.querySelector('.tree-row')?.classList.add('drag-over'); }
function onSecDragLeave(e) { e.currentTarget.querySelector('.tree-row')?.classList.remove('drag-over'); }
function onSecDrop(e, targetSid) {
  e.preventDefault();
  e.currentTarget.querySelector('.tree-row')?.classList.remove('drag-over');
  if (!draggedSecId || draggedSecId === targetSid) return;
  const doc = getFrameDoc();
  const root = doc.querySelector('main') || doc.body;
  const dragEl = doc.querySelector(`[data-ux-id="${draggedSecId}"]`);
  const tgtEl = doc.querySelector(`[data-ux-id="${targetSid}"]`);
  if (!dragEl || !tgtEl) return;

  snapshotHistory();
  root.insertBefore(dragEl, tgtEl);
  sectionOrder = rootOrder(root);
  renderElementTree();
  showToast('✓ Đã kéo thả đổi vị trí khối!');
}

// =========================================================================
// VIEW 2: + ADD ELEMENTS DRAWER 
// =========================================================================
const UX_TEMPLATES = {
  section: { label: 'Khối mới', html: '<section class="ivory"><div class="wrap"><h2>Tiêu đề khối</h2><p>Nội dung khối.</p></div></section>' },
  row2: { label: 'Hàng 2 cột', html: '<div class="wrap" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:20px; margin-block:20px;"><div><h3>Cột 1</h3><p>Nội dung.</p></div><div><h3>Cột 2</h3><p>Nội dung.</p></div></div>' },
  row3: { label: 'Hàng 3 cột', html: '<div class="wrap" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:16px; margin-block:20px;"><div><h3>Cột 1</h3><p>Nội dung.</p></div><div><h3>Cột 2</h3><p>Nội dung.</p></div><div><h3>Cột 3</h3><p>Nội dung.</p></div></div>' },
  gap: { label: 'Khoảng trống', html: '<div style="height:30px;"></div>' },
  divider: { label: 'Đường kẻ', html: '<div class="wrap" style="height:2px; margin-block:20px; background:#e4ddcf;"></div>' },
  title: { label: 'Tiêu đề', html: '<h2 style="margin:16px 0; text-align:center;">Tiêu đề mới</h2>' },
  text: { label: 'Đoạn văn', html: '<p style="margin:12px 0;">Đoạn văn bản mới. Bấm vào đây để sửa.</p>' },
  image: { label: 'Ảnh', html: '<img src="/img/logo.webp" alt="" style="max-width:480px; margin:14px auto;">' },
  button: { label: 'Nút bấm', html: '<a class="btn" href="tel:0868037040">Gọi 0868 037 040</a>' },
};

function openAddElementsDrawer(parentUxId) {
  const html = `
    <div class="insp-head">
      <button type="button" class="ux-icon-btn" onclick="renderElementTree()"><i class="fa-solid fa-chevron-left"></i></button>
      <strong style="font-size:14px;">Thêm phần tử</strong>
    </div>
    <input class="ux-input" id="uxSearchAdd" placeholder="Tìm phần tử..." oninput="filterAddTiles(this.value)" style="margin-bottom:8px;">
    <div class="add-cat-title">Bố cục</div>
    <div class="add-grid">
      <div class="add-tile" data-k="section" onclick="addNewElement('section','${parentUxId || ''}')"><i class="fa-regular fa-square"></i><span>Khối</span></div>
      <div class="add-tile" data-k="row2" onclick="addNewElement('row2','${parentUxId || ''}')"><i class="fa-solid fa-table-columns"></i><span>2 cột</span></div>
      <div class="add-tile" data-k="row3" onclick="addNewElement('row3','${parentUxId || ''}')"><i class="fa-solid fa-grip"></i><span>3 cột</span></div>
      <div class="add-tile" data-k="gap" onclick="addNewElement('gap','${parentUxId || ''}')"><i class="fa-solid fa-arrows-up-down"></i><span>Khoảng trống</span></div>
      <div class="add-tile" data-k="divider" onclick="addNewElement('divider','${parentUxId || ''}')"><i class="fa-solid fa-minus"></i><span>Đường kẻ</span></div>
    </div>
    <div class="add-cat-title">Nội dung</div>
    <div class="add-grid">
      <div class="add-tile" data-k="title" onclick="addNewElement('title','${parentUxId || ''}')"><i class="fa-solid fa-heading"></i><span>Tiêu đề</span></div>
      <div class="add-tile" data-k="text" onclick="addNewElement('text','${parentUxId || ''}')"><i class="fa-solid fa-align-left"></i><span>Đoạn văn</span></div>
      <div class="add-tile" data-k="image" onclick="addNewElement('image','${parentUxId || ''}')"><i class="fa-regular fa-image"></i><span>Ảnh</span></div>
      <div class="add-tile" data-k="button" onclick="addNewElement('button','${parentUxId || ''}')"><i class="fa-solid fa-hand-pointer"></i><span>Nút bấm</span></div>
    </div>
  `;
  document.getElementById('uxSidebarBody').innerHTML = html;
}

function filterAddTiles(q) {
  q = (q || '').toLowerCase();
  document.querySelectorAll('.add-tile').forEach(t => {
    t.style.display = t.textContent.toLowerCase().includes(q) ? 'block' : 'none';
  });
}

function addNewElement(type, parentUxId) {
  const tpl = UX_TEMPLATES[type];
  if (!tpl) return;
  const doc = getFrameDoc();
  const root = doc.querySelector('main') || doc.body;
  const parent = parentUxId ? doc.querySelector(`[data-ux-id="${parentUxId}"]`) : root;
  if (!parent) return;

  snapshotHistory();
  const uxId = `custom-${type}-${Date.now().toString(36)}`;
  const wrap = doc.createElement('div');
  wrap.innerHTML = tpl.html;
  const node = wrap.firstElementChild;
  node.dataset.uxId = uxId;
  node.dataset.uxCustom = '1';
  node.querySelectorAll('h1,h2,h3,h4,p,img,a,button').forEach((ch, idx) => {
    ch.dataset.uxId = `${uxId}-ch-${idx}`;
  });
  parent.appendChild(node);
  if (sectionOrder.length) sectionOrder = rootOrder(root);

  customBlocks.push({ uxId, parentUxId: parentUxId || '', position: 'bottom', html: node.outerHTML, label: tpl.label, type });
  node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  selectElement(uxId, true);
  showToast(`✓ Đã thêm phần tử ${tpl.label}!`);
}

// =========================================================================
// VIEW 3: ELEMENT INSPECTOR (TEXT / IMAGE / BUTTON / SECTION)
// =========================================================================
function selectElement(uxId, openInspector) {
  const doc = getFrameDoc();
  if (!doc) return;
  doc.querySelectorAll('[data-ux-selected="1"]').forEach(el => el.removeAttribute('data-ux-selected'));
  const el = doc.querySelector(`[data-ux-id="${uxId}"]`);
  if (!el) return;
  selectedUxId = uxId;
  el.setAttribute('data-ux-selected', '1');
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  if (openInspector) { snapshotHistory(); renderElementInspector(el); }
  else renderElementTree();
}

function ensureEdit(uxId) {
  if (!pageEdits[uxId]) pageEdits[uxId] = { styles: {} };
  if (!pageEdits[uxId].styles) pageEdits[uxId].styles = {};
  return pageEdits[uxId];
}

function applyLiveStyle(prop, val) {
  const doc = getFrameDoc();
  const el = doc && doc.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.style[prop] = val;
  ensureEdit(selectedUxId).styles[prop] = val;
}

function rgbToHex(rgb) {
  if (!rgb || rgb.startsWith('#')) return rgb || '#54202D';
  const m = rgb.match(/\d+/g);
  if (!m || m.length < 3) return '#54202D';
  return '#' + m.slice(0, 3).map(x => Number(x).toString(16).padStart(2, '0')).join('');
}

function renderElementInspector(el) {
  const kind = getElementKind(el);
  const uxId = el.dataset.uxId;
  const cs = getFrameDoc().defaultView.getComputedStyle(el);
  const has = (name) => el.classList.contains('ux-' + name);
  const vis = has('hidden') ? 'hidden' : has('only-desktop') ? 'desktop' : has('only-mobile') ? 'mobile' : 'visible';
  const hover = HOVERS.find((h) => has('hover-' + h)) || 'none';
  const curFontPx = parseInt(cs.fontSize, 10) || 16;
  const curColor = rgbToHex(cs.color);
  const curBg = rgbToHex(cs.backgroundColor);

  let bodyHtml = `
    <div class="insp-head">
      <button type="button" class="ux-icon-btn" onclick="renderElementTree()" title="Quay lại cây phần tử"><i class="fa-solid fa-chevron-left"></i></button>
      <div style="flex:1; min-width:0;">
        <div style="font-weight:800; font-size:14px;">${KIND_LABEL[kind]}</div>
        <div style="font-size:11px; color:#A7AAAD; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${getElementShortLabel(el)}</div>
      </div>
      <button type="button" class="ux-icon-btn" title="Nhân bản" onclick="duplicateElement('${uxId}')"><i class="fa-regular fa-copy"></i></button>
      <button type="button" class="ux-icon-btn" title="Xóa phần tử" style="color:#F87171;" onclick="deleteElement('${uxId}')"><i class="fa-solid fa-trash"></i></button>
    </div>`;

  // 1. IMAGE INSPECTOR
  if (kind === 'Image') {
    const curW = el.style.width ? parseInt(el.style.width, 10) : 100;
    const curH = el.style.height && el.style.height !== 'auto' ? parseInt(el.style.height, 10) : '';
    const curRad = parseInt(cs.borderRadius, 10) || 0;
    bodyHtml += `
      <div class="insp-group">
        <div class="insp-group-title">Hình ảnh</div>
        <img id="inspImgPreview" src="${escHtml(el.src)}" style="width:100%; height:130px; object-fit:cover; border-radius:6px; border:1px solid #23475F; margin-bottom:8px;">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:10px;">
          <button type="button" class="ux-btn-ghost" onclick="openMediaPicker(url => updateImageSrc(url))"><i class="fa-regular fa-image"></i> Đổi ảnh</button>
        </div>
        <div class="insp-field">
          <label for="inspAlt">Văn bản thay thế (Alt)</label>
          <input class="ux-input" id="inspAlt" maxlength="300" placeholder="Mô tả ngắn những gì có trong ảnh" value="${escHtml(el.alt)}" oninput="updateImageAlt(this.value)">
        </div>
        <div class="insp-field">
          <label>Chiều rộng <span id="lblImgW">${curW}%</span></label>
          <input type="range" class="ux-range" min="20" max="100" value="${curW}" oninput="document.getElementById('lblImgW').textContent=this.value+'%'; applyLiveStyle('width', this.value+'%')">
        </div>
        <div class="insp-field">
          <label>Chiều cao (px)</label>
          <input type="number" class="ux-input" value="${curH}" placeholder="auto" oninput="applyLiveStyle('height', this.value ? this.value+'px' : 'auto')">
        </div>
        <div class="insp-field">
          <label>Bo góc <span id="lblImgR">${curRad}px</span></label>
          <input type="range" class="ux-range" min="0" max="100" value="${curRad}" oninput="document.getElementById('lblImgR').textContent=this.value+'px'; applyLiveStyle('borderRadius', this.value+'px')">
        </div>
        <div class="insp-field">
          <label>Hiệu ứng khi rê chuột</label>
          <select class="ux-select" onchange="setHoverEffect(this.value)">
            <option value="none" ${hover === 'none' ? 'selected' : ''}>None</option>
            <option value="zoom" ${hover === 'zoom' ? 'selected' : ''}>Zoom</option>
            <option value="blur" ${hover === 'blur' ? 'selected' : ''}>Blur</option>
            <option value="grayscale" ${hover === 'grayscale' ? 'selected' : ''}>Grayscale</option>
            <option value="fade" ${hover === 'fade' ? 'selected' : ''}>Fade</option>
          </select>
        </div>
      </div>`;
  }

  // 2. TEXT / HEADING INSPECTOR
  if (kind === 'Text') {
    bodyHtml += `
      <div class="insp-group">
        <div class="insp-group-title">Nội dung</div>
        <button type="button" class="ux-btn-update" style="width:100%; height:32px; font-size:12px; margin-bottom:8px;" onclick="openRichTextModal()">
          <i class="fa-solid fa-pen-to-square"></i> Mở khung soạn thảo
        </button>
        <textarea class="ux-textarea" id="inspHtmlBox" oninput="updateElementHtml(this.value)">${escHtml(el.innerHTML)}</textarea>
      </div>
      <div class="insp-group">
        <div class="insp-group-title">Kiểu chữ</div>
        <div class="insp-field">
          <label>Cỡ chữ <span id="lblFs">${curFontPx}px</span></label>
          <input type="range" class="ux-range" min="11" max="54" value="${curFontPx}" oninput="document.getElementById('lblFs').textContent=this.value+'px'; applyLiveStyle('fontSize', this.value+'px')">
        </div>
        <div class="insp-field">
          <label>Giãn dòng</label>
          <input type="range" class="ux-range" min="1.0" max="2.4" step="0.05" value="1.5" oninput="applyLiveStyle('lineHeight', this.value)">
        </div>
        <div class="insp-field">
          <label>Canh lề</label>
          <div class="align-btns">
            <button type="button" class="align-btn" onclick="applyLiveStyle('textAlign','left')"><i class="fa-solid fa-align-left"></i></button>
            <button type="button" class="align-btn" onclick="applyLiveStyle('textAlign','center')"><i class="fa-solid fa-align-center"></i></button>
            <button type="button" class="align-btn" onclick="applyLiveStyle('textAlign','right')"><i class="fa-solid fa-align-right"></i></button>
            <button type="button" class="align-btn" onclick="applyLiveStyle('textAlign','justify')"><i class="fa-solid fa-align-justify"></i></button>
          </div>
        </div>
        <div class="insp-field">
          <label>Màu chữ</label>
          <input type="color" value="${curColor}" style="width:100%; height:32px; border:none; border-radius:4px;" oninput="applyLiveStyle('color', this.value)">
        </div>
      </div>`;
  }

  // 3. BUTTON / LINK INSPECTOR
  if (kind === 'Button') {
    const href = el.getAttribute('href') || '';
    bodyHtml += `
      <div class="insp-group">
        <div class="insp-group-title">Nút &amp; liên kết</div>
        <div class="insp-field">
          <label>Chữ trên nút</label>
          <input class="ux-input" value="${el.textContent.trim().replace(/"/g, '&quot;')}" oninput="updateElementText(this.value)">
        </div>
        ${el.tagName === 'A' ? `<div class="insp-field">
          <label>Đường dẫn</label>
          <input class="ux-input" value="${href.replace(/"/g, '&quot;')}" oninput="updateElementHref(this.value)">
        </div>` : ''}
        <div class="insp-field">
          <label>Màu nền nút</label>
          <input type="color" value="${curBg}" style="width:100%; height:32px; border:none; border-radius:4px;" oninput="applyLiveStyle('backgroundColor', this.value)">
        </div>
        <div class="insp-field">
          <label>Màu chữ</label>
          <input type="color" value="${curColor}" style="width:100%; height:32px; border:none; border-radius:4px;" oninput="applyLiveStyle('color', this.value)">
        </div>
        <div class="insp-field">
          <label>Bo góc</label>
          <input type="range" class="ux-range" min="0" max="50" value="${parseInt(cs.borderRadius, 10) || 8}" oninput="applyLiveStyle('borderRadius', this.value+'px')">
        </div>
      </div>`;
  }

  // 4. SECTION / CONTAINER INSPECTOR
  if (kind === 'Section') {
    bodyHtml += `
      <div class="insp-group">
        <div class="insp-group-title">Nền &amp; khoảng cách</div>
        <div class="insp-field">
          <label>Màu nền</label>
          <input type="color" value="${curBg}" style="width:100%; height:32px; border:none; border-radius:4px;" oninput="applyLiveStyle('backgroundColor', this.value)">
        </div>
        <div class="insp-field">
          <button type="button" class="ux-btn-ghost" style="width:100%;" onclick="openMediaPicker(url => { applyLiveStyle('backgroundImage', 'url('+url+')'); applyLiveStyle('backgroundSize','cover'); })">
            <i class="fa-regular fa-image"></i> Chọn ảnh nền
          </button>
        </div>
        <div class="insp-field">
          <label>Padding Trên / Dưới (px)</label>
          <input type="range" class="ux-range" min="0" max="90" value="${parseInt(cs.paddingTop, 10) || 24}" oninput="applyLiveStyle('paddingTop', this.value+'px'); applyLiveStyle('paddingBottom', this.value+'px')">
        </div>
        <button type="button" class="ux-add-btn" onclick="openAddElementsDrawer('${uxId}')">+ Thêm phần tử vào khối này</button>
      </div>`;
  }

  // 5. COMMON ADVANCED (MARGIN & VISIBILITY)
  bodyHtml += `
    <div class="insp-group">
      <div class="insp-group-title">Lề &amp; hiển thị</div>
      <div class="insp-field">
        <label>Lề ngoài: trên / phải / dưới / trái (px)</label>
        <div class="margin-4grid">
          <input class="ux-input" placeholder="T" onchange="applyLiveStyle('marginTop', this.value ? this.value+'px' : '')">
          <input class="ux-input" placeholder="R" onchange="applyLiveStyle('marginRight', this.value ? this.value+'px' : '')">
          <input class="ux-input" placeholder="B" onchange="applyLiveStyle('marginBottom', this.value ? this.value+'px' : '')">
          <input class="ux-input" placeholder="L" onchange="applyLiveStyle('marginLeft', this.value ? this.value+'px' : '')">
        </div>
      </div>
      <div class="insp-field">
        <label>Hiển thị</label>
        <select class="ux-select" onchange="setElementVisibility(this.value)">
          <option value="visible" ${vis === 'visible' ? 'selected' : ''}>Hiện trên mọi thiết bị</option>
          <option value="desktop" ${vis === 'desktop' ? 'selected' : ''}>Chỉ trên máy tính</option>
          <option value="mobile" ${vis === 'mobile' ? 'selected' : ''}>Chỉ trên điện thoại</option>
          <option value="hidden" ${vis === 'hidden' ? 'selected' : ''}>Ẩn</option>
        </select>
      </div>
    </div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
      <button type="button" class="ux-btn-ghost" onclick="renderElementTree()">Đóng</button>
      <button type="button" class="ux-btn-update" style="height:34px; font-size:12.5px;" onclick="renderElementTree(); showToast('Đã áp dụng — bấm Xuất bản để lưu!');">Xong</button>
    </div>`;

  document.getElementById('uxSidebarBody').innerHTML = bodyHtml;
}

// Element Mutation Helpers
function updateElementHtml(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.innerHTML = val;
  ensureEdit(selectedUxId).html = val;
}
function updateElementText(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.textContent = val;
  ensureEdit(selectedUxId).text = val;
}
function updateElementHref(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.setAttribute('href', val);
  ensureEdit(selectedUxId).href = val;
}
function updateImageSrc(url) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  snapshotHistory();
  el.src = url;
  ensureEdit(selectedUxId).src = url;
  // The old description belongs to the old picture.
  const alt = document.getElementById('inspAlt');
  alt.value = pickerFiles.find(f => f.url === url)?.alt || '';
  updateImageAlt(alt.value);
  const prev = document.getElementById('inspImgPreview');
  if (prev) prev.src = url;
  showToast('✓ Đã thay đổi hình ảnh!');
}
function updateImageAlt(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.alt = val;
  ensureEdit(selectedUxId).alt = val;
}
function setHoverEffect(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.classList.remove('ux-hover-zoom', 'ux-hover-blur', 'ux-hover-grayscale', 'ux-hover-fade');
  if (val !== 'none') el.classList.add('ux-hover-' + val);
  ensureEdit(selectedUxId).hover = val;
}
function setElementVisibility(val) {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  el.classList.remove('ux-hidden', 'ux-only-desktop', 'ux-only-mobile');
  if (val === 'hidden') el.classList.add('ux-hidden');
  if (val === 'desktop') el.classList.add('ux-only-desktop');
  if (val === 'mobile') el.classList.add('ux-only-mobile');
  ensureEdit(selectedUxId).visibility = val;
}

function duplicateElement(uxId) {
  const doc = getFrameDoc();
  const el = doc?.querySelector(`[data-ux-id="${uxId}"]`);
  if (!el || !el.parentElement) return;
  snapshotHistory();
  const clone = el.cloneNode(true);
  const newId = `custom-dup-${Date.now().toString(36)}`;
  clone.dataset.uxId = newId;
  clone.dataset.uxCustom = '1';
  [clone, ...clone.querySelectorAll('*')].forEach((n, i) => {
    n.removeAttribute('data-ux-selected');
    n.removeAttribute('data-ux-hover');
    n.removeAttribute('id');
    if (i && n.dataset.uxId) n.dataset.uxId = `${newId}-ch-${i}`;
  });
  el.parentElement.insertBefore(clone, el.nextSibling);
  if (sectionOrder.length) sectionOrder = rootOrder(doc.querySelector('main') || doc.body);
  customBlocks.push({ uxId: newId, parentUxId: el.parentElement.dataset?.uxId || '', afterUxId: uxId, html: clone.outerHTML, label: 'Bản sao ' + getElementKind(el), type: 'dup' });
  renderElementTree();
  showToast('✓ Đã nhân bản phần tử!');
}

function deleteElement(uxId) {
  if (!confirm('Xóa phần tử này khỏi trang?')) return;
  const doc = getFrameDoc();
  const el = doc?.querySelector(`[data-ux-id="${uxId}"]`);
  snapshotHistory();
  if (el) el.remove();
  customBlocks = customBlocks.filter(b => b.uxId !== uxId);
  ensureEdit(uxId).deleted = true;
  selectedUxId = null;
  renderElementTree();
  showToast('Đã xóa phần tử.');
}

// =========================================================================
// MEDIA PICKER & OPEN TEXT EDITOR MODALS
// =========================================================================
let pickerFiles = [];
async function openMediaPicker(cb) {
  mediaCallback = cb;
  document.getElementById('uxMediaModal').style.display = 'flex';
  const r = await fetch('/api/cms/media').then(res => res.json());
  pickerFiles = r.files || [];
  document.getElementById('uxMediaPickerGrid').innerHTML = pickerFiles.map(f => `
    <div class="ux-media-item" onclick="pickMediaUrl('${f.url}')">
      <img src="${f.url}" alt="${f.name}" loading="lazy">
      <div style="padding:4px 6px; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${f.name}</div>
    </div>
  `).join('');
}
function pickMediaUrl(url) {
  closeMediaModal();
  if (mediaCallback) mediaCallback(url);
}
function closeMediaModal() { document.getElementById('uxMediaModal').style.display = 'none'; }

function uploadAndPickMedia(inp) {
  const file = inp.files && inp.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function () {
    const r = await fetch('/api/cms/media', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, dataUrl: reader.result })
    }).then(res => res.json());
    inp.value = '';
    if (r.success) pickMediaUrl(r.url);
    else showToast(r.error, true);
  };
  reader.readAsDataURL(file);
}

function openRichTextModal() {
  const el = getFrameDoc()?.querySelector(`[data-ux-id="${selectedUxId}"]`);
  if (!el) return;
  document.getElementById('uxRichTextArea').replaceChildren(...safeNodes(el.innerHTML));
  document.getElementById('uxRichTextModal').style.display = 'flex';
}
function closeRichTextModal() { document.getElementById('uxRichTextModal').style.display = 'none'; }
function applyRichTextModal() {
  const html = document.getElementById('uxRichTextArea').innerHTML;
  updateElementHtml(html);
  const box = document.getElementById('inspHtmlBox');
  if (box) box.value = html;
  closeRichTextModal();
  showToast('✓ Đã cập nhật văn bản!');
}

// =========================================================================
// PUBLISH & RESET PAGE BUILD
// =========================================================================
// The page as visitors should get it: everything the builder added for editing is taken out.
function cleanPageHtml(doc) {
  const main = doc.querySelector('main').cloneNode(true);
  main.querySelectorAll('*').forEach((el) => {
    for (const { name } of [...el.attributes]) if (name.startsWith('data-ux-')) el.removeAttribute(name);
    if (el.getAttribute('class') === '') el.removeAttribute('class');
  });
  return main.innerHTML.trim();
}

function openPageCode() {
  const doc = getFrameDoc();
  if (!doc?.documentElement.classList.contains('ux-editing')) return showToast('Trang chưa tải xong.', true);
  openCodeBox({
    title: 'Mã HTML của trang', hint: 'Phần nằm giữa menu và footer. Dán mã hoặc tải tệp .html lên: mã mới thay toàn bộ nội dung trang. Khách chỉ thấy khi bạn bấm “Xuất bản”.',
    code: cleanPageHtml(doc), file: currentPath.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'trang-chu',
    notes: (code) => [...codeNotes(code), /(^|[\s},>])(body|html|\*|a|p|h[1-6]|ul|li|img)\s*[,{]/.test([...parseCode(code).querySelectorAll('style')].map((s) => s.textContent).join('\n')) && 'Mã có kiểu dáng áp dụng cho cả trang, có thể làm đổi cả menu và footer. Hãy xem kỹ trước khi xuất bản.'].filter(Boolean),
    apply(code) {
      const html = contentFromCode(code);
      if (!html) return 'Mã này không có nội dung.';
      snapshotHistory();
      pageEdits = {}; customBlocks = []; sectionOrder = []; selectedUxId = null;
      // Only blocks can be edited here, so loose text and pictures are put in one.
      pageCode = parseCode(html).body.querySelector(':scope > :is(section, div, article)') ? html : `<section class="lp-section"><div class="wrap">${html}</div></section>`;
      reloadCanvasOnly();
      showToast('✓ Đã đưa mã vào trang. Xem lại rồi bấm “Xuất bản”.');
    },
  });
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMediaModal(); closeRichTextModal(); } });

async function publishPageBuild() {
  const doc = getFrameDoc();
  if (!doc.documentElement.classList.contains('ux-editing') || doc.location.pathname !== currentPath) {
    return showToast('Trang chưa tải xong hoặc phiên đăng nhập đã hết. Hãy tải lại trang quản trị.', true);
  }
  try {
    const send = (rev) => fetch('/api/cms/page-build', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page_path: currentPath, html: cleanPageHtml(doc), rev })
    });
    let r = await send(Number(doc.documentElement.dataset.rev));
    if (!r.ok) {
      const { error, conflict } = await r.json();
      if (!conflict) return showToast(error, true);
      if (!confirm(`${error}\n\nBấm OK để thay bằng bản của bạn (bản kia vẫn còn trong “Lịch sử”). Bấm Hủy để dừng lại.`)) return;
      r = await send();
      if (!r.ok) return showToast((await r.json()).error, true);
    }
  } catch { return showToast('Không kết nối được máy chủ. Thay đổi chưa được lưu.', true); }
  clearState();
  reloadCanvasOnly();
  showToast('✓ Đã xuất bản thay đổi.');
}

async function resetCurrentPage() {
  if (!confirm(`Khôi phục trang ${currentPath} về bản gốc ban đầu? Các thay đổi đã xuất bản trên trang này sẽ bị thay thế.`)) return;
  const r = await fetch('/api/cms/page-build?path=' + encodeURIComponent(currentPath), { method: 'DELETE' });
  if (!r.ok) return showToast((await r.json()).error, true);
  clearState();
  reloadCanvasOnly();
  showToast('Đã khôi phục trang về bản gốc.');
}

(async () => {
  const r = await fetch('/api/cms/pages');
  if (r.status === 401) { location.href = '/login.html'; return; }
  const select = document.getElementById('uxPageSelect');
  for (const p of (await r.json()).pages.filter((x) => x.type === 'page' && x.status !== 'trash')) select.add(new Option(p.title, p.slug === 'trang-chu' ? '/' : `/${p.slug}/`));
  const wanted = new URLSearchParams(location.search).get('page');
  if ([...select.options].some((o) => o.value === wanted)) select.value = wanted;
  loadTargetPage(select.value);
})();
