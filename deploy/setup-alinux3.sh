#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 红娘信息收集与提成归属管理系统 — Alibaba Cloud Linux 3 原生轻量化部署脚本
# 针对 2核2G / 3M 带宽 / 40G 系统盘深度优化：
#   Node.js v24 + Fastify + SQLite WAL + Caddy 自动 HTTPS + systemd + 每日热备
# 常驻内存约 110 MB，应用占地不足 200 MB，零 Docker 层膨胀。
# ==============================================================================

APP_DIR="${APP_DIR:-/opt/hongniang}"
RELEASE_TAR="${RELEASE_TAR:-/tmp/hongniang-release.tar.gz}"
DOMAIN="${DOMAIN:-xiao.uno}"
SERVER_IP="${SERVER_IP:-8.152.222.13}"
NODE_VERSION="${NODE_VERSION:-24.13.0}"
NODE_MIRROR="${NODE_MIRROR:-https://npmmirror.com/mirrors/node}"
NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmmirror.com}"

log() { printf '\n[hongniang] %s\n' "$*"; }

[[ "${EUID}" -eq 0 ]] || { echo "请使用 root 运行" >&2; exit 1; }
[[ -f "${RELEASE_TAR}" ]] || { echo "未找到发布包 ${RELEASE_TAR}" >&2; exit 1; }

# 1. 配置 2GB Swap（防止 2G 内存波动）
log "1/8 检查并配置 2GB Swap..."
SWAP_KB="$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"
if [[ "${SWAP_KB}" -lt 1800000 ]]; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  fi
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -qE '^/swapfile[[:space:]]' /etc/fstab || printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
fi
cat > /etc/sysctl.d/99-hongniang-swap.conf <<'EOF'
vm.swappiness=20
vm.vfs_cache_pressure=50
EOF
sysctl -p /etc/sysctl.d/99-hongniang-swap.conf >/dev/null 2>&1 || true

# 2. 限制 systemd-journald 日志容量，保护 40G 磁盘
log "2/8 限制系统日志容量（上限 100MB）并安装基础依赖..."
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/hongniang.conf <<'EOF'
[Journal]
SystemMaxUse=100M
RuntimeMaxUse=32M
MaxRetentionSec=14day
EOF
systemctl restart systemd-journald >/dev/null 2>&1 || true

dnf install -y -q caddy sqlite tar xz gzip cronie logrotate openssl

# 3. 安装 Node.js v24（阿里云 npmmirror 国内高速源）
log "3/8 检查并安装 Node.js v${NODE_VERSION}..."
CURRENT_NODE="$(/usr/local/bin/node -v 2>/dev/null || true)"
if [[ "${CURRENT_NODE}" != "v${NODE_VERSION}" ]]; then
  NODE_DIR="/usr/local/node-v${NODE_VERSION}"
  TMP_NODE="/tmp/node-v${NODE_VERSION}-linux-x64.tar.xz"
  curl -fsSL "${NODE_MIRROR}/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o "${TMP_NODE}"
  rm -rf "${NODE_DIR}"
  mkdir -p "${NODE_DIR}"
  tar -xJf "${TMP_NODE}" --strip-components=1 -C "${NODE_DIR}"
  rm -f "${TMP_NODE}"
  ln -sf "${NODE_DIR}/bin/node" /usr/local/bin/node
  ln -sf "${NODE_DIR}/bin/npm" /usr/local/bin/npm
  ln -sf "${NODE_DIR}/bin/npx" /usr/local/bin/npx
fi
log "Node.js 就绪：$(/usr/local/bin/node -v)"

# 4. 创建运行账号并解压发布包
log "4/8 部署应用文件到 ${APP_DIR}..."
id hongniang >/dev/null 2>&1 || useradd --system --home-dir "${APP_DIR}" --shell /sbin/nologin hongniang
mkdir -p "${APP_DIR}/data/uploads" "${APP_DIR}/backups"
tar -xzf "${RELEASE_TAR}" -C "${APP_DIR}"
chmod +x "${APP_DIR}/deploy/backup-db.sh"

# 5. 安装后端生产依赖（仅 production，自动匹配 linux-x64 sharp 预编译包）
log "5/8 安装后端生产依赖（国内镜像源）..."
cd "${APP_DIR}/server"
/usr/local/bin/npm ci --omit=dev --no-audit --no-fund --registry="${NPM_REGISTRY}"
/usr/local/bin/npm cache clean --force >/dev/null 2>&1 || true

