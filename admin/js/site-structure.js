// Sơ đồ trang: the planned structure of the website, kept in the database. An entry is [name, path, children]; its page is found by path.
let siteMap = { items: [], rev: 0 };
let siteRows = [];
let siteLoose = [];
let siteUndo = [];

const isOutside = (path) => /^https?:/.test(path);
const kids = (entry) => (entry[2] ||= []);
const sitePages = () => new Map(allPages.filter((p) => p.type === 'page' && p.status !== 'trash').map((p) => [pagePath(p), p]));
// "Lien He" and "https://tangleviet.vn/lien-he" both become "/lien-he/".
function cleanPath(value) {
  const v = value.trim().replace(/^https?:\/\/(www\.)?tangleviet\.vn(?=\/|$)/i, '');
  if (isOutside(v)) return v;
  if (/[?#]/.test(v)) return v.startsWith('/') ? v : `/${v}`;
  const slug = v.split('/').map(toSlug).filter(Boolean).join('/');
  return slug ? `/${slug}/` : '/';
}

LOADERS.sitemap = loadSiteMap;
async function loadSiteMap() {
  const [map, list] = await Promise.all([api('GET', '/api/cms/site-map'), api('GET', '/api/cms/pages')]);
  if (!map || !list) return;
  // Changed elsewhere (a page got a new address): the steps kept here no longer fit.
  if (map.rev !== siteMap.rev) siteUndo = [];
  siteMap = { items: map.items, rev: map.rev };
  allPages = list.pages;
  renderSiteMap();
}
function renderSiteMap() {
  const pages = sitePages();
  siteRows = [];
  (function walk(items, parent, depth) {
    items.forEach((entry, i) => { siteRows.push({ entry, items, i, parent, depth }); walk(kids(entry), entry, depth + 1); });
  })(siteMap.items, null, 0);
  const known = new Set(siteRows.map(({ entry }) => entry[1]));
  siteLoose = [...pages].filter(([path]) => !known.has(path)).map(([path, p]) => [p.title, path]);
  const planned = siteRows.filter(({ entry }) => !isOutside(entry[1]));
  const count = (status) => planned.filter(({ entry }) => pages.get(entry[1])?.status === status).length;
  const [live, draft] = [count('published'), count('draft')];
  $('siteMapSummary').textContent = `Đã có ${live}/${planned.length} trang trên website mới. Bản nháp: ${draft}. Chưa làm: ${planned.length - live - draft}.`;
  $('siteUndo').disabled = !siteUndo.length;

  const cells = ([, path]) => {
    const page = pages.get(path);
    const [label, kind] = isOutside(path) ? ['Liên kết ngoài', ''] : !page ? ['Chưa làm', ''] : page.status === 'draft' ? ['Bản nháp', 'wait'] : ['Đã xuất bản', 'good'];
    const open = page ? `<a href="${esc(path)}" target="_blank">Xem</a><a href="/ux-builder.html?page=${encodeURIComponent(path)}">Sửa giao diện</a>`
      : `<a href="${esc(isOutside(path) ? path : `https://tangleviet.vn${path}`)}" target="_blank" rel="noopener">${isOutside(path) ? 'Mở' : 'Xem trang hiện tại'}</a>`;
    return { link: `<td><code>${esc(path)}</code></td><td><span class="chip ${kind}">${label}</span></td>`, open };
  };
  const button = (icon, label, name, action, extra = '') => `<button type="button" class="wp-btn icon small ${extra}" title="${label}" aria-label="${label}: ${esc(name)}" ${action ? `onclick="${action}"` : 'disabled'}><i class="fa-solid ${icon}"></i></button>`;
  const grip = '<i class="fa-solid fa-grip-vertical grip" aria-hidden="true"></i>';
  $('siteMapBody').innerHTML = siteRows.map(({ entry, items, i, depth }, n) => {
    const { link, open } = cells(entry);
    return `<tr draggable="true" data-row="${n}">
      <td style="--depth:${depth};" class="tree-name">${grip}${depth ? `<span>${esc(entry[0])}</span>` : `<strong>${esc(entry[0])}</strong>`}</td>${link}
      <td><div class="wp-row-actions">${open}</div></td>
      <td><div class="actions">${button('fa-arrow-up', 'Đưa lên', entry[0], i ? `shiftEntry(${n}, -1)` : '')}${button('fa-arrow-down', 'Đưa xuống', entry[0], i < items.length - 1 ? `shiftEntry(${n}, 1)` : '')}
        ${button('fa-pen', 'Sửa tên, liên kết', entry[0], `openEntry(${n})`)}${button('fa-trash', 'Xóa khỏi sơ đồ', entry[0], `deleteEntry(${n})`, 'wp-btn-danger')}</div></td>
    </tr>`;
  }).join('') || '<tr><td colspan="5">Sơ đồ đang trống.</td></tr>';
  $('siteLoose').hidden = !siteLoose.length;
  $('siteLooseBody').innerHTML = siteLoose.map((entry, n) => {
    const { link, open } = cells(entry);
    return `<tr draggable="true" data-loose="${n}"><td class="tree-name">${grip}<span>${esc(entry[0])}</span></td>${link}<td><div class="wp-row-actions">${open}</div></td>
      <td><button type="button" class="wp-btn small" onclick="addLoose(${n})">Thêm vào sơ đồ</button></td></tr>`;
  }).join('');
}

// Runs one change on the structure and saves it. A change that cannot be saved is taken back.
async function changeSiteMap(change, message = '✓ Đã lưu sơ đồ.') {
  const before = JSON.stringify(siteMap.items);
  change();
  const r = await api('PUT', '/api/cms/site-map', { items: siteMap.items, rev: siteMap.rev });
  if (!r) { siteMap.items = JSON.parse(before); renderSiteMap(); return false; }
  siteUndo.push(before);
  siteMap = { items: r.items, rev: r.rev };
  renderSiteMap();
  toast(message);
  return true;
}
async function undoSiteMap() {
  const last = siteUndo.at(-1);
  if (!last || !await changeSiteMap(() => { siteMap.items = JSON.parse(last); }, '✓ Đã hoàn tác.')) return;
  siteUndo.splice(-2);
  renderSiteMap();
}
function openSiteCode() {
  openCodeBox({
    title: 'Mã của sơ đồ trang', hint: 'Danh sách HTML: mỗi mục là một <li> có liên kết, danh sách nằm trong là mục con. Mã mới thay toàn bộ sơ đồ; có thể bấm “Hoàn tác”.', code: listToCode(siteMap.items), file: 'so-do-trang', notes: listNotes,
    async apply(code) {
      const items = codeToList(code);
      if (!items.length) return listNotes(code)[0];
      return await changeSiteMap(() => { siteMap.items = items; }) ? '' : lastApiError;
    },
  });
}
function shiftEntry(n, step) {
  const { items, i } = siteRows[n];
  return changeSiteMap(() => { items.splice(i + step, 0, ...items.splice(i, 1)); });
}
const addLoose = (n) => changeSiteMap(() => siteMap.items.push(siteLoose[n]), '✓ Đã thêm vào cuối sơ đồ.');
function deleteEntry(n) {
  const { entry, items, i } = siteRows[n];
  const under = kids(entry).length;
  const notes = [under && `${under} mục con sẽ được đưa lên một cấp.`, sitePages().has(entry[1]) && 'Trang trên website vẫn còn. Muốn xóa trang, hãy vào mục “Trang”.'].filter(Boolean);
  if (confirm([`Xóa “${entry[0]}” khỏi sơ đồ?`, ...notes].join('\n\n'))) changeSiteMap(() => items.splice(i, 1, ...kids(entry)), '✓ Đã xóa khỏi sơ đồ. Bấm “Hoàn tác” nếu xóa nhầm.');
}

// Every entry inside this one, and itself: it cannot be moved in there.
const familyOf = (entry) => [entry, ...kids(entry).flatMap(familyOf)];
function openEntry(n) {
  const row = n === null ? null : siteRows[n];
  const [name, path] = row?.entry || ['', ''];
  const family = row ? familyOf(row.entry) : [];
  const page = row && sitePages().get(path);
  openModal(row ? 'Sửa mục' : 'Thêm mục', `
    <form style="display:grid; gap:14px;" onsubmit="event.preventDefault(); saveEntry(${n})">
      <label><strong>Tên</strong><input class="wp-input" id="mEntryName" maxlength="200" required value="${esc(name)}"></label>
      <label><strong>Liên kết</strong><input class="wp-input" id="mEntryPath" maxlength="500" required list="mEntryPages" placeholder="/lien-he/ hoặc https://..." value="${esc(path)}"></label>
      <datalist id="mEntryPages">${[...sitePages()].map(([p, x]) => `<option value="${esc(p)}">${esc(x.title)}</option>`).join('')}</datalist>
      ${page ? '<p class="card-note">Nhập liên kết của trang khác để nối mục này sang trang đó. Nhập liên kết mới để đổi địa chỉ của chính trang này.</p>' : ''}
      <label><strong>Nằm trong</strong><select class="wp-select" id="mEntryParent"><option value="">Cấp ngoài cùng</option>${siteRows.map(({ entry, depth }, i) => (family.includes(entry) ? ''
    : `<option value="${i}" ${row?.parent === entry ? 'selected' : ''}>${'— '.repeat(depth)}${esc(entry[0])}</option>`)).join('')}</select></label>
      <button class="wp-btn wp-btn-primary">Lưu</button>
    </form>`);
}
async function saveEntry(n) {
  const row = n === null ? null : siteRows[n];
  const [name, path, parentRow] = [$('mEntryName').value.trim(), cleanPath($('mEntryPath').value), $('mEntryParent').value];
  const parent = parentRow === '' ? null : siteRows[parentRow].entry;
  let { entry, items } = row || {};
  if (siteRows.some((x) => x.entry !== entry && x.entry[1] === path)) return toast(`Liên kết ${path} đã có trong sơ đồ.`, true);

  // A new address for a page that exists moves the page too; the server then updates the structure and redirects the old address.
  const page = row && sitePages().get(entry[1]);
  if (page && path !== entry[1] && !sitePages().has(path) && !isOutside(path) && !/[?#]/.test(path)) {
    if (!confirm(`Đổi địa chỉ của trang “${page.title}”?\n\nTừ: ${entry[1]}\nSang: ${path}\n\nĐịa chỉ cũ sẽ tự chuyển sang địa chỉ mới. Trang đã lên Google thì không nên đổi.`)) return;
    if (!await api('PUT', `/api/cms/pages/${page.id}`, { title: page.title, slug: path, rev: page.rev })) return;
    await loadSiteMap();
    const parentPath = parent?.[1];
    const moved = siteRows.find((x) => x.entry[1] === path);
    if (!moved) return closeModal();
    ({ entry, items } = moved);
    return finish(siteRows.find((x) => x.entry[1] === parentPath)?.entry || null, moved.parent);
  }
  return finish(parent, row?.parent || null);

  async function finish(to, from) {
    const ok = await changeSiteMap(() => {
      if (!entry) return (to ? kids(to) : siteMap.items).push([name, path]);
      entry[0] = name;
      entry[1] = path;
      if (to !== from) (to ? kids(to) : siteMap.items).push(...items.splice(items.indexOf(entry), 1));
    });
    if (ok) closeModal();
  }
}

// Dragging rows, here and in the menu editor. "zones" says where a row may be dropped on another: 'inside' (above, inside or below it), 'beside' (above or below) or false.
function enableDrag(root, { rowOf, zones, drop }) {
  let dragged = null;
  const clear = () => root.querySelectorAll('[data-drop]').forEach((el) => el.removeAttribute('data-drop'));
  const target = (e) => {
    const el = e.target.closest?.('[data-row]');
    const allowed = dragged && el && zones(dragged, rowOf(el));
    if (!allowed) return null;
    const box = el.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    const edge = allowed === 'inside' ? 0.3 : 0.5;
    return { el, zone: y < edge ? 'above' : y >= 1 - edge ? 'below' : 'inside' };
  };
  root.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[draggable=true]')?.closest('[data-row], [data-loose]');
    if (!el) return;
    dragged = rowOf(el);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragged.entry[0]);
    e.dataTransfer.setDragImage(el, 16, 16);
    el.classList.add('dragging');
  });
  root.addEventListener('dragover', (e) => {
    const to = target(e);
    clear();
    if (!to) return;
    e.preventDefault();
    to.el.dataset.drop = to.zone;
  });
  root.addEventListener('drop', (e) => {
    const to = target(e);
    if (!to) return;
    e.preventDefault();
    drop(dragged, rowOf(to.el), to.zone);
  });
  root.addEventListener('dragend', () => { dragged = null; clear(); root.querySelector('.dragging')?.classList.remove('dragging'); });
}
// Below a row that has entries under it is, on screen, the place of its first one ("nest").
function placeEntry(from, to, zone, nest = true) {
  from.items?.splice(from.items.indexOf(from.entry), 1);
  if (zone === 'inside') kids(to.entry).push(from.entry);
  else if (zone === 'below' && nest && kids(to.entry).length) kids(to.entry).unshift(from.entry);
  else to.items.splice(to.items.indexOf(to.entry) + (zone === 'below'), 0, from.entry);
}
enableDrag($('sec-sitemap'), {
  rowOf: (tr) => (tr.dataset.row ? siteRows[tr.dataset.row] : { entry: siteLoose[tr.dataset.loose] }),
  zones: (from, to) => !familyOf(from.entry).includes(to.entry) && 'inside',
  drop: (from, to, zone) => changeSiteMap(() => placeEntry(from, to, zone)),
});
