# Luồng kết nối, triển khai và tách biệt dữ liệu (`tangleviet.com`)

Tài liệu này mô tả luồng kết nối hoàn chỉnh của website và hệ thống quản trị **Tang Lễ Việt** khi triển khai trên **Cloud Server Linux (iNET)** cùng tên miền `tangleviet.com` quản lý DNS tại **P.A. Vietnam**, đảm bảo **tách biệt hoàn toàn vùng dữ liệu** với các dự án khác chạy trên cùng máy chủ.

---

## 1. Sơ đồ luồng kết nối tổng thể

```mermaid
flowchart TD
    Visitor["Khách truy cập / Quản trị viên (Trình duyệt)"]
    DNS["DNS P.A. Vietnam (tangleviet.com & www.tangleviet.com)"]
    Nginx["Nginx Reverse Proxy (:80 -> 301 -> :443 SSL Let's Encrypt)"]
    App["tangleviet-com.service (127.0.0.1:8196 - Node v24.11.0 riêng)"]
    Env["/etc/tangleviet-com.env (SITE_PASSWORD / SITE_LIVE)"]
    DB["/var/lib/tangleviet-com/tangleviet.db (SQLite WAL - quyền 600)"]
    Uploads["/var/lib/tangleviet-com/uploads (Ảnh tải lên qua CMS)"]
    Backups["/var/lib/tangleviet-com/backups (Sao lưu tự động hằng ngày, giữ 14 ngày)"]
    Gmail["Gmail SMTP TLS (smtp.gmail.com:465 - tùy chọn khi bật Yêu cầu tư vấn)"]
    Other["Các dự án & DB khác trên server (/var/data, /var/www, PostgreSQL...)"]

    Visitor -->|"1. Phân giải tên miền (A record)"| DNS
    DNS -->|"2. Trỏ về IP Cloud Server iNET"| Nginx
    Nginx -->|"3. Proxy nội bộ + Host & X-Forwarded-For"| App
    Env -.->|"Cấu hình môi trường"| App
    App -->|"4. Đọc/ghi độc lập (user tangleviet-com)"| DB
    App -->|"Đọc/ghi ảnh tải lên"| Uploads
    App -->|"VACUUM INTO định kỳ mỗi ngày"| Backups
    App -.->|"Gửi email báo tư vấn (khi bật)"| Gmail
    App x--x|"Bị chặn cứng (Systemd InaccessiblePaths)"| Other
```

---

## 2. Chi tiết từng tầng kết nối

