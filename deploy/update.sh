#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 红娘信息收集与提成归属管理系统 — 一键拉取更新脚本
# 功能：更新前热备数据库 -> git pull --ff-only -> 自动识别 HTTP/HTTPS 模式重建 ->
#       清理多余镜像保护 40G 磁盘 -> 校验 /api/health
# 用法：
#   sudo bash /opt/hongniang/deploy/update.sh
#   sudo bash /opt/hongniang/deploy/update.sh --no-pull   # 仅应用本地 .env 变更并重启
# ==============================================================================

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
ENV_FILE="${APP_DIR}/.env"
NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmmirror.com}"
CONTAINER_NAME="hongniang-app"
CADDY_CONTAINER_NAME="hongniang-caddy"

NO_PULL=0
for arg in "$@"; do
  case "${arg}" in
    --no-pull)
      NO_PULL=1
      ;;
    -h|--help)
      printf '用法: %s [--no-pull]\n' "$0"
      printf '  --no-pull  跳过 git pull，直接按当前代码与 .env 重新构建/切换 HTTP 或 HTTPS 模式\n'
      exit 0
      ;;
    *)
      printf '[update] 未知参数：%s（可用 --help 查看用法）\n' "${arg}" >&2
      exit 1
      ;;
  esac
done

log() {
  printf '\n[update] %s\n' "$*"
}

warn() {
  printf '\n[update] [WARN] %s\n' "$*" >&2
}

die() {
  printf '\n[update] [ERROR] %s\n' "$*" >&2
  exit 1
}

get_env_var() {
  local file="$1" key="$2"
  grep -E "^${key}=" "${file}" 2>/dev/null | tail -n 1 | cut -d'=' -f2- | tr -d '"\047\r ' || true
}

command -v docker >/dev/null 2>&1 || die "未检测到 docker，请先运行 deploy/install-ubuntu.sh。"
docker compose version >/dev/null 2>&1 || die "未检测到 docker compose 插件。"
[[ -f "${ENV_FILE}" ]] || die "未找到 ${ENV_FILE}，请先完成初始化部署。"

# 1. 更新前执行一次 SQLite 在线热备（若尚无数据库会自动跳过）
if [[ -f "${APP_DIR}/deploy/backup-db.sh" ]]; then
  log "1/5 更新前执行数据库快照备份..."
  bash "${APP_DIR}/deploy/backup-db.sh" || warn "更新前备份失败，将继续检查更新流程。"
fi

# 2. 拉取最新代码
if [[ "${NO_PULL}" -eq 0 ]]; then
  log "2/5 从远程仓库拉取最新代码 (git pull --ff-only)..."
  if [[ -d "${APP_DIR}/.git" ]]; then
    if ! git -C "${APP_DIR}" pull --ff-only; then
      die "git pull --ff-only 失败（可能存在本地未提交改动或分支分叉），请先在 ${APP_DIR} 执行 git status 排查。"
    fi
  else
    warn "${APP_DIR} 不是 Git 仓库，跳过 git pull。"
  fi
else
  log "2/5 已指定 --no-pull，跳过 git pull。"
fi

chmod +x "${APP_DIR}/deploy/"*.sh 2>/dev/null || true

# 3. 根据 .env 中是否配置 DOMAIN 自动选择 HTTP 直连模式或 Caddy 自动 HTTPS 模式
DOMAIN_VAL="$(get_env_var "${ENV_FILE}" "DOMAIN")"
PUBLIC_BASE_URL_VAL="$(get_env_var "${ENV_FILE}" "PUBLIC_BASE_URL")"

COMPOSE_FILES=(-f "${APP_DIR}/deploy/docker-compose.yml")
if [[ -n "${DOMAIN_VAL}" ]]; then
  log "3/5 检测到 DOMAIN=${DOMAIN_VAL}，以 Caddy 自动 HTTPS 模式构建并重启..."
  COMPOSE_FILES+=(-f "${APP_DIR}/deploy/docker-compose.https.yml")
  if [[ "${PUBLIC_BASE_URL_VAL}" == http://* ]]; then
    warn "当前 PUBLIC_BASE_URL=${PUBLIC_BASE_URL_VAL} 仍为 http://，建议改为 https://${DOMAIN_VAL} 以使红娘二维码使用 HTTPS 链接。"
  fi
else
  log "3/5 DOMAIN 为空，以 HTTP 公网 IP 直连模式（80 端口）构建并重启..."
  # 若此前启用过 Caddy，先释放宿主机 80 端口，避免 app 重建绑定 80 端口时冲突
  if docker ps -a --format '{{.Names}}' | grep -Fxq "${CADDY_CONTAINER_NAME}"; then
    log "检测到旧的 ${CADDY_CONTAINER_NAME} 容器，先停止并移除以释放 80 端口..."
    docker rm -f "${CADDY_CONTAINER_NAME}" >/dev/null 2>&1 || true
  fi
fi

NPM_REGISTRY="${NPM_REGISTRY}" docker compose \
  --env-file "${ENV_FILE}" \
  "${COMPOSE_FILES[@]}" \
  up -d --build --remove-orphans

# 4. 清理旧镜像与超过 24 小时的构建缓存，防止占满 40G 系统盘
log "4/5 清理无用 Docker 镜像与构建缓存..."
docker image prune -f
docker builder prune -f --filter "until=24h"

# 5. 验证 /api/health 健康检查
log "5/5 验证应用健康状态 (/api/health)..."
HEALTH_OK=0
for _ in $(seq 1 30); do
  if docker exec "${CONTAINER_NAME}" node -e \
    "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
    >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  warn "更新后 60 秒内 /api/health 未恢复正常，最近 50 行容器日志如下："
  docker logs --tail 50 "${CONTAINER_NAME}" || true
  die "健康检查失败，请排查上述日志。"
fi

log "更新完成且 /api/health 检查通过！"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" ps
printf '\n[磁盘空间概览]\n'
df -h / "${APP_DIR}/data" 2>/dev/null | awk '!seen[$0]++'
