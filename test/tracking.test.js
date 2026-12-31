const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SITE_LIVE = '1'; // Before the server is loaded; test files run in their own process.
const { createServer } = require('../server');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-tracking-'));
const server = createServer({ dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'), backupsDir: path.join(dir, 'backups') });
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('tracking codes: Admins only, checked, and on public pages only', async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const call = async (method, url, body, cookie) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, body: body && JSON.stringify(body), headers: { ...(cookie && { cookie }) } });
    const text = await r.text();
    return { status: r.status, text, json: text.startsWith('{') && JSON.parse(text), csp: r.headers.get('content-security-policy'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await call('POST', '/api/auth/setup', { username: 'chu', password: 'mat-khau-dai-1' })).cookie;
  await call('POST', '/api/cms/users', { username: 'bien-tap', password: 'mat-khau-dai-3', role: 'editor' }, admin);
  const editor = (await call('POST', '/api/auth/login', { username: 'bien-tap', password: 'mat-khau-dai-3' })).cookie;
  const save = (body, cookie = admin) => call('PUT', '/api/tracking', body, cookie);
  for (const [cookie, status] of [['', 401], [editor, 403]]) {
    assert.equal((await call('GET', '/api/tracking', undefined, cookie)).status, status);
    assert.equal((await save({}, cookie)).status, status);
  }

  const start = await call('GET', '/');
  assert.match(start.text, /gtm\.js" data-gtm="GTM-NSN6GVP5" defer/);
  assert.doesNotMatch(start.csp, /facebook|nonce/);

  for (const bad of [{ gtm: 'G-ABC1234' }, { ads: 'AW-12345678901/abc' }, { analytics: '"><script>' }, { facebook: 'abc' }, { chatgpt: 'a"b<c>def' }, { head: 'alert(1)' }, { footer: '<script>x' }, { head: '<!-- x' }]) {
    assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call('GET', '/')).text, start.text, 'nothing saved');

  const saved = await save({ gtm: 'gtm-p8xhfcc7,GTM-5QTLZSX3', analytics: 'G-ABC123DEF4', ads: 'AW-12345678901', facebook: '1234567890123456', chatgpt: 'pId_aB3-xyz9', head: '<meta name="x" content="$&"><script>a()</script>', footer: '<SCRIPT src="https://example.com/b.js"></SCRIPT>' });
  assert.equal(saved.json.settings.gtm, 'GTM-P8XHFCC7, GTM-5QTLZSX3');
  for (const url of ['/', '/khong-co/']) {
    const page = await call('GET', url);
    const nonce = /'nonce-(\w+)'/.exec(page.csp)[1];
    assert.match(page.csp, /script-src [^;]*connect\.facebook\.net https:\/\/bzrcdn\.openai\.com[^;]*'strict-dynamic'/);
    const [head, body] = page.text.split('</head>');
    assert.ok(head.includes(`data-gtm="GTM-P8XHFCC7, GTM-5QTLZSX3" data-analytics="G-ABC123DEF4" data-ads="AW-12345678901" data-facebook="1234567890123456" data-chatgpt="pId_aB3-xyz9" nonce="${nonce}"`));
    assert.ok(head.includes(`<meta name="x" content="$&"><script nonce=${nonce}>a()</script>`));
    assert.ok(body.includes(`/js/site.js" nonce="${nonce}"`));
    assert.match(body, new RegExp(`<SCRIPT nonce=${nonce} src="https://example.com/b.js"></SCRIPT>\\s*</body>`));
    assert.notEqual((await call('GET', url)).csp, page.csp, 'a new nonce for each visit');
  }
  for (const url of ['/?ux_builder=1', '/web-admin.html']) assert.doesNotMatch((await call('GET', url, undefined, admin)).text, /data-gtm|example\.com\/b\.js/);

  assert.equal((await save({})).status, 200);
  const empty = await call('GET', '/');
  assert.doesNotMatch(empty.text + empty.csp, /\/js\/gtm\.js|googletagmanager|facebook\.net|openai/);
});
