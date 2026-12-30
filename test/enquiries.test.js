const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createServer } = require('../server');
const { sendMail } = require('../server/mail');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlv-enquiry-'));
const mails = [];
let mailDown = false;
let server, base, admin, editor;
const start = async () => {
  server = createServer({ dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'), backupsDir: path.join(dir, 'backups'),
    sendMail: async (m) => { if (mailDown) throw new Error('mất mạng'); mails.push(m); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
};
const stop = () => new Promise((r) => { server.close(r); server.closeAllConnections(); });
async function call(method, url, body, cookie) {
  const r = await fetch(base + url, { method, body: body && JSON.stringify(body), headers: { ...(cookie && { cookie }), 'Content-Type': 'application/json' } });
  return { status: r.status, json: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const inbox = async () => (await call('GET', '/api/enquiries', undefined, admin)).json;
const settings = (body, cookie = admin) => call('PUT', '/api/enquiries/settings', body, cookie);
const good = { name: 'Nguyễn <b>A</b>', phone: '0912 345.678', service: 'An Táng', message: 'Cần tư vấn', page: '/lien-he/' };

before(async () => {
  await start();
  admin = (await call('POST', '/api/auth/setup', { username: 'chu', password: 'mat-khau-dai-1' })).cookie;
  await call('POST', '/api/cms/users', { username: 'bien-tap', password: 'mat-khau-dai-3', role: 'editor' }, admin);
  editor = (await call('POST', '/api/auth/login', { username: 'bien-tap', password: 'mat-khau-dai-3' })).cookie;
});
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

test('starts off: nothing is saved', async () => {
  const r = await call('POST', '/api/enquiries', good);
  assert.deepEqual([r.status, r.json.off], [503, true]);
  const { enabled, email, enquiries } = await inbox();
  assert.deepEqual([enabled, email, enquiries], [false, 'info.tangleviet@gmail.com', []]);
});

test('only Admins see enquiries or change the module', async () => {
  for (const [cookie, status] of [['', 401], [editor, 403]]) {
    assert.equal((await call('GET', '/api/enquiries', undefined, cookie)).status, status);
    assert.equal((await settings({ enabled: true }, cookie)).status, status);
    for (const m of ['PUT', 'DELETE']) assert.equal((await call(m, '/api/enquiries/1', {}, cookie)).status, status);
  }
});

test('on: saves, alerts, retries failed alerts, and keeps everything when turned off', async () => {
  await settings({ enabled: true, password: 'abcd efgh ijkl mnop' });
  assert.equal((await settings({ email: 'a@b.vn>\r\nRCPT' })).status, 400);
  assert.equal((await call('POST', '/api/enquiries', { ...good, phone: '12' })).status, 400);
  assert.equal((await call('POST', '/api/enquiries', { ...good, name: ' ' })).status, 400);
  assert.equal((await call('POST', '/api/enquiries', { ...good, message: 'x'.repeat(30e3) })).status, 413);
  await call('POST', '/api/enquiries', { ...good, website: 'spam' });
  assert.equal((await inbox()).enquiries.length, 0);

  assert.equal((await call('POST', '/api/enquiries', good)).status, 201);
  assert.equal(mails.length, 1);
  assert.deepEqual([mails[0].to, mails[0].pass, mails[0].subject], ['info.tangleviet@gmail.com', 'abcdefghijklmnop', 'Yêu cầu tư vấn mới: 0912345678']);

  assert.equal((await inbox()).to, 'info.tangleviet@gmail.com', 'goes to the sending Gmail until other receivers are set');
  const receivers = { to: 'a@b.vn; c@d.vn', cc: 'e@f.vn', bcc: 'g@h.vn,g@h.vn' };
  for (const bad of [{ to: '' }, { cc: 'x' }, { bcc: 'a@b.vn>' }, { cc: Array.from({ length: 20 }, (_, i) => `n${i}@b.vn`).join() }]) assert.equal((await settings({ ...receivers, ...bad })).status, 400);
  assert.equal((await settings(receivers)).status, 200);
  assert.equal((await call('POST', '/api/enquiries/test', {}, admin)).status, 200);
  const { user, to, cc, bcc } = mails.pop();
  assert.deepEqual([user, to, cc, bcc], ['info.tangleviet@gmail.com', 'a@b.vn, c@d.vn', 'e@f.vn', 'g@h.vn']);
  mailDown = true;
  assert.equal((await call('POST', '/api/enquiries', good)).status, 201, 'a mail problem never loses the enquiry');
  assert.equal((await inbox()).mailError, 'mất mạng');
  mailDown = false;
  await settings({});
  assert.equal(mails.length, 2);

  const state = await inbox();
  assert.ok(!JSON.stringify(state).includes('abcdefgh'), 'the password is never sent back');
  const [{ id }] = state.enquiries;
  assert.equal((await call('PUT', `/api/enquiries/${id}`, { status: 'x' }, admin)).status, 400);
  await call('PUT', `/api/enquiries/${id}`, { status: 'called', note: 'Gọi lại 9h' }, admin);
  await settings({ enabled: false });
  const [saved] = (await inbox()).enquiries;
  assert.deepEqual([saved.status, saved.note, saved.handled_by], ['called', 'Gọi lại 9h', 'chu']);
  assert.equal((await call('POST', '/api/enquiries', good)).status, 503);
  assert.equal((await call('DELETE', `/api/enquiries/${id}`, undefined, admin)).status, 200);
  assert.equal((await inbox()).enquiries.length, 1);
});

test('one address cannot flood the inbox; enquiries go after 12 months; settings survive a restart', async () => {
  await settings({ enabled: true });
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await call('POST', '/api/enquiries', good)).status);
  assert.deepEqual(codes, [201, 201, 201, 429, 429]);
  await stop();
  const db = new DatabaseSync(path.join(dir, 'test.db'));
  db.exec("UPDATE enquiries SET created_at = datetime('now', '-13 months') WHERE id = (SELECT MIN(id) FROM enquiries)");
  db.close();
  await start();
  const { enabled, hasPassword, enquiries, to, cc, bcc } = await inbox();
  assert.deepEqual([enabled, hasPassword, enquiries.length, to, cc, bcc], [true, true, 3, 'a@b.vn, c@d.vn', 'e@f.vn', 'g@h.vn']);
});

test('the email program speaks SMTP and reports a refused login', async () => {
  const talk = async (refuse) => {
    let got = '';
    const smtp = net.createServer((s) => {
      let data = false;
      s.write('220 hi\r\n');
      s.setEncoding('utf8').on('error', () => {}).on('data', (d) => {
        got += d;
        if (data) { if (d.endsWith('\r\n.\r\n')) { data = false; s.write('250 ok\r\n'); } return; }
        if (d.startsWith('EHLO')) { s.write('250-a\r\n250-'); setTimeout(() => s.write('b\r\n250 c\r\n'), 10); } else if (d.startsWith('AUTH')) s.write(refuse ? '535 no\r\n' : '235 ok\r\n');
        else if (d.startsWith('DATA')) { data = true; s.write('354 go\r\n'); } else if (!d.startsWith('QUIT')) s.write('250 ok\r\n');
      });
    });
    await new Promise((r) => smtp.listen(0, '127.0.0.1', r));
    try {
      await sendMail({ user: 'a@b.vn', pass: 'mat', to: 'a@b.vn, c@d.vn', cc: 'e@f.vn', bcc: 'g@h.vn, a@b.vn', subject: 'Yêu cầu', text: `Nội dung ${'dài '.repeat(100)}` }, net.connect(smtp.address().port, '127.0.0.1'));
      return got;
    } finally { smtp.close(); }
  };
  const got = await talk(false);
  assert.match(got, new RegExp(`AUTH PLAIN ${Buffer.from('\0a@b.vn\0mat').toString('base64')}`));
  assert.equal(Buffer.from(got.split('base64\r\n\r\n')[1].split('\r\n.\r\n')[0], 'base64').toString(), `Nội dung ${'dài '.repeat(100)}`);
  assert.deepEqual([...got.matchAll(/RCPT TO:<(.*)>/g)].map((m) => m[1]), ['a@b.vn', 'c@d.vn', 'e@f.vn', 'g@h.vn']);
  assert.match(got, /\r\nTo: <a@b.vn>,\r\n <c@d.vn>\r\nCc: <e@f.vn>\r\nSubject/);
  assert.equal(got.split('g@h.vn').length, 2, 'bcc is not written in the email');
  await assert.rejects(talk(true), /từ chối đăng nhập/);
});
