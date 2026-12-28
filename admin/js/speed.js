// Module "Tốc độ website": results per page, and its switch under "Chức năng". Admins only.
let speedData = null;
let speedDevice = 'phone';
// Google's limits: good up to the first number, poor above the second.
const SPEED_LIMITS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] };

async function refreshSpeed() {
  const r = await api('GET', '/api/speed');
  if (!r) return false;
  speedData = r;
  $('speedNav').hidden = !r.enabled;
  return true;
}
LOADERS.speed = async () => { if (await refreshSpeed()) renderSpeed(); };
const loadOtherModules = LOADERS.modules;
LOADERS.modules = async () => { await Promise.all([loadOtherModules(), refreshSpeed()]); if (speedData) renderSpeedSettings(); };

function speedBadge(kind, value) {
  if (value === null) return '<small>Chưa có</small>';
  const [good, poor] = SPEED_LIMITS[kind];
  const [label, color] = value <= good ? ['Tốt', 'good'] : value <= poor ? ['Khá', 'fair'] : ['Kém', 'poor'];
  const shown = kind === 'cls' ? value.toFixed(2) : `${(value / 1000).toFixed(kind === 'lcp' ? 1 : 2)} giây`;
  return `<span style="white-space:nowrap;"><strong style="color:${color === 'fair' ? '#B45309' : `var(--${color})`};">${label}</strong> ${shown.replace('.', ',')}</span>`;
}
function renderSpeed() {
  const of = (device) => speedData.results.filter((r) => r.device === device);
  $('speedFilters').innerHTML = [['phone', 'Điện thoại'], ['computer', 'Máy tính']].map(([key, label]) =>
    `<button type="button" aria-pressed="${speedDevice === key}" onclick="speedDevice = '${key}'; renderSpeed()">${label} <small>${of(key).reduce((n, r) => n + r.visits, 0)}</small></button>`).join('');
  slideSeg($('speedFilters'));
  $('speedBody').innerHTML = of(speedDevice).map((r) => `
    <tr><td><a href="${esc(r.page)}" target="_blank">${r.page === '/' ? 'Trang chủ' : esc(r.page)}</a><br><small>${r.visits} lượt đo${r.visits < 20 ? ', còn ít để kết luận' : ''}</small></td>
      ${Object.keys(SPEED_LIMITS).map((k) => `<td><small class="only-sm">${k.toUpperCase()}<br></small>${speedBadge(k, r[k])}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="4">Chưa có lượt đo nào trong 28 ngày qua.</td></tr>';
}
function renderSpeedSettings() {
  const { enabled } = speedData;
  $('speedSettings').innerHTML = `
    <label style="display:flex; gap:10px; align-items:center;"><input type="checkbox" role="switch" aria-label="Tốc độ website" style="width:22px; height:22px;" ${enabled ? 'checked' : ''} onchange="saveSpeed(this.checked)"><strong>${enabled ? 'Đang bật' : 'Đang tắt'}</strong></label>
    <p class="card-note" style="margin:8px 0 0;">Bật: trình duyệt của khách đo tốc độ từng trang và gửi kết quả về đây. Chỉ lưu tên trang, loại thiết bị và số đo; không lưu thông tin cá nhân. Tắt: ngừng đo, kết quả cũ vẫn được giữ. Kết quả tự động bị xóa sau 90 ngày.</p>`;
}
async function saveSpeed(enabled) {
  if (await api('PUT', '/api/speed', { enabled })) toast('✓ Đã lưu.');
  LOADERS.modules();
}
