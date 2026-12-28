#!/usr/bin/env bash
# Creates a super_admin account in the isolated server database (/var/lib/tangleviet-com/tangleviet.db).
# Run as root on the server. Runs Node as user tangleviet-com so database file ownership is preserved.
# Usage:
#   bash /opt/tangleviet-com/app/deploy/create-admin.sh [username] [full_name] [email]
set -euo pipefail

NAME=tangleviet-com
BASE=/opt/$NAME
APP=$BASE/app
DATA=/var/lib/$NAME
DB=$DATA/tangleviet.db

[ "$(id -u)" = 0 ] || { echo 'Run as root.'; exit 1; }
[ -f "$DB" ] || { echo "Database not found: $DB. Run deploy/install.sh first."; exit 1; }

USERNAME=${1:-admin}
FULL_NAME=${2:-"Quản trị viên"}
EMAIL=${3:-"info.tangleviet@gmail.com"}

read -r -s -p "Mật khẩu cho '$USERNAME' (ít nhất 10 ký tự; bỏ trống để tự sinh): " PASSWORD
echo

export TLV_USER="$USERNAME"
export TLV_NAME="$FULL_NAME"
export TLV_EMAIL="$EMAIL"

was_active=0
if systemctl is-active --quiet "$NAME"; then
  was_active=1
  systemctl stop "$NAME"
fi
restart_service() {
  if [ "$was_active" = 1 ]; then
    systemctl start "$NAME"
  fi
}
trap restart_service EXIT

printf '%s' "$PASSWORD" | su -s /bin/sh --whitelist-environment=TLV_USER,TLV_NAME,TLV_EMAIL "$NAME" -c "$BASE/node/bin/node -" <<'JS'
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, accountError } = require('/opt/tangleviet-com/app/server/auth');

const username = String(process.env.TLV_USER || '').trim().toLowerCase();
const fullName = String(process.env.TLV_NAME || '').trim() || username;
const email = String(process.env.TLV_EMAIL || '').trim();
let password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
let generated = false;

if (!password) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(12);
  let rand = '';
  for (const b of bytes) rand += chars[b % chars.length];
  password = 'Tlv@' + rand;
  generated = true;
}

const err = accountError(username, password);
if (err) {
  console.error('Lỗi:', err);
  process.exit(1);
}

const db = new DatabaseSync('/var/lib/tangleviet-com/tangleviet.db');
try {
  const exists = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(username);
  if (exists) {
    console.error(`Tài khoản '${username}' đã tồn tại.`);
    process.exit(1);
  }
  db.prepare("INSERT INTO admin_users (username, password, full_name, role, email) VALUES (?, ?, ?, 'super_admin', ?)")
    .run(username, hashPassword(password), fullName, email);
  console.log(`Đã tạo tài khoản Quản trị viên: ${username} (${fullName})`);
  if (generated) console.log(`Mật khẩu tự sinh: ${password}`);
} finally {
  db.close();
}
JS
