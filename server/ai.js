// Module "Khóa AI": lets the owner's AI add and edit content with a key instead of an account. Visitors never see its work until staff accept it:
// new pages are drafts, and a change to a page that is online only waits under "Lịch sử". Everything not listed here is closed to the AI.
const crypto = require('node:crypto');
const { handleCms, cleanHtml } = require('./cms-api');
const { rateLimit } = require('./rate-limit');

const AI = { username: 'AI', full_name: 'AI', role: 'editor' };
const SUGGESTION = 'AI đề xuất'; // Also known to openVersions in admin/js/web-admin.js.
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function ai(db) {
  // One key at a time: a new one replaces the old, and no row means "off". Only its hash is kept.
  db.run('CREATE TABLE IF NOT EXISTS ai_key (id INTEGER PRIMARY KEY CHECK (id = 1), key_hash TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used TEXT)');
  const tooMany = rateLimit(300, 10 * 60e3);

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
    const pass = (body) => handleCms({ ...ctx, user: AI, pathname: pathname.replace('/api/ai/', '/api/cms/'), ...(body && { readJson: async () => body }) });

    if (action === 'GET media' || action === 'POST media') return pass();
    if (action === 'GET pages') return sendJson(200, { success: true, pages: db.all('SELECT id, type, title, slug, status FROM cms_pages ORDER BY id') });
    if (action === 'POST pages') return pass({ ...await ctx.readJson(), status: 'draft' });
    if (action !== 'GET pages/:id' && action !== 'PUT pages/:id') return sendJson(403, { error: 'Khóa AI không được dùng mục này.' });

    const b = method === 'PUT' ? await ctx.readJson() : null;
    // Read after the body has arrived, so a page published meanwhile is not changed directly.
    const page = db.get('SELECT id, type, title, slug, status, content_html, seo_keyword, meta_title, meta_desc, featured_image FROM cms_pages WHERE id = ?', id);
    if (!page) return sendJson(404, { error: 'Không tìm thấy trang.' });
    if (!b) return sendJson(200, { success: true, page });
    if (page.status === 'trash') return sendJson(409, { error: 'Trang đang ở Thùng rác.' });
    // The address stays: changing it also changes the menu and adds a redirect.
    if (page.status === 'draft') return pass({ ...b, title: b.title ?? page.title, slug: page.slug, status: 'draft' });
    const other = Object.keys(b).filter((k) => k !== 'content_html');
    if (other.length) return sendJson(400, { error: `Trang đang hiển thị với khách: AI chỉ được đề xuất nội dung, không đổi ${other.join(', ')}.` });
    const html = cleanHtml(b.content_html);
    if (!html.trim()) return sendJson(400, { error: 'Trang không được để trống.' });
    const { lastInsertRowid } = db.run('INSERT INTO cms_page_versions (slug, content_html, replaced_by) VALUES (?, ?, ?)', page.slug, html, SUGGESTION);
    return sendJson(202, { success: true, suggestion: Number(lastInsertRowid) });
  }

  return { handle };
}

module.exports = { ai };
