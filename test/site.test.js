const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { openDb, backup, listBackups } = require('../server/db');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-test-'));
let server, base, admin, editor;
const NESTED = 'dich-vu-them/dich-vu-cho-thue-giuong-benh-tai-nha';

async function call(method, url, { cookie, body, origin } = {}) {
  const r = await fetch(base + url, {
    method, redirect: 'manual', body: body && JSON.stringify(body),
    headers: { ...(cookie && { cookie }), ...(body && { 'Content-Type': 'application/json' }), ...(origin && { origin }) },
  });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { /* a page */ }
  return { status: r.status, headers: r.headers, text, json, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const page = async (slug) => (await call('GET', '/api/cms/pages', { cookie: admin })).json.pages.find((p) => p.slug === slug);

before(async () => {
  server = createServer({ dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'), backupsDir: path.join(dir, 'backups') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const session = await call('GET', '/api/auth/session');
  assert.equal(session.status, 401);
  assert.equal(session.json.setup, true, 'a new database has no accounts');
  assert.equal((await call('POST', '/api/auth/setup', { body: { username: 'chu', password: 'short' } })).status, 400);
  admin = (await call('POST', '/api/auth/setup', { body: { username: 'chu', password: 'mat-khau-dai-1' } })).cookie;
  assert.equal((await call('POST', '/api/auth/setup', { body: { username: 'ke-gian', password: 'mat-khau-dai-2' } })).status, 403);
  assert.equal((await call('POST', '/api/cms/users', { cookie: admin, body: { username: 'bien-tap', password: 'mat-khau-dai-3', role: 'editor' } })).status, 201);
  editor = (await call('POST', '/api/auth/login', { body: { username: 'bien-tap', password: 'mat-khau-dai-3' } })).cookie;
  // Pages this copy does not ship: the news list, and one in a folder with a background picture.
  for (const [slug, title, style] of [['tin-tuc', 'Tin tức', ''], [NESTED, 'Trang mẫu', ` style="background-image:url('/img/home/nut-zalo-oa.webp')"`]]) {
    assert.equal((await call('POST', '/api/cms/pages', { cookie: admin, body: { title, slug, content_html: `<section${style}><h1>${title}</h1><ul class="news"></ul></section>` } })).status, 201);
  }
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('SITE_PASSWORD closes the whole site, admin and API included', async () => {
  process.env.SITE_PASSWORD = 'mật khẩu: thử';
  try {
    const get = async (url, pass) => (await fetch(base + url, { headers: pass ? { authorization: `Basic ${Buffer.from(`ai:${pass}`).toString('base64')}` } : {} })).status;
    for (const url of ['/', '/login.html', '/css/site.css', '/api/auth/session', '/robots.txt']) assert.equal(await get(url), 401, url);
    assert.equal(await get('/', 'sai'), 401);
    assert.equal(await get('/', 'mật khẩu: thử'), 200);
  } finally { delete process.env.SITE_PASSWORD; }
});

test('an Admin changes the website icon and puts the original back', async () => {
  const png = (w, h = w) => { const b = Buffer.alloc(40, w % 251); Buffer.from('89504e470d0a1a0a', 'hex').copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const url = (b) => `data:image/png;base64,${b.toString('base64')}`;
  const put = (body, cookie = admin) => call('PUT', '/api/icon', { cookie, body });
  const get = async (src) => Buffer.from(await (await fetch(base + src)).arrayBuffer());
  const links = async (page) => [...(await call('GET', page)).text.matchAll(/<link rel="(?:apple-touch-)?icon"[^>]* href="([^"]+)"/g)].map((m) => m[1]);
  const [before, original] = [await links('/'), await get('/img/favicon.png')];
  const good = { tab: url(png(192)), phone: url(png(180)) };
  assert.equal((await call('PUT', '/api/icon', { body: good })).status, 401);
  assert.equal((await put(good, editor)).status, 403);
  for (const bad of [{}, { tab: good.tab }, { ...good, tab: url(png(192, 100)) }, { ...good, phone: `data:image/png;base64,${Buffer.from('<svg onload="x()"></svg><!-- long enough -->').toString('base64')}` }]) assert.equal((await put(bad)).status, 400);
  assert.deepEqual(await links('/'), before);
  assert.equal((await put(good)).status, 200);
  for (const page of ['/', '/login.html', '/khong-co/']) {
    const now = await links(page);
    assert.ok(now.length === 2 && !now.some((l) => before.includes(l)), 'a new address, so browsers load the new icon');
    assert.deepEqual([await get(now[0]), await get(now[1])], [png(192), png(180)]);
  }
  assert.equal((await call('DELETE', '/api/icon', { cookie: admin })).status, 200);
  assert.deepEqual(await links('/'), before);
  assert.deepEqual(await get('/img/favicon.png'), original);
});

test('visitors get the pages, redirects and a real 404', async () => {
  const home = await call('GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.text, /<link rel="canonical" href="https:\/\/tangleviet\.vn\/">/);
  assert.match(home.headers.get('x-robots-tag'), /noindex/);
  for (const { text } of [home, await call('GET', '/login.html'), await call('GET', '/web-admin.html', { cookie: admin }), await call('GET', '/ux-builder.html', { cookie: admin })]) {
    const icons = [...text.matchAll(/<link rel="(?:apple-touch-)?icon"[^>]* href="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(icons.length, 2);
    for (const icon of icons) assert.equal((await fetch(base + icon)).headers.get('content-type'), 'image/png', icon);
  }
  assert.equal((await call('GET', '/goi-tang-le-tieu-chuan-39-trieu/')).status, 200);
  assert.equal((await call('GET', '/goi-tang-le-tieu-chuan-39-trieu')).headers.get('location'), '/goi-tang-le-tieu-chuan-39-trieu/');
  assert.equal((await call('GET', '/trang-chu/')).headers.get('location'), '/');
  const missing = await call('GET', '/khong-co/');
  assert.equal(missing.status, 404);
  assert.match(missing.text, /chưa sẵn sàng[\s\S]*tel:0868037040/);
  assert.match(missing.text, /href="\/tin-tuc\/"/, 'the menu stays');
});

test('every published page in the menu opens with its files; the rest say they are not available', async () => {
  const menu = (await call('GET', '/')).text.match(/<nav[\s\S]*?<\/nav>/)[0];
  const urls = ['/', '/gioi-thieu/', ...[...menu.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1])];
  assert.equal(new Set(urls).size, 23);
  const published = (await call('GET', '/api/cms/pages', { cookie: admin })).json.pages.filter((p) => p.status === 'published').map((p) => (p.slug === 'trang-chu' ? '/' : `/${p.slug}/`));
  assert.equal(urls.filter((url) => published.includes(url)).length, 8);
  for (const url of urls) {
    const { status, text } = await call('GET', url);
    if (!published.includes(url)) { assert.equal(status, 404, url); assert.match(text, /chưa sẵn sàng/); continue; }
    assert.equal(status, 200, url);
    assert.equal(text.match(/<h1[ >]/g)?.length, 1, `one main heading: ${url}`);
    const files = new Set([...text.matchAll(/(?:src|href|data-zoom)="(\/(?:img|css|js|fonts)\/[^"]+)"/g)].map((m) => m[1]));
    assert.ok(files.size > 5);
    for (const f of files) assert.equal((await fetch(base + f, { method: 'HEAD' })).status, 200, f);
  }
});

test('the admin site map has every page under review and every menu link, once', async () => {
  const paths = [];
  (function walk(items) { for (const [, url, children = []] of items) { paths.push(url); walk(children); } })(require('../admin/js/site-map'));
  assert.equal(new Set(paths).size, paths.length);
  const review = [...fs.readFileSync(path.join(__dirname, '../docs/page-review.md'), 'utf8').matchAll(/\]\(https:\/\/tangleviet\.vn(\/[^)]*)\)/g)].map((m) => m[1]);
  const linked = [...(await call('GET', '/khong-co/')).text.matchAll(/<a[^>]* href="(\/[^"]*)"/g)].map((m) => m[1]);
  assert.ok(review.length > 30 && linked.length > 20);
  for (const url of [...review, ...linked]) assert.ok(paths.includes(url), url);
});

test('the site structure can be changed, is checked, and follows a page that gets a new address', async () => {
  const get = async () => (await call('GET', '/api/cms/site-map', { cookie: editor })).json;
  const put = (items, rev) => call('PUT', '/api/cms/site-map', { cookie: editor, body: { items, rev } });
  assert.equal((await call('GET', '/api/cms/site-map')).status, 401);
  const first = await get();
  assert.deepEqual([first.rev, first.items[0]], [0, ['Trang chủ', '/']]);
  const { id } = (await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Sơ đồ thử' } })).json;
  const items = [['Trang chủ', '/', []], ['Nhóm <b>', '/nhom/', [['Thử', '/so-do-thu/']]], ['Ngoài', 'https://example.com/a?b=1']];
  assert.equal((await put(items, 0)).status, 200);
  assert.deepEqual((await get()).items, [['Trang chủ', '/'], ['Nhóm b', '/nhom/', [['Thử', '/so-do-thu/']]], ['Ngoài', 'https://example.com/a?b=1']]);
  assert.equal((await put(items, 0)).status, 409, 'someone else saved in between');
  for (const bad of [[['a', '/x/'], ['b', '/x/']], [['a', 'javascript:x']], [['a', '//evil.example']], [['', '/x/']], 'x', [null]]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Sơ đồ thử', slug: 'so-do-moi' } });
  assert.deepEqual((await get()).items[1][2], [['Thử', '/so-do-moi/']]);
  assert.equal((await call('GET', '/so-do-thu/')).headers.get('location'), '/so-do-moi/');
});

test('the menu and footer are checked, reach every page and post at once, and follow a new page address', async () => {
  const get = async () => (await call('GET', '/api/cms/frame', { cookie: editor })).json;
  const put = (frame, rev) => call('PUT', '/api/cms/frame', { cookie: editor, body: { frame, rev } });
  assert.equal((await call('GET', '/api/cms/frame')).status, 401);
  const { frame, rev, previous } = await get();
  assert.deepEqual([rev, previous], [0, null]);
  const { id } = (await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Khung thử' } })).json;
  await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Bài khung', type: 'post', content_html: '<p>a</p>' } });

  const changed = structuredClone(frame);
  changed.menu[2][2] = [['Mục <b>mới</b>', '/khung-thu/']];
  Object.assign(changed, { hotline: '0909 123 456', about: 'Một **hai** <i>' });
  assert.equal((await put(changed, 0)).status, 200);
  for (const url of ['/', '/gioi-thieu/', '/tin-tuc/bai-khung/', '/khong-co/']) {
    const { text } = await call('GET', url);
    assert.equal(text.split('Mục &lt;b&gt;mới&lt;/b&gt;').length, 3, `${url}: in the menu, and in the footer column that follows it`);
    assert.match(text, /class="btn call" href="tel:0909123456">0909 123 456</);
    assert.match(text, /<p>Một <strong>hai<\/strong> &lt;i&gt;<\/p>/);
    assert.doesNotMatch(text.match(/<footer[\s\S]*/)[0], /0868037040|nut-goi/, 'the call picture shows the old number');
  }
  assert.equal((await put(changed, 0)).status, 409, 'someone else saved in between');

  const bad = (edit) => { const f = structuredClone(frame); edit(f); return put(f); };
  for (const edit of [(f) => { f.menu = []; }, (f) => { f.menu[0][0] = ''; }, (f) => { f.menu[3][1] = ''; }, (f) => { f.support[0][1] = 'javascript:x'; }, (f) => { f.support[0][1] = '//evil.example'; },
    (f) => { f.hotline = 'x"'; }, (f) => { f.email = 'x'; }, (f) => { f.social[0][1] = 'javascript:x'; }]) assert.equal((await bad(edit)).status, 400, String(edit));
  assert.equal((await call('PUT', '/api/cms/frame', { cookie: editor, body: {} })).status, 400);
  const draft = await call('POST', '/api/cms/frame', { cookie: editor, body: { menu: [['', 'javascript:x']] } });
  assert.equal(draft.status, 200, 'the preview accepts unfinished entries');
  assert.doesNotMatch(draft.json.html, /javascript:/);

  await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Khung thử', slug: 'khung-moi' } });
  assert.deepEqual((await get()).frame.menu[2][2], [['Mục <b>mới</b>', '/khung-moi/']]);
  assert.equal((await put(frame)).status, 200);
  assert.deepEqual((await get()).frame, frame);
});

test('the menu and footer keep only known looks, and draw them', async () => {
  const save = (frame) => call('PUT', '/api/cms/frame', { cookie: editor, body: { frame } });
  const { frame } = (await call('GET', '/api/cms/frame', { cookie: editor })).json;
  assert.doesNotMatch((await call('GET', '/')).text, /frame-style/);
  const styled = structuredClone(frame);
  styled.styles = { menu: { fontSize: 18, gap: 30, color: 'red;}body{display:none' }, call: { background: '#123456', show: 'hidden' }, form: { show: 'hidden' }, other: { fontSize: 12 } };
  styled.menu[4] = ['Liên hệ', '/lien-he/', [], { background: '#FF6D29', fontSize: 900, show: 'desktop', x: '"><script>' }];
  assert.equal((await save(styled)).status, 200);
  const saved = (await call('GET', '/api/cms/frame', { cookie: editor })).json.frame;
  assert.deepEqual(saved.styles, { menu: { fontSize: 18, gap: 30 }, call: { background: '#123456', show: 'hidden' }, form: { show: 'hidden' } });
  assert.deepEqual(saved.menu[4], ['Liên hệ', '/lien-he/', [], { background: '#FF6D29', show: 'desktop' }]);
  const { text } = await call('GET', '/gioi-thieu/');
  assert.match(text, /nav > ul > li > :first-child\{font-size:18px\}/);
  assert.match(text, /\.btn\.call\{display:none!important\}/);
  assert.match(text, /repeat\(3,1fr\)/);
  assert.match(text, /<li class="ux-only-desktop"><a href="\/lien-he\/" style="background:#FF6D29;border-color:#FF6D29;padding-inline:14px">Liên hệ<\/a><\/li>/);
  assert.equal((await save(frame)).status, 200);
});

test('the footer can be replaced by own code, and pictures in it cannot be deleted', async () => {
  const save = (frame) => call('PUT', '/api/cms/frame', { cookie: editor, body: { frame } });
  const { frame } = (await call('GET', '/api/cms/frame', { cookie: editor })).json;
  const { id } = (await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Chân thử' } })).json;
  const src = '/img/home/nut-goi.webp';
  assert.equal((await save({ ...frame, footerHtml: `<footer onclick="x()"><script>x()</script><a href="/chan-thu/">Mới</a><img src="${src}"></footer>` })).status, 200);
  await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Chân thử', slug: 'chan-moi' } });
  const { text } = await call('GET', '/lien-he/');
  assert.match(text, /<\/main>\s*<footer data-removed="x\(\)"><a href="\/chan-moi\/">Mới<\/a>/);
  assert.doesNotMatch(text, /site-foot/);
  const refused = await call('DELETE', `/api/cms/media?src=${src}`, { cookie: editor });
  assert.equal(refused.status, 409);
  assert.match(refused.json.error, /Menu và footer/);
  assert.equal((await save({ ...frame, footerHtml: 'x'.repeat(200001) })).status, 400);
  assert.equal((await save(frame)).status, 200);
  assert.match((await call('GET', '/lien-he/')).text, /<footer class="site-foot">/);
});

test('an older database gets the missing pages once, keeping edits and deletions', () => {
  const file = path.join(dir, 'old.db');
  let db = openDb(file);
  db.run("DELETE FROM cms_pages WHERE slug = 'lien-he'");
  db.run("UPDATE cms_pages SET content_html = 'đã sửa' WHERE slug = 'trang-chu'");
  db.close(); db = openDb(file);
  assert.equal(db.get("SELECT id FROM cms_pages WHERE slug = 'lien-he'"), undefined, 'a deleted page stays deleted');
  db.run('PRAGMA user_version = 0');
  db.close(); db = openDb(file);
  assert.ok(db.get("SELECT id FROM cms_pages WHERE slug = 'lien-he'"));
  assert.equal(db.get("SELECT content_html c FROM cms_pages WHERE slug = 'trang-chu'").c, 'đã sửa');
  db.close();
});

test('private files and unknown content are not served', async () => {
  for (const url of ['/tangleviet.db', '/server.js', '/package.json', '/css/..%2f..%2fserver.js', '/uploads/..%2ftest.db', '/admin/web-admin.html', '/admin/..%2fserver.js']) {
    assert.equal((await call('GET', url)).status, 404, url);
  }
});

test('the content API needs a login', async () => {
  for (const r of ['overview', 'pages', 'media', 'redirections', 'users']) {
    assert.equal((await call('GET', `/api/cms/${r}`)).status, 401, r);
    assert.equal((await call('GET', `/api/cms/${r}`, { cookie: `tlv_session=${'0'.repeat(64)}` })).status, 401, r);
  }
  assert.equal((await call('PUT', '/api/cms/page-build', { body: { html: 'x' } })).status, 401);
  assert.equal((await call('GET', '/web-admin.html')).headers.get('location'), '/login.html');
});

test('an Editor can edit content but not accounts or redirects', async () => {
  assert.equal((await call('GET', '/api/cms/pages', { cookie: editor })).status, 200);
  for (const r of ['users', 'redirections']) assert.equal((await call('GET', `/api/cms/${r}`, { cookie: editor })).status, 403);
  assert.equal((await call('POST', '/api/cms/users', { cookie: editor, body: { username: 'moi', password: 'mat-khau-dai-9', role: 'super_admin' } })).status, 403);
});

test('requests from other websites are refused', async () => {
  assert.equal((await call('POST', '/api/cms/pages', { cookie: admin, origin: 'https://evil.example', body: { title: 'x' } })).status, 403);
});

test('publishing changes the page, removes scripts, and can be reset', async () => {
  const original = (await page('trang-chu')).content_html;
  const html = '<section><h1>Bản mới</h1><script>x()</script><scr<script></script>ipt>y()</script><img src="/a.png" onerror="z()"></section>';
  assert.equal((await call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: '/', html } })).status, 200);
  const saved = (await page('trang-chu')).content_html;
  assert.match(saved, /Bản mới/);
  await call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: '/', html: '<h1>x</h1><p><img alt=">" src="/a.png" onerror="z()"></p>' } });
  assert.doesNotMatch((await page('trang-chu')).content_html, /\sonerror/, 'a > inside an attribute does not hide the rest');
  await call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: '/', html } });
  assert.doesNotMatch(saved, /<script|\sonerror/i);
  assert.match((await call('GET', '/')).text, /Bản mới/);
  assert.equal((await call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: '/', html: ' ' } })).status, 400);
  assert.equal((await call('DELETE', '/api/cms/page-build?path=/', { cookie: editor })).status, 200);
  assert.equal((await page('trang-chu')).content_html, original);
});