# 6. 初始化 .env（仅首次创建，绝不覆盖已有密钥）
log "6/8 配置环境变量 ${APP_DIR}/.env..."
ENV_FILE="${APP_DIR}/.env"
CREATED_NEW_ENV=0
INIT_PASS=""
if [[ ! -f "${ENV_FILE}" ]]; then
  JWT_SECRET="$(openssl rand -hex 32)"
  ENC_KEY="$(openssl rand -hex 32)"
  HASH_PEPPER="$(openssl rand -hex 32)"
  INIT_PASS="Hn@$(openssl rand -hex 6)"

  cat > "${ENV_FILE}" <<EOF
PORT=3000
NODE_ENV=production
DOMAIN=${DOMAIN}
PUBLIC_BASE_URL=https://${DOMAIN}
JWT_SECRET=${JWT_SECRET}
DATA_ENCRYPTION_KEY=${ENC_KEY}
DATA_HASH_PEPPER=${HASH_PEPPER}
INIT_ADMIN_USERNAME=admin
INIT_ADMIN_PASSWORD=${INIT_PASS}
INIT_ADMIN_NAME=总管理员
DATA_DIR=${APP_DIR}/data
WEB_DIST_DIR=${APP_DIR}/web/dist
STORAGE_QUOTA_GB=40
STORAGE_WARN_PERCENT=70
STORAGE_CRITICAL_PERCENT=85
STORAGE_BLOCK_UPLOAD_PERCENT=95
EOF
  CREATED_NEW_ENV=1
fi

chown root:hongniang "${ENV_FILE}"
chmod 640 "${ENV_FILE}"
chown -R hongniang:hongniang "${APP_DIR}/data"
chmod 700 "${APP_DIR}/backups"

# 7. 配置 systemd 守护进程与 Caddy 反向代理（自动 HTTPS + IP 即刻访问）
log "7/8 配置 systemd 服务与 Caddy 反向代理..."
cat > /etc/systemd/system/hongniang.service <<EOF
[Unit]
Description=Hongniang Matchmaking Information & Commission Platform
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=hongniang
Group=hongniang
WorkingDirectory=${APP_DIR}/server
EnvironmentFile=${APP_DIR}/.env
Environment=NODE_OPTIONS=--max-old-space-size=768 --no-warnings
ExecStart=/usr/local/bin/node ${APP_DIR}/server/dist/index.js
Restart=always
RestartSec=3
MemoryMax=1024M
LimitNOFILE=65535
StandardOutput=journal
StandardError=journal
SyslogIdentifier=hongniang

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable hongniang
systemctl restart hongniang

if command -v getenforce >/dev/null 2>&1 && [[ "$(getenforce)" == "Enforcing" ]]; then
  setsebool -P httpd_can_network_connect 1 >/dev/null 2>&1 || true
fi

mkdir -p /etc/caddy
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    encode zstd gzip
    request_body {
        max_size 15MB
    }
    header {
        X-Content-Type-Options nosniff
        X-Frame-Options SAMEORIGIN
        Referrer-Policy strict-origin-when-cross-origin
        -Server
    }
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Real-IP {remote_host}
    }
}

http://${SERVER_IP} {
    encode zstd gzip
    request_body {
        max_size 15MB
    }
    header {
        X-Content-Type-Options nosniff
        X-Frame-Options SAMEORIGIN
        Referrer-Policy strict-origin-when-cross-origin
        -Server
    }
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Real-IP {remote_host}
    }
}
EOF

caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl restart caddy

# 8. 配置每日凌晨 03:30 SQLite 在线热备（保留最近 7 天）
log "8/8 配置每日 SQLite 热备定时任务与健康检查..."
cat > /etc/cron.d/hongniang-backup <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
30 3 * * * root APP_DIR=${APP_DIR} DATA_DIR=${APP_DIR}/data BACKUP_DIR=${APP_DIR}/backups ${APP_DIR}/deploy/backup-db.sh >> /var/log/hongniang-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/hongniang-backup
systemctl enable --now crond >/dev/null 2>&1 || true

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

# 等待后端健康检查就绪
HEALTH_OK=0
for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  journalctl -u hongniang -n 40 --no-pager || true
  echo "后端健康检查未通过" >&2
  exit 1
fi

rm -f "${RELEASE_TAR}"

echo "===DEPLOY_RESULT_BEGIN==="
echo "CREATED_NEW_ENV=${CREATED_NEW_ENV}"
if [[ "${CREATED_NEW_ENV}" -eq 1 ]]; then
  echo "INIT_ADMIN_USERNAME=admin"
  echo "INIT_ADMIN_PASSWORD=${INIT_PASS}"
fi
echo "HEALTH=$(curl -fsS http://127.0.0.1:3000/api/health)"
echo "CADDY_IP_CHECK=$(curl -fsS -H "Host: ${SERVER_IP}" http://127.0.0.1/api/health)"
echo "DISK_USAGE=$(df -h / | tail -1)"
echo "MEM_USAGE=$(free -h | grep Mem)"
echo "===DEPLOY_RESULT_END==="
