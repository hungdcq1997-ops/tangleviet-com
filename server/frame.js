// The menu and the footer: one set, shown on every page and post. What staff change is kept in the database; until then it is DEFAULT_FRAME.
const { FRAME_CSS } = require('./layout');

const TRO_COT = '/nha-tang-le/dich-vu-tu-van-luu-giu-tro-cot-xu-huong-gin-giu-ky-uc-nguoi-da-khuat-trong-thoi-hien-dai/';
const SERVICES = [
  ['Dịch Vụ Thuê Giường Bệnh', '/dich-vu-them/dich-vu-cho-thue-giuong-benh-tai-nha/'],
  ['Dịch Vụ Tư Vấn Đất Nghĩa Trang', '/nha-tang-le/dich-vu-tu-van-dat-nghia-trang/'],
  ['Dịch Vụ Tư Vấn Nơi Lưu Tro Cốt', TRO_COT],
  ['Dịch Vụ Hồi Hương Thi Hài', '/dich-vu-them/thu-tuc-xin-cap-phep-dua-thi-hai-ve-viet-nam/'],
  ['Dịch Vụ Chăm Sóc Tại Nhà', '/dich-vu-them/dich-vu-cham-soc-giam-nhe-wecare247-doi-tac-cua-tang-le-viet/'],
  ['Dịch Vụ Cải Táng Trọn Gói', '/dich-vu-them/dich-vu-cai-tang-tron-goi-tai-tang-le-viet/'],
  ['Đặt Xe Cấp Cứu Vận Chuyển', '/dich-vu-them/loi-ich-khi-su-dung-dich-vu-xe-cap-cuu-chuyen-dung/'],
  ['Cung Cấp Mâm Cúng Trọn Gói', '/dich-vu-them/tang-le-viet-lien-ket-phan-phoi-dich-vu-do-cung-tam-linh/'],
  ['Cung Cấp Đồ Thờ Cúng', '/dich-vu-them/tang-le-viet-lien-ket-phan-phoi-san-pham-tu-khong-gian-gom-bat-trang/'],
];
const MENU = [
  ['Tang Lễ Việt LifeCare', '', [
    ['Hội Viên Trăm Tuổi | 2 Triệu Đồng', '/hoi-vien-tram-tuoi-lifecare/'],
    ['Kế Hoạch Trăm Tuổi | 79 Triệu Đồng', '/ke-hoach-tram-tuoi-tang-le-viet/']]],
  ['Gói tang lễ', '/goi-mai-tang/', [
    ['Gói Tiêu Chuẩn | 39 Triệu', '/goi-tang-le-tieu-chuan-39-trieu/'],
    ['Gói Cao Cấp | 49 Triệu', '/goi-tang-le-cao-cap-49-trieu/'],
    ['Gói Đặc Biệt | 69 Triệu', '/goi-tang-le-dac-biet-69-trieu/'],
    ['Hậu Sự Toàn Diện', '/tang-le-gia-re-tron-goi-chi-tu-39-trieu/'],
    ['Tang Lễ Người Hoa', '/dich-vu-tang-le-nguoi-hoa-gia-re/'],
    ['Tang Lễ Kèm Hộc Lưu Tro', '/tron-goi-to-chuc-tang-le-kem-hoc-luu-tro-cot-chi-90-trieu/']]],
  ['Dịch vụ', '/dich-vu/', SERVICES],
  ['Tin tức', '/tin-tuc/'],
  ['Liên hệ', '/lien-he/'],
];
const OFFICES = [
  ['Trụ sở chính', 'Số 52-54-56, Đường B2, P.An Khánh, TP.HCM'],
  ['Chi nhánh giao dịch 1', 'Số 81, Đường Nguyễn Văn Linh, P.Tân Thuận, TP.HCM'],
  ['Chi nhánh giao dịch 2', 'Số 625, Đường Phạm Văn Đồng, P.Hiệp Bình, TP.HCM'],
  ['Chi nhánh giao dịch 3', 'Số 124, Đường Kha Vạn Cân, P.Hiệp Bình, TP.HCM'],
  ['Chi nhánh giao dịch 4', 'Số 34, Đường Kinh Dương Vương, P.Phú Lâm, TP.HCM'],
  ['Chi nhánh giao dịch 5', 'Số 11/1, Đường Tô Ký, X.Đông Thạnh, TP.HCM'],
];
const SUPPORT = [
  ['Giới thiệu về Tang Lễ Việt', '/gioi-thieu/'],
  ['Quy trình tổ chức tang lễ', '/quy-trinh-to-chuc-tang-le/'],
  ['Chính sách bảo mật', '/chinh-sach-bao-mat/'],
  ['Chính sách thanh toán', '/chinh-sach-thanh-toan/'],
  ['Thông tin liên hệ tư vấn', '/thong-tin-lien-he-tu-van/'],
];
const SOCIAL = [
  ['Facebook', 'https://www.facebook.com/dvtltangleviet'],
  ['TikTok', 'https://www.tiktok.com/@tang.le.viet'],
  ['YouTube', 'https://www.youtube.com/@maitangtangleviet'],
];
const HIGHLIGHTS = [
  ['Gói Tang Lễ Tiêu Chuẩn Trọn Gói Từ 39 Triệu', '/goi-tang-le-tieu-chuan-39-trieu/'],
  ['Hội Viên Trăm Tuổi LifeCare – Giải Pháp Báo Hiếu Văn Minh', '/hoi-vien-tram-tuoi-lifecare/'],
  ['Kế Hoạch Trăm Tuổi – Chủ Động Chuẩn Bị Hậu Sự', '/ke-hoach-tram-tuoi-tang-le-viet/'],
  ['Tin Tức & Cẩm Nang Tổ Chức Tang Lễ Chuẩn ISO', '/tin-tuc/'],
];

