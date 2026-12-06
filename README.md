# 红娘信息收集与提成归属管理系统（Hongniang）

面向婚恋工作室 / 红娘团队的轻量级信息收集、防撞单归属锁定与业绩提成管理平台。  
采用 **Vue 3 + TypeScript + Vite** 与 **Node.js 24 + Fastify + 内置 `node:sqlite` + Sharp** 单体化容器部署，专为 **阿里云 ECS 2核 2G 内存 / 3 Mbps 带宽 / 40G 系统盘（Ubuntu 24.04）** 深度调优。

---

## 一、系统功能概览

### 1. 公开扫码填表 H5（`/f/:code`）
- 客户无需注册或下载 App，通过微信/手机浏览器扫码即可填报个人资料。
- **锁定核心字段**：姓名、性别、手机号、出生年份/年龄、婚姻状况、身高、体重、学历、职业、年收入区间、现居城市、微信号、择偶期望、身份证号（选填；填写后按国标 `GB 11643-1999` 自动校验校验位并推算出生年月、性别与归属省份）、个人生活照（最多 5 张）。
- **图片自动压缩与隐私保护**：上传照片由后端 `sharp` 自动压缩为 WebP（原图长边 ≤ 1280px + 缩略图 ≤ 360px），存入非公开目录，仅通过鉴权接口 `/api/media/:photoId` 访问；手机号与身份证号采用 **AES-256-GCM 密文存储 + 脱敏展示 + HMAC-SHA256 查重索引**。
- **反刷保护**：内置 SVG 图形验证码与接口限流。

### 2. 90 天保护期防撞单归属引擎
- 默认保护期 **90 天**（总管理员可在系统设置中自定义 1 ~ 3650 天），基于手机号与身份证号 HMAC 指纹双重判重。
- **保护期内撞单**：同一客户再次扫任意红娘二维码提交时，仍保留完整提交快照，但提成归属 `owner_matchmaker_id` 自动锁定为原红娘，标记撞单说明，且**不刷新保护期**，防止恶意刷单抢客。
- **超期后重归属**：超过保护期后重新提交，允许归属给新扫码红娘并写入 `ownership_logs` 归属审计日志。
- **停用红娘旧码兜底**：管理员可配置停用红娘历史二维码策略为「拒绝填报」或「自动转入总管理员公海」。

### 3. 红娘工作台（`/m`）
- **个人概览与客户列表**（`/m/dashboard`）：严格数据隔离，仅可查看本人归属客户，支持脱敏查看、鉴权查看明文（记审计日志）、状态跟进（`新提交 / 已核实 / 匹配中 / 已成交 / 无效`）与跟进备注（无权自设「已结提成」）。
- **个人表单配置**（`/m/form`）：保留核心锁定字段，可自定义表单标题、欢迎语、自我介绍、展示微信号、主题色及最多 **15 道自定义附加题**（单行/多行文本、单选、多选）。
- **专属活码与推广海报**（`/m/qrcode`）：实时生成红娘专属二维码与可下载推广海报。

### 4. 总管理员后台（`/admin`）
- **业绩提成看板**（`/admin/dashboard`）：按日期区间汇总各红娘新增、核实、成交、已结与撞单数据，顶部实时展示磁盘容量预警栏。
- **红娘团队管理**（`/admin/matchmakers`）：新增红娘（支持自动生成强密码）、启用/停用、一键重置临时密码（强制下次登录修改）。
- **全量客户与归属仲裁**（`/admin/submissions`）：支持按姓名/城市/精确手机号/身份证号检索、查看完整归属变更日志、设置「已结提成」、手动改派归属红娘（强制填写原因并落审计日志）。
- **40G 存储监控、ZIP 导出与安全清理**（`/admin/storage`）：
  - 三级阈值自动监测：正常（< 70%）、预警（≥ 70%）、严重告警（≥ 85%）、熔断（≥ 95%，自动拒绝新图片上传返回 `507`）。
  - 一键流式导出 `customers.xlsx` + 客户照片目录的 ZIP 归档包。
  - **带保护期的安全清理**：需二次校验管理员密码，清理指定日期前的旧照片/旧记录并执行 `VACUUM` 回收空间，**严格保留 `attribution_fingerprints` 归属指纹**，确保 90 天防撞单不失效。

---

## 二、目录结构

