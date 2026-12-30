const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PAGES_DIR = path.join(__dirname, '../site/pages');
const defaultPage = (slug) => {
  const file = path.join(PAGES_DIR, `${slug}.html`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
};

const SEED = [
  ['trang-chu', 'Trang chủ', 'Dịch Vụ Tang Lễ Trọn Gói Tang Lễ Việt | Mai Táng Từ 39 triệu',
    'Dịch vụ tang lễ Tang Lễ Việt tổ chức trọn gói hậu sự đạt chuẩn ISO 9001 chỉ từ 39 TRIỆU | Hotline: 0868 037 040.'],
  ['goi-tang-le-tieu-chuan-39-trieu', 'Gói Tiêu Chuẩn | 39 Triệu', 'Gói Tang Lễ Tiêu Chuẩn 39 Triệu | Tang Lễ Việt - Chuẩn ISO 9001:2015', 'Tang Lễ Trọn Gói Tiêu Chuẩn tại Tang Lễ Việt: Hỏa táng 39.000.000 VNĐ, An táng 49.000.000 VNĐ. Toàn bộ 14 nhóm hạng mục thiết yếu từ áo quan, trang trí, rạp che, bàn ghế đạt chuẩn ISO 9001:2015 và vận hành trực tiếp bởi đội ngũ nhân sự Blackstones.'],
  ...require('../site/pages.json'),
];
// Raise by 1 when SEED gains pages: each database then adds the missing ones once, so pages deleted by staff stay deleted.
const SEED_VERSION = 1;

// Columns added after the first version: older databases get them when they are opened.
const ADDED_COLUMNS = [['type', "TEXT NOT NULL DEFAULT 'page'"], ['featured_image', "TEXT NOT NULL DEFAULT ''"], ['published_at', 'TEXT'], ['rev', 'INTEGER NOT NULL DEFAULT 0'], ['scheduled_at', 'TEXT'], ['topic', "TEXT NOT NULL DEFAULT ''"]];

function openDb(file, backupsDir = path.join(path.dirname(file), 'backups')) {
  const sqlite = new DatabaseSync(file);
  const existing = sqlite.prepare('PRAGMA table_info(cms_pages)').all().map((c) => c.name);
  const missing = ADDED_COLUMNS.filter(([name]) => !existing.includes(name));
  // This version of the software will change the database: keep a copy first. If that fails, nothing is changed and the hub does not start.
  if (existing.length && (missing.length || sqlite.prepare('PRAGMA user_version').get().user_version < SEED_VERSION)) {
    fs.mkdirSync(backupsDir, { recursive: true });
    sqlite.prepare('VACUUM INTO ?').run(path.join(backupsDir, `before-update-${new Date().toISOString().replace(/[:.]/g, '-')}.db`));
  }
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS cms_pages (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, content_html TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published', author TEXT, seo_keyword TEXT DEFAULT '', meta_title TEXT DEFAULT '',
      meta_desc TEXT DEFAULT '', seo_score INTEGER DEFAULT 0, schema_type TEXT DEFAULT 'WebPage', updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cms_page_versions (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL, content_html TEXT NOT NULL, replaced_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cms_redirections (
      id INTEGER PRIMARY KEY, source_path TEXT UNIQUE NOT NULL, target_url TEXT NOT NULL, http_code INTEGER DEFAULT 301,
      hits INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cms_media_alts (src TEXT PRIMARY KEY, alt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cms_media_info (
      src TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', uploaded_by TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS cms_site_map (id INTEGER PRIMARY KEY CHECK (id = 1), items TEXT NOT NULL, rev INTEGER NOT NULL, author TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cms_frame (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL, author TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cms_media_hidden (src TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS cms_modules (name TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, email TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL, full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'editor')), phone TEXT DEFAULT '', email TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
  `);
  const columns = sqlite.prepare('PRAGMA table_info(cms_pages)').all().map((c) => c.name);
  for (const [name, type] of ADDED_COLUMNS) {
    if (!columns.includes(name)) sqlite.exec(`ALTER TABLE cms_pages ADD COLUMN ${name} ${type}`);
  }
  sqlite.exec('CREATE INDEX IF NOT EXISTS cms_pages_schedule ON cms_pages (status, scheduled_at)');
  const db = {
    run: (sql, ...p) => sqlite.prepare(sql).run(...p),
    get: (sql, ...p) => sqlite.prepare(sql).get(...p),
    all: (sql, ...p) => sqlite.prepare(sql).all(...p),
    close: () => sqlite.close(),
  };
  if (db.get('PRAGMA user_version').user_version < SEED_VERSION) {
    for (const [slug, title, metaTitle, metaDesc] of SEED) {
      db.run('INSERT OR IGNORE INTO cms_pages (slug, title, meta_title, meta_desc, content_html, author) VALUES (?, ?, ?, ?, ?, ?)',
        slug, title, metaTitle, metaDesc, defaultPage(slug), 'Hệ thống');
    }
    db.run("INSERT OR IGNORE INTO cms_redirections (source_path, target_url) VALUES ('/trang-chu/', '/')");
    sqlite.exec(`PRAGMA user_version = ${SEED_VERSION}`);
  }
  return db;
}

// Runs before every request, so a scheduled post is online for the first visitor after its time, also when the hub was off at that moment.
const publishDue = (db) => db.run(`UPDATE cms_pages SET status = 'published', published_at = COALESCE(published_at, scheduled_at), updated_at = scheduled_at, scheduled_at = NULL, rev = rev + 1
  WHERE status = 'scheduled' AND scheduled_at <= CURRENT_TIMESTAMP`);

const KEEP_BACKUPS = 14;
const listBackups = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^tangleviet-\d{4}-\d\d-\d\d\.db$/.test(f)).sort() : []);
// One complete copy a day. Copying the .db file by hand misses whatever is still in the -wal file; VACUUM INTO does not.
// shortcut: the copies are on the same disk as the website; also send them to another machine before going live.
function backup(db, dir, uploadsDir) {
  const name = `tangleviet-${new Date().toISOString().slice(0, 10)}.db`;
  if (fs.existsSync(path.join(dir, name))) return;
  fs.mkdirSync(dir, { recursive: true });
  const partial = path.join(dir, 'partial.tmp');
  fs.rmSync(partial, { force: true });
  db.run('VACUUM INTO ?', partial);
  fs.cpSync(uploadsDir, path.join(dir, 'uploads'), { recursive: true });
  fs.renameSync(partial, path.join(dir, name));
  for (const old of listBackups(dir).slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(dir, old));
}

module.exports = { openDb, publishDue, defaultPage, backup, listBackups };
