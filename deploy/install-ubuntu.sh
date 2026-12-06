#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 红娘信息收集与提成归属管理系统 — 阿里云 ECS Ubuntu 24.04 (2C2G 40G) 一键部署脚本
# 特点：幂等安全、自动配置 2G Swap、Docker 阿里云镜像源、强随机密钥、日志限额、每日 SQLite 热备
# 用法：sudo bash install-ubuntu.sh
# 可选环境变量：
#   APP_DIR=/opt/hongniang
#   REPO_URL=https://github.com/xar2003/hongniang.git
#   NPM_REGISTRY=https://registry.npmmirror.com
# ==============================================================================

APP_DIR="${APP_DIR:-/opt/hongniang}"
REPO_URL="${REPO_URL:-https://github.com/xar2003/hongniang.git}"
SWAP_SIZE_GB="${SWAP_SIZE_GB:-2}"
NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmmirror.com}"
CONTAINER_NAME="hongniang-app"

log() {
  printf '\n[hongniang] %s\n' "$*"
}

warn() {
  printf '\n[hongniang] [WARN] %s\n' "$*" >&2
}

die() {
  printf '\n[hongniang] [ERROR] %s\n' "$*" >&2
  exit 1
}

if [[ "${EUID}" -ne 0 ]]; then
  die "请使用 root 身份运行此脚本，例如：sudo bash $0"
fi

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  if [[ "${ID:-}" != "ubuntu" ]]; then
    warn "当前系统为 ${PRETTY_NAME:-unknown}，本脚本主要针对 Ubuntu 24.04 64-bit 验证，将继续尝试执行。"
  fi
fi

# 安全写入 .env 键值对（使用 awk + ENVIRON，避免 sed 特殊字符转义问题）
set_env_var() {
  local file="$1" key="$2" val="$3"
  KEY="${key}" VAL="${val}" awk '
    BEGIN { key = ENVIRON["KEY"]; val = ENVIRON["VAL"]; replaced = 0 }
    index($0, key "=") == 1 { print key "=" val; replaced = 1; next }
    { print }
    END { if (!replaced) print key "=" val }
  ' "${file}" > "${file}.tmp" && mv "${file}.tmp" "${file}"
}

get_env_var() {
  local file="$1" key="$2"
  grep -E "^${key}=" "${file}" 2>/dev/null | tail -n 1 | cut -d'=' -f2- | tr -d '"\047\r ' || true
}

