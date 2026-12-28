// Module "Tốc độ website": visitors' browsers measure the pages with Google's web-vitals library. Only Admins see the results or turn it on or off.
const { clientIp } = require('./auth');
const { rateLimit } = require('./rate-limit');

// Above these values a measurement is certainly wrong (milliseconds; CLS has no unit).
const LIMITS = { lcp: 600e3, inp: 600e3, cls: 1000 };

function speed(db, home) {
  db.run(`CREATE TABLE IF NOT EXISTS speed_visits (
    visit TEXT PRIMARY KEY, page TEXT NOT NULL, device TEXT NOT NULL, lcp REAL, inp REAL, cls REAL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  db.run('CREATE INDEX IF NOT EXISTS speed_visits_date ON speed_visits (created_at)');
  db.run("INSERT OR IGNORE INTO cms_modules (name) VALUES ('speed')");
  const enabled = () => Boolean(db.get("SELECT enabled FROM cms_modules WHERE name = 'speed'").enabled);
  const removeOld = () => db.run("DELETE FROM speed_visits WHERE created_at < datetime('now', '-90 days')");
  removeOld();
  const timer = setInterval(removeOld, 6 * 3600e3).unref();
  const tooMany = rateLimit(100, 10 * 60e3);

  async function receive({ req, sendJson, readJson }) {
    if (!enabled()) return sendJson(503, { off: true, error: 'Chức năng đang tắt.' });
    if (tooMany(clientIp(req))) return sendJson(429, { error: 'Quá nhiều lần gửi.' });
    const b = await readJson(2e3);
    const slug = String(b.page).replace(/^\/|\/$/g, '') || home;
    const values = Object.entries(LIMITS).map(([k, max]) => (Number.isFinite(b[k]) && b[k] >= 0 && b[k] <= max ? b[k] : null));
    if (typeof b.visit !== 'string' || !/^[a-z0-9]{8,40}$/.test(b.visit) || values.every((v) => v === null) || !db.get("SELECT id FROM cms_pages WHERE slug = ? AND status = 'published'", slug)) {
      return sendJson(400, { error: 'Dữ liệu đo không hợp lệ.' });
    }
    // One row per visit: a visitor who comes back to the tab sends better values later.
    db.run(`INSERT INTO speed_visits (visit, page, device, lcp, inp, cls) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (visit) DO UPDATE SET lcp = COALESCE(excluded.lcp, lcp), inp = COALESCE(excluded.inp, inp), cls = COALESCE(excluded.cls, cls)`,
    b.visit, slug === home ? '/' : `/${slug}/`, /Mobi|Android/i.test(req.headers['user-agent'] || '') ? 'phone' : 'computer', ...values);
    return sendJson(201, { success: true });
  }

  // As Google does: the value that 75% of visits stay under, over 28 days.
  // shortcut: worked out from all rows each time the screen opens; store daily totals if this gets slow.
  function results() {
    const groups = new Map();
    for (const row of db.all("SELECT * FROM speed_visits WHERE created_at > datetime('now', '-28 days')")) {
      const key = `${row.device} ${row.page}`;
      if (!groups.has(key)) groups.set(key, { page: row.page, device: row.device, visits: 0, lcp: [], inp: [], cls: [] });
      const g = groups.get(key);
      g.visits += 1;
      for (const k of Object.keys(LIMITS)) if (row[k] !== null) g[k].push(row[k]);
    }
    const p75 = (list) => (list.length ? list.sort((a, b) => a - b)[Math.ceil(list.length * 0.75) - 1] : null);
    return [...groups.values()].map((g) => ({ ...g, lcp: p75(g.lcp), inp: p75(g.inp), cls: p75(g.cls) })).sort((a, b) => b.visits - a.visits);
  }

  async function handle(ctx) {
    const { pathname, method, user, sendJson, readJson } = ctx;
    const action = `${method} ${pathname}`;
    if (action === 'POST /api/speed') return receive(ctx);
    if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    if (user.role !== 'super_admin') return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });
    if (action === 'GET /api/speed') return sendJson(200, { success: true, enabled: enabled(), results: results() });
    if (action === 'PUT /api/speed') {
      const b = await readJson();
      if (typeof b.enabled !== 'boolean') return sendJson(400, { error: 'Dữ liệu gửi lên không hợp lệ.' });
      db.run("UPDATE cms_modules SET enabled = ? WHERE name = 'speed'", Number(b.enabled));
      return sendJson(200, { success: true });
    }
    return sendJson(404, { error: 'Không tìm thấy.' });
  }

  return { handle, enabled, close: () => clearInterval(timer) };
}

module.exports = { speed };