const DEFAULT_FRAME = {
  menu: MENU, // [name, link, entries under it, look]; without a link it only opens the entries
  servicesFrom: 2, // the menu entry whose list is also the first footer column; -1: the footer has its own list, "services"
  services: [], highlights: HIGHLIGHTS, support: SUPPORT, offices: OFFICES, social: SOCIAL,
  options: ['An táng trọn gói', 'Hoả táng trọn gói', 'Cải táng trọn gói', 'Dịch vụ khác'],
  hotline: '0868 037 040', email: 'info.tangleviet@gmail.com',
  servicesTitle: 'Danh mục dịch vụ', highlightsTitle: 'Thông tin nổi bật', supportTitle: 'Hỗ trợ khách hàng', formTitle: 'Đăng ký tư vấn', officesTitle: 'Thông tin liên hệ',
  styles: {}, // looks changed by staff: part of the menu or footer (FRAME_CSS in layout.js) -> { fontSize: 16, ... }
  footerHtml: '', // staff's own code; it takes the place of the whole footer
  company: 'DỊCH VỤ MAI TÁNG TANG LỄ VIỆT',
  about: `Dịch Vụ Tang Lễ, Dịch Vụ Mai Táng Trọn Gói Tiết Kiệm Tang Lễ Việt – Tận tâm, chu đáo mà không lo về giá.
Chúng tôi cung cấp **dịch vụ tang lễ, mai táng trọn gói Tang Lễ Việt** với phương châm “**Nơi an nghỉ bắt đầu từ sự tận tâm**.”`,
  legal: 'Bản quyền thuộc về Cơ sở Mai táng Hiện đại Tang Lễ Việt. Mọi hành vi sao chép, sử dụng trái phép đều bị xem là vi phạm pháp luật và sẽ bị xử lý theo quy định.',
};

// Every save adds a row, so the version before it can be brought back.
const DEFAULT_ROW = { id: 0, data: JSON.stringify(DEFAULT_FRAME), author: 'Hệ thống' };
function readFrame(db) {
  const [now = DEFAULT_ROW, before = DEFAULT_ROW] = db.all('SELECT * FROM cms_frame ORDER BY id DESC LIMIT 2');
  return { frame: JSON.parse(now.data), previous: now.id ? JSON.parse(before.data) : null, rev: now.id, author: now.author };
}
const writeFrame = (db, frame, user) => db.run('INSERT INTO cms_frame (data, author) VALUES (?, ?)', JSON.stringify(frame), user.full_name);

