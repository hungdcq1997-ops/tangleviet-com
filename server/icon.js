// Module "Biểu tượng website": the icon in the browser tab and on phone home screens. Until an Admin uploads one, the files in public/img are used.
const FILES = { '/img/favicon.png': 'tab', '/img/apple-touch-icon.png': 'phone' };
const SIZES = { tab: 192, phone: 180 }; // The browser that uploads makes these, see admin/js/icon.js.
const PNG = '89504e470d0a1a0a';

function icon(db) {
  db.run('CREATE TABLE IF NOT EXISTS site_icon (id INTEGER PRIMARY KEY CHECK (id = 1), tab BLOB NOT NULL, phone BLOB NOT NULL, version TEXT NOT NULL)');
  const version = () => db.get('SELECT version FROM site_icon')?.version;

  async function handle({ method, user, sendJson, readJson }) {
    if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    if (user.role !== 'super_admin') return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });
    if (method === 'GET') return sendJson(200, { success: true, version: version() || null });
    if (method === 'PUT') {
      const b = await readJson(1e6);
      const [tab, phone] = Object.entries(SIZES).map(([name, size]) => {
        const png = Buffer.from(String(b[name] || '').split(';base64,')[1] || '', 'base64');
        const ok = png.length > 24 && png.subarray(0, 8).toString('hex') === PNG && png.readUInt32BE(16) === size && png.readUInt32BE(20) === size;
        return ok ? png : null;
      });
      if (!tab || !phone) return sendJson(400, { error: 'Ảnh không hợp lệ.' });
      const next = Date.now().toString(36);
      db.run('INSERT OR REPLACE INTO site_icon (id, tab, phone, version) VALUES (1, ?, ?, ?)', tab, phone, next);
      return sendJson(200, { success: true, version: next });
    }
    if (method === 'DELETE') {
      db.run('DELETE FROM site_icon');
      return sendJson(200, { success: true, version: null });
    }
    return sendJson(404, { error: 'Không tìm thấy.' });
  }

  return {
    handle,
    file: (pathname) => (Object.hasOwn(FILES, pathname) ? db.get(`SELECT ${FILES[pathname]} png FROM site_icon`)?.png : undefined),
    // Browsers keep an icon for as long as its address stays the same.
    link: (html) => { const v = version(); return v ? html.replace(/(<link rel="(?:apple-touch-)?icon"[^>]*\?v=)\w+/g, `$1${v}`) : html; },
  };
}

module.exports = { icon };
