#!/usr/bin/env bash
set -euo pipefail

# SQLite 在线热备脚本（适配 WAL 模式，自动保留最近 7 份 .db.gz 压缩备份）
# 可手动执行：sudo bash /opt/hongniang/deploy/backup-db.sh
# 默认由 /etc/cron.d/hongniang-backup 每日凌晨 03:30 自动执行

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
KEEP_COUNT="${KEEP_COUNT:-7}"
CONTAINER_NAME="${CONTAINER_NAME:-hongniang-app}"

log() {
  printf '[%s] [backup] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if [[ ! -d "${DATA_DIR}" ]]; then
  log "数据目录 ${DATA_DIR} 不存在，跳过本次备份。"
  exit 0
fi

mapfile -t DB_FILES < <(
  find "${DATA_DIR}" -maxdepth 1 -type f \
    \( -name '*.db' -o -name '*.sqlite' -o -name '*.sqlite3' \) 2>/dev/null | sort
)

if [[ "${#DB_FILES[@]}" -eq 0 ]]; then
  log "在 ${DATA_DIR} 中未发现 SQLite 数据库文件，跳过本次备份。"
  exit 0
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

TS="$(date '+%Y%m%d-%H%M%S')"

backup_one_db() {
  local db_file="$1"
  if [[ ! -s "${db_file}" ]]; then
    log "跳过空数据库文件：${db_file}"
    return 0
  fi

  local file_name base_name tmp_backup dest_file
  file_name="$(basename "${db_file}")"
  base_name="${file_name%.*}"
  tmp_backup="${TMP_DIR}/${base_name}.db"
  dest_file="${BACKUP_DIR}/${base_name}-${TS}.db.gz"

  if command -v sqlite3 >/dev/null 2>&1; then
    # 以数据库文件自身属主 UID/GID 执行热备，避免在 WAL 模式下把 -shm/-wal 变成 root 属主
    local db_uid db_gid
    db_uid="$(stat -c '%u' "${db_file}")"
    db_gid="$(stat -c '%g' "${db_file}")"
    if [[ "${EUID}" -eq 0 ]] && command -v setpriv >/dev/null 2>&1; then
      chown "${db_uid}:${db_gid}" "${TMP_DIR}"
      setpriv --reuid="${db_uid}" --regid="${db_gid}" --clear-groups \
        sqlite3 "${db_file}" ".timeout 5000" ".backup '${tmp_backup}'"
    else
      sqlite3 "${db_file}" ".timeout 5000" ".backup '${tmp_backup}'"
    fi
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Fxq "${CONTAINER_NAME}"; then
    # 兜底方案：借助容器内 Node 24 内置 node:sqlite 执行 VACUUM INTO 在线快照
    local container_db="/app/data/${file_name}"
    local container_tmp="/tmp/hn-backup-${TS}.db"
    docker exec "${CONTAINER_NAME}" node --input-type=module -e "
      import { DatabaseSync } from 'node:sqlite';
      const db = new DatabaseSync(process.argv[1], { timeout: 5000 });
      const dst = process.argv[2].replace(/'/g, \"''\");
      db.exec(\"VACUUM INTO '\" + dst + \"'\");
      db.close();
    " "${container_db}" "${container_tmp}"
    docker cp "${CONTAINER_NAME}:${container_tmp}" "${tmp_backup}"
    docker exec "${CONTAINER_NAME}" rm -f "${container_tmp}" || true
  else
    log "错误：未安装 sqlite3 且容器 ${CONTAINER_NAME} 未运行，无法安全热备 ${db_file}。"
    return 1
  fi

  gzip -c "${tmp_backup}" > "${dest_file}"
  chmod 600 "${dest_file}"
  rm -f "${tmp_backup}"

  local size_human
  size_human="$(du -h "${dest_file}" | awk '{print $1}')"
  log "备份完成：${dest_file} (${size_human})"

  # 仅保留最近 KEEP_COUNT 份备份，保护 40G 磁盘空间
  mapfile -t OLD_BACKUPS < <(
    find "${BACKUP_DIR}" -maxdepth 1 -type f -name "${base_name}-*.db.gz" 2>/dev/null \
      | sort -r \
      | tail -n +"$((KEEP_COUNT + 1))"
  )

  if [[ "${#OLD_BACKUPS[@]}" -gt 0 ]]; then
    for old_file in "${OLD_BACKUPS[@]}"; do
      rm -f "${old_file}"
      log "清理过期备份：${old_file}"
    done
  fi
}

for db in "${DB_FILES[@]}"; do
  backup_one_db "${db}"
done
