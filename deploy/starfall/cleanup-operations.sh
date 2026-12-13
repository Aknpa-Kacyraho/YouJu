#!/bin/bash
# 独立 operations 审计清理；幂等由 action_receipts 承担。
set -u
mkdir -p /opt/starfall/logs
IMAGE=$(grep '^YOUJU_IMAGE=' /opt/youju/.env 2>/dev/null | cut -d= -f2)
IMAGE=${IMAGE:-youju:0.9.19}
docker run --rm \
  --entrypoint node \
  -e STARFALL_DATA_DIR=/opt/starfall/data \
  -v /opt/starfall:/opt/starfall \
  -w /opt/starfall/server \
  "$IMAGE" cleanup-operations.mjs --apply >> /opt/starfall/logs/operations.log 2>&1
