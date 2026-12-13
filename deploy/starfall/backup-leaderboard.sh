#!/bin/bash
set -euo pipefail
mkdir -p /opt/starfall/backups

# SQLite 是服务器权威存档；WAL 模式下必须用 backup-db.mjs 做一致性快照。
if [ -f /opt/starfall/data/starfall.db ]; then
  cd /opt/starfall/server
  STARFALL_DATA_DIR=/opt/starfall/data \
    BACKUP_DIR=/opt/starfall/backups \
    node backup-db.mjs || echo "starfall db backup failed" >&2
fi

# 迁移前的旧 JSON（cloud-saves/auth/leaderboard）继续按旧规则保留。
cp /opt/starfall/data/leaderboard.json "/opt/starfall/backups/leaderboard-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/cloud-saves.json "/opt/starfall/backups/cloud-saves-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/cloud-saves.json.bak "/opt/starfall/backups/cloud-saves-$(date +%Y%m%d).bak.json" 2>/dev/null || true
cp /opt/starfall/data/auth.json "/opt/starfall/backups/auth-$(date +%Y%m%d).json" 2>/dev/null || true
cp /opt/starfall/data/auth.json.bak "/opt/starfall/backups/auth-$(date +%Y%m%d).bak.json" 2>/dev/null || true

find /opt/starfall/backups -name 'leaderboard-*.json' -mtime +14 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'cloud-saves-*.json' -mtime +30 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'auth-*.json' -mtime +30 -delete 2>/dev/null || true
find /opt/starfall/backups -name 'starfall-*.db' -mtime +30 -delete 2>/dev/null || true