test('new pages: drafts stay private, renaming keeps the old address working', async () => {
  const made = await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Dịch vụ An Táng', status: 'draft', content_html: '<section>Nội dung</section>' } });
  assert.equal(made.json.slug, 'dich-vu-an-tang');
  assert.equal((await call('GET', `/${made.json.slug}/`)).status, 404);
  assert.equal((await call('GET', `/${made.json.slug}/`, { cookie: editor })).status, 200);
  await call('PUT', `/api/cms/pages/${made.json.id}`, { cookie: editor, body: { title: 'An táng', slug: 'an-tang', status: 'published' } });
  assert.match((await call('GET', '/an-tang/')).text, /Nội dung/);
  assert.equal((await call('GET', `/${made.json.slug}/`)).headers.get('location'), '/an-tang/');
  assert.equal((await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'x', slug: 'an-tang' } })).status, 409);
  assert.equal((await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'x', slug: 'api/cms' } })).status, 400);
  assert.equal((await call('DELETE', `/api/cms/pages/${(await page('trang-chu')).id}`, { cookie: admin })).status, 400);
});

test('the home page cannot be unpublished', async () => {
  const { id, title } = await page('trang-chu');
  assert.equal((await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title, status: 'draft' } })).status, 400);
  assert.equal((await call('GET', '/')).status, 200);
});

