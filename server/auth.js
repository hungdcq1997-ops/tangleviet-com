const crypto = require('node:crypto');

const COOKIE = 'tlv_session';
const SESSION_MS = 12 * 3600e3;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60e3;
const MIN_PASSWORD = 10;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `scrypt:${salt.toString('hex')}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password, stored) {
  const [, salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64));
}
// Checked when the username is unknown, so both cases take the same time.
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

// shortcut: failed logins are counted in memory, so a restart clears them; move to the database if more than one server runs.
const fails = new Map();
const isLocked = (key) => {
  const f = fails.get(key);
  if (f && f.until < Date.now()) fails.delete(key);
  return (fails.get(key)?.count || 0) >= MAX_FAILS;
};
const countFail = (key) => fails.set(key, { count: (fails.get(key)?.count || 0) + 1, until: Date.now() + LOCK_MS });

const publicUser = (u) => ({ id: u.id, username: u.username, full_name: u.full_name, role: u.role, email: u.email });
const cookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
const readToken = (req) => (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`))?.[1];

const sessionHash = (req) => sha256(readToken(req) || '');
// Behind a proxy every visitor has the proxy's address, so one stranger could lock everyone out. The proxy adds the real address last.
const clientIp = (req) => (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;

function currentUser(db, req) {
  const token = readToken(req);
  return token && db.get(
    'SELECT u.* FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', sha256(token), Date.now());
}
function startSession(db, res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', Date.now());
  db.run('INSERT INTO admin_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), user.id, Date.now() + SESSION_MS);
  res.setHeader('Set-Cookie', cookie(token, SESSION_MS / 1000));
}

// Someone at the computer running the site. Behind a proxy every visitor looks like that, so never there.
const atThisComputer = (req) =>
  process.env.NODE_ENV !== 'production' && process.env.TRUST_PROXY !== '1' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
// The first Admin account is made in the browser, on the computer running the site only.
const canSetup = (db, req) => atThisComputer(req) && !db.get('SELECT id FROM admin_users LIMIT 1');

async function handleAuth({ req, res, pathname, method, db, sendJson, readJson }) {
  if (pathname === '/api/auth/session' && method === 'GET') {
    const user = currentUser(db, req);
    return user ? sendJson(200, { success: true, user: publicUser(user) }) : sendJson(401, { success: false, setup: canSetup(db, req) });
  }
  if (method !== 'POST') return sendJson(404, { error: 'Không tìm thấy.' });

  if (pathname === '/api/auth/logout') {
    const token = readToken(req);
    if (token) db.run('DELETE FROM admin_sessions WHERE token_hash = ?', sha256(token));
    res.setHeader('Set-Cookie', cookie('', 0));
    return sendJson(200, { success: true });
  }
  // Your own name, email and password. Not 401 on a wrong password: the admin reads that as "logged out".
  if (pathname === '/api/auth/profile') {
    const me = currentUser(db, req);
    if (!me) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    const p = await readJson();
    const next = String(p.new_password || '');
    if (next) {
      const key = `${clientIp(req)}|${me.username}`;
      if (isLocked(key)) return sendJson(429, { error: 'Sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' });
      if (!verifyPassword(String(p.password || ''), me.password)) {
        countFail(key);
        return sendJson(400, { error: 'Mật khẩu hiện tại không đúng.' });
      }
      fails.delete(key);
      const error = accountError(me.username, next);
      if (error) return sendJson(400, { error });
    }
    const clean = (v, max) => String(v ?? '').replace(/[<>"]/g, '').trim().slice(0, max);
    db.run('UPDATE admin_users SET full_name = ?, email = ?, password = ? WHERE id = ?',
      clean(p.full_name, 100) || me.username, clean(p.email, 200), next ? hashPassword(next) : me.password, me.id);
    if (next) db.run('DELETE FROM admin_sessions WHERE user_id = ? AND token_hash <> ?', me.id, sessionHash(req));
    return sendJson(200, { success: true, user: publicUser(currentUser(db, req)) });
  }
  const b = await readJson();
  const username = String(b.username || '').trim().toLowerCase();
  const password = String(b.password || '');

  if (pathname === '/api/auth/setup') {
    if (!canSetup(db, req)) return sendJson(403, { error: 'Đã có tài khoản quản trị.' });
    const error = accountError(username, password);
    if (error) return sendJson(400, { error });
    db.run("INSERT INTO admin_users (username, password, full_name, role) VALUES (?, ?, ?, 'super_admin')", username, hashPassword(password), username);
  } else if (pathname !== '/api/auth/login') {
    return sendJson(404, { error: 'Không tìm thấy.' });
  }

  const key = `${clientIp(req)}|${username}`;
  if (isLocked(key)) return sendJson(429, { error: 'Sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' });
  const user = db.get('SELECT * FROM admin_users WHERE username = ?', username);
  if (!verifyPassword(password, user?.password || DUMMY_HASH) || !user) {
    countFail(key);
    return sendJson(401, { error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
  }
  fails.delete(key);
  startSession(db, res, user);
  return sendJson(200, { success: true, user: publicUser(user) });
}

function accountError(username, password) {
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) return 'Tên đăng nhập cần 3–40 ký tự: chữ thường không dấu, số, dấu chấm, gạch.';
  if (password.length < MIN_PASSWORD) return `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`;
  return null;
}

module.exports = { handleAuth, currentUser, clientIp, atThisComputer, sessionHash, hashPassword, accountError };