```text
hongniang/
├── server/                 # Node.js 24 + TypeScript + Fastify + node:sqlite 后端
├── web/                    # Vue 3 + TypeScript + Vite + Tailwind CSS v4 前端
├── docs/API_CONTRACT.md    # 架构与接口契约文档
├── deploy/
│   ├── Dockerfile                  # 三阶段轻量构建镜像（node:24-slim）
│   ├── Dockerfile.dockerignore     # BuildKit 专用忽略规则
│   ├── docker-entrypoint.sh        # 非 root 降权与 /app/data 权限自愈入口
│   ├── docker-compose.yml          # HTTP 公网 IP 直连模式编排（80 端口）
│   ├── docker-compose.https.yml    # Caddy 自动 HTTPS 叠加编排（80 + 443）
│   ├── Caddyfile                   # Caddy 反向代理 + Zstd/Gzip + 安全头
│   ├── install-ubuntu.sh           # 阿里云 Ubuntu 24.04 一键安装脚本
│   ├── update.sh                   # 一键拉取更新与磁盘清理脚本
│   └── backup-db.sh                # SQLite 在线热备脚本（保留 7 天）
├── .env.example            # 环境变量模板
└── README.md
```

---

## 三、本地开发指南

### 环境要求
- **Node.js ≥ 24.0.0**（使用内置 `node:sqlite`，无需额外安装 SQLite 或 MySQL）
- npm ≥ 10

### 1. 准备环境变量
在仓库根目录复制模板：

```bash
cp .env.example .env
```

本地开发默认配置即可直接启动（默认后端端口 `3000`，前端端口 `5173` 并自动代理 `/api` 到 `http://localhost:3000`）。

### 2. 启动后端（`server/`）

```bash
cd server
npm install
npm run dev
```

常用后端脚本：
- `npm run dev`：热重载开发模式（`tsx watch src/index.ts`）
- `npm run build`：编译 TypeScript 到 `server/dist/`
- `npm run test`：运行 Vitest 单元与集成测试
- `npm run reset-admin -- admin 新密码`：本地命令行重置管理员密码

### 3. 启动前端（`web/`）

新开终端窗口：

```bash
cd web
npm install
npm run dev
```

访问 `http://localhost:5173`，使用 `.env` 中 `INIT_ADMIN_USERNAME` / `INIT_ADMIN_PASSWORD`（默认 `admin` / `Admin@2026!ChangeMe`）登录管理员后台。

---

## 四、阿里云 ECS（Ubuntu 24.04 · 2核2G 40G）一键部署

### 前置准备（阿里云控制台）
1. 购买或重置系统盘为 **Ubuntu 24.04 64-bit**。
2. 在 ECS **安全组 -> 入方向规则** 中放行：
   - **TCP `80`**（HTTP 访问与 Let's Encrypt 证书验证必需）
   - **TCP `443`**（绑定域名启用 HTTPS 时必需；可选同时放行 UDP `443` 支持 HTTP/3）
   - **TCP `22`**（SSH 运维）

### 方案 A：公网 IP 直连版（零域名，5 分钟上线体验）

SSH 登录服务器后执行：

```bash
git clone https://github.com/xar2003/hongniang.git /opt/hongniang
sudo bash /opt/hongniang/deploy/install-ubuntu.sh
```

> 如服务器未预装 `git`，也可直接先拉取脚本执行（脚本会自动安装 `git` 并克隆仓库到 `/opt/hongniang`）：
> ```bash
> curl -fsSL https://raw.githubusercontent.com/xar2003/hongniang/main/deploy/install-ubuntu.sh -o install-ubuntu.sh
> sudo bash install-ubuntu.sh
> ```

脚本会自动完成以下全部工作（支持重复执行，幂等安全）：
1. 创建并启用 **2GB `/swapfile`**，防止 2G 内存机器在构建前端/后端镜像时发生 OOM。
2. 优先通过**阿里云 Docker CE 镜像源**安装 Docker Engine 与 Docker Compose v2，配置 `/etc/docker/daemon.json` 镜像加速与容器日志限额（`10m × 3`）。
3. 克隆/同步代码到 `/opt/hongniang`，初始化 `data/` 与 `backups/` 目录权限。
4. 若 `.env` 不存在，自动从 `.env.example` 生成并写入 **64 位强随机** `JWT_SECRET`、`DATA_ENCRYPTION_KEY`、`DATA_HASH_PEPPER` 与随机初始管理员密码，同时自动探测公网 IP 写入 `PUBLIC_BASE_URL`。
5. 构建三阶段精简镜像并启动服务，验证 `/api/health`，自动清理多余镜像保护 40G 磁盘。
6. 写入 `/etc/cron.d/hongniang-backup`，每日凌晨 `03:30` 自动执行 SQLite 在线热备（保留最近 7 份 `.db.gz`）。