test('a save based on an old copy is refused until confirmed', async () => {
  const { rev } = await page('lien-he');
  const save = (html, r) => call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: '/lien-he/', html, rev: r } });
  assert.match((await call('GET', '/lien-he/?ux_builder=1', { cookie: editor })).text, new RegExp(`data-rev="${rev}"`));
  assert.equal((await save('<h1>Một</h1>', rev)).status, 200);
  const late = await save('<h1>Hai</h1>', rev);
  assert.deepEqual([late.status, late.json.conflict], [409, true]);
  const { id, title } = await page('lien-he');
  assert.equal((await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title, rev } })).status, 409);
  assert.match((await page('lien-he')).content_html, /Một/);
  assert.equal((await save('<h1>Hai</h1>')).status, 200);
});

test('earlier versions can be put back, also after the address changed', async () => {
  const { json: { id } } = await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'Phiên bản', content_html: '<p>đầu tiên</p>' } });
  await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Phiên bản', slug: 'phien-ban-moi', content_html: '<p>thứ hai</p>' } });
  const { versions } = (await call('GET', `/api/cms/versions/${id}`, { cookie: editor })).json;
  assert.deepEqual(versions.map((v) => [v.start, v.words, v.replaced_by]), [['đầu tiên', 2, 'bien-tap']]);
  assert.equal((await call('POST', `/api/cms/versions/${versions[0].id}`, { cookie: editor, body: {} })).status, 200);
  assert.equal((await page('phien-ban-moi')).content_html, '<p>đầu tiên</p>');
  assert.equal((await call('GET', `/api/cms/versions/${id}`, { cookie: editor })).json.versions[0].start, 'thứ hai');
});

