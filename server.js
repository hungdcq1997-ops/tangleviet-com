const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { openDb, publishDue, backup } = require('./server/db');
const { handleAuth, currentUser } = require('./server/auth');
const { handleCms, HOME, NEWS } = require('./server/cms-api');
const { ai } = require('./server/ai');
const { enquiries } = require('./server/enquiries');
const { htmlFiles } = require('./server/html-files');
const { icon } = require('./server/icon');
const { sendMail: gmail } = require('./server/mail');
const { speed } = require('./server/speed');
const { tracking } = require('./server/tracking');
const { readFrame } = require('./server/frame');
const { newsBody, postBody } = require('./server/blog');
const { renderPage, notFound, sitemap, SITE_URL } = require('./server/layout');

const MAX_BODY = 15e6;
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8',
};
// The handoff admin screens use inline handlers and Font Awesome from cdnjs.
const ADMIN_CSP = "default-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; font-src 'self' https://cdnjs.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const ADMIN_PAGES = ['/web-admin.html', '/ux-builder.html'];

// SITE_PASSWORD keeps a test site private: the browser asks for it (with any user name) before anything is shown.
const sha256 = (s) => crypto.createHash('sha256').update(s).digest();
function mayEnter(req) {
  if (!process.env.SITE_PASSWORD) return true;
  const given = Buffer.from((req.headers.authorization || '').replace(/^Basic /i, ''), 'base64').toString().replace(/^[^:]*:/, '');
  return crypto.timingSafeEqual(sha256(given), sha256(process.env.SITE_PASSWORD));
}

