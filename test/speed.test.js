const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-speed-'));
let server, base, admin, editor;
async function call(method, url, body, cookie, agent = 'Mozilla/5.0 (Macintosh)') {
  const r = await fetch(base + url, { method, body: body && JSON.stringify(body), headers: { ...(cookie && { cookie }), 'User-Agent': agent } });
  const text = await r.text();
  return { status: r.status, text, json: text.startsWith('{') && JSON.parse(text), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const send = (body, agent) => call('POST', '/api/speed', { visit: 'abcdefgh1', page: '/', lcp: 1000, ...body }, undefined, agent);
const results = async () => (await call('GET', '/api/speed', undefined, admin)).json.results;

before(async () => {
  server = createServer({ dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'), backupsDir: path.join(dir, 'backups') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = (await call('POST', '/api/auth/setup', { username: 'chu', password: 'mat-khau-dai-1' })).cookie;
  await call('POST', '/api/cms/users', { username: 'bien-tap', password: 'mat-khau-dai-3', role: 'editor' }, admin);
  editor = (await call('POST', '/api/auth/login', { username: 'bien-tap', password: 'mat-khau-dai-3' })).cookie;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('only Admins see the results or use the switch', async () => {
  for (const [cookie, status] of [['', 401], [editor, 403]]) {
    assert.equal((await call('GET', '/api/speed', undefined, cookie)).status, status);
    assert.equal((await call('PUT', '/api/speed', { enabled: true }, cookie)).status, status);
  }
});

test('off: pages load no scripts and nothing is saved; on: 75% values per page and device', async () => {
  assert.doesNotMatch((await call('GET', '/')).text, /web-vitals/);
  assert.equal((await send({})).status, 503);
  assert.equal((await call('PUT', '/api/speed', { enabled: true }, admin)).status, 200);
  assert.match((await call('GET', '/')).text, /web-vitals\.js.*speed\.js/);
  assert.doesNotMatch((await call('GET', '/?ux_builder=1', undefined, admin)).text, /web-vitals/);

  for (const bad of [{ page: '/khong-co/' }, { visit: '<b>' }, { visit: undefined }, { lcp: 'x' }, { lcp: -1 }, { lcp: 1e9 }]) assert.equal((await send(bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual(await results(), []);
  for (const [i, lcp] of [4000, 1000, 3000, 2000].entries()) assert.equal((await send({ visit: `visit000${i}`, lcp })).status, 201);
  await send({ visit: 'visit0000', lcp: undefined, cls: 0.05 });
  await send({ visit: 'phone0001', page: '/lien-he/', inp: 150 }, 'Mozilla/5.0 (iPhone) Mobile/15E148');
  assert.deepEqual(await results(), [
    { page: '/', device: 'computer', visits: 4, lcp: 3000, inp: null, cls: 0.05 },
    { page: '/lien-he/', device: 'phone', visits: 1, lcp: 1000, inp: 150, cls: null },
  ]);
  await call('PUT', '/api/speed', { enabled: false }, admin);
  assert.equal((await send({})).status, 503);
  assert.equal((await results()).length, 2, 'results stay');
});