test('news list: page numbers stay short', () => {
  const { newsBody } = require('../server/blog');
  const numbers = (count, page) => {
    const posts = Array.from({ length: count * 9 + 5 }, (_, i) => ({ slug: `tin-tuc/b${i}`, title: `Bài ${i}`, content_html: '<p>x</p>', meta_desc: '', featured_image: '', topic: '', updated_at: '2026-12-31 00:00:00' }));
    return (/<ul class="blog-pager">(.*?)<\/ul>/.exec(newsBody('<ul class="news"></ul>', posts, new URLSearchParams({ trang: page })))?.[1] || '').replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' ');
  };
  assert.deepEqual([numbers(1, 1), numbers(3, 2), numbers(31, 1), numbers(31, 3), numbers(31, 15), numbers(31, 31)],
    ['', '← 1 2 3 →', '1 2 … 31 →', '← 1 2 3 4 … 31 →', '← 1 … 14 15 16 … 31 →', '← 1 … 30 31']);
});

test('posts: address, page, news list, sitemap, picture and trash', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  const { url: image, name } = (await call('POST', '/api/cms/media', { cookie: editor, body: { filename: 'bia.png', dataUrl: `data:image/png;base64,${png}` } })).json;
  const fields = { type: 'post', title: 'Chi phí <b>tang lễ', content_html: '<p>Nội dung &amp; bài</p>', featured_image: image };
  const made = await call('POST', '/api/cms/pages', { cookie: editor, body: { ...fields, status: 'draft' } });
  assert.equal(made.json.slug, 'tin-tuc/chi-phi-btang-le');
  const url = `/${made.json.slug}/`;
  const seen = async () => [(await call('GET', url)).status, (await call('GET', '/tin-tuc/')).text.includes(`href="${url}"`), (await call('GET', '/sitemap.xml')).text.includes(`${url}</loc>`)];
  assert.deepEqual(await seen(), [404, false, false]);
  const { id, rev } = made.json;
  assert.equal((await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { ...fields, rev, status: 'published' } })).status, 200);
  assert.deepEqual(await seen(), [200, true, true]);
  const { text } = await call('GET', url);
  assert.equal(text.match(/<h1[ >]/g).length, 1);
  assert.ok(text.includes(`og:image" content="https://tangleviet.vn${image}"`));
  assert.match((await call('GET', '/tin-tuc/')).text, /<p>Nội dung &amp; bài<\/p>/);
  assert.ok(!(await call('GET', '/tin-tuc/?ux_builder=1', { cookie: editor })).text.includes(`href="${url}"`), 'the page builder must not save the cards into the page');
  assert.equal((await call('PUT', '/api/cms/page-build', { cookie: editor, body: { page_path: url, html: '<p>x</p>' } })).status, 404);
  assert.equal((await call('DELETE', `/api/cms/media?src=${image}`, { cookie: editor })).status, 409);
  assert.equal((await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { ...fields, featured_image: 'https://example.com/a.png' } })).status, 400);

  const save = (body) => call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: fields.title, ...body } });
  assert.equal((await save({ topic: 'la' })).status, 400);
  assert.equal((await save({ topic: 'nha-tang-le' })).status, 200);
  await save({ meta_desc: 'x' });
  assert.equal((await page(made.json.slug)).topic, 'nha-tang-le', 'saving without a topic keeps it');
  assert.ok((await call('GET', '/tin-tuc/?chu-de=nha-tang-le')).text.split('class="blog-grid"')[1].includes(`href="${url}"`));

  await call('DELETE', `/api/cms/pages/${id}`, { cookie: editor });
  assert.deepEqual(await seen(), [404, false, false]);
  assert.equal((await call('GET', url, { cookie: editor })).status, 404);
  assert.match((await call('POST', '/api/cms/pages', { cookie: editor, body: { title: 'x', slug: made.json.slug } })).json.error, /Thùng rác/);
  await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Chi phí', status: 'draft' } });
  assert.equal((await page(made.json.slug)).status, 'draft');
  await call('DELETE', `/api/cms/pages/${id}`, { cookie: editor });
  await call('DELETE', `/api/cms/pages/${id}`, { cookie: editor });
  assert.equal(await page(made.json.slug), undefined);
});

test('news page: topics, page numbers, old cards after new posts; a post is shown as written', () => {
  const { newsBody, postBody } = require('../server/blog');
  const old = '<h1>Tin tức</h1><ul class="news"><li class="card"><a href="/tin-tuc/cu/"><img src="/img/a.webp"><h2>Hướng dẫn tẩm liệm</h2></a><p>Cũ</p></li></ul><p>Cuối trang</p>';
  const post = (i, title) => ({ slug: `tin-tuc/bai-${i}`, title, content_html: '<p>Giữ $& {{title}}</p>', meta_desc: '', featured_image: '', published_at: '2026-12-31 18:00:00' });
  const posts = Array.from({ length: 20 }, (_, i) => post(i, `Chi phí ${i} <b>`));
  const show = (query, list = posts) => newsBody(old, list, new URLSearchParams(query));
  const links = (html) => html.split('class="blog-grid"')[1].match(/<h3>/g).length;
  assert.match(show(''), /<h1>Tin tức<\/h1>[\s\S]*01\/01\/2027[\s\S]*<p>Cuối trang<\/p>/, 'the date is Vietnam time');
  assert.ok(show('').includes('Chi phí 0 &lt;b&gt;') && !show('').includes('0 <b>'));
  assert.deepEqual([links(show('')), links(show('trang=2')), links(show('trang=99')), links(show('trang=x')), links(show('chu-de=thu-tuc')), links(show('', []))], [9, 7, 7, 9, 1, 1]);
  assert.ok(show('trang=2').includes('href="/tin-tuc/cu/"') && !show('trang=2').includes('class="blog-top"'));
  assert.equal(links(show('chu-de=bao-chi', [{ ...post(1, 'Chi phí'), topic: 'bao-chi' }, post(2, 'Chi phí')])), 1, 'a chosen topic wins over the title');
  assert.equal(newsBody('<p>x</p>', [], new URLSearchParams()), '<p>x</p>');
  const html = postBody(posts[0], old, posts, { hotline: '0868 037 040', formTitle: 'Đăng ký', social: [] });
  assert.ok(html.includes('<p>Giữ $& {{title}}</p>'));
  assert.ok(!html.includes('href="/tin-tuc/bai-0/"'), 'a post does not recommend itself');
  assert.ok(!html.includes('undefined'));
  const related = html.split('class="post-related"')[1].split('</section>')[0];
  assert.deepEqual([related.match(/<li>/g).length, related.includes('<img')], [5, false]);
});

