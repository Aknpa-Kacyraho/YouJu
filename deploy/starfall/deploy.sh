#!/usr/bin/env bash
# 在 VPS 上执行（需要 sudo）。解压 starfall-deploy.zip 后运行。
# 只安装静态文件、排行榜服务与 systemd；Caddy 配置请按 README 单独追加并 validate。
set -euo pipefail

APP_DIR=/opt/starfall
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "node not found; install Node 22+ first" >&2
  exit 1
fi

sudo mkdir -p "$APP_DIR/dist" "$APP_DIR/server" "$APP_DIR/data"
sudo rm -rf "$APP_DIR/dist"
sudo cp -r "$SRC_DIR/dist" "$APP_DIR/dist"
sudo install -m 644 "$SRC_DIR/server.mjs" "$APP_DIR/server/server.mjs"
sudo install -m 644 "$SRC_DIR/package.json" "$APP_DIR/server/package.json"
sudo chown -R ubuntu:ubuntu "$APP_DIR"

sudo install -m 644 "$SRC_DIR/starfall.service" /etc/systemd/system/starfall.service
sudo systemctl daemon-reload
sudo systemctl enable --now starfall

echo "service: $(sudo systemctl is-active starfall)"
echo "health:  $(curl -fsS http://127.0.0.1:8787/api/health || echo failed)"
echo "static:  $APP_DIR/dist/index.html"
echo "next:    add Caddyfile block, validate, reload; ensure DNS A record."