// Looks staff can change, with their limits. Anything else is left out: these values go into the page's CSS.
const LOOKS = {
  color: /^#[0-9a-f]{6}$/i, background: /^#[0-9a-f]{6}$/i, weight: /^[4-7]00$/, upper: /^(none|uppercase)$/, align: /^(left|center|right)$/, show: /^(desktop|mobile|hidden)$/,
  fontSize: [10, 40], radius: [0, 60], gap: [0, 60], width: [80, 400], padY: [0, 60],
};
const cleanLook = (look) => Object.fromEntries(Object.entries(LOOKS).filter(([key, rule]) => {
  const v = look?.[key];
  return Array.isArray(rule) ? typeof v === 'number' && v >= rule[0] && v <= rule[1] : typeof v === 'string' && rule.test(v);
}).map(([key]) => [key, look[key]]));

const LINK = /^(\/(?!\/)|https?:\/\/|tel:|mailto:|#)[^\s"'<>\\]*$/;
// Keeps only the known fields. Throws a message for staff when something is wrong; for a preview it leaves the unfinished part out instead.
function cleanFrame(input, cleanHtml, preview = false) {
  const fail = (message) => { if (!preview) throw Object.assign(new Error(message), { status: 400 }); };
  const text = (v, max) => String(v ?? '').trim().slice(0, max);
  const line = (v, max = 200) => text(v, max).replace(/\s+/g, ' ');
  const list = (v, max, where) => {
    const items = Array.isArray(v) ? v : [];
    if (items.length > max) fail(`${where}: tối đa ${max} mục.`);
    return items.slice(0, max);
  };
  const links = (v, max, where, more = () => []) => list(v, max, where).map((entry) => {
    const [name, href, under, look] = [line(entry?.[0]), text(entry?.[1], 500), more(entry), cleanLook(entry?.[3])];
    if (!name) fail(`${where}: có mục chưa nhập tên.`);
    const good = LINK.test(href) || (!href && under.length);
    if (!good) fail(`${where}: liên kết của “${name}” chưa đúng. Ví dụ: /lien-he/ hoặc https://...`);
    return [name, good ? href : '', ...(under.length || Object.keys(look).length ? [under] : []), ...(Object.keys(look).length ? [look] : [])];
  });
  const frame = {
    menu: links(input.menu, 12, 'Menu', (entry) => (entry?.[2]?.length ? links(entry[2], 30, `Menu “${line(entry[0])}”`) : [])),
    services: links(input.services, 30, 'Footer'), highlights: links(input.highlights, 30, 'Footer'), support: links(input.support, 30, 'Footer'),
    offices: list(input.offices, 30, 'Địa chỉ').map((o) => [line(o?.[0]), line(o?.[1], 300)]).filter((o) => o[0] || o[1]),
    social: DEFAULT_FRAME.social.map(([name], i) => {
      const href = text(input.social?.[i]?.[1], 500);
      const good = !href || (/^https:/.test(href) && LINK.test(href));
      if (!good) fail(`Liên kết ${name} phải bắt đầu bằng https://`);
      return [name, good ? href : ''];
    }),
    options: list(input.options, 30, 'Nội dung tư vấn').map((o) => line(o, 100)).filter(Boolean),
    hotline: line(input.hotline, 20), email: line(input.email, 100), about: text(input.about, 2000), footerHtml: cleanHtml(input.footerHtml).trim(),
  };
  frame.styles = Object.fromEntries(Object.keys(FRAME_CSS).map((part) => [part, cleanLook(input.styles?.[part])]).filter(([, look]) => Object.keys(look).length));
  if (frame.footerHtml.length > 200e3) fail('Mã footer quá dài.');
  if (!frame.menu.length) fail('Menu phải có ít nhất một mục.');
  if (!/^\+?\d[\d .]{6,}$/.test(frame.hotline)) { fail('Số hotline chưa đúng.'); frame.hotline = DEFAULT_FRAME.hotline; }
  if (!/^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/.test(frame.email)) fail('Email chưa đúng.');
  for (const key of ['servicesTitle', 'highlightsTitle', 'supportTitle', 'formTitle', 'officesTitle', 'company', 'legal']) frame[key] = line(input[key], 500);
  frame.servicesFrom = Number.isInteger(input.servicesFrom) && frame.menu[input.servicesFrom] ? input.servicesFrom : -1;
  return frame;
}

module.exports = { DEFAULT_FRAME, readFrame, writeFrame, cleanFrame };
