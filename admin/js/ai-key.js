// Module "Khóa AI": its card under "Chức năng". Admins only.
const loadModulesBeforeAi = LOADERS.modules;
LOADERS.modules = async () => { await Promise.all([loadModulesBeforeAi(), loadAiKey()]); };

async function loadAiKey(fresh) {
  const r = await api('GET', '/api/ai/key');
  if (!r) return;
  $('aiSettings').innerHTML = `
    <p><strong>${r.key ? 'Đang bật' : 'Đang tắt'}</strong>${r.key ? ` · ${esc(r.key.created_by)} tạo lúc ${localTime(r.key.created_at)} · ${r.key.last_used ? `AI dùng lần cuối ${localTime(r.key.last_used)}` : 'AI chưa dùng'}` : ''}</p>
    ${fresh ? `<div style="margin:12px 0;"><label for="aiKey"><strong>Khóa mới (chỉ hiện một lần)</strong></label>
      <div style="display:flex; gap:8px; margin-top:6px;"><input class="wp-input" id="aiKey" readonly value="${esc(fresh)}" onfocus="this.select()"><button type="button" class="wp-btn" onclick="copyAiKey()">Sao chép</button></div>
      <small>Giữ kín như mật khẩu, không gửi qua chat.</small></div>` : ''}
    <div class="actions" style="margin:12px 0;"><button type="button" class="wp-btn wp-btn-primary" onclick="createAiKey(${Boolean(r.key)})">${r.key ? 'Đổi khóa' : 'Tạo khóa'}</button>
      ${r.key ? '<button type="button" class="wp-btn" onclick="removeAiKey()">Tắt</button>' : ''}</div>
    <p class="card-note">AI có khóa này thêm, sửa, đăng và xóa được trang, bài viết, ảnh; sửa được menu, footer, sơ đồ trang, chuyển hướng và biểu tượng website. Khách thấy ngay những gì AI đăng. AI không xem hay sửa được tài khoản, mật khẩu, yêu cầu tư vấn và báo cáo. Nếu nghi khóa bị lộ, hãy bấm “Tắt”.</p>`;
}
async function createAiKey(replaces) {
  if (replaces && !confirm('Khóa cũ sẽ ngừng hoạt động ngay. Tiếp tục?')) return;
  const r = await api('POST', '/api/ai/key');
  if (r) loadAiKey(r.key);
}
async function copyAiKey() {
  try { await navigator.clipboard.writeText($('aiKey').value); toast('✓ Đã sao chép.'); } catch { $('aiKey').focus(); toast('Hãy nhấn Ctrl+C hoặc ⌘C để sao chép.', true); }
}
async function removeAiKey() {
  if (confirm('Tắt khóa? AI sẽ không vào được nữa.') && await api('DELETE', '/api/ai/key')) { toast('✓ Đã tắt.'); loadAiKey(); }
}