detect_public_ip() {
  local ip=""
  for url in "https://ifconfig.me" "http://ifconfig.me" "https://ip.sb" "https://api.ipify.org"; do
    ip="$(curl -4 -fsS --connect-timeout 3 --max-time 5 "${url}" 2>/dev/null | tr -d '[:space:]' || true)"
    if [[ "${ip}" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
      printf '%s' "${ip}"
      return 0
    fi
  done
  return 1
}

# ------------------------------------------------------------------------------
# 1. 配置 2GB Swap（防止 2G 内存机器在 Docker 构建前端/后端时触发 OOM）
# ------------------------------------------------------------------------------
setup_swap() {
  log "1/7 检查并配置 ${SWAP_SIZE_GB}GB 交换分区 (/swapfile)..."
  local swap_total_kb
  swap_total_kb="$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"

  if swapon --show=NAME --noheadings 2>/dev/null | grep -Fxq "/swapfile"; then
    log "/swapfile 已启用，跳过创建。"
  elif [[ "${swap_total_kb}" -ge 1800000 ]]; then
    log "系统已存在足够容量的 Swap (${swap_total_kb} KB)，跳过创建 /swapfile。"
  else
    if [[ ! -f /swapfile ]]; then
      if ! fallocate -l "${SWAP_SIZE_GB}G" /swapfile 2>/dev/null; then
        dd if=/dev/zero of=/swapfile bs=1M count="$((SWAP_SIZE_GB * 1024))" status=progress
      fi
    fi
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    log "已启用 ${SWAP_SIZE_GB}GB /swapfile。"
  fi

  if [[ -f /swapfile ]] && ! grep -qE '^/swapfile[[:space:]]' /etc/fstab; then
    printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
  fi

  cat > /etc/sysctl.d/99-hongniang-swap.conf <<'EOF'
vm.swappiness=20
vm.vfs_cache_pressure=50
EOF
  sysctl -p /etc/sysctl.d/99-hongniang-swap.conf >/dev/null 2>&1 || true
}

# ------------------------------------------------------------------------------
# 2. 安装基础系统工具
# ------------------------------------------------------------------------------
install_base_packages() {
  log "2/7 安装系统基础依赖 (curl, git, openssl, sqlite3, cron, logrotate)..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    gnupg \
    openssl \
    sqlite3 \
    gzip \
    cron \
    logrotate
}

# ------------------------------------------------------------------------------
# 3. 安装 Docker Engine & Docker Compose 插件（优先阿里云镜像源，失败自动回退官方源）
# ------------------------------------------------------------------------------
install_docker_from_repo() {
  local repo_base="$1"
  local arch codename
  arch="$(dpkg --print-architecture)"
  codename="${UBUNTU_CODENAME:-${VERSION_CODENAME:-noble}}"

  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL --connect-timeout 8 --max-time 20 "${repo_base}/gpg" \
    | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg

  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.gpg] %s %s stable\n' \
    "${arch}" "${repo_base}" "${codename}" > /etc/apt/sources.list.d/docker.list

  apt-get update -y
  apt-get install -y --no-install-recommends \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin
}

setup_docker() {
  log "3/7 检查并安装 Docker Engine 与 Docker Compose 插件..."
  export DEBIAN_FRONTEND=noninteractive

  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    log "Docker 与 Docker Compose 已安装：$(docker --version) / $(docker compose version)"
  else
    log "优先尝试阿里云 Docker CE 镜像源安装..."
    if ! install_docker_from_repo "https://mirrors.aliyun.com/docker-ce/linux/ubuntu"; then
      warn "阿里云 Docker CE 源不可用，回退至 Docker 官方源..."
      if ! install_docker_from_repo "https://download.docker.com/linux/ubuntu"; then
        warn "Docker 官方源不可用，回退至 Ubuntu 官方仓库 docker.io + docker-compose-v2..."
        rm -f /etc/apt/sources.list.d/docker.list
        apt-get update -y
        apt-get install -y --no-install-recommends docker.io docker-compose-v2
      fi
    fi
  fi

  # 仅在 /etc/docker/daemon.json 不存在或为空对象时写入，避免覆盖用户已有自定义配置
  mkdir -p /etc/docker
  local need_daemon_restart=0
  if [[ ! -s /etc/docker/daemon.json ]] || [[ "$(tr -d '[:space:]' < /etc/docker/daemon.json)" == "{}" ]]; then
    cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run"
  ]
}
EOF
    need_daemon_restart=1
    log "已写入 /etc/docker/daemon.json（开启 10m×3 日志轮转及国内镜像加速）。"
  else
    log "检测到已有 /etc/docker/daemon.json，保留现有配置不覆盖。"
  fi

  systemctl enable --now docker
  if [[ "${need_daemon_restart}" -eq 1 ]]; then
    systemctl restart docker
  fi
}

# ------------------------------------------------------------------------------
# 4. 克隆或更新项目代码至 /opt/hongniang
# ------------------------------------------------------------------------------
setup_repo() {
  log "4/7 同步代码仓库至 ${APP_DIR}..."
  if [[ -d "${APP_DIR}/.git" ]]; then
    if ! git -C "${APP_DIR}" pull --ff-only; then
      warn "git pull --ff-only 未能自动快进（可能存在本地修改），将直接使用 ${APP_DIR} 当前文件继续部署。"
    fi
  elif [[ -d "${APP_DIR}" ]] && [[ -n "$(ls -A "${APP_DIR}" 2>/dev/null)" ]]; then
    warn "目录 ${APP_DIR} 已存在且非空（非 Git 仓库），跳过 clone，直接使用现有目录。"
  else
    mkdir -p "$(dirname "${APP_DIR}")"
    git clone "${REPO_URL}" "${APP_DIR}"
  fi

  mkdir -p "${APP_DIR}/data/uploads" "${APP_DIR}/backups"
  chown -R 1000:1000 "${APP_DIR}/data"
  chmod 700 "${APP_DIR}/backups"
  chmod +x "${APP_DIR}/deploy/"*.sh
}

