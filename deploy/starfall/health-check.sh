#!/bin/bash
# 生产每 5 分钟健康日志。由 /opt/starfall/backup-leaderboard.sh 同目录部署。
set -u
mkdir -p /opt/starfall/logs
TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
BODY=$(docker exec starfall-api node -e 'fetch("http://127.0.0.1:8787/api/health").then(r=>r.text()).then(t=>process.stdout.write(t)).catch(e=>{process.stderr.write(e.message);process.exit(1)})' 2>&1)
CODE=$?
echo "$TS code=$CODE $BODY" >> /opt/starfall/logs/health.log