部署完成后，终端会打印**访问地址**与**初始管理员账号密码**，浏览器打开 `http://<你的公网IP>` 登录后请立即修改密码！

### 方案 B：绑定域名自动 HTTPS 版（推荐生产使用）

当已有已备案域名（如 `hn.example.com`）并完成 DNS **A 记录**解析指向 ECS 公网 IP 后：

1. 编辑 `/opt/hongniang/.env`：
   ```bash
   sudo nano /opt/hongniang/.env
   ```
   修改以下两项（其余密钥**不要改动**）：
   ```env
   PUBLIC_BASE_URL=https://hn.example.com
   DOMAIN=hn.example.com
   ```
2. 确认阿里云安全组已放行 **TCP 80** 和 **TCP 443**。
3. 运行更新脚本自动切换至 Caddy 自动 HTTPS 模式：
   ```bash
   sudo bash /opt/hongniang/deploy/update.sh --no-pull
   ```

Caddy 会自动申请并续期 Let's Encrypt 免费 HTTPS 证书，同时启用 **Zstd/Gzip 压缩**（极大节省 3 Mbps 带宽）、安全响应头以及 `15MB` 请求体保护。

> 也可手工指定叠加编排文件启停：
> ```bash
> cd /opt/hongniang
> docker compose --env-file .env -f deploy/docker-compose.yml -f deploy/docker-compose.https.yml up -d --build
> ```

---

## 五、后续 GitHub 拉取更新

代码推送到 GitHub 后，SSH 登录服务器执行一行命令即可完成更新：

```bash
sudo bash /opt/hongniang/deploy/update.sh
```

脚本会自动执行：
1. 更新前执行一次 SQLite 在线快照热备至 `/opt/hongniang/backups/`；
2. 执行 `git pull --ff-only` 拉取最新代码；
3. 自动检测 `.env` 中是否配置了 `DOMAIN`，智能选择 HTTP 直连或 Caddy HTTPS 模式重建并平滑重启；
4. 自动执行 `docker image prune -f` 与 `docker builder prune -f --filter "until=24h"` 释放旧层空间；
5. 自动校验 `/api/health` 并展示当前容器状态与 40G 磁盘剩余空间。

---

## 六、应急运维手册

### 1. 管理员忘记密码 — 命令行紧急重置

在服务器上执行以下命令即可强制重置管理员密码（例如将 `admin` 密码改为 `NewPass@2026`）：

**Docker 部署环境（推荐）：**

```bash
cd /opt/hongniang
docker compose -f deploy/docker-compose.yml exec app node dist/cli/reset-admin.js admin 'NewPass@2026'
```

或直接按容器名执行（任意目录可用）：

```bash
docker exec -it hongniang-app node dist/cli/reset-admin.js admin 'NewPass@2026'
```

**非 Docker 本地/源码运行环境：**

```bash
cd /opt/hongniang/server
# 若已编译：
node dist/cli/reset-admin.js admin 'NewPass@2026'
# 或开发模式：
npm run reset-admin -- admin 'NewPass@2026'
```

### 2. 数据备份与恢复

> **极重要提示**：请务必将 `/opt/hongniang/.env` 离线加密保存！数据库中的客户手机号和身份证号依赖 `.env` 中的 `DATA_ENCRYPTION_KEY` 与 `DATA_HASH_PEPPER` 解密与查重，**切勿在产生业务数据后修改这两个值**。

- **自动每日热备**：已通过 `/etc/cron.d/hongniang-backup` 每天凌晨 `03:30` 自动执行，备份文件位于 `/opt/hongniang/backups/hongniang-YYYYMMDD-HHMMSS.db.gz`（仅保留最新 7 份，日志位于 `/var/log/hongniang-backup.log`）。
- **手动立即热备**：
  ```bash
  sudo bash /opt/hongniang/deploy/backup-db.sh
  ```
