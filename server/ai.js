// Module "Khóa AI": lets the owner's AI run the website with a key instead of an account: pages, posts, pictures, menu, site map, redirects, icon.
// Work stays a draft or a suggestion under "Lịch sử" unless the AI sends status "published". Everything not listed here is closed to it:
// accounts, enquiries, reports, its own key and files on this computer.
const crypto = require('node:crypto');
const { handleCms, cleanHtml } = require('./cms-api');
const { icon } = require('./icon');
const { rateLimit } = require('./rate-limit');

const AI = { username: 'AI', full_name: 'AI', role: 'editor' };
const SUGGESTION = 'AI đề xuất'; // Also known to openVersions in admin/js/web-admin.js.
// Passed on to the admin's own code as they are. Pages have rules of their own below.
const OPEN = new Set(['GET versions/:id', 'POST versions/:id', 'GET media', 'POST media', 'PUT media', 'DELETE media', 'PUT image-alts', 'POST import',
  'GET frame', 'POST frame', 'PUT frame', 'GET site-map', 'PUT site-map', 'GET redirections', 'POST redirections', 'DELETE redirections/:id']);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function ai(db) {
  // One key at a time: a new one replaces the old, and no row means "off". Only its hash is kept.
  db.run('CREATE TABLE IF NOT EXISTS ai_key (id INTEGER PRIMARY KEY CHECK (id = 1), key_hash TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used TEXT)');
  const tooMany = rateLimit(300, 10 * 60e3);
  const iconModule = icon(db);

  function handleKey({ method, user, sendJson }) {
    if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    if (user.role !== 'super_admin') return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });
    if (method === 'GET') return sendJson(200, { success: true, key: db.get('SELECT created_by, created_at, last_used FROM ai_key') || null });
    if (method === 'POST') {
      const key = `tlv-ai-${crypto.randomBytes(32).toString('hex')}`;
      db.run('INSERT OR REPLACE INTO ai_key (id, key_hash, created_by) VALUES (1, ?, ?)', sha256(key), user.full_name);
      return sendJson(201, { success: true, key });
    }
    if (method === 'DELETE') {
      db.run('DELETE FROM ai_key');
      return sendJson(200, { success: true });
    }
    return sendJson(404, { error: 'Không tìm thấy.' });
  }

  async function handle(ctx) {
    const { req, pathname, method, sendJson } = ctx;
    if (pathname === '/api/ai/key') return handleKey(ctx);
    if (!db.run('UPDATE ai_key SET last_used = CURRENT_TIMESTAMP WHERE key_hash = ?', sha256(String(req.headers['x-ai-key'] || ''))).changes) return sendJson(401, { error: 'Khóa AI không đúng hoặc đã tắt.' });
    if (tooMany('ai')) return sendJson(429, { error: 'AI gửi quá nhiều yêu cầu. Hãy thử lại sau 10 phút.' });
    const [, , , resource, id] = pathname.split('/');
    const action = `${method} ${resource}${id === undefined ? '' : '/:id'}`;
    // Only redirects and the icon need Admin rights; elsewhere those would also open files on this computer.
    const user = ['redirections', 'icon'].includes(resource) ? { ...AI, role: 'super_admin' } : AI;
    const pass = (body) => handleCms({ ...ctx, user, pathname: pathname.replace('/api/ai/', '/api/cms/'), ...(body && { readJson: async () => body }) });

    if (pathname === '/api/ai/icon') return iconModule.handle({ ...ctx, user });
    if (action === 'PUT frame' || action === 'PUT site-map') {
      const b = await ctx.readJson();
      // These replace the whole menu or map, so the AI must have read the current one.
      if (b.rev === undefined) return sendJson(400, { error: 'Thiếu "rev". Hãy đọc bản hiện tại trước rồi gửi lại kèm "rev" của bản đó.' });
      return pass(b);
    }
    if (OPEN.has(action)) return pass();
    if (action === 'GET pages') return sendJson(200, { success: true, pages: db.all('SELECT id, type, title, slug, status FROM cms_pages ORDER BY id') });
    // The admin's own code publishes when it does not know a status.
    const goodStatus = (status, type) => [undefined, 'draft', 'published', ...(type === 'post' ? ['scheduled'] : [])].includes(status);
    const badStatus = { error: 'Trạng thái chỉ nhận: draft, published, hoặc scheduled (chỉ cho bài viết).' };
    if (action === 'POST pages') {
      const b = await ctx.readJson();
      if (!goodStatus(b.status, b.type)) return sendJson(400, badStatus);
      return pass({ ...b, status: b.status ?? 'draft' });
    }
    if (!['GET pages/:id', 'PUT pages/:id', 'DELETE pages/:id'].includes(action)) return sendJson(403, { error: 'Khóa AI không được dùng mục này.' });

    const b = method === 'PUT' ? await ctx.readJson() : null;
    // Read after the body has arrived, so a page published meanwhile is not changed directly.
    const page = db.get('SELECT id, type, title, slug, status, rev, scheduled_at, content_html, seo_keyword, meta_title, meta_desc, featured_image, topic FROM cms_pages WHERE id = ?', id);
    if (!page) return sendJson(404, { error: 'Không tìm thấy trang.' });
    if (method === 'GET') return sendJson(200, { success: true, page });
    if (method === 'DELETE') {
      // A request sent twice by mistake must not empty the trash.
      if (page.status === 'trash' && !ctx.url.searchParams.has('forever')) return sendJson(409, { error: 'Trang đã ở Thùng rác. Muốn xóa hẳn, thêm ?forever=1.' });
      return pass();
    }
    if (!goodStatus(b.status, page.type)) return sendJson(400, badStatus);
    if (page.status === 'trash' && !b.status) return sendJson(409, { error: 'Trang đang ở Thùng rác. Muốn khôi phục, gửi kèm status.' });
    const html = b.content_html === undefined ? null : cleanHtml(b.content_html);
    if (html !== null && !html.trim()) return sendJson(400, { error: 'Trang không được để trống.' });
    if (html === null || b.status || page.status === 'draft') return pass({ ...b, title: b.title ?? page.title });
    if (Object.keys(b).some((k) => k !== 'content_html' && k !== 'rev')) return sendJson(400, { error: 'Trang đang hiển thị với khách. Gửi riêng content_html để đề xuất, hoặc kèm status "published" để đăng ngay.' });
    const { lastInsertRowid } = db.run('INSERT INTO cms_page_versions (slug, content_html, replaced_by) VALUES (?, ?, ?)', page.slug, html, SUGGESTION);
    return sendJson(202, { success: true, suggestion: Number(lastInsertRowid) });
  }

  return { handle };
}

module.exports = { ai };