test('a database from before posts gets the new columns; backups hold everything', () => {
  const file = path.join(dir, 'v1.db');
  const { DatabaseSync } = require('node:sqlite');
  const v1 = new DatabaseSync(file);
  v1.exec("CREATE TABLE cms_pages (id INTEGER PRIMARY KEY, title TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, content_html TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'published', author TEXT, seo_keyword TEXT DEFAULT '', meta_title TEXT DEFAULT '', meta_desc TEXT DEFAULT '', seo_score INTEGER DEFAULT 0, schema_type TEXT DEFAULT 'WebPage', updated_at TEXT DEFAULT CURRENT_TIMESTAMP); INSERT INTO cms_pages (title, slug, content_html) VALUES ('Cũ', 'cu', 'giữ nguyên'); PRAGMA user_version = 1");
  v1.close();
  const kept = path.join(dir, 'before');
  const db = openDb(file, kept);
  assert.deepEqual({ ...db.get('SELECT type, content_html, rev FROM cms_pages') }, { type: 'page', content_html: 'giữ nguyên', rev: 0 });
  const [copyName, ...others] = fs.readdirSync(kept);
  assert.match(copyName, /^before-update-.*\.db$/);
  assert.equal(others.length, 0);
  const old = new DatabaseSync(path.join(kept, copyName));
  assert.ok(!old.prepare('PRAGMA table_info(cms_pages)').all().some((c) => c.name === 'type'), 'the copy is from before the change');
  old.close();
  openDb(file, kept).close();
  assert.equal(fs.readdirSync(kept).length, 1, 'no copy when nothing changes');
  const [backups, uploads] = [path.join(dir, 'b2'), path.join(dir, 'u2')];
  fs.mkdirSync(uploads); fs.writeFileSync(path.join(uploads, 'a.png'), 'x');
  fs.mkdirSync(backups);
  for (let i = 10; i < 26; i++) fs.writeFileSync(path.join(backups, `tangleviet-2020-01-${i}.db`), '');
  backup(db, backups, uploads);
  backup(db, backups, uploads);
  db.close();
  assert.equal(listBackups(backups).length, 14);
  assert.ok(fs.existsSync(path.join(backups, 'uploads/a.png')));
  const copy = new DatabaseSync(path.join(backups, listBackups(backups).at(-1)));
  assert.equal(copy.prepare('SELECT content_html c FROM cms_pages').get().c, 'giữ nguyên');
  copy.close();
});

test('only real pictures can be uploaded', async () => {
  const send = (filename, data) => call('POST', '/api/cms/media', { cookie: editor, body: { filename, dataUrl: `data:image/png;base64,${data.toString('base64')}` } });
  assert.equal((await send('a.png', Buffer.from('<svg onload="x()">'))).status, 400);
  const ok = await send('../../Ảnh đẹp.html', fs.readFileSync(path.join(__dirname, '../public/img/favicon.png')));
  assert.match(ok.json.url, /^\/uploads\/anh-dep-[a-z0-9]+\.png$/);
  assert.equal((await call('GET', ok.json.url)).headers.get('content-type'), 'image/png');
});

test('the library lists every picture the pages use', async () => {
  const urls = new Set((await call('GET', '/api/cms/media', { cookie: admin })).json.files.map((f) => f.url));
  const { pages } = (await call('GET', '/api/cms/pages', { cookie: admin })).json;
  const used = pages.flatMap((p) => p.content_html.match(/\/(?:img|uploads)\/[^"')\s]+\.(?:webp|png|jpg|gif)/g) || []);
  assert.ok(used.length > 50);
  for (const url of used) assert.ok(urls.has(url), url);
});

test('alternative text is edited in the library and saved on every page that uses that wording', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  const src = (await call('POST', '/api/cms/media', { cookie: editor, body: { filename: 'alt.png', dataUrl: `data:image/png;base64,${png}` } })).json.url;
  const file = async () => (await call('GET', '/api/cms/media', { cookie: editor })).json.files.find((f) => f.url === src);
  const put = (old_alt, alt, picture = src) => call('PUT', '/api/cms/image-alts', { cookie: editor, body: { src: picture, old_alt, alt } });

  assert.deepEqual((await file()).alts, [{ alt: '', pages: [] }]);
  assert.equal((await put('', 'Vòng hoa')).status, 200);
  assert.equal((await file()).alt, 'Vòng hoa', 'a picture no page uses keeps its text for the page builder');

  const make = (title, html) => call('POST', '/api/cms/pages', { cookie: editor, body: { title, content_html: html } });
  await make('Alt một', `<section><img src="${src}" alt="" width="5"><img src="${src}" alt="Cũ"></section>`);
  await make('Alt hai', `<section><img src="${src}" alt=""></section>`);
  assert.deepEqual((await file()).alts, [{ alt: '', pages: ['Alt một', 'Alt hai'] }, { alt: 'Cũ', pages: ['Alt một'] }]);
  assert.equal((await put('', 'Hoa & nến $& "trắng" <b onload=x>')).status, 200);
  assert.deepEqual((await file()).alts.map((w) => [w.alt, w.pages.length]), [['Hoa & nến $& ”trắng” b onload=x', 2], ['Cũ', 1]]);
  const html = (await page('alt-mot')).content_html.replaceAll(src, 'SRC');
  assert.match(html, /^<section><img alt="Hoa &amp; nến \$&amp; [^<>]*" src="SRC" width="5"><img src="SRC" alt="Cũ"><\/section>$/);
  assert.equal((await put('không có', 'Lại')).status, 409);
  assert.equal((await put('', 'x', 'https://example.com/a.png')).status, 400);
});

test('picture title, caption and description are saved, and go when the picture is deleted', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  const { url: src } = (await call('POST', '/api/cms/media', { cookie: editor, body: { filename: 'chi-tiet.png', dataUrl: `data:image/png;base64,${png}` } })).json;
  const info = async (url) => { const f = (await call('GET', '/api/cms/media', { cookie: editor })).json.files.find((x) => x.url === url); return f && [f.title, f.caption, f.description, f.uploaded_by]; };
  const put = (body) => call('PUT', '/api/cms/media', { cookie: editor, body });
  assert.deepEqual(await info(src), ['', '', '', 'bien-tap']);
  assert.equal((await put({ src, title: 'Bàn thờ <b>', caption: 'Gói & hoa', description: 'dòng 1\ndòng 2' })).status, 200);
  assert.deepEqual(await info(src), ['Bàn thờ b', 'Gói & hoa', 'dòng 1\ndòng 2', 'bien-tap'], 'saving keeps who uploaded it');
  assert.equal((await put({ src: '/img/logo.webp', title: 'Logo' })).status, 200);
  assert.equal((await info('/img/logo.webp'))[0], 'Logo');
  assert.equal((await put({ src: '/uploads/khong-co.png', title: 'x' })).status, 404);
  assert.equal((await call('DELETE', `/api/cms/media?src=${src}`, { cookie: editor })).status, 200);
  assert.equal((await put({ src, title: 'x' })).status, 404);
});

test('pictures that come with the website can be deleted from the library and brought back, but not while in use', async () => {
  const list = async (q = '') => (await call('GET', `/api/cms/media${q}`, { cookie: editor })).json.files.map((f) => f.url);
  const del = (src) => call('DELETE', `/api/cms/media?src=${encodeURIComponent(src)}`, { cookie: editor });
  const { pages } = (await call('GET', '/api/cms/pages', { cookie: admin })).json;
  const all = await list();
  const spare = all.find((u) => u.startsWith('/img/') && !pages.some((p) => p.content_html.includes(u)) && !/logo|icon|nut-|bo-cong/.test(u));
  const inUse = all.find((u) => u.startsWith('/img/') && pages.some((p) => p.content_html.includes(u)));
  assert.equal((await del(spare)).status, 200);
  assert.deepEqual([(await list()).includes(spare), await list('?removed=1')], [false, [spare]]);
  assert.equal((await fetch(base + spare)).status, 200, 'the file itself stays');
  assert.equal((await call('PUT', '/api/cms/media', { cookie: editor, body: { src: spare, restore: true } })).status, 200);
  assert.ok((await list()).includes(spare));
  const refused = await del(inUse);
  const background = pages.flatMap((p) => p.content_html.match(/\/img\/[^"')\s]+(?=['"]?\))/g) || [])[0];
  assert.ok((await call('GET', '/api/cms/media', { cookie: editor })).json.files.find((f) => f.url === background).alts[0].pages.length, 'a background counts as used');
  assert.equal(refused.status, 409);
  assert.match(refused.json.error, /đang được dùng ở: ./);
  assert.match((await del('/img/logo.webp')).json.error, /Khung chung/);
  assert.equal((await del('/img/../server.js')).status, 404);
});

