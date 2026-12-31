// Module "Mã chuyển đổi": IDs of Google, Facebook and ChatGPT, and own code for the head and footer. Admins only.
const TRACKING_IDS = [
  ['gtm', 'Google Tag Manager ID', 'GTM-ABC1234', 'Nhiều mã thì cách nhau bằng dấu phẩy.'],
  ['analytics', 'Google Analytics ID', 'G-ABC123DEF4', ''],
  ['ads', 'Google Ads ID', 'AW-12345678901', 'Chỉ nhập phần AW-…, không nhập nhãn chuyển đổi sau dấu “/”.'],
  ['facebook', 'Facebook Pixel ID', '1234567890123456', 'Chỉ gồm chữ số. Pixel ghi nhận mỗi lượt xem trang.'],
  ['chatgpt', 'ChatGPT Pixel ID', '', 'Chép nguyên mã trong ChatGPT Ads Manager, mục Conversions. Pixel ghi nhận mỗi lượt xem trang.'],
];
const TRACKING_CODES = [
  ['head', 'Mã trong <head>', 'Ví dụ: mã xác minh tên miền, mã đo lường.'],
  ['footer', 'Mã cuối trang (trước </body>)', 'Ví dụ: khung chat, mã của đối tác.'],
];

LOADERS.tracking = async () => {
  const r = await api('GET', '/api/tracking');
  if (r) renderTracking(r);
};
function renderTracking({ live, settings }) {
  const row = (key, label, control, hint) => `<div class="tracking-row"><label for="track-${key}">${esc(label)}</label>${control}${hint ? `<small id="track-${key}-hint">${esc(hint)}</small>` : ''}</div>`;
  const input = ([key, label, example, hint]) => row(key, label, `<input class="wp-input" id="track-${key}" name="${key}" value="${esc(settings[key])}" placeholder="${example}" autocomplete="off" spellcheck="false"${hint ? ` aria-describedby="track-${key}-hint"` : ''}>`, hint);
  const area = ([key, label, hint]) => row(key, label, `<textarea class="wp-textarea" id="track-${key}" name="${key}" rows="8" spellcheck="false" placeholder="<script>…</script>" aria-describedby="track-${key}-hint">${esc(settings[key])}</textarea>`, hint);
  const card = (title, note, rows) => `<div class="wp-card"><div class="wp-card-header">${title}</div><div class="wp-card-body"><p class="card-note">${note}</p>${rows}</div></div>`;
  $('trackingForm').innerHTML = `
    ${live ? '' : '<p class="tracking-off"><strong>Đây là website thử.</strong> Mã được lưu nhưng không chạy, để lượt xem thử không lẫn vào số liệu quảng cáo. Mã chỉ chạy trên website chính thức.</p>'}
    ${card('Kết nối Google', 'Nếu Google Ads hoặc Analytics đã được cài bên trong Tag Manager thì để trống hai ô đó, nếu không mỗi lượt xem bị tính hai lần.', TRACKING_IDS.slice(0, 3).map(input).join(''))}
    ${card('Kết nối Facebook và ChatGPT', 'Để trống nếu Pixel đã được cài bên trong Tag Manager.', TRACKING_IDS.slice(3).map(input).join(''))}
    ${card('Mã tùy chỉnh', 'Mã chạy với mọi khách trên mọi trang. Chỉ dán mã từ nguồn tin cậy; mã sai có thể làm hỏng giao diện website.', TRACKING_CODES.map(area).join(''))}
    <button class="wp-btn wp-btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu</button>`;
}
async function saveTracking(form) {
  const button = form.querySelector('button');
  button.disabled = true;
  const r = await api('PUT', '/api/tracking', Object.fromEntries(new FormData(form)));
  button.disabled = false;
  if (!r) return;
  renderTracking(r);
  toast(r.live ? '✓ Đã lưu. Mã chạy ngay trên website.' : '✓ Đã lưu.');
}