# ------------------------------------------------------------------------------
# 5. 初始化 .env（仅首次生成，严格保护已有密钥不被覆盖）
# ------------------------------------------------------------------------------
CREATED_NEW_ENV=0
GENERATED_ADMIN_USER="admin"
GENERATED_ADMIN_PASS=""
DETECTED_BASE_URL=""

setup_env() {
  log "5/7 检查环境配置文件 ${APP_DIR}/.env..."
  local env_file="${APP_DIR}/.env"
  local env_example="${APP_DIR}/.env.example"

  if [[ -f "${env_file}" ]]; then
    log "已存在 ${env_file}，保留现有配置与加密密钥不覆盖。"
    chmod 600 "${env_file}"
    return 0
  fi

  [[ -f "${env_example}" ]] || die "未找到 ${env_example}，请检查代码仓库是否完整。"
  cp "${env_example}" "${env_file}"

  local jwt_secret enc_key hash_pepper init_pass public_ip base_url
  jwt_secret="$(openssl rand -hex 32)"
  enc_key="$(openssl rand -hex 32)"
  hash_pepper="$(openssl rand -hex 32)"
  init_pass="Hn@$(openssl rand -hex 6)"

  if public_ip="$(detect_public_ip)"; then
    base_url="http://${public_ip}"
    log "自动探测到服务器公网 IP：${public_ip}"
  else
    base_url="http://localhost"
    warn "未能自动探测公网 IP，PUBLIC_BASE_URL 暂设为 ${base_url}，请稍后手动修改 ${env_file}。"
  fi

  set_env_var "${env_file}" "PUBLIC_BASE_URL" "${base_url}"
  set_env_var "${env_file}" "JWT_SECRET" "${jwt_secret}"
  set_env_var "${env_file}" "DATA_ENCRYPTION_KEY" "${enc_key}"
  set_env_var "${env_file}" "DATA_HASH_PEPPER" "${hash_pepper}"
  set_env_var "${env_file}" "INIT_ADMIN_PASSWORD" "${init_pass}"

  chmod 600 "${env_file}"

  CREATED_NEW_ENV=1
  GENERATED_ADMIN_USER="$(get_env_var "${env_file}" "INIT_ADMIN_USERNAME")"
  GENERATED_ADMIN_USER="${GENERATED_ADMIN_USER:-admin}"
  GENERATED_ADMIN_PASS="${init_pass}"
  DETECTED_BASE_URL="${base_url}"
  log "已自动生成 ${env_file}（含 64 位强随机 JWT_SECRET / DATA_ENCRYPTION_KEY / DATA_HASH_PEPPER）。"
}

# ------------------------------------------------------------------------------
# 6. 构建并启动容器栈，清理多余镜像保护 40G 磁盘
# ------------------------------------------------------------------------------
start_stack() {
  log "6/7 构建镜像并启动服务（首次构建约需 2~5 分钟，请耐心等待）..."
  local env_file="${APP_DIR}/.env"
  local domain_val
  domain_val="$(get_env_var "${env_file}" "DOMAIN")"

  local compose_files=(-f "${APP_DIR}/deploy/docker-compose.yml")
  if [[ -n "${domain_val}" ]]; then
    log "检测到 DOMAIN=${domain_val}，将启用 Caddy 自动 HTTPS 模式。"
    compose_files+=(-f "${APP_DIR}/deploy/docker-compose.https.yml")
  else
    log "DOMAIN 未设置，将以 HTTP 公网 IP 直连模式（80 端口）启动。"
  fi

  NPM_REGISTRY="${NPM_REGISTRY}" docker compose \
    --env-file "${env_file}" \
    "${compose_files[@]}" \
    up -d --build --remove-orphans

  log "等待应用健康检查 /api/health 就绪..."
  local ok=0
  for _ in $(seq 1 30); do
    if docker exec "${CONTAINER_NAME}" node -e \
      "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
      >/dev/null 2>&1; then
      ok=1
      break
    fi
    sleep 2
  done

  if [[ "${ok}" -ne 1 ]]; then
    warn "应用在 60 秒内未通过 /api/health 检查，最近 50 行日志如下："
    docker logs --tail 50 "${CONTAINER_NAME}" || true
    die "部署未能完成健康检查，请根据上方日志排查。"
  fi

  log "清理悬空镜像与过期构建缓存（保护 40G 系统盘）..."
  docker image prune -f >/dev/null 2>&1 || true
  docker builder prune -f --filter "until=24h" >/dev/null 2>&1 || true
}