test('a scheduled post stays private until its time, then is published for the first visitor', async () => {
  const soon = new Date(Date.now() + 2000).toISOString();
  const add = (body) => call('POST', '/api/cms/pages', { cookie: editor, body: { type: 'post', status: 'scheduled', content_html: '<p>Hẹn</p>', ...body } });
  assert.equal((await add({ title: 'Quá giờ', scheduled_at: '2020-01-01T00:00:00Z' })).status, 400);
  assert.equal((await add({ title: 'Không giờ' })).status, 400);
  const { id, rev } = (await add({ title: 'Bài hẹn giờ', scheduled_at: soon })).json;
  const url = '/tin-tuc/bai-hen-gio/';
  assert.equal((await call('GET', url)).status, 404);
  assert.equal((await call('GET', url, { cookie: editor })).status, 200, 'staff can look at it first');
  assert.ok(!(await call('GET', '/sitemap.xml')).text.includes(url));
  assert.equal((await call('PUT', `/api/cms/pages/${id}`, { cookie: editor, body: { title: 'Bài hẹn giờ', rev } })).status, 200);
  assert.equal((await page('tin-tuc/bai-hen-gio')).status, 'scheduled', 'an edit keeps the schedule');
  const { id: cancelled } = (await add({ title: 'Hủy hẹn', scheduled_at: soon })).json;
  await call('PUT', `/api/cms/pages/${cancelled}`, { cookie: editor, body: { title: 'Hủy hẹn', status: 'draft' } });
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal((await call('GET', url)).status, 200);
  assert.ok((await call('GET', '/tin-tuc/')).text.includes(url));
  assert.equal((await call('GET', '/tin-tuc/huy-hen/')).status, 404);
  const saved = await page('tin-tuc/bai-hen-gio');
  assert.deepEqual([saved.status, saved.scheduled_at, saved.published_at], ['published', null, soon.slice(0, 19).replace('T', ' ')]);
});

