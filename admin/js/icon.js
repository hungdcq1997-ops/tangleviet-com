// Module "Biểu tượng website": its card under "Chức năng". Admins only.
const loadModulesBeforeIcon = LOADERS.modules;
LOADERS.modules = async () => { await Promise.all([loadModulesBeforeIcon(), loadIcon()]); };

async function loadIcon() {
  const r = await api('GET', '/api/icon');
  if (r) renderIcon(r.version);
}
function renderIcon(version) {
  const v = version || 'goc';
  $('iconSettings').innerHTML = `
    <div style="display:flex; gap:20px; align-items:end; margin-bottom:14px;">
      ${[['favicon', 'Thẻ trình duyệt', 32], ['favicon', 'Phóng to', 72], ['apple-touch-icon', 'Màn hình điện thoại', 72]].map(([file, label, size]) =>
    `<div><img src="/img/${file}.png?v=${v}" alt="" width="${size}" height="${size}" style="border:1px solid var(--line);${file === 'favicon' ? '' : ' border-radius:16px;'}"><br><small>${label}</small></div>`).join('')}</div>
    <div class="actions"><label class="wp-btn wp-btn-primary" style="cursor:pointer;"><i class="fa-solid fa-upload"></i> Đổi biểu tượng<input type="file" class="sr" accept="image/*" onchange="uploadIcon(this)"></label>
      ${version ? '<button type="button" class="wp-btn" onclick="resetIcon()">Dùng lại logo TLV</button>' : ''}</div>
    <p class="card-note" style="margin:12px 0 0;">Nên dùng ảnh vuông, từ 512 × 512 pixel. Ảnh không vuông được giữ nguyên hình và thêm nền trống. Biểu tượng đổi ngay trên website và trang quản trị; thẻ đang mở cần tải lại.</p>`;
}
function iconPng(img, size, background) {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const c = canvas.getContext('2d');
  if (background) { c.fillStyle = background; c.fillRect(0, 0, size, size); }
  c.imageSmoothingQuality = 'high';
  // A drawing (SVG) may have no size of its own.
  const [w, h] = [img.naturalWidth || size, img.naturalHeight || size];
  const scale = size / Math.max(w, h);
  c.drawImage(img, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
  return canvas.toDataURL('image/png');
}
async function uploadIcon(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const img = new Image();
  try {
    img.src = await new Promise((resolve, reject) => { const f = new FileReader(); f.onload = () => resolve(f.result); f.onerror = reject; f.readAsDataURL(file); });
    await img.decode();
  } catch { return toast('Không đọc được ảnh này. Hãy dùng ảnh PNG, JPG hoặc WebP.', true); }
  if (file.type !== 'image/svg+xml' && Math.max(img.naturalWidth, img.naturalHeight) < 192) return toast('Ảnh quá nhỏ nên sẽ bị mờ. Hãy dùng ảnh từ 192 pixel trở lên.', true);
  // Phones show transparent parts as black.
  showIcon(await api('PUT', '/api/icon', { tab: iconPng(img, 192), phone: iconPng(img, 180, '#fff') }));
}
async function resetIcon() {
  if (confirm('Dùng lại logo TLV ban đầu?')) showIcon(await api('DELETE', '/api/icon'));
}
function showIcon(r) {
  if (!r) return;
  toast('✓ Đã đổi biểu tượng.');
  renderIcon(r.version);
  document.querySelector('link[rel=icon]').href = `/img/favicon.png?v=${r.version || 'goc'}`;
}
