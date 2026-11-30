#!/usr/bin/env bash
set -euo pipefail

# P4-1-OPS: run the existing P4-1 SQLite backup inside the tools image.
# Install as /opt/youju/db-backup.sh; cron: 0 3 * * * with flock.
# The data volume is read-only; only the backups volume is writable.
exec docker run --rm \
  --read-only \
  --cap-drop=ALL \
  --security-opt no-new-privileges \
  --network none \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --user 1000:1000 \
  --env-file /opt/youju/.env \
  -e BACKUP_DIR=/app/backups \
  -v youju_data:/app/data:ro \
  -v youju_backups:/app/backups \
  youju-tools:0.1.2 \
  node scripts/backup-db.mjs
