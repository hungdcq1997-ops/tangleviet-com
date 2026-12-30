// Module "Yêu cầu tư vấn": the inbox, and its switch under "Chức năng". Admins only.
let enquiryData = null;
let enquiryFilter = 'all';
const ENQUIRY_STATUS = { new: 'Mới', called: 'Đã gọi', done: 'Hoàn tất' };

LOADERS.enquiries = async () => { if (await refreshEnquiries()) renderEnquiries(); };
LOADERS.modules = async () => { if (await refreshEnquiries()) renderEnquirySettings(); };

// Menu item, number of new enquiries and the warning on the overview.
async function refreshEnquiries() {
  const r = await api('GET', '/api/enquiries');
  if (!r) return false;
  enquiryData = r;
  const fresh = r.enquiries.filter((e) => e.status === 'new').length;
  $('enquiryNav').hidden = !r.enabled;
  $('enquiryCount').hidden = !fresh;
  $('enquiryCount').textContent = fresh;
  const problem = !r.enabled ? 'Biểu mẫu tư vấn trên website đang TẮT. Khách chỉ thấy lời nhắn gọi hotline.'
    : !r.hasPassword ? 'Yêu cầu tư vấn đang được lưu nhưng CHƯA gửi email báo cho nhân viên.'
      : r.mailError ? `Không gửi được email báo yêu cầu tư vấn. ${r.mailError}` : '';
  $('enquiryNotice').innerHTML = problem && `<div class="wp-card"><div class="wp-card-body"><strong>${esc(problem)}</strong> <button type="button" class="link-btn" onclick="switchTab('modules')">Mở Chức năng</button></div></div>`;
  $('enquiryMailError').textContent = r.enabled ? problem : '';
  return true;
}

function renderEnquiries() {
  const all = enquiryData.enquiries;
  $('enquiryFilters').innerHTML = Object.entries({ all: 'Tất cả', ...ENQUIRY_STATUS }).map(([key, label]) =>
    `<button type="button" aria-pressed="${enquiryFilter === key}" onclick="enquiryFilter = '${key}'; renderEnquiries()">${label} <small>${all.filter((e) => key === 'all' || e.status === key).length}</small></button>`).join('');
  slideSeg($('enquiryFilters'));
  $('enquiryBody').innerHTML = all.filter((e) => enquiryFilter === 'all' || e.status === enquiryFilter).map((e) => `
    <tr><td>${localTime(e.created_at)}</td>
      <td><strong>${esc(e.name)}</strong><br><a href="tel:${esc(e.phone)}">${esc(e.phone)}</a></td>
      <td>${[e.service, e.place, e.message].filter(Boolean).map(esc).join('<br>') || '-'}<br><small>Từ trang ${esc(e.page)}</small></td>
      <td><form style="display:grid; gap:8px;" onsubmit="event.preventDefault(); saveEnquiry(${e.id}, this)">
        <select class="wp-select" name="status" aria-label="Trạng thái">${Object.entries(ENQUIRY_STATUS).map(([k, l]) => `<option value="${k}" ${e.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input class="wp-input" name="note" maxlength="2000" placeholder="Ghi chú" aria-label="Ghi chú" value="${esc(e.note)}">
        <span><button class="wp-btn small">Lưu</button> <button type="button" class="link-btn del" onclick="deleteEnquiry(${e.id})">Xóa</button></span>
        ${e.handled_by ? `<small>Người xử lý: ${esc(e.handled_by)}</small>` : ''}</form></td></tr>`).join('') || '<tr><td colspan="4">Chưa có yêu cầu nào.</td></tr>';
}
async function saveEnquiry(id, form) {
  if (await api('PUT', `/api/enquiries/${id}`, { status: form.status.value, note: form.note.value })) { toast('✓ Đã lưu.'); LOADERS.enquiries(); }
}
async function deleteEnquiry(id) {
  if (confirm('Xóa hẳn yêu cầu này? Không thể khôi phục.') && await api('DELETE', `/api/enquiries/${id}`)) LOADERS.enquiries();
}

function renderEnquirySettings() {
  const { enabled, email, to, cc, bcc, hasPassword } = enquiryData;
  $('enquirySettings').innerHTML = `
    <label style="display:flex; gap:10px; align-items:center;"><input type="checkbox" role="switch" style="width:22px; height:22px;" ${enabled ? 'checked' : ''} onchange="saveEnquirySettings({ enabled: this.checked })"><strong>${enabled ? 'Đang bật' : 'Đang tắt'}</strong></label>
    <p class="card-note" style="margin:8px 0 20px;">Bật: lưu thông tin khách gửi từ website và báo cho nhân viên qua email. Tắt: biểu mẫu nhắc khách gọi hotline; các yêu cầu cũ vẫn được giữ. Yêu cầu tự động bị xóa sau 12 tháng.</p>
    <form style="display:grid; gap:12px;" onsubmit="event.preventDefault(); saveEnquirySettings({ to: this.to.value, cc: this.cc.value, bcc: this.bcc.value, email: this.email.value.trim(), password: this.password.value })">
      <label><strong>Gửi đến (To)</strong><input class="wp-input" type="email" multiple name="to" required value="${esc(to)}"></label>
      <label><strong>Đồng gửi (Cc)</strong><input class="wp-input" type="email" multiple name="cc" value="${esc(cc)}"></label>
      <label><strong>Đồng gửi ẩn (Bcc)</strong><input class="wp-input" type="email" multiple name="bcc" value="${esc(bcc)}"></label>
      <p class="card-note">Nhiều địa chỉ: cách nhau bằng dấu phẩy. Người nhận ở Bcc không hiện với những người khác. Email chứa tên và số điện thoại của khách, chỉ thêm người cần xử lý.</p>
      <label><strong>Gửi từ Gmail (From)</strong><input class="wp-input" type="email" name="email" required value="${esc(email)}"></label>
      <label><strong>Mật khẩu ứng dụng của Gmail ${hasPassword ? '(đã lưu, để trống nếu không đổi)' : '(chưa có)'}</strong><input class="wp-input" type="password" name="password" autocomplete="new-password" maxlength="100"></label>
      <p class="card-note">Đây là mã 16 chữ cái của Gmail gửi, tạo tại <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>, không phải mật khẩu đăng nhập Gmail.</p>
      <span><button class="wp-btn wp-btn-primary">Lưu</button> <button type="button" class="wp-btn" onclick="testEnquiryMail(this)" ${hasPassword ? '' : 'disabled'}>Gửi email thử</button></span>
    </form>`;
}
async function saveEnquirySettings(body) {
  if (await api('PUT', '/api/enquiries/settings', body)) toast('✓ Đã lưu.');
  LOADERS.modules();
}
async function testEnquiryMail(button) {
  button.disabled = true;
  if (await api('POST', '/api/enquiries/test', {})) toast('✓ Đã gửi. Hãy kiểm tra hộp thư.');
  LOADERS.modules();
}
