#!/bin/bash
set -euo pipefail
mkdir -p /opt/starfall/backups
cp /opt/starfall/data/leaderboard.json "/opt/starfall/backups/leaderboard-$(date +%Y%m%d).json" 2>/dev/null || true
find /opt/starfall/backups -name 'leaderboard-*.json' -mtime +14 -delete 2>/dev/null || true
