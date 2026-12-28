#!/usr/bin/env bash
# Installs or updates tangleviet.com on the server. Run as root from the clone in /opt/tangleviet-com/app.
# Touches only its own user, folders, port and service. Does not configure the web server (HTTPS) in front of it.
set -euo pipefail

NAME=tangleviet-com
BASE=/opt/$NAME
APP=$BASE/app
DATA=/var/lib/$NAME
ENV_FILE=/etc/$NAME.env
PORT=8196
NODE=v24.11.0

[ "$(id -u)" = 0 ] || { echo 'Run as root.'; exit 1; }
[ "$(cd "$(dirname "$0")/.." && pwd -P)" = "$APP" ] || { echo "Clone the repository to $APP first."; exit 1; }
if ! systemctl is-active --quiet $NAME && ss -ltnH "sport = :$PORT" | grep -q .; then
  echo "Port $PORT is used by another program. Nothing was changed."; exit 1
fi

id $NAME >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin $NAME

# Its own copy of Node, so other programs on the server keep theirs.
if [ "$("$BASE/node/bin/node" -v 2>/dev/null || true)" != "$NODE" ]; then
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo 'Unsupported processor.'; exit 1 ;; esac
  file=node-$NODE-linux-$arch.tar.gz
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "https://nodejs.org/dist/$NODE/$file" -o "$tmp/$file"
  curl -fsSL "https://nodejs.org/dist/$NODE/SHASUMS256.txt" -o "$tmp/sums"
  (cd "$tmp" && grep " $file\$" sums | sha256sum -c -)
  mkdir "$tmp/node" && tar -xzf "$tmp/$file" -C "$tmp/node" --strip-components=1
  chmod 755 "$tmp/node"
  rm -rf "$BASE/node" && mv "$tmp/node" "$BASE/node"
fi

# First install only: an existing database is never replaced by the copy in the repository.
install -d -o $NAME -g $NAME -m 700 "$DATA"
if [ ! -e "$DATA/tangleviet.db" ]; then
  cp -R "$APP/database/uploads" "$DATA/"
  cp "$APP/database/tangleviet.db" "$DATA/tangleviet.db"
  chmod 600 "$DATA/tangleviet.db"
  chown -R $NAME:$NAME "$DATA"
fi

if [ ! -e $ENV_FILE ]; then
  (umask 077; echo "SITE_PASSWORD=$(od -An -N9 -tx1 /dev/urandom | tr -d ' \n')" > $ENV_FILE)
fi

install -m 644 "$APP/deploy/$NAME.service" /etc/systemd/system/$NAME.service
systemctl daemon-reload
systemctl enable --quiet $NAME
systemctl restart $NAME
expected=200
if grep -Eq '^[[:space:]]*SITE_PASSWORD=.+' "$ENV_FILE"; then
  expected=401
fi
for _ in 1 2 3 4 5 6 7 8 9 10; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || true)
  if [ "$code" = "$expected" ]; then
    if [ "$expected" = 401 ]; then
      echo "Running on 127.0.0.1:$PORT (password-protected). Password: $ENV_FILE"
    else
      echo "Running on 127.0.0.1:$PORT (public; noindex unless SITE_LIVE=1)."
    fi
    exit 0
  fi
  sleep 1
done
journalctl -u $NAME -n 30 --no-pager; exit 1
