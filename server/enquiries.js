// Module "Yêu cầu tư vấn": saves what visitors send through the website forms and emails staff. An Admin turns it on or off.
const fs = require('node:fs');
const path = require('node:path');
const { clientIp } = require('./auth');
const { rateLimit } = require('./rate-limit');

const STATUSES = ['new', 'called', 'done'];
const MAX_SENDS = 5;
const WINDOW_MS = 10 * 60e3;
const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
const MAX_RECEIVERS = 20;
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function enquiries(db, dataDir, sendMail) {
  db.run(`CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, service TEXT NOT NULL, place TEXT NOT NULL, message TEXT NOT NULL, page TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new', note TEXT NOT NULL DEFAULT '', handled_by TEXT NOT NULL DEFAULT '', alerted INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  db.run("INSERT OR IGNORE INTO cms_modules (name, email) VALUES ('enquiries', 'info.tangleviet@gmail.com')");

  const columns = db.all('PRAGMA table_info(cms_modules)').map((c) => c.name);
  for (const name of ['mail_to', 'mail_cc', 'mail_bcc']) if (!columns.includes(name)) db.run(`ALTER TABLE cms_modules ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`);

  // In its own file, not the database: the database is copied into every backup.
  const passFile = path.join(dataDir, 'gmail-app-password.txt');
  const password = () => (fs.existsSync(passFile) ? fs.readFileSync(passFile, 'utf8') : '');
  const settings = () => db.get(`SELECT enabled, email, COALESCE(NULLIF(mail_to, ''), email) AS "to", mail_cc AS cc, mail_bcc AS bcc FROM cms_modules WHERE name = 'enquiries'`);
  const mail = (subject, body) => { const { email, to, cc, bcc } = settings(); return sendMail({ user: email, pass: password(), to, cc, bcc, subject, text: body }); };

  let mailError = '';
  let sending = false;
  // Also runs every 5 minutes, so an alert that failed is sent again for one day.
  async function sendAlerts() {
    if (sending || !settings().enabled || !password()) return;
    sending = true;
    try {
      for (let e; (e = db.get("SELECT * FROM enquiries WHERE alerted = 0 AND created_at > datetime('now', '-1 day') ORDER BY id LIMIT 1"));) {
        await mail(`Yêu cầu tư vấn mới: ${e.phone}`, [
          `Họ và tên: ${e.name}`, `Số điện thoại: ${e.phone}`, `Dịch vụ: ${e.service || '-'}`, `Địa điểm: ${e.place || '-'}`, `Nội dung: ${e.message || '-'}`, `Gửi từ trang: ${e.page || '-'}`,
          '', 'Xem và ghi chú trong phần quản trị, mục “Yêu cầu tư vấn”.'].join('\n'));
        db.run('UPDATE enquiries SET alerted = 1 WHERE id = ?', e.id);
        mailError = '';
      }
    } catch (e) {
      mailError = e.message;
      console.error('Không gửi được email báo yêu cầu tư vấn:', e.message);
    } finally { sending = false; }
  }
  const removeOld = () => db.run("DELETE FROM enquiries WHERE created_at < datetime('now', '-12 months')");
  removeOld();
  const timer = setInterval(() => { removeOld(); sendAlerts(); }, 5 * 60e3).unref();

  const tooMany = rateLimit(MAX_SENDS, WINDOW_MS);

  async function receive({ req, sendJson, readJson }) {
    if (!settings().enabled) return sendJson(503, { off: true, error: 'Biểu mẫu này chưa hoạt động.' });
    const b = await readJson(20e3);
    // Visitors never see this field; only spam programs fill it in. They get a normal answer.
    if (b.website) return sendJson(201, { success: true });
    const name = text(b.name, 100).replace(/\s+/g, ' ');
    const phone = text(b.phone, 40).replace(/[\s.()-]/g, '');
    if (!name) return sendJson(400, { error: 'Vui lòng nhập họ và tên.' });
    if (!/^\+?\d{9,15}$/.test(phone)) return sendJson(400, { error: 'Số điện thoại chưa đúng. Vui lòng kiểm tra lại.' });
    if (tooMany(clientIp(req))) return sendJson(429, { error: 'Bạn đã gửi nhiều lần.' });
    db.run('INSERT INTO enquiries (name, phone, service, place, message, page) VALUES (?, ?, ?, ?, ?, ?)',
      name, phone, text(b.service, 100), text(b.place, 300), text(b.message, 2000), text(b.page, 300));
    sendAlerts();
    return sendJson(201, { success: true });
  }

  async function handle(ctx) {
    const { pathname, method, user, sendJson, readJson } = ctx;
    const [, , , item] = pathname.split('/');
    if (method === 'POST' && !item) return receive(ctx);
    if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    if (user.role !== 'super_admin') return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });

    if (method === 'GET' && !item) {
      const { enabled, ...addresses } = settings();
      return sendJson(200, { success: true, enabled: Boolean(enabled), ...addresses, hasPassword: Boolean(password()), mailError, enquiries: db.all('SELECT * FROM enquiries ORDER BY id DESC') });
    }
    if (method === 'PUT' && item === 'settings') {
      const b = await readJson();
      if (b.email !== undefined && !EMAIL.test(b.email)) return sendJson(400, { error: 'Địa chỉ email chưa đúng.' });
      const old = settings();
      const receivers = {};
      for (const key of ['to', 'cc', 'bcc']) {
        const list = [...new Set(String(b[key] ?? old[key]).split(/[\s,;]+/).filter(Boolean))];
        const wrong = list.find((address) => address.length > 254 || !EMAIL.test(address));
        if (wrong) return sendJson(400, { error: `Địa chỉ email chưa đúng: ${wrong}` });
        receivers[key] = list.join(', ');
      }
      if (!receivers.to) return sendJson(400, { error: 'Hãy nhập ít nhất một email nhận.' });
      if (Object.values(receivers).flatMap((s) => s.match(/@/g) || []).length > MAX_RECEIVERS) return sendJson(400, { error: `Tối đa ${MAX_RECEIVERS} email nhận.` });
      const pass = text(b.password, 100).replace(/\s/g, '');
      if (pass) { fs.writeFileSync(passFile, pass, { mode: 0o600 }); mailError = ''; }
      db.run("UPDATE cms_modules SET enabled = ?, email = ?, mail_to = ?, mail_cc = ?, mail_bcc = ? WHERE name = 'enquiries'", Number(typeof b.enabled === 'boolean' ? b.enabled : old.enabled), b.email ?? old.email,
        b.to === undefined && old.to === old.email ? '' : receivers.to, receivers.cc, receivers.bcc);
      sendAlerts();
      return sendJson(200, { success: true });
    }
    if (method === 'POST' && item === 'test') {
      if (!password()) return sendJson(400, { error: 'Chưa có Mật khẩu ứng dụng.' });
      try { await mail('Email thử từ website', 'Email báo yêu cầu tư vấn đang hoạt động.'); } catch (e) { mailError = e.message; return sendJson(502, { error: e.message }); }
      mailError = '';
      return sendJson(200, { success: true });
    }
    const row = /^\d+$/.test(item || '') && db.get('SELECT * FROM enquiries WHERE id = ?', Number(item));
    if (!row) return sendJson(404, { error: 'Không tìm thấy.' });
    if (method === 'PUT') {
      const b = await readJson();
      if (!STATUSES.includes(b.status)) return sendJson(400, { error: 'Trạng thái chưa đúng.' });
      db.run('UPDATE enquiries SET status = ?, note = ?, handled_by = ? WHERE id = ?', b.status, text(b.note, 2000), user.full_name, row.id);
      return sendJson(200, { success: true });
    }
    if (method === 'DELETE') {
      db.run('DELETE FROM enquiries WHERE id = ?', row.id);
      return sendJson(200, { success: true });
    }
    return sendJson(404, { error: 'Không tìm thấy.' });
  }

  return { handle, close: () => clearInterval(timer) };
}

module.exports = { enquiries };