# ------------------------------------------------------------------------------
# 7. 配置每日定时 SQLite 在线热备（保留最近 7 份 .db.gz）与日志轮转
# ------------------------------------------------------------------------------
setup_backup_cron() {
  log "7/7 配置每日凌晨 03:30 SQLite 在线热备定时任务..."
  cat > /etc/cron.d/hongniang-backup <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
# 每日凌晨 03:30 执行红娘系统 SQLite 在线热备（自动保留最近 7 份 .db.gz 于 ${APP_DIR}/backups/）
30 3 * * * root ${APP_DIR}/deploy/backup-db.sh >> /var/log/hongniang-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/hongniang-backup
  chown root:root /etc/cron.d/hongniang-backup

  cat > /etc/logrotate.d/hongniang-backup <<'EOF'
/var/log/hongniang-backup.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
    create 0640 root adm
}
EOF
  chmod 644 /etc/logrotate.d/hongniang-backup

  systemctl enable --now cron >/dev/null 2>&1 || true
  log "定时热备已配置完成（备份目录：${APP_DIR}/backups/）。"
}

print_summary() {
  local env_file="${APP_DIR}/.env"
  local domain_val base_url
  domain_val="$(get_env_var "${env_file}" "DOMAIN")"
  base_url="$(get_env_var "${env_file}" "PUBLIC_BASE_URL")"

  printf '\n====================================================================\n'
  printf '  红娘信息收集与提成归属管理系统 — 部署成功！\n'
  printf '====================================================================\n'
  if [[ -n "${domain_val}" ]]; then
    printf '  访问地址 (HTTPS): https://%s\n' "${domain_val}"
  else
    printf '  访问地址 (HTTP) : %s\n' "${base_url:-http://<服务器公网IP>}"
  fi
  printf '  项目目录        : %s\n' "${APP_DIR}"
  printf '  数据持久化目录  : %s/data\n' "${APP_DIR}"
  printf '  每日热备目录    : %s/backups（保留最近 7 天）\n' "${APP_DIR}"

  if [[ "${CREATED_NEW_ENV}" -eq 1 ]]; then
    printf '\n  【首次初始化管理员凭证（请立即保存并登录后修改密码）】\n'
    printf '  管理员账号      : %s\n' "${GENERATED_ADMIN_USER}"
    printf '  初始密码        : %s\n' "${GENERATED_ADMIN_PASS}"
    printf '  当前二维码根地址: %s\n' "${DETECTED_BASE_URL}"
  fi

  printf '\n  【重要运维提醒】\n'
  printf '  1. 阿里云 ECS 安全组请放行入方向 TCP 80 端口（启用域名 HTTPS 时请同时放行 TCP 443）。\n'
  printf '  2. 请务必离线备份 %s/.env，切勿在录入客户数据后更改 DATA_ENCRYPTION_KEY 与 DATA_HASH_PEPPER！\n' "${APP_DIR}"
  printf '  3. 如需修改 PUBLIC_BASE_URL 或绑定域名启用自动 HTTPS：\n'
  printf '     编辑 %s/.env 设置 DOMAIN=你的域名 和 PUBLIC_BASE_URL=https://你的域名，\n' "${APP_DIR}"
  printf '     然后运行：sudo bash %s/deploy/update.sh --no-pull\n' "${APP_DIR}"
  printf '  4. 后续拉取 GitHub 新版本并更新：sudo bash %s/deploy/update.sh\n' "${APP_DIR}"
  printf '====================================================================\n\n'
}

main() {
  setup_swap
  install_base_packages
  setup_docker
  setup_repo
  setup_env
  start_stack
  setup_backup_cron
  print_summary
}

main "$@"
