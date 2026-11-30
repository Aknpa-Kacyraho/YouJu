#!/usr/bin/env bash
set -euo pipefail

# STUDIO-DATA-01: back up data/studio JSON + .bak to the youju_backups volume.
# Install as /opt/youju/studio-backup.sh; cron: 20 3 * * *.
# /opt/youju/studio-tools contains read-only scripts/src/tsconfig mounts.
exec docker run --rm \
  --env-file /opt/youju/.env \
  -e STUDIO_DATA_DIR=/app/data/studio \
  -e STUDIO_BACKUP_DIR=/app/backups/studio \
  -e STUDIO_BACKUP_REQUIRE_AGE=true \
  -v youju_data:/app/data:ro \
  -v youju_backups:/app/backups \
  -v /opt/youju/studio-tools/src:/app/src:ro \
  -v /opt/youju/studio-tools/scripts:/app/studio-scripts:ro \
  -v /opt/youju/studio-tools/tsconfig.json:/app/tsconfig.json:ro \
  youju-tools:0.1.2 \
  npx --no-install tsx /app/studio-scripts/studio-backup.ts