### Tầng 1 — Tên miền & DNS (P.A. Vietnam)
* Nameserver quản lý tại P.A. Vietnam: `ns1.pavietnam.vn`, `ns2.pavietnam.vn`, `nsbak.pavietnam.net`.
* Bản ghi DNS cần trỏ về IP Cloud Server iNET (`<SERVER_IP>`):
  * `A` `@` (`tangleviet.com`) → `<SERVER_IP>`
  * `A` `www` (`www.tangleviet.com`) → `<SERVER_IP>`
  * Không tạo bản ghi `AAAA` nếu server không cấp IPv6 công khai (tránh lỗi xác thực Let's Encrypt).

### Tầng 2 — Nginx Reverse Proxy & Chứng chỉ SSL (Let's Encrypt)
* Tệp cấu hình mẫu đóng gói sẵn: [`deploy/nginx-tangleviet.com.conf`](../deploy/nginx-tangleviet.com.conf).
* Cấu hình trên server: `/etc/nginx/sites-available/tangleviet.com` (symlink vào `/etc/nginx/sites-enabled/tangleviet.com`).
* Chức năng:
  * Chuyển hướng toàn bộ `HTTP (:80)` sang `HTTPS (:443)` với chứng chỉ Let's Encrypt cho cả `tangleviet.com` và `www.tangleviet.com` (tự động gia hạn qua `certbot.timer`).
  * Giới hạn kích thước tải lên `client_max_body_size 20M` (khớp với `MAX_BODY = 15 MB` trong `server.js`).
  * Chuyển tiếp về `http://127.0.0.1:8196` và giữ nguyên header `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` để chống giả mạo nguồn gửi (`Origin`) và giới hạn sai mật khẩu theo đúng IP thật (`TRUST_PROXY=1`).

### Tầng 3 — Ứng dụng Node.js (`tangleviet-com.service`)
* Quản lý bằng `systemd`: [`deploy/tangleviet-com.service`](../deploy/tangleviet-com.service).
* Chạy bằng bản Node.js riêng `v24.11.0` đặt tại `/opt/tangleviet-com/node/bin/node` (không phụ thuộc bản Node.js hệ thống mà các dự án khác đang dùng).
* Mã nguồn nằm riêng tại `/opt/tangleviet-com/app` (chỉ đọc đối với tiến trình ứng dụng).
* Chỉ lắng nghe cục bộ `127.0.0.1:8196` (không mở trực tiếp ra Internet).
* Giới hạn tài nguyên: tối đa `512 MB` RAM (`MemoryMax=512M`) và `100%` 1 lõi CPU (`CPUQuota=100%`).

### Tầng 4 — Vùng Database & Dữ liệu độc lập (`/var/lib/tangleviet-com`)
* Sử dụng **SQLite tích hợp sẵn của Node.js (`node:sqlite`)** ở chế độ `WAL`:
  * `/var/lib/tangleviet-com/tangleviet.db` (quyền `600`, chỉ user `tangleviet-com` đọc/ghi).
  * `/var/lib/tangleviet-com/uploads/` — chứa hình ảnh nhân viên tải lên trong CMS.
  * `/var/lib/tangleviet-com/backups/` — tự động sao lưu 1 bản hoàn chỉnh mỗi ngày bằng `VACUUM INTO` (giữ 14 bản gần nhất) kèm thư mục `uploads/`.
  * `/var/lib/tangleviet-com/gmail-app-password.txt` (nếu bật email tư vấn) — tách khỏi database và không nằm trong bản sao lưu hay Git.
* Tệp `database/tangleviet.db` trong kho GitHub **chỉ là dữ liệu khởi tạo** cho lần cài đặt đầu tiên khi server chưa có database; mọi lần cập nhật code về sau **không bao giờ ghi đè** `/var/lib/tangleviet-com/tangleviet.db`.

---

## 3. Cơ chế cô lập hoàn toàn khỏi các dự án khác trên cùng Cloud Server

Để tránh chồng chéo mã nguồn hoặc xung đột cơ sở dữ liệu với các dự án khác chạy chung trên máy chủ iNET, `tangleviet-com` được cô lập theo 5 lớp:

| Lớp cô lập | Thiết lập của `tangleviet-com` | Tác dụng |
|---|---|---|
| **Tài khoản hệ điều hành** | User/Group riêng `tangleviet-com` (`--no-create-home`, `--shell /usr/sbin/nologin`) | Không chạy bằng `root`, không dùng chung tiến trình với PM2 hay dịch vụ khác |
| **Mã nguồn & Runtime** | `/opt/tangleviet-com/app` và `/opt/tangleviet-com/node` (`v24.11.0`) | Nâng cấp Node hay code của dự án khác không làm lỗi `tangleviet.com` |
| **Cổng mạng nội bộ** | `127.0.0.1:8196` | Không trùng cổng với các ứng dụng khác trên server |
| **Vùng dữ liệu & quyền file** | `/var/lib/tangleviet-com` (`700`), `tangleviet.db` (`600`), `UMask=0077` | Dữ liệu SQLite, ảnh upload và backup nằm gọn trong 1 vùng riêng |
| **Systemd Kernel Sandbox** | `ProtectSystem=strict`, `ProtectHome=true`, `PrivateTmp=true`, `NoNewPrivileges=true`, `InaccessiblePaths` | Khóa cứng ở cấp nhân hệ điều hành: tiến trình `tangleviet-com` bị trả `Permission denied` khi truy cập `/var/data`, `/var/www`, `/var/lib/postgresql`, `/run/postgresql`, `/var/lib/mysql`, `/var/lib/mariadb`, `/var/lib/mongodb`, `/var/lib/redis`, `/run/docker.sock` |

---

## 4. Phân tách quyền truy cập (Công khai, Bảo vệ SEO & Quản trị)

1. **Khách truy cập website (`https://tangleviet.com/`):**
   * Nếu `/etc/tangleviet-com.env` có `SITE_PASSWORD=<mật khẩu>` → toàn bộ website (kể cả trang chủ) sẽ hỏi mật khẩu trình duyệt (`HTTP 401 Basic Auth`).
   * Nếu đặt `SITE_PASSWORD=` (để trống) → khách truy cập mở thẳng trang công khai (`HTTP 200`).
2. **Bảo vệ SEO trong giai đoạn thử nghiệm:**
   * Khi chưa đặt `SITE_LIVE=1`, mọi trang đều gửi header `X-Robots-Tag: noindex, nofollow` và `/robots.txt` trả `Disallow: /` để Google không lập chỉ mục nhầm, bảo vệ thứ hạng của `tangleviet.vn`.
   * Khi chuyển sang chạy chính thức công khai cho Google, thêm `SITE_LIVE=1` (và `SITE_URL=https://...` nếu cần) vào `/etc/tangleviet-com.env` rồi khởi động lại dịch vụ.
3. **Khu vực Quản trị (`/web-admin.html`, `/ux-builder.html`, `/api/cms/*`):**
   * Luôn bắt buộc đăng nhập qua `/login.html` bằng tài khoản lưu trong bảng `admin_users` (`super_admin` hoặc `editor`).
   * Cookie phiên đăng nhập `tlv_session` bật `HttpOnly; SameSite=Strict; Secure`; sai mật khẩu 5 lần tự khóa 15 phút theo từng địa chỉ IP thật.
   * Trên môi trường `NODE_ENV=production` / `TRUST_PROXY=1`, màn hình tự tạo tài khoản trên trình duyệt bị tắt hoàn toàn; tài khoản quản trị đầu tiên được tạo trực tiếp trên server qua `deploy/create-admin.sh`.

---

## 5. Quy trình cài đặt, vận hành và nâng cấp

### A. Cài đặt lần đầu trên Cloud Server Ubuntu/Debian
```bash
mkdir -p /opt/tangleviet-com
git clone https://github.com/mrtuyen861991/tangleviet-com.git /opt/tangleviet-com/app
bash /opt/tangleviet-com/app/deploy/install.sh

# Cấu hình Nginx và cấp SSL Let's Encrypt
cp /opt/tangleviet-com/app/deploy/nginx-tangleviet.com.conf /etc/nginx/sites-available/tangleviet.com
ln -sf /etc/nginx/sites-available/tangleviet.com /etc/nginx/sites-enabled/tangleviet.com
nginx -t && systemctl reload nginx
certbot --nginx -d tangleviet.com -d www.tangleviet.com --redirect

# Tạo tài khoản Quản trị viên đầu tiên
bash /opt/tangleviet-com/app/deploy/create-admin.sh admin "Quản trị viên" info.tangleviet@gmail.com
```

### B. Chỉnh sửa nội dung website
* Đăng nhập trực tiếp tại `https://tangleviet.com/web-admin.html` để sửa trang, bài viết, hình ảnh, menu/footer, chuyển hướng URL.
* Không cần động vào GitHub hay SSH; mọi thay đổi lưu trực tiếp vào `/var/lib/tangleviet-com/tangleviet.db`.

### C. Nâng cấp mã nguồn từ GitHub lên server
```bash
git -C /opt/tangleviet-com/app pull --ff-only && bash /opt/tangleviet-com/app/deploy/install.sh
```
* Không làm mất dữ liệu hay ảnh đã tải lên trong `/var/lib/tangleviet-com`.
* Nếu phiên bản mới có thay đổi cấu trúc bảng, hệ thống tự động tạo bản sao lưu `/var/lib/tangleviet-com/backups/before-update-*.db` trước khi áp dụng.

### D. Khôi phục từ bản sao lưu khi cần
```bash
systemctl stop tangleviet-com
rm -f /var/lib/tangleviet-com/tangleviet.db-wal /var/lib/tangleviet-com/tangleviet.db-shm
cp /var/lib/tangleviet-com/backups/tangleviet-YYYY-MM-DD.db /var/lib/tangleviet-com/tangleviet.db
chown tangleviet-com:tangleviet-com /var/lib/tangleviet-com/tangleviet.db
chmod 600 /var/lib/tangleviet-com/tangleviet.db
systemctl start tangleviet-com
```
