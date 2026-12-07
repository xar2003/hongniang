#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 「非诚勿扰婚恋」上线前一次性全线清理与正式上线激活脚本
#
# 安全铁律：
#   1. 仅在正式上线前可用；一旦完成上线激活，即写入「数据库内置封签表 +
#      root 只读不可变封签文件」双重不可逆锁，上线后再次执行将严格拒绝。
#   2. 上线状态不可通过 Web 后台、HTTP API、环境变量或任何命令行参数关闭。
#   3. 必须在交互式命令行终端中由管理员本人以 root / sudo 手动执行。
#
# 执行命令：
#   sudo bash /opt/hongniang/deploy/go-live.sh
#   （若已安装快捷命令，也可直接运行：sudo hongniang-go-live）
# ==============================================================================

APP_DIR="${APP_DIR:-/opt/hongniang}"
DATA_DIR="${APP_DIR}/data"
DB_FILE="${DATA_DIR}/hongniang.db"
SEAL_FILE="${DATA_DIR}/.production_live.seal"
CLI_JS="${APP_DIR}/server/dist/cli/goLive.js"
SERVICE_NAME="hongniang"
SERVICE_USER="hongniang"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BOLD='\033[1m'
NC='\033[0m'

if [[ "$(id -u)" -ne 0 ]]; then
  echo -e "${RED}[拒绝执行] 请使用 root 或 sudo 运行本脚本：sudo bash $0${NC}" >&2
  exit 1
fi

if [[ ! -t 0 || ! -t 1 ]]; then
  echo -e "${RED}[拒绝执行] 必须在交互式命令行终端中手动执行，禁止管道或定时任务调用。${NC}" >&2
  exit 1
fi

if [[ ! -f "${CLI_JS}" ]]; then
  echo -e "${RED}[错误] 未找到已编译的清理程序：${CLI_JS}${NC}" >&2
  exit 1
fi

# 1. 最前置双重封签校验（文件封签 + SQLite 内置封签表）
if [[ -e "${SEAL_FILE}" ]]; then
  echo -e "${RED}${BOLD}========================================================================${NC}" >&2
  echo -e "${RED}${BOLD}  [禁止执行] 检测到永久上线封签，系统已正式上线，清理脚本已永久禁用！${NC}" >&2
  echo -e "${RED}${BOLD}========================================================================${NC}" >&2
  cat "${SEAL_FILE}" >&2 || true
  echo "" >&2
  exit 1
fi

setpriv --reuid="${SERVICE_USER}" --regid="${SERVICE_USER}" --clear-groups \
  node "${CLI_JS}" --check-only

echo ""
echo -e "${YELLOW}${BOLD}========================================================================${NC}"
echo -e "${YELLOW}${BOLD}  「非诚勿扰婚恋」上线前一次性全线清理 & 正式上线开启${NC}"
echo -e "${YELLOW}${BOLD}========================================================================${NC}"
echo "  即将不可逆地执行以下操作："
echo "    1) 先为当前测试库自动留存一份安全冷备（/opt/hongniang/backups/）"
echo "    2) 停止 ${SERVICE_NAME} 服务，确保数据库无并发写入"
echo "    3) 彻底清空全部 18 张业务/账号表（全部客户、红娘、旧管理员、防撞单指纹、"
echo "       牵线单、喜报、VIP流水、留言墙、举报、审计日志等）及全部上传照片"
echo "    4) 清空全部群机器人 Webhook、每日早报配置与测试期敏感词库"
echo "    5) 由您交互式输入全新的总管理员登录账号，系统生成随机强密码（首次登录强制改密）"
echo "    6) 写入「数据库 + 只读不可变文件」双重上线封签，永久关闭本清理脚本并重启上线"
echo ""
read -r -p "如确认立即清库并开启正式上线，请输入 GO-LIVE 并回车（其他输入取消）：" CONFIRM_TEXT
if [[ "${CONFIRM_TEXT}" != "GO-LIVE" ]]; then
  echo -e "${YELLOW}已安全取消，未对系统做任何改动。${NC}"
  exit 0
fi

# 2. 清库前强制留存一份冷备作为极端意外兜底
if [[ -f "${APP_DIR}/deploy/backup-db.sh" ]]; then
  echo ""
  echo -e "${BOLD}[准备 1/4] 正在生成上线前测试库最后一份归档冷备...${NC}"
  bash "${APP_DIR}/deploy/backup-db.sh"
fi

# 3. 停止业务服务，防止 WAL 并发占用
echo -e "${BOLD}[准备 2/4] 正在停止 ${SERVICE_NAME} 服务...${NC}"
systemctl stop "${SERVICE_NAME}"

CLI_EXIT=0
set +e
setpriv --reuid="${SERVICE_USER}" --regid="${SERVICE_USER}" --clear-groups \
  node "${CLI_JS}" --confirmed-by-wrapper
CLI_EXIT=$?
set -e

if [[ "${CLI_EXIT}" -ne 0 ]]; then
  echo -e "${RED}[异常] 清理激活流程未完成（退出码 ${CLI_EXIT}），正在尝试拉起原服务并请核查备份！${NC}" >&2
  systemctl start "${SERVICE_NAME}" || true
  exit "${CLI_EXIT}"
fi

# 4. 加固文件系统永久封签（root 只读 + 尝试启用 Linux chattr +i 不可变属性）并锁定权限
echo -e "${BOLD}[收尾 3/4] 正在加固上线永久封签与数据目录属主...${NC}"
chown "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}" "${DB_FILE}" 2>/dev/null || true
chown "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}"/hongniang.db-* 2>/dev/null || true
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}/uploads"

if [[ -f "${SEAL_FILE}" ]]; then
  chown root:root "${SEAL_FILE}"
  chmod 0444 "${SEAL_FILE}"
  if command -v chattr >/dev/null 2>&1; then
    chattr +i "${SEAL_FILE}" 2>/dev/null || true
  fi
fi

# 5. 重新启动服务并校验健康接口
echo -e "${BOLD}[收尾 4/4] 正在启动 ${SERVICE_NAME} 服务并验收健康状态...${NC}"
systemctl start "${SERVICE_NAME}"

HEALTH_OK=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  echo -e "${RED}[告警] ${SERVICE_NAME} 启动后 10 秒内未通过健康检查，请执行 journalctl -u ${SERVICE_NAME} -n 50 排查！${NC}" >&2
  exit 1
fi

echo -e "${GREEN}${BOLD}✓ ${SERVICE_NAME} 服务已正式运行（$(systemctl is-active "${SERVICE_NAME}")）！请保存上方管理员账号与随机密码并立即登录修改密码。${NC}"
