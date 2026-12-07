#!/usr/bin/env bash
# 可选异地灾备钩子：将本地 /opt/hongniang/backups/ 最新 .db.gz 同步至阿里云 OSS（低频存储）。
# 用法：在 ECS 安装 ossutil 后，配置环境变量（或在 /etc/default/hongniang-oss-backup 中配置）：
#   OSS_BUCKET_URI="oss://your-bucket-name/hongniang-backups/"
#   OSS_STORAGE_CLASS="IA"   # 标准 Standard / 低频 IA / 归档 Archive
# 并在 crontab 中紧接 03:30 backup-db.sh 之后于 03:40 执行：
#   40 3 * * * /opt/hongniang/deploy/backup-to-oss.sh >> /var/log/hongniang-oss-backup.log 2>&1

set -euo pipefail

if [ -f /etc/default/hongniang-oss-backup ]; then
  # shellcheck disable=SC1091
  source /etc/default/hongniang-oss-backup
fi

BACKUP_DIR="${BACKUP_DIR:-/opt/hongniang/backups}"
OSS_BUCKET_URI="${OSS_BUCKET_URI:-}"
OSS_STORAGE_CLASS="${OSS_STORAGE_CLASS:-IA}"

if [ -z "$OSS_BUCKET_URI" ]; then
  echo "[$(date '+%F %T')] [oss-backup] 未配置 OSS_BUCKET_URI，跳过 OSS 同步。"
  exit 0
fi

if ! command -v ossutil >/dev/null 2>&1; then
  echo "[$(date '+%F %T')] [oss-backup] 未检测到 ossutil，请先安装阿里云 ossutil。" >&2
  exit 1
fi

LATEST_FILE="$(ls -1t "${BACKUP_DIR}"/hongniang-*.db.gz 2>/dev/null | head -n 1 || true)"
if [ -z "$LATEST_FILE" ]; then
  echo "[$(date '+%F %T')] [oss-backup] 目录 ${BACKUP_DIR} 下无备份文件。" >&2
  exit 1
fi

BASENAME="$(basename "$LATEST_FILE")"
DEST="${OSS_BUCKET_URI%/}/${BASENAME}"

echo "[$(date '+%F %T')] [oss-backup] 正在上传 ${LATEST_FILE} -> ${DEST} (StorageClass=${OSS_STORAGE_CLASS})"
ossutil cp "$LATEST_FILE" "$DEST" --meta "X-Oss-Storage-Class:${OSS_STORAGE_CLASS}" --force
echo "[$(date '+%F %T')] [oss-backup] 异地同步完成：${DEST}"