// A small .xlsx, stored without compression.
function makeXlsx(sheet, shared = '') {
  const files = { 'xl/workbook.xml': '<workbook><sheets><sheet name="Bài" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${shared}</sst>`, 'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>` };
  const parts = [], directory = []; let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const [n, data] = [Buffer.from(name), Buffer.from(content)];
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(local, n, data); directory.push(entry, n); at += 30 + n.length + data.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(4, 10); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

test('Excel import: upload or path on this computer, and pictures from a folder', async () => {
  const xlsx = makeXlsx('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Media</t></is></c></row><row r="2"/><row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" s="4"/><c r="C3"><v>46360.5</v></c></row>',
    '<si><t>Nội dung</t></si><si><r><t>A &amp; </t></r><r><t xml:space="preserve">B&#10;C</t></r><rPh><t>bỏ</t></rPh></si>');
  const send = (body, cookie = admin) => call('POST', '/api/cms/import', { cookie, body });
  const upload = await send({ dataUrl: `data:x;base64,${xlsx.toString('base64')}` }, editor);
  assert.deepEqual(upload.json.sheets, [{ name: 'Bài', rows: [['Nội dung', null, 'Media'], ['A & B\nC', null, 46360.5]] }]);
  for (const bad of ['x', 'PK\x05\x06', '']) assert.equal((await send({ dataUrl: `data:x;base64,${Buffer.from(bad).toString('base64')}` })).status, 400);

  const folder = path.join(dir, 'Ảnh bài'); const png = Buffer.from('89504e470d0a1a0a', 'hex');
  fs.mkdirSync(path.join(folder, 'Media'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'a.xlsx'), xlsx); fs.writeFileSync(path.join(folder, 'Media/Hình 1.png'), png); fs.writeFileSync(path.join(folder, 'secret.png'), 'not a picture');
  assert.equal((await send({ path: `"${path.join(folder, 'a.xlsx')}"` })).json.folder, folder);
  const { files } = (await send({ path: folder })).json;
  assert.deepEqual(files.map((f) => path.basename(f).normalize('NFC')), ['secret.png', 'Hình 1.png']);
  const media = (file, cookie = admin) => call('POST', '/api/cms/media', { cookie, body: { path: file } });
  assert.match((await media(files[1])).json.url, /^\/uploads\/hinh-1-\w+\.png$/);
  assert.equal((await media(files[0])).status, 400, 'only real pictures leave the folder');
  assert.equal((await media(folder)).status, 400);
  assert.equal((await send({ path: 'a.xlsx' })).status, 400);
  assert.equal((await send({ path: path.join(folder, 'none.xlsx') })).status, 400);
  assert.equal((await send({ path: folder }, editor)).status, 403);
  assert.equal((await media(files[1], editor)).status, 403);
  process.env.TRUST_PROXY = '1';
  try { assert.equal((await send({ path: folder })).status, 403, 'never on a public server'); } finally { delete process.env.TRUST_PROXY; }
});

test('Excel rows become posts', () => {
  const { importTime, importHtml, importPosts, findImage } = require('../admin/js/post-import');
  assert.equal(importTime(46360, 0.6875), '2026-12-04T16:30');
  assert.equal(importTime(46360.6875, ''), '2026-12-04T16:30');
  assert.equal(importTime('2026-12-26', '16:30:00'), '2026-12-26T16:30');
  assert.equal(importTime('5/1/2027 9h', null), '2027-01-05T09:00', 'typed dates are day first');
  assert.equal(importTime('5/1/2027', null), '2027-01-05T08:00');
  for (const bad of ['', null, 'mai', '31/02/2027', '2027-13-01']) assert.equal(importTime(bad, '10:00'), '');
  assert.equal(importHtml('Một <b>\nhai\n\n## Mục\n▪️ x\n- y\nba'), '<p>Một &lt;b&gt;<br>hai</p>\n<h2>Mục</h2>\n<ul><li>x</li><li>y</li></ul>\n<p>ba</p>');
  assert.equal(importHtml('<p>Sẵn</p>'), '<p>Sẵn</p>');
  const posts = importPosts([{ name: 'Khác', rows: [['a']] }, { name: 'Bài', rows: [['Kế hoạch'], ['STT', 'NỘI DUNG', 'Media', 'Ngày đăng', 'Từ khóa'],
    [1, '🕊️ TIÊU ĐỀ\n\nThân bài', 'Hinh1.jpg, b.png', 46360, 'tang lễ'], [2, null, 'x.png']] }]);
  assert.equal(posts.length, 1);
  assert.deepEqual([posts[0].title, posts[0].html, posts[0].images, posts[0].keyword, posts[0].when], ['TIÊU ĐỀ', '<p>Thân bài</p>', ['Hinh1.jpg', 'b.png'], 'tang lễ', '2026-12-04T08:00']);
  assert.equal(importPosts([{ rows: [['a']] }]), null);
  const files = [{ name: '/x/Hinh10.png' }, { name: '/x/Hinh1.png' }, { name: '/x/sub/hinh1.JPG' }];
  assert.equal(findImage('Hinh1.jpg', files), files[2]);
  assert.equal(findImage('Hinh1.webp', files), files[1]);
  assert.equal(findImage('Hinh2.jpg', files), undefined);
});

test('replacing the code folder keeps the content', async () => {
  const { spawn } = require('node:child_process');
  const root = path.join(__dirname, '..'); const box = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-update-')); const app = path.join(box, 'web-admin-hub');
  const install = () => { for (const part of ['server.js', 'server', 'site', 'admin', 'public']) fs.cpSync(path.join(root, part), path.join(app, part), { recursive: true }); };
  const env = { ...process.env, PORT: '0' }; delete env.DATA_DIR;
  const start = () => new Promise((resolve) => {
    const run = spawn(process.execPath, ['server.js'], { cwd: app, env }); let out = '';
    run.stdout.on('data', (d) => { out += d; if (out.includes('Website:')) { run.once('exit', () => resolve({ out })); run.kill(); } });
    run.stderr.on('data', (d) => { out += d; }); run.once('exit', (code) => resolve({ out, code }));
  });
  try {
    install(); await start();
    const file = path.join(box, 'web-admin-hub-data/tangleviet.db');
    let db = openDb(file); db.run("UPDATE cms_pages SET content_html = 'của tôi' WHERE slug = 'gioi-thieu'"); db.close();
    fs.writeFileSync(path.join(box, 'web-admin-hub-data/uploads/a.png'), 'x');
    assert.deepEqual(fs.readdirSync(app).sort(), ['admin', 'public', 'server', 'server.js', 'site'], 'running writes nothing into the code folder');
    fs.rmSync(app, { recursive: true }); install(); await start();
    db = openDb(file); assert.equal(db.get("SELECT content_html c FROM cms_pages WHERE slug = 'gioi-thieu'").c, 'của tôi'); db.close();
    assert.ok(fs.existsSync(path.join(box, 'web-admin-hub-data/uploads/a.png')));
    fs.renameSync(path.join(box, 'web-admin-hub-data'), path.join(box, 'x')); fs.writeFileSync(path.join(app, 'tangleviet.db'), '');
    assert.equal((await start()).code, 1, 'content left in the code folder is reported, not hidden behind an empty website');
    assert.ok(!fs.existsSync(path.join(box, 'web-admin-hub-data')));
  } finally { fs.rmSync(box, { recursive: true, force: true }); }
});

test('edit mode: a page and its HTML file follow each other, and nothing is lost', () => {
  const { htmlFiles } = require('../server/html-files');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-html-')); const html = path.join(dir, 'html');
  const db = openDb(path.join(dir, 't.db')); const file = path.join(html, 'gioi-thieu.html');
  const page = () => db.get("SELECT content_html c FROM cms_pages WHERE slug = 'gioi-thieu'").c;
  const versions = () => db.all("SELECT content_html c FROM cms_page_versions WHERE slug = 'gioi-thieu'").map((v) => v.c);
  let clock = Date.now() / 1000 + 10;
  const save = (text) => { fs.writeFileSync(file, text); clock += 5; fs.utimesSync(file, clock, clock); };
  try {
    db.run("INSERT INTO cms_pages (slug, title, content_html) VALUES (?, 'Mẫu', '<p>mẫu</p>')", NESTED);
    const first = page(); let sync = htmlFiles(db, html); sync();
    assert.equal(fs.readFileSync(file, 'utf8'), first);
    assert.ok(fs.existsSync(path.join(html, `${NESTED}.html`)));
    save('<p>từ tệp</p><script>x()</script>'); sync();
    assert.equal(page(), '<p>từ tệp</p>'); assert.deepEqual(versions(), [first]);
    sync(); assert.match(fs.readFileSync(file, 'utf8'), /script/, 'the file being edited is not rewritten');
    db.run("UPDATE cms_pages SET content_html = '<p>từ app</p>' WHERE slug = 'gioi-thieu'"); sync();
    assert.equal(fs.readFileSync(file, 'utf8'), '<p>từ app</p>');
    for (const bad of ['', '<!DOCTYPE html><html><body>x</body></html>']) { save(bad); sync(); assert.equal(page(), '<p>từ app</p>'); }
    save('<p>khi tắt</p>'); sync = htmlFiles(db, html); sync();
    assert.equal(page(), '<p>khi tắt</p>', 'a file saved while the hub was off is newer');
    db.run("UPDATE cms_pages SET content_html = '<p>app mới</p>', updated_at = '2099-01-01 00:00:00' WHERE slug = 'gioi-thieu'");
    htmlFiles(db, html)();
    assert.equal(fs.readFileSync(file, 'utf8'), '<p>app mới</p>'); assert.ok(versions().includes('<p>khi tắt</p>'));
  } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('SEO score follows the Rank Math points', () => {
  const seoChecks = require('../admin/js/seo-score');
  const text = `<p>Gói tang lễ ${'từ '.repeat(97)}</p>`;
  const html = `<h2>Gói Tang Lễ</h2>${text.repeat(25)}${'<img src="/a.webp" alt="gói tang lễ">'.repeat(4)}<a href="/lien-he/">a</a><a href="https://example.com/">b</a>`;
  const page = { keyword: 'gói tang lễ', title: 'Gói tang lễ 39 triệu', desc: 'Gói tang lễ trọn gói', path: '/goi-tang-le/', html };
  // Same totals as Rank Math in WordPress: 105 points, 7 of them only for its own tools (home page: 87 and 5).
  assert.equal(seoChecks(page).score, 93, JSON.stringify(seoChecks(page).checks.filter((c) => c.points < c.max)));
  assert.equal(seoChecks({ ...page, title: 'Bảng giá 39 triệu' }).checks[0].ok, false);
  assert.equal(seoChecks({ ...page, title: 'Bảng giá 39 triệu' }).score, Math.round(((98 - 41) / 105) * 100));
  assert.equal(seoChecks({ ...page, keyword: 'gói tang lễ, hoa tươi' }).checks[0].ok, true, 'the first of several keywords is the main one');
  assert.equal(seoChecks({ ...page, keyword: 'gọi tang lễ' }).checks[0].ok, true, 'accents are ignored, as in Rank Math');
  const row = (extra, text) => seoChecks({ ...page, ...extra }).checks.find((c) => c.text.includes(text));
  assert.ok(row({ html: '<p>Giá 39.000.000 đồng, gọi 0868.037.040</p>' }, 'dài 5 chữ'), 'a price or phone number is one word');
  assert.equal(row({ html: '<p>a</p><iframe src="https://www.google.com/maps/embed"></iframe>' }, '1 video').points, 1);
  assert.equal(row({ html: '<p>a</p>', imageAlt: 'Gói tang lễ' }, '1 ảnh').points, 1);
  assert.equal(row({ html: '<h2>Một</h2><p>gói tang lễ</p><h2>Hai</h2>' }, 'chưa tiêu đề phụ nào').points, 3);
  const home = seoChecks({ ...page, path: '/' });
  assert.deepEqual([home.score, home.checks.length], [94, 13], 'the home page skips address, outside link and title number checks');
  assert.equal(seoChecks({ keyword: '', title: '', desc: '', path: '/', html: '' }).score, 0);
});

test('the last Admin cannot be removed or downgraded; changing a password ends old sessions', async () => {
  const { users } = (await call('GET', '/api/cms/users', { cookie: admin })).json;
  assert.ok(users.every((u) => !('password' in u)));
  const [boss, staff] = [users.find((u) => u.username === 'chu'), users.find((u) => u.username === 'bien-tap')];
  assert.equal((await call('DELETE', `/api/cms/users/${boss.id}`, { cookie: admin })).status, 400);
  assert.equal((await call('PUT', `/api/cms/users/${boss.id}`, { cookie: admin, body: { role: 'editor' } })).status, 400);
  assert.equal((await call('PUT', `/api/cms/users/${staff.id}`, { cookie: admin, body: { password: 'mat-khau-moi-1', role: 'editor' } })).status, 200);
  assert.equal((await call('GET', '/api/cms/pages', { cookie: editor })).status, 401);
  const other = (await call('POST', '/api/auth/login', { body: { username: 'chu', password: 'mat-khau-dai-1' } })).cookie;
  assert.equal((await call('PUT', `/api/cms/users/${boss.id}`, { cookie: admin, body: { password: 'mat-khau-dai-1', role: 'super_admin' } })).status, 200);
  assert.deepEqual([(await call('GET', '/api/cms/pages', { cookie: other })).status, (await call('GET', '/api/cms/pages', { cookie: admin })).status], [401, 200], 'your own other devices are logged out, this one is not');
});

test('staff change their own name and password, not their access level', async () => {
  await call('POST', '/api/cms/users', { cookie: admin, body: { username: 'tu-doi', password: 'mat-khau-dai-5', role: 'editor' } });
  const login = (password) => call('POST', '/api/auth/login', { body: { username: 'tu-doi', password } });
  const [mine, other] = [(await login('mat-khau-dai-5')).cookie, (await login('mat-khau-dai-5')).cookie];
  const save = (body) => call('POST', '/api/auth/profile', { cookie: mine, body });
  assert.equal((await call('POST', '/api/auth/profile', { body: { full_name: 'x' } })).status, 401);
  const saved = await save({ full_name: 'Chị Lan', email: 'lan@example.com', role: 'super_admin' });
  assert.deepEqual([saved.json.user.full_name, saved.json.user.role], ['Chị Lan', 'editor']);
  assert.equal((await save({ full_name: 'Chị Lan', password: 'sai', new_password: 'mat-khau-dai-6' })).status, 400);
  assert.equal((await save({ full_name: 'Chị Lan', password: 'mat-khau-dai-5', new_password: 'ngan' })).status, 400);
  assert.equal((await login('mat-khau-dai-5')).status, 200, 'nothing changed yet');
  assert.equal((await save({ full_name: 'Chị Lan', password: 'mat-khau-dai-5', new_password: 'mat-khau-dai-6' })).status, 200);
  assert.deepEqual([(await call('GET', '/api/cms/pages', { cookie: other })).status, (await call('GET', '/api/cms/pages', { cookie: mine })).status], [401, 200]);
  assert.deepEqual([(await login('mat-khau-dai-5')).status, (await login('mat-khau-dai-6')).status], [401, 200]);
  for (let i = 0; i < 5; i++) await save({ password: 'sai', new_password: 'mat-khau-dai-7' });
  assert.equal((await save({ password: 'mat-khau-dai-6', new_password: 'mat-khau-dai-7' })).status, 429, 'an open session cannot be used to guess the password');
});

test('behind a proxy, a stranger with wrong passwords does not lock out others', async () => {
  const login = (ip) => fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ username: 'nguoi-la', password: 'sai' }) }).then((r) => r.status);
  process.env.TRUST_PROXY = '1';
  try {
    for (let i = 0; i < 5; i++) await login(`9.9.9.${i}, 1.1.1.1`);
    assert.deepEqual([await login('1.1.1.1'), await login('2.2.2.2')], [429, 401]);
  } finally { delete process.env.TRUST_PROXY; }
});

test('five wrong passwords lock the account for a while; logout ends the session', async () => {
  const login = (password) => call('POST', '/api/auth/login', { body: { username: 'chu', password } });
  for (let i = 0; i < 5; i++) assert.equal((await login('sai')).status, 401);
  assert.equal((await login('mat-khau-dai-1')).status, 429);
  await call('POST', '/api/auth/logout', { cookie: admin, body: {} });
  assert.equal((await call('GET', '/api/cms/pages', { cookie: admin })).status, 401);
});