function createServer({ dbFile, uploadsDir, backupsDir, htmlDir, sendMail = gmail }) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = openDb(dbFile, backupsDir);
  const enquiryModule = enquiries(db, path.dirname(dbFile), sendMail);
  const speedModule = speed(db, HOME);
  const aiModule = ai(db);
  const iconModule = icon(db);
  const trackingModule = tracking(db);
  const syncHtml = htmlDir ? htmlFiles(db, htmlDir) : () => {};
  // Checked every hour, made once a day. A failed copy must not take the website down.
  const runBackup = () => { try { backup(db, backupsDir, uploadsDir); } catch (e) { console.error('Sao lưu thất bại:', e); } };
  runBackup();
  syncHtml();
  const backupTimer = setInterval(runBackup, 3600e3).unref();

  function send(req, res, code, body, type, headers = {}) {
    let data = type === 'html' ? Buffer.from(iconModule.link(String(body))) : Buffer.isBuffer(body) ? body : Buffer.from(body);
    const h = {
      'Content-Type': TYPES[type], 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cache-Control': 'no-store',
      ...(process.env.SITE_LIVE === '1' ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }), ...headers,
    };
    if (/^(text|application\/json)/.test(TYPES[type]) && data.length > 1000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      data = zlib.gzipSync(data);
      Object.assign(h, { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    }
    res.writeHead(code, { ...h, 'Content-Length': data.length });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  function sendFile(req, res, base, relative) {
    const file = path.resolve(base, relative);
    const type = path.extname(file).slice(1).toLowerCase();
    if (!file.startsWith(base + path.sep) || !TYPES[type] || type === 'html' || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(req, res, 404, 'Not found', 'txt');
    const { size, mtimeMs } = fs.statSync(file);
    const etag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
    const cache = { ETag: etag, 'Cache-Control': /^(js|css)$/.test(type) ? 'no-cache' : 'public, max-age=86400' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, cache); return res.end(); }
    return send(req, res, 200, fs.readFileSync(file), type, cache);
  }

  async function handle(req, res) {
    if (!mayEnter(req)) return send(req, res, 401, 'Trang thử nghiệm. Vui lòng nhập mật khẩu.', 'txt', { 'WWW-Authenticate': 'Basic realm="Tang Le Viet", charset="UTF-8"' });
    publishDue(db);
    syncHtml();
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const redirect = (code, to) => { res.writeHead(code, { Location: encodeURI(decodeURI(to)), 'Cache-Control': 'no-store' }); res.end(); };

    if (pathname.startsWith('/api/')) {
      const sendJson = (code, data) => send(req, res, code, JSON.stringify(data), 'json');
      const readJson = async (max = MAX_BODY) => {
        const parts = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > max) throw Object.assign(new Error(max === MAX_BODY ? 'Tệp quá lớn (tối đa khoảng 11 MB).' : 'Nội dung quá dài.'), { status: 413 });
          parts.push(chunk);
        }
        try { const v = JSON.parse(Buffer.concat(parts).toString()); if (v && typeof v === 'object') return v; } catch { /* reported below */ }
        throw Object.assign(new Error('Dữ liệu gửi lên không hợp lệ.'), { status: 400 });
      };
      if (method !== 'GET' && req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host) return sendJson(403, { error: 'Yêu cầu bị từ chối.' });
      const ctx = { req, res, pathname, method, url, db, sendJson, readJson, uploadsDir, backupsDir };
      if (pathname.startsWith('/api/auth/')) return handleAuth(ctx);
      const user = currentUser(db, req);
      if (/^\/api\/enquiries(\/|$)/.test(pathname)) return enquiryModule.handle({ ...ctx, user });
      if (pathname === '/api/speed') return speedModule.handle({ ...ctx, user });
      if (pathname === '/api/icon') return iconModule.handle({ ...ctx, user });
      if (pathname === '/api/tracking') return trackingModule.handle({ ...ctx, user });
      if (pathname.startsWith('/api/ai/')) return aiModule.handle({ ...ctx, user });
      if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
      return handleCms({ ...ctx, user });
    }
    if (method !== 'GET') return send(req, res, 405, 'Method not allowed', 'txt');

    const [, top] = pathname.split('/');
    if (top === 'uploads') return sendFile(req, res, uploadsDir, pathname.slice('/uploads/'.length));
    if (ADMIN_PAGES.includes(pathname) || pathname === '/login.html') {
      if (pathname !== '/login.html' && !currentUser(db, req)) return redirect(302, '/login.html');
      return send(req, res, 200, fs.readFileSync(path.join(__dirname, 'admin', pathname)), 'html', { 'Content-Security-Policy': ADMIN_CSP });
    }
    if (pathname === '/admin' || pathname === '/admin/') return redirect(302, '/web-admin.html');
    const ownIcon = iconModule.file(pathname);
    if (ownIcon) return send(req, res, 200, Buffer.from(ownIcon), 'png', { 'Cache-Control': 'public, max-age=86400' });
    if (['css', 'js', 'img', 'fonts'].includes(top)) return sendFile(req, res, path.join(__dirname, 'public'), pathname.slice(1));
    if (top === 'admin') return sendFile(req, res, path.join(__dirname, 'admin'), pathname.slice('/admin/'.length));
    if (pathname === '/robots.txt') return send(req, res, 200, `User-agent: *\n${process.env.SITE_LIVE === '1' ? `Allow: /\nSitemap: ${SITE_URL}/sitemap.xml` : 'Disallow: /'}\n`, 'txt');
    if (pathname === '/sitemap.xml') {
      const pages = db.all("SELECT slug, updated_at FROM cms_pages WHERE status = 'published' ORDER BY id");
      return send(req, res, 200, sitemap(pages.map((p) => ({ ...p, path: p.slug === HOME ? '/' : `/${p.slug}/` }))), 'xml');
    }

    const codes = trackingModule.codes();
    const slug = pathname.replace(/^\/|\/$/g, '');
    const page = db.get('SELECT * FROM cms_pages WHERE slug = ?', slug || HOME);
    if (page && slug !== HOME && (page.status === 'published' || (['draft', 'scheduled'].includes(page.status) && currentUser(db, req)))) {
      if (slug && !pathname.endsWith('/')) return redirect(301, `/${slug}/${url.search}`);
      const isPost = page.type === 'post';
      const editing = !isPost && url.searchParams.has('ux_builder') && Boolean(currentUser(db, req));
      // "Xem" in the page's history: staff only.
      const version = url.searchParams.has('version') && currentUser(db, req)
        && db.get('SELECT content_html FROM cms_page_versions WHERE id = ? AND slug = ?', url.searchParams.get('version'), page.slug);
      const shown = version ? { ...page, ...version } : page;
      const { frame } = readFrame(db);
      const news = isPost || slug === NEWS ? db.all("SELECT * FROM cms_pages WHERE type = 'post' AND status = 'published' ORDER BY published_at DESC, id DESC") : [];
      let body = shown.content_html;
      if (isPost) body = postBody(shown, db.get("SELECT content_html FROM cms_pages WHERE slug = ? AND status = 'published'", NEWS)?.content_html || '', news, frame);
      // Not in the page builder: publishing there would save the cards into the page.
      else if (slug === NEWS && !editing) body = newsBody(body, news, url.searchParams);
      return send(req, res, 200, renderPage(frame, {
        title: page.meta_title || page.title, description: page.meta_desc, path: pathname, body, editing, rev: page.rev,
        image: page.featured_image || undefined, type: isPost ? 'article' : undefined, measure: page.status === 'published' && speedModule.enabled(), codes,
      }), 'html', { 'Content-Security-Policy': codes.csp });
    }
    const rule = db.get('SELECT * FROM cms_redirections WHERE source_path = ? AND is_active = 1', `/${slug}/`);
    if (rule) {
      db.run('UPDATE cms_redirections SET hits = hits + 1 WHERE id = ?', rule.id);
      return redirect(rule.http_code, rule.target_url);
    }
    return send(req, res, 404, notFound(readFrame(db).frame, codes), 'html', { 'Content-Security-Policy': codes.csp });
  }

  const server = http.createServer((req, res) => handle(req, res).catch((e) => {
    const status = e.status || (e instanceof URIError ? 400 : 500);
    if (status === 500) console.error(req.method, req.url.split('?')[0], e);
    if (!res.headersSent) send(req, res, status, JSON.stringify({ error: status === 500 ? 'Lỗi máy chủ.' : e.message }), 'json');
    else res.end();
  }));
  server.on('close', () => { clearInterval(backupTimer); enquiryModule.close(); speedModule.close(); db.close(); });
  return server;
}

function start() {
  const port = Number(process.env.PORT || 8096);
  const host = process.env.HOST || '127.0.0.1';
  // All content is outside the code folder, so replacing the code cannot touch it.
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '../web-admin-hub-data'));
  const dbFile = path.join(dataDir, 'tangleviet.db');
  if (!fs.existsSync(dbFile) && fs.existsSync(path.join(__dirname, 'tangleviet.db'))) {
    // Starting now would show a new, empty website.
    console.error(`Nội dung website vẫn nằm trong thư mục phần mềm. Hãy chuyển tangleviet.db, tangleviet.db-wal, tangleviet.db-shm, uploads và backups sang:\n${dataDir}`);
    process.exit(1);
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const htmlDir = process.env.EDIT_HTML === '1' ? path.join(dataDir, 'html') : undefined;
  createServer({
    dbFile, uploadsDir: path.join(dataDir, 'uploads'), backupsDir: path.join(dataDir, 'backups'), htmlDir,
  }).listen(port, host, () => console.log(`Nội dung: ${dataDir}\n${htmlDir ? `Tệp HTML: ${htmlDir}\n` : ''}Website:  http://localhost:${port}/\nQuản trị: http://localhost:${port}/web-admin.html`));
}

if (require.main === module) start();

module.exports = { createServer, start };
