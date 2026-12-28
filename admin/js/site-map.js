// Every tangleviet.vn page the new site may need, except blog posts that are not in the menu. Paths match the live site exactly (docs/adr/0002).
// Pages still awaiting a decision are included: see docs/page-review.md. Format: [name, path, children].
const SITE_MAP = [
  ['Trang chủ', '/'],
  ['Giới thiệu', '/gioi-thieu/'],
  ['Hội Viên Trăm Tuổi (LifeCare)', '/hoi-vien-tram-tuoi-lifecare/', [
    ['Kế Hoạch Trăm Tuổi', '/ke-hoach-tram-tuoi-tang-le-viet/'],
    ['Đăng ký hội viên', '/dang-ky-hoi-vien-tram-tuoi/', [
      ['Đăng ký hội viên thành công', '/dang-ky-hoi-vien-tram-tuoi/dang-ky-thanh-cong-hvtt/']]],
    ['Đăng ký thành công', '/dang-ky-thanh-cong/']]],
  ['Gói tang lễ', '/goi-mai-tang/', [
    ['Gói Tiêu Chuẩn | 39 Triệu', '/goi-tang-le-tieu-chuan-39-trieu/'],
    ['Gói Cao Cấp | 49 Triệu', '/goi-tang-le-cao-cap-49-trieu/'],
    ['Gói Đặc Biệt | 69 Triệu', '/goi-tang-le-dac-biet-69-trieu/'],
    ['Hậu Sự Toàn Diện', '/tang-le-gia-re-tron-goi-chi-tu-39-trieu/'],
    ['Tang Lễ Người Hoa', '/dich-vu-tang-le-nguoi-hoa-gia-re/'],
    ['Tang Lễ Kèm Hộc Lưu Tro', '/tron-goi-to-chuc-tang-le-kem-hoc-luu-tro-cot-chi-90-trieu/'],
    ['Thiết kế trọn gói (An Lạc Phúc)', '/dich-vu-tang-le-thiet-ke-tron-goi/']]],
  ['Dịch vụ', '/dich-vu/', [
    ['Dịch vụ an táng', '/dich-vu-an-tang/'],
    ['Dịch vụ hỏa táng', '/dich-vu-hoa-tang/'],
    ['Quy trình tổ chức tang lễ', '/quy-trinh-to-chuc-tang-le/'],
    ['Gửi tro cốt', '/gui-tro-cot/'],
    ['Thuê giường bệnh', '/thue-giuong-benh/'],
    ['Xe cấp cứu', '/xe-cap-cuu/'],
    ['Dịch Vụ Thuê Giường Bệnh (bài viết)', '/dich-vu-them/dich-vu-cho-thue-giuong-benh-tai-nha/'],
    ['Dịch Vụ Tư Vấn Đất Nghĩa Trang (bài viết)', '/nha-tang-le/dich-vu-tu-van-dat-nghia-trang/'],
    ['Dịch Vụ Tư Vấn Nơi Lưu Tro Cốt (bài viết)', '/nha-tang-le/dich-vu-tu-van-luu-giu-tro-cot-xu-huong-gin-giu-ky-uc-nguoi-da-khuat-trong-thoi-hien-dai/'],
    ['Dịch Vụ Hồi Hương Thi Hài (bài viết)', '/dich-vu-them/thu-tuc-xin-cap-phep-dua-thi-hai-ve-viet-nam/'],
    ['Đặt Xe Cấp Cứu Vận Chuyển (bài viết)', '/dich-vu-them/loi-ich-khi-su-dung-dich-vu-xe-cap-cuu-chuyen-dung/'],
    ['Cung Cấp Mâm Cúng Trọn Gói (bài viết)', '/dich-vu-them/tang-le-viet-lien-ket-phan-phoi-dich-vu-do-cung-tam-linh/'],
    ['Cung Cấp Đồ Thờ Cúng (bài viết)', '/dich-vu-them/tang-le-viet-lien-ket-phan-phoi-san-pham-tu-khong-gian-gom-bat-trang/'],
    ['Dịch Vụ Chăm Sóc Tại Nhà (bài viết)', '/dich-vu-them/dich-vu-cham-soc-giam-nhe-wecare247-doi-tac-cua-tang-le-viet/'],
    ['Dịch Vụ Cải Táng Trọn Gói (bài viết)', '/dich-vu-them/dich-vu-cai-tang-tron-goi-tai-tang-le-viet/']]],
  ['Nhà tang lễ – Nghĩa trang', '/nha-tang-le-nghia-trang/', [
    ['Nhà tang lễ', '/nha-tang-le/'],
    ['Nghĩa trang', '/nghia-trang/'],
    ['Nhà tang lễ Bệnh viện Quân y 175', '/nha-tang-le-benh-vien-quan-y-175-nha-tang-le-quoc-gia-phia-nam/']]],
  ['Sản phẩm', '/san-pham/', [
    ['Quan tài', '/quan-tai/', [
      ['Quan tài an táng', '/quan-tai-an-tang/', [
        ['Francis', '/san-pham/quan-tai-francis/'],
        ['Quan Hồng Ân', '/san-pham/quan-tai-an-tang-quan-hong-an/'],
        ['Quan Hưng Thịnh', '/san-pham/quan-tai-an-tang-quan-hung-thinh/'],
        ['Quan Tâm Nhã', '/san-pham/quan-tai-an-tang-quan-tam-nha/'],
        ['Quan Thiên Bảo', '/san-pham/quan-tai-an-tang-quan-thien-bao/'],
        ['Quan Trường Khánh', '/san-pham/quan-tai-an-tang-quan-truong-khanh/'],
        ['Queensland', '/san-pham/quan-tai-queensland/'],
        ['Rutherford', '/san-pham/quan-tai-an-tang-rutherford/'],
        ['Victoria', '/san-pham/quan-tai-an-tang-victoria/']]],
      ['Quan tài hỏa táng', '/quan-tai-hoa-tang/', [
        ['Asuka', '/san-pham/quan-tai-hoa-tang-asuka/'],
        ['Quan Linh Đài', '/san-pham/quan-tai-hoa-tang-quan-linh-dai/'],
        ['Quan Phúc Thiện', '/san-pham/quan-tai-quan-phuc-thien/'],
        ['Quan Tâm An', '/san-pham/quan-tai-hoa-tang-quan-tam-an/'],
        ['Quan Thanh Tịnh', '/san-pham/quan-tai-hoa-tang-quan-thanh-tinh/'],
        ['Quan Trường Phát', '/san-pham/quan-tai-quan-truong-phat/'],
        ['Quan Vĩnh Hằng', '/san-pham/quan-tai-hoa-tang-quan-vinh-hang/']]]]]]],
  ['Tin tức', '/tin-tuc/'],
  ['Liên hệ', '/lien-he/', [
    ['Thông tin liên hệ tư vấn', '/thong-tin-lien-he-tu-van/'],
    ['Đăng ký đại lý', '/dang-ky-dai-ly/']]],
  ['Chính sách bảo mật', '/chinh-sach-bao-mat/', [
    ['Chính sách thanh toán', '/chinh-sach-thanh-toan/'],
    ['Chính sách đổi trả hàng', '/chinh-sach-doi-tra-hang/'],
    ['Chính sách vận chuyển', '/chinh-sach-van-chuyen/'],
    ['Điều khoản dịch vụ', '/dieu-khoan-dich-vu/']]],
];
if (typeof module !== 'undefined') module.exports = SITE_MAP;
