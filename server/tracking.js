// Module "Mã chuyển đổi": Google Tag Manager, Analytics, Google Ads, Facebook Pixel, ChatGPT Pixel, and own code for the head and footer. Admins only.
// Codes reach visitors only on the real website (SITE_LIVE=1), so tests are not counted.
const crypto = require('node:crypto');

const IDS = {
  gtm: [/^GTM-[A-Z0-9]{4,12}$/, 'ID Google Tag Manager', 'GTM-ABC1234'],
  analytics: [/^G-[A-Z0-9]{6,14}$/, 'ID Google Analytics', 'G-ABC123DEF4'],
  ads: [/^AW-\d{8,13}$/, 'ID Google Ads', 'AW-12345678901'],
  facebook: [/^\d{10,20}$/, 'ID Facebook Pixel', '1234567890123456'],
  // OpenAI does not publish the form of its IDs. Capitals and small letters differ.
  chatgpt: [/^[\w-]{6,80}$/, 'ID ChatGPT Pixel', 'chép nguyên mã trong ChatGPT Ads Manager'],
};
const CODES = { head: 'Mã trong <head>', footer: 'Mã cuối trang' };
const MAX_CODE = 50000;
// The container of the old website, used until an Admin saves this screen.
const START = { gtm: 'GTM-NSN6GVP5', analytics: '', ads: '', facebook: '', chatgpt: '', head: '', footer: '' };

const GOOGLE_HOSTS = 'https://*.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.g.doubleclick.net https://ad.doubleclick.net https://www.googleadservices.com https://pagead2.googlesyndication.com https://www.google.com https://www.google.com.vn';
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

// Returns what is wrong with own code, or nothing. Unclosed code would hide the rest of the page.
function codeProblem(code) {
  if (!code) return '';
  if (code.length > MAX_CODE) return 'quá dài.';
  if (!code.startsWith('<')) return 'phải bắt đầu bằng một thẻ, ví dụ <script>…</script>.';
  for (const tag of ['script', 'style', 'noscript', 'iframe']) {
    const count = (re) => (code.match(re) || []).length;
    if (count(new RegExp(`<${tag}[\\s>]`, 'gi')) !== count(new RegExp(`</${tag}\\s*>`, 'gi'))) return `thiếu thẻ mở hoặc thẻ đóng </${tag}>.`;
  }
  return code.split('<!--').length !== code.split('-->').length ? 'có ghi chú <!-- chưa đóng bằng -->.' : '';
}

function tracking(db) {
  db.run("CREATE TABLE IF NOT EXISTS site_tracking (id INTEGER PRIMARY KEY CHECK (id = 1), gtm TEXT NOT NULL, analytics TEXT NOT NULL, ads TEXT NOT NULL, facebook TEXT NOT NULL, chatgpt TEXT NOT NULL, head TEXT NOT NULL, footer TEXT NOT NULL)");
  const live = process.env.SITE_LIVE === '1';
  const read = () => db.get('SELECT gtm, analytics, ads, facebook, chatgpt, head, footer FROM site_tracking') || START;

  async function handle({ method, user, sendJson, readJson }) {
    if (!user) return sendJson(401, { error: 'Vui lòng đăng nhập.' });
    if (user.role !== 'super_admin') return sendJson(403, { error: 'Chỉ Quản trị viên được dùng mục này.' });
    if (method === 'GET') return sendJson(200, { success: true, live, settings: read() });
    if (method !== 'PUT') return sendJson(404, { error: 'Không tìm thấy.' });
    const b = await readJson(1e6);
    const next = {};
    for (const [key, [valid, label, example]] of Object.entries(IDS)) {
      const list = [...new Set((key === 'chatgpt' ? String(b[key] ?? '') : String(b[key] ?? '').toUpperCase()).split(/[\s,;]+/).filter(Boolean))];
      const wrong = list.find((id) => !valid.test(id));
      if (wrong || list.length > 5) return sendJson(400, { error: wrong ? `${label} không đúng: “${wrong.slice(0, 40)}”. Ví dụ đúng: ${example}` : `${label}: tối đa 5 mã.` });
      next[key] = list.join(', ');
    }
    for (const [key, label] of Object.entries(CODES)) {
      next[key] = String(b[key] ?? '').trim();
      const problem = codeProblem(next[key]);
      if (problem) return sendJson(400, { error: `${label} ${problem}` });
    }
    db.run('INSERT OR REPLACE INTO site_tracking (id, gtm, analytics, ads, facebook, chatgpt, head, footer) VALUES (1, ?, ?, ?, ?, ?, ?, ?)', ...Object.keys(START).map((k) => next[k]));
    return sendJson(200, { success: true, live, settings: next });
  }

  // What one public page gets: its codes, and the security policy that lets exactly these run.
  function codes() {
    const s = live ? read() : {};
    const ids = Object.keys(IDS).filter((k) => s[k]);
    const own = Boolean(s.head || s.footer);
    // Own code may load anything. Its scripts carry this visit's nonce, so scripts that get into a page's content still do not run.
    const nonce = own ? crypto.randomBytes(16).toString('hex') : '';
    const sign = (code) => (code || '').replace(/<script(?=[\s>])/gi, (tag) => `${tag} nonce=${nonce}`);
    const google = s.gtm || s.analytics || s.ads ? ` ${GOOGLE_HOSTS}` : '';
    const facebook = s.facebook ? ' https://www.facebook.com https://connect.facebook.net' : '';
    const chatgpt = s.chatgpt ? ' https://bzr.openai.com https://bzrcdn.openai.com' : '';
    const any = own ? ' https:' : '';
    let csp = `${CSP}; img-src 'self' data:${google}${facebook}${chatgpt}${any}`;
    if (ids.length || own) {
      csp += `; script-src 'self'${google && ' https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com'}${facebook && ' https://connect.facebook.net'}${chatgpt && ' https://bzrcdn.openai.com'}${own ? ` 'nonce-${nonce}' 'strict-dynamic'` : ''}`
        + `; connect-src 'self'${google}${facebook}${chatgpt}${own ? ' https: wss:' : ''}; frame-src 'self'${google && ' https://www.googletagmanager.com https://td.doubleclick.net'}${facebook && ' https://www.facebook.com'}${any}`;
      if (own) csp += `; style-src-elem 'self' 'unsafe-inline' https:; font-src 'self' data: https:; media-src 'self' https:`;
    }
    return {
      csp, nonce, footer: sign(s.footer),
      head: (ids.length ? `<script src="/js/gtm.js"${ids.map((k) => ` data-${k}="${s[k]}"`).join('')}${nonce && ` nonce="${nonce}"`} defer></script>\n` : '') + (s.head ? `${sign(s.head)}\n` : ''),
    };
  }

  return { handle, codes };
}

module.exports = { tracking };
