# Tang Lễ Việt (`tangleviet.com`)

Website và hệ thống quản trị nội dung (CMS / UX Builder) của **Tang Lễ Việt**, xây dựng thuần bằng **Node.js** (`>= 22.13`, không phụ thuộc thư viện `npm` ngoài) và **SQLite tích hợp sẵn** (`node:sqlite`).

## Cấu trúc dự án

```text
├── server.js                     # Máy chủ HTTP, định tuyến trang công khai, admin và API
├── app.js                        # Tệp khởi động cho các hosting panel (cPanel / DirectAdmin)
├── server/                       # Xử lý DB SQLite, đăng nhập, CMS API, Yêu cầu tư vấn, Tốc độ website
├── admin/                        # Giao diện quản trị (/web-admin.html, /ux-builder.html, /login.html)
├── public/                       # CSS, JS, phông chữ và hình ảnh đi kèm giao diện
├── site/                         # Nội dung HTML gốc để khởi tạo & khôi phục bản mặc định
├── database/                     # Dữ liệu khởi tạo ban đầu (chỉ dùng cho lần cài đặt đầu tiên)
├── deploy/                       # Bộ cài đặt cô lập trên Linux (systemd, Nginx template, tạo Admin)
│   ├── install.sh                # Cài đặt / cập nhật an toàn (Node riêng, user riêng, DB riêng)
│   ├── tangleviet-com.service    # Systemd service khóa sandbox cô lập khỏi các dự án khác
│   ├── nginx-tangleviet.com.conf # Cấu hình mẫu Nginx Reverse Proxy + hướng dẫn Certbot SSL
│   └── create-admin.sh           # Tạo tài khoản Quản trị viên trên server production
├── docs/
│   ├── connection-flow.md        # Sơ đồ & mô tả chi tiết luồng kết nối, DNS, SSL và tách biệt DB
│   ├── page-review.md            # Danh sách rà soát các trang chuyển từ tangleviet.vn
│   └── adr/                      # Các quyết định kiến trúc (ADR)
└── test/                         # Bộ kiểm thử tự động (chạy bằng node --test)
```

## Chạy thử trên máy tính

Yêu cầu **Node.js >= 22.13** (không cần chạy `npm install`):

```bash
npm start
# Website:  http://localhost:8096/
# Quản trị: http://localhost:8096/web-admin.html

npm test
```

## Luồng kết nối & Triển khai trên Cloud Server (iNET + P.A. Vietnam)

Xem đầy đủ sơ đồ và hướng dẫn chi tiết tại **[`docs/connection-flow.md`](docs/connection-flow.md)**:

* **Luồng truy cập:** `Trình duyệt` → `DNS P.A. Vietnam (tangleviet.com)` → `Nginx HTTPS (:443 Let's Encrypt)` → `tangleviet-com.service (127.0.0.1:8196)` → `SQLite độc lập (/var/lib/tangleviet-com/tangleviet.db)`.
* **Tách biệt dữ liệu:** Dùng user hệ điều hành riêng (`tangleviet-com`), Node riêng (`/opt/tangleviet-com/node`), vùng database riêng (`/var/lib/tangleviet-com`, quyền `700`/`600`), và khóa cứng systemd sandbox (`ProtectSystem=strict`, `InaccessiblePaths` chặn `/var/data`, `/var/www`, PostgreSQL, MySQL, MongoDB, Redis, Docker).
* **Cập nhật mã nguồn trên server:**
  ```bash
  git -C /opt/tangleviet-com/app pull --ff-only && bash /opt/tangleviet-com/app/deploy/install.sh
  ```

## Lưu ý bảo mật

* Không đưa mật khẩu, tệp `.env`, khóa SSH, IP máy chủ hay dữ liệu khách hàng vào Git.
* Sau lần cài đặt đầu tiên, dữ liệu thật nằm hoàn toàn ở `/var/lib/tangleviet-com/tangleviet.db` trên server; không sửa nội dung bằng cách ghi đè `database/tangleviet.db` trong Git.
