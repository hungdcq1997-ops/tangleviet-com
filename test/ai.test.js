const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-ai-'));
let server, base, admin, editor, key;
async function call(method, url, body, headers = {}) {
  const r = await fetch(base + url, { method, body: body && JSON.stringify(body), headers });
  const text = await r.text();
  return { status: r.status, text, json: text.startsWith('{') && JSON.parse(text), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const asAdmin = (method, url, body) => call(method, url, body, { cookie: admin });
const asAi = (method, url, body) => call(method, `/api/ai/${url}`, body, { 'x-ai-key': key });
const page = async (slug) => (await asAdmin('GET', '/api/cms/pages')).json.pages.find((p) => p.slug === slug);

before(async () => {
  server = createServer({ dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'), backupsDir: path.join(dir, 'backups') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = (await call('POST', '/api/auth/setup', { username: 'chu', password: 'mat-khau-dai-1' })).cookie;
  await asAdmin('POST', '/api/cms/users', { username: 'bien-tap', password: 'mat-khau-dai-3', role: 'editor' });
  editor = (await call('POST', '/api/auth/login', { username: 'bien-tap', password: 'mat-khau-dai-3' })).cookie;
  key = (await asAdmin('POST', '/api/ai/key')).json.key;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('only Admins manage the key; without a valid key everything is closed', async () => {
  for (const method of ['GET', 'POST', 'DELETE']) {
    assert.equal((await call(method, '/api/ai/key')).status, 401);
    assert.equal((await call(method, '/api/ai/key', undefined, { cookie: editor })).status, 403);
    assert.equal((await asAi(method, 'key')).status, 401, 'the key cannot renew itself');
  }
  assert.ok(!(await asAdmin('GET', '/api/ai/key')).text.includes(key), 'shown once only');
  for (const headers of [{}, { 'x-ai-key': 'tlv-ai-sai' }, { cookie: admin }]) assert.equal((await call('GET', '/api/ai/pages', undefined, headers)).status, 401);
});

test('accounts, enquiries, reports, the key and files on this computer stay closed', async () => {
  for (const url of ['/api/cms/pages', '/api/cms/users', '/api/enquiries', '/api/speed', '/api/icon']) assert.equal((await call('GET', url, undefined, { 'x-ai-key': key })).status, 401, url);
  for (const [method, url] of [['GET', 'users'], ['POST', 'users'], ['PUT', 'users/1'], ['DELETE', 'users/1'], ['GET', 'overview'], ['GET', 'enquiries'], ['GET', 'speed'], ['PUT', 'page-build'], ['GET', '../enquiries'], ['GET', 'media%2F..%2Fusers']]) {
    const { status, text } = await asAi(method, url, ['GET', 'DELETE'].includes(method) ? undefined : {});
    assert.ok([401, 403].includes(status) || (url.startsWith('media') && !text.includes('username')), `${method} ${url}: ${status}`);
  }
  for (const url of ['media', 'import']) assert.equal((await asAi('POST', url, { path: '/etc/hosts' })).status, 403, 'no files from the server');
});

test('new pages are drafts until the AI says to publish; delete goes to the trash first', async () => {
  const { json: { id } } = await asAi('POST', 'pages', { title: 'Trang AI', slug: 'trang-ai', content_html: '<p>một</p><script>x()</script>' });
  assert.equal((await call('GET', '/trang-ai/')).status, 404);
  assert.deepEqual([(await page('trang-ai')).status, (await page('trang-ai')).content_html, (await page('trang-ai')).author], ['draft', '<p>một</p>', 'AI']);
  assert.equal((await asAi('PUT', `pages/${id}`, { content_html: '<p>hai</p>', meta_desc: 'mô tả' })).status, 200);
  assert.deepEqual([(await page('trang-ai')).status, (await page('trang-ai')).title, (await page('trang-ai')).meta_desc], ['draft', 'Trang AI', 'mô tả']);
  for (const status of ['trash', 'scheduled', 'x', '', null]) {
    assert.equal((await asAi('PUT', `pages/${id}`, { status })).status, 400);
    assert.equal((await asAi('POST', 'pages', { title: 'Sai', slug: 'sai', status, content_html: '<p>x</p>' })).status, 400);
  }
  assert.deepEqual([(await page('trang-ai')).status, await page('sai')], ['draft', undefined], 'an unknown status changes nothing');
  assert.equal((await asAi('PUT', `pages/${id}`, { status: 'published', slug: 'trang-moi' })).status, 200);
  assert.match((await call('GET', '/trang-moi/')).text, /hai/);
  assert.equal((await asAi('DELETE', `pages/${id}`)).status, 200);
  assert.equal((await asAi('DELETE', `pages/${id}`)).status, 409, 'sent twice by mistake');
  assert.equal((await asAi('PUT', `pages/${id}`, { title: 'x' })).status, 409);
  assert.equal((await asAi('PUT', `pages/${id}`, { status: 'draft' })).status, 200, 'back from the trash');
  await asAi('DELETE', `pages/${id}`);
  assert.equal((await asAi('DELETE', `pages/${id}?forever=1`)).status, 200);
  assert.equal(await page('trang-moi'), undefined);
  const post = await asAi('POST', 'pages', { type: 'post', title: 'Bài hẹn', status: 'scheduled', scheduled_at: '2099-01-01T00:00Z', content_html: '<p>x</p>' });
  assert.equal((await page(post.json.slug)).status, 'scheduled');
});

test('the AI edits the menu, site map, redirects, icon and pictures', async () => {
  for (const url of ['frame', 'site-map']) {
    const { json } = await asAi('GET', url);
    const body = url === 'frame' ? { frame: json.frame } : { items: json.items };
    assert.equal((await asAi('PUT', url, body)).status, 400, 'must have read the current one');
    assert.equal((await asAi('PUT', url, { ...body, rev: json.rev })).status, 200, url);
    assert.equal((await asAi('PUT', url, { ...body, rev: json.rev })).status, 409, 'someone saved in between');
  }
  assert.equal((await asAi('POST', 'redirections', { source_path: '/cu/', target_url: '/lien-he/' })).status, 201);
  const { json: { redirections: [rule] } } = await asAi('GET', 'redirections');
  assert.equal((await asAi('DELETE', `redirections/${rule.id}`)).status, 200);
  const png = (n) => { const b = Buffer.alloc(40); Buffer.from('89504e470d0a1a0a', 'hex').copy(b); b.writeUInt32BE(n, 16); b.writeUInt32BE(n, 20); return `data:image/png;base64,${b.toString('base64')}`; };
  assert.equal((await asAi('PUT', 'icon', { tab: png(192), phone: png(180) })).status, 200);
  assert.equal((await asAi('DELETE', 'icon')).status, 200);
  const { json: { url } } = await asAi('POST', 'media', { filename: 'a.png', dataUrl: png(8) });
  assert.equal((await asAi('PUT', 'media', { src: url, title: 'Tên' })).status, 200);
  assert.equal((await asAi('PUT', 'image-alts', { src: url, alt: 'mô tả', old_alt: '' })).status, 200);
  assert.equal((await asAi('DELETE', `media?src=${encodeURIComponent(url)}`)).status, 200);
});

test('a published page gets a suggestion unless the AI says to publish', async () => {
  const old = await page('gioi-thieu');
  assert.equal((await asAi('PUT', `pages/${old.id}`, { title: 'Khác', content_html: '<p>x</p>' })).status, 400);
  assert.equal((await asAi('PUT', `pages/${old.id}`, { content_html: '<script>x()</script>' })).status, 400);
  const { status, json: { suggestion } } = await asAi('PUT', `pages/${old.id}`, { content_html: '<p>đề xuất mới</p><script>x()</script>' });
  assert.equal(status, 202);
  assert.deepEqual(await page('gioi-thieu'), old);
  const url = `/gioi-thieu/?version=${suggestion}`;
  assert.ok(!(await call('GET', url)).text.includes('đề xuất mới'), 'visitors cannot open the preview');
  assert.match((await call('GET', url, undefined, { cookie: editor })).text, /đề xuất mới/);
  assert.ok(!(await call('GET', `/lien-he/?version=${suggestion}`, undefined, { cookie: editor })).text.includes('đề xuất mới'), 'not on another page');
  const [row] = (await asAdmin('GET', `/api/cms/versions/${old.id}`)).json.versions;
  assert.deepEqual([row.id, row.replaced_by], [suggestion, 'AI đề xuất']);
  assert.equal((await asAi('POST', `versions/${suggestion}`, {})).status, 200);
  assert.match((await call('GET', '/gioi-thieu/')).text, /đề xuất mới/);
  assert.equal((await page('gioi-thieu')).content_html, '<p>đề xuất mới</p>');
  assert.equal((await asAi('PUT', `pages/${old.id}`, { content_html: '<p>đăng ngay</p>', status: 'published' })).status, 200);
  assert.equal((await asAi('PUT', `pages/${old.id}`, { meta_title: 'Tiêu đề mới' })).status, 200);
  const now = await page('gioi-thieu');
  assert.deepEqual([now.status, now.content_html, now.meta_title, now.title], ['published', '<p>đăng ngay</p>', 'Tiêu đề mới', old.title]);
});

test('the console does the same, and a new key or "off" shuts the old one out', async () => {
  const home = path.join(dir, 'home'); fs.mkdirSync(home);
  const file = path.join(dir, 'a.html'); fs.writeFileSync(file, '<h1>Từ console</h1>');
  const png = path.join(dir, 'ảnh.png'); fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a', 'hex'));
  const run = (args, input = '') => new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, '../tools/ai.js'), 'local', ...args], { env: { ...process.env, HOME: home, USERPROFILE: home, TLV_LOCAL: base } },
      (e, out, err) => resolve({ code: e ? e.code : 0, out, err })).stdin.end(input);
  });
  assert.equal((await run(['login'], 'sai\n')).code, 1);
  assert.ok(!fs.existsSync(path.join(home, '.tlv-ai.json')), 'a wrong key is not kept');
  assert.equal((await run(['login'], `${key}\n`)).code, 0);
  assert.equal(fs.statSync(path.join(home, '.tlv-ai.json')).mode & 0o777, 0o600);
  assert.match((await run(['pages'])).out, /published\tpage\t\/lien-he\//);
  assert.match((await run(['image', png])).out, /^\/uploads\/anh-\w+\.png\n$/);
  assert.match((await run(['new', 'Từ console', '/tu-console/', file, '--meta-desc', 'mô tả'])).out, /Draft saved/);
  assert.equal((await page('tu-console')).meta_desc, 'mô tả');
  assert.match((await run(['update', '/lien-he/', file])).out, /Suggestion saved[\s\S]*\/lien-he\/\?version=\d+/);
  assert.match((await run(['get', '/tu-console/'])).out, /<h1>Từ console<\/h1>/);
  assert.equal((await run(['update', '/khong-co/', file])).code, 1);
  assert.match((await run(['set', '/tu-console/', '--status', 'published', '--title', 'Mới'])).out, /Saved/);
  assert.deepEqual([(await page('tu-console')).status, (await page('tu-console')).title], ['published', 'Mới']);
  fs.writeFileSync(file, '<h1>Bản hai</h1>');
  assert.match((await run(['update', '/tu-console/', file, '--publish'])).out, /Online now/);
  const [, version] = (await run(['history', '/tu-console/'])).out.match(/^(\d+)\t/);
  assert.equal((await run(['accept', version])).code, 0);
  assert.match((await page('tu-console')).content_html, /Từ console/);
  assert.match((await run(['api', 'GET', 'site-map'])).out, /"rev"/);
  assert.equal((await run(['delete', '/tu-console/'])).code, 0);
  assert.equal((await page('tu-console')).status, 'trash');

  const old = key;
  key = (await asAdmin('POST', '/api/ai/key')).json.key;
  assert.equal((await call('GET', '/api/ai/pages', undefined, { 'x-ai-key': old })).status, 401);
  assert.equal((await asAi('GET', 'pages')).status, 200);
  await asAdmin('DELETE', '/api/ai/key');
  assert.equal((await asAi('GET', 'pages')).status, 401);
  assert.equal((await run(['pages'])).code, 1);
});