- **照片目录备份**：业务照片位于 `/opt/hongniang/data/uploads/`，建议定期在后台「存储管理」页面点击**导出 ZIP 归档**下载到本地电脑留存，或通过 `rsync` 同步至离线盘/OSS。
- **从 `.db.gz` 恢复数据库**：
  ```bash
  cd /opt/hongniang
  # 1. 先停止应用容器（防止写入冲突）
  docker stop hongniang-app

  # 2. 备份当前故障文件并清理旧 WAL/SHM 缓存
  cp -a data/hongniang.db data/hongniang.db.broken.$(date +%s) 2>/dev/null || true
  rm -f data/hongniang.db-wal data/hongniang.db-shm

  # 3. 解压目标备份文件覆盖（将文件名替换为实际备份）
  gunzip -c backups/hongniang-20261206-033000.db.gz > data/hongniang.db
  chown 1000:1000 data/hongniang.db

  # 4. 重新启动容器
  docker start hongniang-app
  ```

### 3. 2核 2G / 3 Mbps / 40G 磁盘专项优化说明

| 资源维度 | 专项优化措施 |
| :--- | :--- |
| **2 GiB 内存** | 宿主机自动挂载 **2GB Swap**（`vm.swappiness=20`）；构建阶段限制 `NODE_OPTIONS=--max-old-space-size=1024`；运行时 `app` 上限 `1024m`、`caddy` 上限 `256m`，稳定运行不 OOM。 |
| **3 Mbps 带宽** | 照片上传即转为高压缩比 WebP（缩略图 ≤ 360px 仅约 15~40KB，列表加载飞快）；Caddy 开启 `zstd + gzip` 动态压缩；鉴权图片带 `Cache-Control: private, max-age=86400` 浏览器缓存。 |
| **40 GiB 磁盘** | Docker 守护进程与 Compose 双重强制 `json-file` 日志轮转（单容器最多 `10m × 3 = 30MB`）；更新脚本自动 `docker image prune -f` 与 `builder prune`；每日 SQLite 热备压缩存储且仅保留最近 7 份；后台内置 **70% / 85% / 95% 三级磁盘报警与上传熔断**，并支持导出 ZIP 后带保护期指纹安全清理旧照片。 |

日常查看容器与磁盘状态：

```bash
# 查看容器运行状态与内存占用
docker stats --no-stream

# 查看应用最近日志
docker logs --tail 100 -f hongniang-app

# 查看 40G 系统盘与业务数据占用
df -h /
du -sh /opt/hongniang/data /opt/hongniang/data/uploads /opt/hongniang/backups
```

### 4. 后期接入微信小程序说明

本系统后端全部采用标准 RESTful JSON API（`/api/*`，详见 [docs/API_CONTRACT.md](docs/API_CONTRACT.md)）与无状态 JWT 鉴权（`Authorization: Bearer <token>`），后期扩展微信小程序几乎零改造成本：

1. **前置条件**：
   - 完成域名 ICP 备案并按上文「方案 B」启用 **HTTPS**（微信小程序强制要求合法 HTTPS 域名，不支持纯 IP 和 HTTP）。
   - 在微信公众平台「开发管理 -> 开发设置 -> 服务器域名」中，将 `https://<你的域名>` 配置到 `request` 合法域名、`uploadFile` 合法域名与 `downloadFile` 合法域名。
2. **两种快速接入路径**：
   - **轻量方案（WebView 嵌入）**：在小程序中通过 `<web-view src="https://你的域名/f/红娘短码" />` 直接承载现有 H5 扫码表单（需在微信后台配置业务域名校验文件）。
   - **原生小程序方案（推荐体验最佳）**：直接复用现有接口：
     - 扫码填表页调用 `GET /api/public/form/:code`、`GET /api/public/captcha`、`POST /api/public/upload-photo`（使用 `wx.uploadFile`）与 `POST /api/public/submit/:code`。
     - 红娘工作台调用 `POST /api/auth/login` 获取 JWT，并携带 `Authorization: Bearer <token>` 请求 `/api/matchmaker/*` 与 `/api/media/:photoId`。
     - 如需微信一键登录或太阳码（小程序码），仅需在 `server/` 新增微信 `code2Session` 与 `getUnlimitedQRCode` 两个接口并复用现有 `users.qr_code` 映射即可。
