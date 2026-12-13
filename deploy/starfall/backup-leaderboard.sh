#!/bin/bash
# 星渡每日备份：SQLite 使用容器内 backup-db.mjs，旧 JSON 继续复制。
set -u

mkdir -p /opt/starfall/backups /opt/starfall/logs

IMAGE=$(grep '^YOUJU_IMAGE=' /opt/youju/.env 2>/dev/null | cut -d= -f2)
IMAGE=${IMAGE:-youju:0.9.19}

if [ -f /opt/starfall/data/starfall.db ]; then
  docker run --rm \
    --entrypoint node \
    -e STARFALL_DATA_DIR=/opt/starfall/data \
    -e BACKUP_DIR=/opt/starfall/backups \
    -v /opt/starfall:/opt/starfall \
    -w /opt/starfall/server \
    "$IMAGE" backup-db.mjs >> /opt/starfall/logs/backup.log 2>&1 \
    || echo "$(date -u +%FT%TZ) sqlite backup failed" >> /opt/starfall/logs/backup.log
fi

cp /opt/starfall/data/leaderboard.json "/opt/starfall/backups/leaderboard-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/cloud-saves.json "/opt/starfall/backups/cloud-saves-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/cloud-saves.json.bak "/opt/starfall/backups/cloud-saves-$(date +%Y%m%d).bak.json" 2>/dev/null || true
cp /opt/starfall/data/auth.json "/opt/starfall/backups/auth-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/auth.json.bak "/opt/starfall/backups/auth-$(date +%Y%m%d).bak.json" 2>/dev/null || true

find /opt/starfall/backups -name 'leaderboard-*.json' -mtime +14 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'cloud-saves-*.json' -mtime +30 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'auth-*.json' -mtime +30 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'starfall-*.db' -mtime +30 -delete 2>/dev/null || true
