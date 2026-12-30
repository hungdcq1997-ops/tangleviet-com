// Content API behind the admin screens. Route names and replies follow the Hoa Viếng admin handoff.
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword, accountError, sessionHash, atThisComputer } = require('./auth');
const local = require('./local-files');
const { readXlsx } = require('./xlsx');
const { defaultPage, listBackups } = require('./db');
const { readFrame, writeFrame, cleanFrame } = require('./frame');
const { renderPage } = require('./layout');
const { TOPICS } = require('../admin/js/topics');
const DEFAULT_SITE_MAP = require('../admin/js/site-map');

const EDITOR_ROUTES = /^\/api\/cms\/(overview|pages|versions|page-build|media|image-alts|import|site-map|frame)(\/|$)/;
const ADMIN_ROUTES = /^\/api\/cms\/(redirections|users)(\/|$)/;
const HOME = 'trang-chu';
const NEWS = 'tin-tuc';
const RESERVED = /^(api|css|js|img|fonts|uploads)(\/|$)/;
const IMAGE_FILE = /\.(jpg|png|webp|gif)$/;

const slugify = (s) => String(s || '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9/]+/g, '-').replace(/-*\/+-*/g, '/').replace(/^[-/]+|[-/]+$/g, '');
// Lists in the admin print these fields as HTML, so markup must not get in.
const plain = (v, max = 300) => String(v ?? '').replace(/[<>]/g, '').replace(/"/g, '”').trim().slice(0, max);
// shortcut: pattern-based clean-up, enough for trusted staff with the public pages' script policy; use a real sanitizer if outsiders ever write HTML.
function cleanHtml(input) {
  let html = String(input ?? '');
  for (let before; before !== html;) {
    before = html;
    html = html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<\/?(script|object|embed|base|meta)\b[^>]*>/gi, '')
      // Not limited to what looks like a tag: a ">" inside an attribute would hide the rest of the tag from the pattern.
      .replace(/([\s/"'])on[a-z]+\s*=/gi, '$1data-removed=').replace(/javascript:/gi, '');
  }
  return html;
}

function imageType(buf) {
  if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (buf.subarray(0, 4).toString() === 'GIF8') return 'gif';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

const fromDataUrl = (s) => Buffer.from(String(s || '').split(';base64,')[1] || '', 'base64');
const LOCAL_ONLY = 'Chỉ Quản trị viên, trên chính máy đang chạy phần mềm, mới dùng được đường dẫn trên máy. Hãy tải tệp lên.';
const SITE_IMAGES = path.join(__dirname, '../public/img');
// Uploads first (newest on top), then the pictures that come with the website. Deleting one of those only hides it: the file belongs to the software.
function listMedia(uploadsDir) {
  const list = (dir, base, site) => fs.readdirSync(dir, { recursive: true }).filter((f) => IMAGE_FILE.test(f)).map((f) => {
    const st = fs.statSync(path.join(dir, f));
    const name = f.split(path.sep).join('/');
    return { name, url: base + name, size: st.size, mtime: st.mtime.toISOString(), site };
  });
  return [
    ...list(uploadsDir, '/uploads/', false).sort((a, b) => b.mtime.localeCompare(a.mtime)),
    ...list(SITE_IMAGES, '/img/', true).sort((a, b) => a.name.localeCompare(b.name)),
  ];
}

// Where a picture is used: page titles, then the frame around every page.
const USES = `SELECT * FROM (SELECT title, content_html, featured_image FROM cms_pages ORDER BY id)
  UNION ALL SELECT * FROM (SELECT 'Menu và footer', data, '' FROM cms_frame ORDER BY id DESC LIMIT 1)`;
const FRAME = ['layout.js', '../public/css/site.css', '../public/js/site.js', '../admin/login.html', '../admin/web-admin.html'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
const usedIn = (pages, src) => [
  ...pages.filter((p) => p.featured_image === src || p.content_html.includes(src)).map((p) => p.title),
  ...(FRAME.includes(src) ? ['Khung chung của website'] : []),
];

const unescapeAttr = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, name) => unescapeAttr(tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1] || '');
const IMG_TAG = /<img\b[^>]*>/gi;
// Picture address -> its wordings on the pages, each with the pages that use it.
function pageAlts(db) {
  const pictures = new Map();
  for (const page of db.all('SELECT title, content_html FROM cms_pages ORDER BY id')) {
    for (const [tag] of page.content_html.matchAll(IMG_TAG)) {
      const src = attr(tag, 'src'); const alt = attr(tag, 'alt');
      if (!pictures.has(src)) pictures.set(src, []);
      const wordings = pictures.get(src);
      if (!wordings.some((w) => w.alt === alt)) wordings.push({ alt, pages: [] });
      const { pages } = wordings.find((w) => w.alt === alt);
      if (!pages.includes(page.title)) pages.push(page.title);
    }
  }
  return pictures;
}
// "alt" is what the page builder fills in when the picture is chosen.
function withAlts(db) {
  const onPages = pageAlts(db);
  const pages = db.all(USES);
  const saved = new Map(db.all('SELECT src, alt FROM cms_media_alts').map((r) => [r.src, r.alt]));
  const info = new Map(db.all('SELECT * FROM cms_media_info').map((r) => [r.src, r]));
  return (f) => {
    const alts = onPages.get(f.url) || [{ alt: saved.get(f.url) || '', pages: usedIn(pages, f.url) }];
    const { title = '', caption = '', description = '', uploaded_by = '' } = info.get(f.url) || {};
    return { ...f, in_text: onPages.has(f.url), title, caption, description, uploaded_by, alts, alt: saved.get(f.url) || alts.find((w) => w.alt)?.alt || '' };
  };
}

function saveContent(db, page, html, user) {
  if (html === page.content_html) return;
  db.run('INSERT INTO cms_page_versions (slug, content_html, replaced_by) VALUES (?, ?, ?)', page.slug, page.content_html, user.username);
  db.run('UPDATE cms_pages SET content_html = ?, author = ?, rev = rev + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', html, user.full_name, page.id);
}

// "rev" goes up with every save. A screen sends the one it opened, so a newer save by someone else is not overwritten unseen.
function conflict(page, rev) {
  if (rev === undefined || rev === page.rev) return null;
  return { conflict: true, error: `Nội dung này vừa được lưu ở nơi khác (người sửa gần nhất: ${page.author}).` };
}

// Until staff change something, the structure is the list in admin/js/site-map.js.
function readSiteMap(db) {
  const row = db.get('SELECT items, rev, author FROM cms_site_map');
  return row ? { ...row, items: JSON.parse(row.items) } : { items: DEFAULT_SITE_MAP, rev: 0 };
}
const writeSiteMap = (db, items, rev, user) => db.run('INSERT OR REPLACE INTO cms_site_map (id, items, rev, author) VALUES (1, ?, ?, ?)', JSON.stringify(items), rev, user.full_name);
// Entries are [name, path, children]. Throws a message for staff when something is wrong.
function cleanSiteMap(items, seen = new Set(), depth = 0) {
  const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!Array.isArray(items) || depth > 5) fail('Sơ đồ chỉ được tối đa 6 cấp.');
  return items.map((entry) => {
    const [name, link] = [plain(entry?.[0], 200), String(entry?.[1] ?? '').trim()];
    if (!name) fail('Vui lòng nhập tên.');
    if (link.length > 500 || !/^(\/(?!\/)|https?:\/\/)[^\s"'<>\\]*$/.test(link)) fail(`Liên kết của “${name}” chưa đúng. Ví dụ: /lien-he/ hoặc https://...`);
    if (seen.has(link)) fail(`Liên kết ${link} đã có trong sơ đồ.`);
    if (seen.add(link).size > 1000) fail('Sơ đồ có quá nhiều mục.');
    const children = cleanSiteMap(entry[2] || [], seen, depth + 1);
    return children.length ? [name, link, children] : [name, link];
  });
}

async function handleCms({ req, pathname, method, url, db, user, sendJson, readJson, uploadsDir, backupsDir }) {
  const isAdmin = user.role === 'super_admin';
  if (!EDITOR_ROUTES.test(pathname) && !ADMIN_ROUTES.test(pathname)) return sendJson(404, { error: 'Không tìm thấy.' });
  if (ADMIN_ROUTES.test(pathname) && !isAdmin) return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });
  const [, , , resource, rawId] = pathname.split('/');
  const id = rawId === undefined ? null : Number(rawId);
  if (id !== null && !Number.isInteger(id)) return sendJson(404, { error: 'Không tìm thấy.' });
  const action = `${method} ${resource}${id === null ? '' : '/:id'}`;

  if (action === 'GET overview') {
    return sendJson(200, { success: true, stats: {
      pagesCount: db.get("SELECT COUNT(*) c FROM cms_pages WHERE type = 'page' AND status <> 'trash'").c,
      postsCount: db.get("SELECT COUNT(*) c FROM cms_pages WHERE type = 'post' AND status <> 'trash'").c,
      lastBackup: listBackups(backupsDir).at(-1)?.slice(11, 21) || null,
      usersCount: db.get('SELECT COUNT(*) c FROM admin_users').c,
      mediaCount: listMedia(uploadsDir).length - db.get('SELECT COUNT(*) c FROM cms_media_hidden').c,
      // Saves per day in Vietnam time, for the last 14 days.
      edits: db.all(`SELECT date(created_at, '+7 hours') day, COUNT(*) n FROM cms_page_versions
        WHERE date(created_at, '+7 hours') > date('now', '+7 hours', '-14 days') GROUP BY day`),
    } });
  }

  // ---- Page builder: publishing stores the finished HTML, so visitors get it straight from the server.
  if (resource === 'page-build' && id === null) {
    const b = method === 'PUT' ? await readJson() : {};
    const slug = String(b.page_path || url.searchParams.get('path') || '/').replace(/^\/|\/$/g, '') || HOME;
    const page = db.get("SELECT * FROM cms_pages WHERE slug = ? AND type = 'page'", slug);
    if (!page) return sendJson(404, { error: 'Không tìm thấy trang.' });
    if (method === 'PUT') {
      const html = cleanHtml(b.html);
      if (!html.trim()) return sendJson(400, { error: 'Trang không được để trống.' });
      const clash = conflict(page, b.rev);
      if (clash) return sendJson(409, clash);
      saveContent(db, page, html, user);
      return sendJson(200, { success: true });
    }
    if (method === 'DELETE') {
      const original = defaultPage(slug);
      if (original === null) return sendJson(400, { error: 'Trang này không có bản gốc để khôi phục.' });
      saveContent(db, page, original, user);
      return sendJson(200, { success: true });
    }
  }

  // ---- Pages
  if (action === 'GET pages') return sendJson(200, { success: true, pages: db.all('SELECT * FROM cms_pages ORDER BY id') });
  if (resource === 'pages') {
    const page = id === null ? null : db.get('SELECT * FROM cms_pages WHERE id = ?', id);
    if (id !== null && !page) return sendJson(404, { error: 'Không tìm thấy trang.' });
    if (action === 'DELETE pages/:id') {
      if (page.slug === HOME) return sendJson(400, { error: 'Không thể xóa Trang chủ.' });
      if (page.status !== 'trash') db.run("UPDATE cms_pages SET status = 'trash', rev = rev + 1 WHERE id = ?", id);
      else {
        db.run('INSERT INTO cms_page_versions (slug, content_html, replaced_by) VALUES (?, ?, ?)', page.slug, page.content_html, user.username);
        db.run('DELETE FROM cms_pages WHERE id = ?', id);
      }
      return sendJson(200, { success: true });
    }
    if (action === 'POST pages' || action === 'PUT pages/:id') {
      const b = await readJson();
      const old = page || { type: b.type === 'post' ? 'post' : 'page', content_html: '', featured_image: '', topic: '', status: 'published', seo_keyword: '', meta_title: '', meta_desc: '' };
      const pick = (key, max) => (b[key] === undefined ? old[key] : plain(b[key], max));
      const title = plain(b.title);
      let slug = slugify(b.slug || (page ? page.slug : title.replace(/\//g, '-')));
      if (old.type === 'post' && slug && !slug.includes('/')) slug = `${NEWS}/${slug}`;
      if (!title || !slug) return sendJson(400, { error: 'Vui lòng nhập tiêu đề và đường dẫn.' });
      if (RESERVED.test(slug)) return sendJson(400, { error: 'Đường dẫn này dành riêng cho hệ thống.' });
      if (page?.slug === HOME && slug !== HOME) return sendJson(400, { error: 'Không thể đổi đường dẫn Trang chủ.' });
      const other = db.get('SELECT id, status FROM cms_pages WHERE slug = ?', slug);
      if (other && other.id !== id) return sendJson(409, { error: other.status === 'trash' ? 'Đường dẫn này đang thuộc một mục trong Thùng rác. Hãy khôi phục hoặc xóa hẳn mục đó.' : 'Đường dẫn này đã được dùng.' });
      const status = b.status === undefined ? old.status : b.status === 'draft' || (b.status === 'scheduled' && old.type === 'post') ? b.status : 'published';
      let scheduledAt = status === 'scheduled' ? old.scheduled_at : null;
      if (b.status === 'scheduled' && status === 'scheduled') {
        const time = Date.parse(b.scheduled_at);
        if (!(time > Date.now())) return sendJson(400, { error: 'Giờ hẹn đăng phải sau thời điểm hiện tại.' });
        scheduledAt = new Date(time).toISOString().slice(0, 19).replace('T', ' ');
      }
      if (page?.slug === HOME && status !== 'published') return sendJson(400, { error: 'Trang chủ phải luôn được xuất bản.' });
      const clash = page && conflict(page, b.rev);
      if (clash) return sendJson(409, clash);
      const image = b.featured_image === undefined ? old.featured_image : String(b.featured_image);
      if (image && !/^\/(img|uploads)\/[^"'<>\s]+$/.test(image)) return sendJson(400, { error: 'Ảnh đại diện phải lấy từ thư viện.' });
      const topic = b.topic === undefined ? old.topic : String(b.topic);
      if (topic && !TOPICS.some(([address]) => address === topic)) return sendJson(400, { error: `Chủ đề chỉ nhận: ${TOPICS.map(([address]) => address).join(', ')}.` });
      const html = b.content_html === undefined ? old.content_html : cleanHtml(b.content_html);
      const keyword = pick('seo_keyword'); const metaTitle = pick('meta_title'); const metaDesc = pick('meta_desc', 500);
      let pageId = id;
      if (page) {
        saveContent(db, page, html, user);
        db.run('UPDATE cms_pages SET title = ?, slug = ?, status = ?, seo_keyword = ?, meta_title = ?, meta_desc = ?, featured_image = ?, topic = ?, scheduled_at = ?, author = ?, rev = rev + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          title, slug, status, keyword, metaTitle, metaDesc, image, topic, scheduledAt, user.full_name, id);
        if (slug !== page.slug) {
          db.run('UPDATE cms_page_versions SET slug = ? WHERE slug = ?', slug, page.slug);
          db.run('DELETE FROM cms_redirections WHERE source_path = ?', `/${slug}/`);
          db.run('INSERT OR REPLACE INTO cms_redirections (source_path, target_url) VALUES (?, ?)', `/${page.slug}/`, `/${slug}/`);
          const map = readSiteMap(db);
          const text = JSON.stringify(map.items);
          const [from, to] = [page.slug, slug].map((s) => JSON.stringify(`/${s}/`));
          // Not when the new address already has its own entry: each address is listed once.
          if (text.includes(from) && !text.includes(to)) writeSiteMap(db, JSON.parse(text.replace(from, () => to)), map.rev + 1, user);
          // The menu and footer go straight to the new address, not through the redirect.
          const frame = JSON.stringify(readFrame(db).frame);
          // In the footer's own code the quotes are written \" there.
          const moved = [[from, to], [from, to].map((s) => s.replaceAll('"', '\\"'))].reduce((s, [a, b]) => s.replaceAll(a, () => b), frame);
          if (moved !== frame) writeFrame(db, JSON.parse(moved), user);
        }
      } else {
        pageId = Number(db.run('INSERT INTO cms_pages (type, title, slug, content_html, status, seo_keyword, meta_title, meta_desc, featured_image, topic, scheduled_at, author) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          old.type, title, slug, html, status, keyword, metaTitle, metaDesc, image, topic, scheduledAt, user.full_name).lastInsertRowid);
      }
      if (status === 'published') db.run('UPDATE cms_pages SET published_at = COALESCE(published_at, CURRENT_TIMESTAMP) WHERE id = ?', pageId);
      return sendJson(page ? 200 : 201, { success: true, id: pageId, slug, rev: db.get('SELECT rev FROM cms_pages WHERE id = ?', pageId).rev });
    }
  }

  // ---- Site structure
  if (action === 'GET site-map') return sendJson(200, { success: true, ...readSiteMap(db) });
  if (action === 'PUT site-map') {
    const b = await readJson();
    const items = cleanSiteMap(b.items);
    const saved = readSiteMap(db);
    const clash = conflict(saved, b.rev);
    if (clash) return sendJson(409, clash);
    writeSiteMap(db, items, saved.rev + 1, user);
    return sendJson(200, { success: true, items, rev: saved.rev + 1 });
  }

  // ---- Menu and footer. POST only draws a preview.
  if (action === 'GET frame') return sendJson(200, { success: true, ...readFrame(db) });
  if (action === 'POST frame') {
    const body = db.get('SELECT content_html FROM cms_pages WHERE slug = ?', HOME).content_html;
    return sendJson(200, { success: true, html: renderPage(cleanFrame(await readJson(), cleanHtml, true), { title: 'Xem trước', body, editing: true }) });
  }
  if (action === 'PUT frame') {
    const b = await readJson();
    const frame = cleanFrame(b.frame || {}, cleanHtml);
    const clash = conflict(readFrame(db), b.rev);
    if (clash) return sendJson(409, clash);
    writeFrame(db, frame, user);
    return sendJson(200, { success: true, ...readFrame(db) });
  }

  // ---- Earlier versions: GET takes a page id, POST puts the version with that id back.
  if (action === 'GET versions/:id') {
    const versions = db.all(`SELECT v.id, v.content_html, v.replaced_by, v.created_at FROM cms_page_versions v
      JOIN cms_pages p ON p.slug = v.slug WHERE p.id = ? ORDER BY v.id DESC LIMIT 50`, id);
    return sendJson(200, { success: true, versions: versions.map(({ content_html: html, ...v }) => {
      const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return { ...v, words: text ? text.split(' ').length : 0, start: text.slice(0, 140) };
    }) });
  }
  if (action === 'POST versions/:id') {
    const version = db.get('SELECT * FROM cms_page_versions WHERE id = ?', id);
    const page = version && db.get('SELECT * FROM cms_pages WHERE slug = ?', version.slug);
    if (!page) return sendJson(404, { error: 'Không tìm thấy bản cũ.' });
    saveContent(db, page, version.content_html, user);
    return sendJson(200, { success: true });
  }

  // ---- Import: an Excel file, or the pictures in a folder. The posts themselves are saved one by one through "POST pages".
  const mayReadLocal = isAdmin && atThisComputer(req);
  if (action === 'POST import') {
    const b = await readJson();
    if (b.path && !mayReadLocal) return sendJson(403, { error: LOCAL_ONLY });
    const found = b.path && local.find(b.path);
    if (found && found.stat.isDirectory()) return sendJson(200, { success: true, files: local.images(found.file) });
    if (found && local.IMAGE.test(found.file)) return sendJson(200, { success: true, files: [found.file] });
    const buf = found ? local.read(found) : fromDataUrl(b.dataUrl);
    try {
      return sendJson(200, { success: true, sheets: readXlsx(buf), folder: found ? path.dirname(found.file) : null });
    } catch {
      return sendJson(400, { error: 'Không đọc được tệp Excel. Hãy lưu lại dạng .xlsx, không đặt mật khẩu.' });
    }
  }

  // ---- Images
  if (action === 'GET media') {
    const hidden = new Set(db.all('SELECT src FROM cms_media_hidden').map((r) => r.src));
    const removed = url.searchParams.has('removed');
    // A deleted picture that a page uses again (an earlier version was put back) returns to the library by itself.
    return sendJson(200, { success: true, files: listMedia(uploadsDir).map(withAlts(db))
      .filter((f) => (hidden.has(f.url) && !f.alts.some((w) => w.pages.length)) === removed) });
  }
  if (action === 'POST media') {
    const b = await readJson();
    if (b.path && !mayReadLocal) return sendJson(403, { error: LOCAL_ONLY });
    const found = b.path && local.find(b.path);
    const buf = found ? local.read(found) : fromDataUrl(b.dataUrl);
    const ext = imageType(buf);
    if (!ext) return sendJson(400, { error: 'Chỉ nhận ảnh JPG, PNG, WebP hoặc GIF.' });
    const base = slugify(path.parse(found ? found.file : String(b.filename || '')).name).replace(/\//g, '-').slice(0, 80) || 'anh';
    const name = `${base}-${Date.now().toString(36)}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, name), buf, { flag: 'wx' });
    db.run('INSERT OR REPLACE INTO cms_media_info (src, uploaded_by) VALUES (?, ?)', `/uploads/${name}`, user.full_name);
    return sendJson(201, { success: true, name, url: `/uploads/${name}` });
  }
  if (action === 'PUT media') {
    const b = await readJson();
    if (!listMedia(uploadsDir).some((f) => f.url === b.src)) return sendJson(404, { error: 'Ảnh không có trong thư viện.' });
    if (b.restore) {
      db.run('DELETE FROM cms_media_hidden WHERE src = ?', b.src);
      return sendJson(200, { success: true });
    }
    const [title, caption, description] = [plain(b.title), plain(b.caption, 500), plain(b.description, 2000)];
    db.run(`INSERT INTO cms_media_info (src, title, caption, description) VALUES (?, ?, ?, ?)
      ON CONFLICT (src) DO UPDATE SET title = excluded.title, caption = excluded.caption, description = excluded.description`, b.src, title, caption, description);
    return sendJson(200, { success: true, title, caption, description });
  }
  if (action === 'DELETE media') {
    const file = listMedia(uploadsDir).find((f) => f.url === url.searchParams.get('src'));
    if (!file) return sendJson(404, { error: 'Ảnh không có trong thư viện.' });
    const used = usedIn(db.all(USES), file.url);
    if (used.length) return sendJson(409, { error: `Ảnh đang được dùng ở: ${used.join(', ')}. Hãy đổi ảnh ở đó trước, rồi xóa.` });
    if (file.site) {
      db.run('INSERT OR IGNORE INTO cms_media_hidden (src) VALUES (?)', file.url);
      return sendJson(200, { success: true });
    }
    fs.rmSync(path.join(uploadsDir, file.name), { force: true });
    for (const table of ['cms_media_alts', 'cms_media_info']) db.run(`DELETE FROM ${table} WHERE src = ?`, file.url);
    return sendJson(200, { success: true });
  }

  // ---- Alternative text: saved in the library and into every page that uses the picture with the old wording.
  if (action === 'PUT image-alts') {
    const b = await readJson();
    const alt = plain(b.alt).replace(/\s+/g, ' ');
    if (!/^\/(img|uploads)\//.test(b.src)) return sendJson(400, { error: 'Ảnh không có trong thư viện.' });
    let changed = 0;
    for (const page of db.all('SELECT * FROM cms_pages')) {
      const html = page.content_html.replace(IMG_TAG, (tag) => {
        if (attr(tag, 'src') !== b.src || attr(tag, 'alt') !== b.old_alt) return tag;
        changed += 1;
        return tag.replace(/\salt="[^"]*"/i, '').replace(/^<img/i, () => `<img alt="${alt.replace(/&/g, '&amp;')}"`);
      });
      saveContent(db, page, html, user);
    }
    if (!changed && pageAlts(db).has(b.src)) return sendJson(409, { error: 'Ảnh này vừa được sửa ở nơi khác. Hãy tải lại trang.' });
    db.run('INSERT OR REPLACE INTO cms_media_alts (src, alt) VALUES (?, ?)', b.src, alt);
    return sendJson(200, { success: true, alt });
  }

  // ---- Redirects
  if (action === 'GET redirections') return sendJson(200, { success: true, redirections: db.all('SELECT * FROM cms_redirections ORDER BY id DESC') });
  if (action === 'POST redirections') {
    const b = await readJson();
    const source = `/${plain(b.source_path).replace(/^\/+|\/+$/g, '')}/`;
    const target = plain(b.target_url, 500);
    if (source === '//' || !/^(\/(?!\/)|https?:\/\/)/.test(target)) return sendJson(400, { error: 'Đường dẫn chưa đúng. Ví dụ: /trang-cu/ đến /trang-moi/.' });
    if (source === `${target.replace(/\/+$/, '')}/`) return sendJson(400, { error: 'Hai đường dẫn đang giống nhau.' });
    db.run('INSERT OR REPLACE INTO cms_redirections (source_path, target_url, http_code) VALUES (?, ?, ?)', source, target, Number(b.http_code) === 302 ? 302 : 301);
    return sendJson(201, { success: true });
  }
  if (action === 'DELETE redirections/:id') {
    db.run('DELETE FROM cms_redirections WHERE id = ?', id);
    return sendJson(200, { success: true });
  }

  // ---- Staff accounts
  if (action === 'GET users') return sendJson(200, { success: true, users: db.all('SELECT id, username, full_name, role, phone, email FROM admin_users ORDER BY id') });
  if (resource === 'users' && (action === 'POST users' || id !== null)) {
    const target = id === null ? null : db.get('SELECT * FROM admin_users WHERE id = ?', id);
    if (id !== null && !target) return sendJson(404, { error: 'Không tìm thấy tài khoản.' });
    const lastAdmin = target?.role === 'super_admin' && db.get("SELECT COUNT(*) c FROM admin_users WHERE role = 'super_admin'").c === 1;
    if (method === 'DELETE') {
      if (lastAdmin || id === user.id) return sendJson(400, { error: 'Không thể xóa Quản trị viên cuối cùng hoặc chính mình.' });
      db.run('DELETE FROM admin_users WHERE id = ?', id);
      return sendJson(200, { success: true });
    }
    if (method === 'POST' || method === 'PUT') {
      const b = await readJson();
      const role = b.role === 'super_admin' ? 'super_admin' : 'editor';
      const username = target ? target.username : String(b.username || '').trim().toLowerCase();
      const password = String(b.password || '');
      if (!target || password) {
        const error = accountError(username, password);
        if (error) return sendJson(400, { error });
      }
      if (lastAdmin && role !== 'super_admin') return sendJson(400, { error: 'Cần có ít nhất một Quản trị viên.' });
      const fullName = plain(b.full_name, 100) || username;
      if (target) {
        db.run('UPDATE admin_users SET full_name = ?, role = ?, phone = ?, email = ?, password = ? WHERE id = ?',
          fullName, role, plain(b.phone ?? target.phone, 30), plain(b.email, 200), password ? hashPassword(password) : target.password, id);
        if (password || role !== target.role) db.run('DELETE FROM admin_sessions WHERE user_id = ? AND token_hash <> ?', id, sessionHash(req));
        return sendJson(200, { success: true });
      }
      if (db.get('SELECT id FROM admin_users WHERE username = ?', username)) return sendJson(409, { error: 'Tên đăng nhập đã tồn tại.' });
      db.run('INSERT INTO admin_users (username, password, full_name, role, phone, email) VALUES (?, ?, ?, ?, ?, ?)',
        username, hashPassword(password), fullName, role, plain(b.phone, 30), plain(b.email, 200));
      return sendJson(201, { success: true });
    }
  }
  return sendJson(405, { error: 'Thao tác không được hỗ trợ.' });
}

module.exports = { handleCms, cleanHtml, saveContent, HOME, NEWS };
