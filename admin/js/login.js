const $ = (id) => document.getElementById(id);
const post = (url, data = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
let setup = false;

(async () => {
  if (new URLSearchParams(location.search).has('logout')) await post('/api/auth/logout');
  const session = await fetch('/api/auth/session').then((r) => r.json());
  if (session.success) return location.replace('/web-admin.html');
  setup = session.setup;
  if (setup) {
    $('title').textContent = 'Tạo tài khoản Quản trị viên';
    $('submit').textContent = 'Tạo tài khoản';
    $('intro').hidden = $('repeat').hidden = false;
    $('form').password.autocomplete = 'new-password';
  }
  $('form').hidden = false;
  $('form').username.focus();
})();

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { username, password, password2 } = e.target;
  $('error').textContent = '';
  if (setup && password.value !== password2.value) { $('error').textContent = 'Hai mật khẩu chưa giống nhau.'; return; }
  const r = await post(setup ? '/api/auth/setup' : '/api/auth/login', { username: username.value, password: password.value });
  if (r.ok) return location.replace('/web-admin.html');
  $('error').textContent = (await r.json()).error;
});
