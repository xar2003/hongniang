# 红娘信息收集与提成归属管理系统 — 架构与接口契约 (API Contract v1.0)

本文档是后端 (`server/`)、前端 (`web/`) 与部署 (`deploy/`) 的唯一契约基准。所有子模块必须严格遵守下列路由路径、字段命名、状态码与安全规则。

---

## 1. 核心业务规则总览

1. **双角色 RBAC**：
   - `admin`（总管理员/老板）：全局视野、红娘账号 CRUD/启停/重置密码、全量客户检索/状态流转/改派归属/导出 ZIP/清理旧数据、业绩统计、磁盘报警与系统配置。
   - `matchmaker`（红娘）：个人表单配置（锁定核心字段 + 自定义文案与附加题）、专属活码二维码与推广海报、名下客户列表/详情/备注与基础状态跟进、个人业绩概览。
2. **保护期撞单归属引擎**：
   - 默认保护期 `protection_days = 90`（管理员可在系统设置中修改，范围 1~3650 天）。
   - 查重依据：`phone_hash`（必填手机号 HMAC-SHA256）以及 `id_card_hash`（如填写身份证号则同时查重）。
   - **保护期内**再次提交（无论扫同一红娘还是其他红娘码）：
     - 新记录仍写入 `submissions` 以便追溯完整表单快照，但 `owner_matchmaker_id` **锁定为原归属红娘**，`source_matchmaker_id` 记录本次扫码的红娘，`is_collision = 1`，`collision_note` 记录撞单说明（如“命中90天保护期，归属锁定为原红娘 张老师”）。
     - 不刷新保护期截止时间，防止恶意刷单延长保护期。
   - **超期后**提交（当前时间 > `locked_until`）：
     - 允许重新归属给新红娘：`owner_matchmaker_id = 新红娘`，刷新 `locked_until = now + protection_days`，并写入 `ownership_logs`（`action = 'expired_rebind'`）。
   - **停用红娘旧码兜底策略**（系统设置 `disabled_qr_policy`）：
     - `'reject'`：公开扫码页提示“该红娘二维码已停用，请联系客服”。
     - `'fallback_admin'`：正常允许填表，归属落到管理员账号（公海），`collision_note` 注明“原红娘已停用，自动转入公海”。
3. **表单编辑权**：
   - **锁定核心字段**：姓名、性别、手机号、出生年份/年龄、婚姻状况、身高(cm)、体重(kg)、学历、职业、年收入区间、现居城市、微信号、择偶期望、身份证号（选填，填了则执行 GB 11643-1999 完整粗判并自动回填出生年月与性别）、个人生活照（最多 5 张，自动压缩为 WebP）。
   - **红娘可自定义配置 (`form_config_json`)**：
     - `title`（表单主标题，默认“缘分登记表”）
     - `subtitle`（副标题/欢迎语）
     - `intro`（红娘自我介绍）
     - `contact_wechat`（红娘展示微信号，用于提交成功页联系红娘）
     - `theme_color`（主题色，如 `#e11d48` / `#db2777` / `#7c3aed` / `#2563eb` / `#059669`）
     - `privacy_notice`（隐私告知补充文案）
     - `extra_fields`: 附加题数组，每项结构：
       ```ts
       interface ExtraFieldDef {
         id: string;        // 唯一标识如 "ef_1"
         label: string;     // 题干，1~40字
         type: 'text' | 'textarea' | 'select' | 'multiselect';
         required: boolean;
         placeholder?: string;
         options?: string[]; // select / multiselect 选项
       }
       ```
       限制最多 15 道附加题。
4. **客户跟进与提成状态 (`status`)**：
   - `new`：新提交
   - `verified`：已核实有效
   - `matched`：跟进/匹配中
   - `deal`：已成交
   - `settled`：已结提成（**仅管理员可设为 `settled`**）
   - `invalid`：无效作废
5. **敏感数据安全与图片保护**：
   - 密码：`bcryptjs`（cost 10~12）加盐哈希存储。
   - 手机号与身份证号：数据库存 `*_enc`（AES-256-GCM 密文）、`*_masked`（脱敏展示如 `138****8888`、`110101********1234`）、`*_hash`（HMAC-SHA256 查重与精确搜索索引）。
   - 照片存储在 `DATA_DIR/uploads/YYYY-MM/` 下（非静态公开目录），同时生成 `orig_*.webp`（长边≤1280px）和 `thumb_*.webp`（长边≤360px），仅通过鉴权接口 `/api/media/:photoId` 访问。
6. **40G 磁盘报警与清理保护**：
   - 三级状态：`ok` (< warn%)、`warn` (≥70%)、`critical` (≥85%)、`blocked` (≥95%，熔断禁止上传新图片，返回 `507 Insufficient Storage` + `code: 'STORAGE_FULL_BLOCKED'`)。
   - 清理旧数据时删除 `submissions` 及磁盘照片，但**绝不删除 `attribution_fingerprints` 中尚未过期的指纹记录**，确保 90 天保护期不失效。

---

## 2. 数据库表结构 (`SQLite WAL`)

1. `users`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `username TEXT NOT NULL UNIQUE`（登录账号，3~32字符）
   - `password_hash TEXT NOT NULL`
   - `role TEXT NOT NULL CHECK(role IN ('admin', 'matchmaker'))`
   - `display_name TEXT NOT NULL`（展示姓名/昵称，如“张老师”）
   - `phone TEXT DEFAULT ''`（红娘本人联系备注，非必填）
   - `qr_code TEXT NOT NULL UNIQUE`（8~10位随机防猜短码，如 `Xk9m2PqR`，管理员也有兜底码）
   - `is_active INTEGER NOT NULL DEFAULT 1`（1 启用 / 0 停用，软删除不删行）
   - `must_change_password INTEGER NOT NULL DEFAULT 0`（管理员重置密码后置 1，提示修改）
   - `form_config_json TEXT NOT NULL`（JSON 序列化红娘表单配置）
   - `created_at TEXT NOT NULL`（ISO 8601 UTC）
   - `updated_at TEXT NOT NULL`
2. `system_settings`:
   - `key TEXT PRIMARY KEY`
   - `value TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`
   - 预置键：`org_name`（机构名称，默认“良缘婚恋工作室”）、`protection_days`（默认 `"90"`）、`disabled_qr_policy`（`"reject"` 或 `"fallback_admin"`，默认 `"fallback_admin"`）、`max_photos`（默认 `"5"`）、`storage_warn_percent`（`"70"`）、`storage_critical_percent`（`"85"`）、`storage_block_percent`（`"95"`）
3. `attribution_fingerprints`（轻量永久/保护期归属索引，即使旧 submissions 被清理也保留）：
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `phone_hash TEXT NOT NULL UNIQUE`
   - `id_card_hash TEXT`（可空，建立索引）
   - `owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id)`
   - `first_submission_at TEXT NOT NULL`
   - `locked_until TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`
4. `submissions`:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id)`（提成归属红娘）
   - `source_matchmaker_id INTEGER NOT NULL REFERENCES users(id)`（实际扫码来源红娘）
   - `status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','verified','matched','deal','settled','invalid'))`
   - `is_collision INTEGER NOT NULL DEFAULT 0`
   - `collision_note TEXT DEFAULT ''`
   - `locked_until TEXT NOT NULL`
   - 核心字段：
     - `full_name TEXT NOT NULL`
     - `gender TEXT NOT NULL CHECK(gender IN ('male','female'))`
     - `birth_year INTEGER`
     - `birth_date TEXT DEFAULT ''`（YYYY-MM-DD，可选或由身份证自动推算）
     - `age INTEGER`
     - `phone_enc TEXT NOT NULL`
     - `phone_masked TEXT NOT NULL`
     - `phone_hash TEXT NOT NULL`
     - `wechat TEXT DEFAULT ''`
     - `id_card_enc TEXT DEFAULT ''`
     - `id_card_masked TEXT DEFAULT ''`
     - `id_card_hash TEXT DEFAULT ''`
     - `id_card_verified_format INTEGER NOT NULL DEFAULT 0`（1=通过国标粗判）
     - `id_card_region TEXT DEFAULT ''`（身份证前2位解析出的省份）
     - `height_cm INTEGER`
     - `weight_kg INTEGER`
     - `education TEXT DEFAULT ''`
     - `occupation TEXT DEFAULT ''`
     - `annual_income TEXT DEFAULT ''`
     - `marital_status TEXT DEFAULT ''`（未婚/离异无孩/离异有孩/丧偶）
     - `city TEXT DEFAULT ''`
     - `partner_expectation TEXT DEFAULT ''`
     - `extra_answers_json TEXT NOT NULL DEFAULT '[]'`（保存 `[{ id, label, type, value }]` 快照，改题不丢历史含义）
   - 跟进备注与元数据：
     - `matchmaker_note TEXT DEFAULT ''`
     - `admin_note TEXT DEFAULT ''`
     - `submit_ip TEXT DEFAULT ''`
     - `user_agent TEXT DEFAULT ''`
     - `created_at TEXT NOT NULL`
     - `updated_at TEXT NOT NULL`
5. `submission_photos`:
   - `id TEXT PRIMARY KEY`（UUID/随机ID）
   - `submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE`（上传临时态可为 NULL，提交后关联）
   - `upload_token TEXT`（未绑定 submission 前的临时令牌，提交时校验并置空）
   - `orig_path TEXT NOT NULL`（相对 `DATA_DIR/uploads/` 路径）
   - `thumb_path TEXT NOT NULL`
   - `size_bytes INTEGER NOT NULL`（原图+缩略图总字节数）
   - `mime_type TEXT NOT NULL DEFAULT 'image/webp'`
   - `sort_order INTEGER NOT NULL DEFAULT 0`
   - `created_at TEXT NOT NULL`
6. `ownership_logs`（归属变更 & 敏感查看审计日志）：
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL`
   - `action TEXT NOT NULL`（`'initial_bind' | 'collision_locked' | 'expired_rebind' | 'admin_reassign' | 'reveal_pii' | 'cleanup_archive'`）
   - `from_matchmaker_id INTEGER REFERENCES users(id)`
   - `to_matchmaker_id INTEGER REFERENCES users(id)`
   - `operator_user_id INTEGER REFERENCES users(id)`
   - `reason TEXT DEFAULT ''`
   - `created_at TEXT NOT NULL`

---

## 3. 统一响应与错误规范

- 成功返回直接返回 JSON 对象（HTTP `200` / `201`）。
- 失败统一返回：
  ```json
  {
    "error": "可读的中文错误提示",
    "code": "ERROR_CODE",
    "details": {}
  }
  ```
- 鉴权请求头：`Authorization: Bearer <jwt_token>`
- 鉴权图片请求支持 Header `Authorization: Bearer <token>`（前端通过 `fetch` 带 Header 转 Blob URL 展示，避免把 JWT 暴露在浏览器历史 URL 中）。

---

## 4. API 端点清单

### A. 认证接口 (`/api/auth`)

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/captcha` | 公开 | 返回 `{ captchaId: string, svg: string }`（5分钟有效，一次性） |
| `POST` | `/api/auth/login` | 公开 | Body: `{ username, password, captchaId, captchaCode }` -> 返回 `{ token, user: AuthUser }` |
| `GET` | `/api/auth/me` | 登录 | 返回 `{ user: AuthUser, orgName: string }` |
| `POST` | `/api/auth/change-password` | 登录 | Body: `{ oldPassword, newPassword }` -> 返回 `{ ok: true }`（并清除 `must_change_password`） |

`AuthUser` 结构：
```ts
interface AuthUser {
  id: number;
  username: string;
  role: 'admin' | 'matchmaker';
  displayName: string;
  phone: string;
  qrCode: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}
```

### B. 公开扫码填表接口 (`/api/public`)

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/public/form/:code` | 公开 | 获取红娘公开配置与表单定义。返回 `{ available: boolean, reason?: string, orgName: string, matchmaker: { displayName: string, qrCode: string }, formConfig: FormConfig, maxPhotos: number, uploadBlocked: boolean }` |
| `GET` | `/api/public/captcha` | 公开 | 返回 `{ captchaId: string, svg: string }` |
| `POST` | `/api/public/upload-photo` | 公开(限流) | `multipart/form-data`，字段 `file`（单张图片，≤10MB，仅 jpeg/png/webp/heic 等图片）。后端用 sharp 压缩为 WebP 原图+缩略图。若磁盘 ≥95% 返回 `507` + `code: 'STORAGE_FULL_BLOCKED'`。返回 `{ photoId: string, uploadToken: string, previewDataUrl: string, sizeBytes: number }` |
| `POST` | `/api/public/submit/:code` | 公开(限流) | Body 见下。执行全部粗判（含身份证国标校验）、保护期撞单计算、加密存储并绑定照片。返回 `{ ok: true, submissionId: number, matchmakerName: string, contactWechat: string, message: string }`（注意：面向客户的回执不暴露内部撞单敏感细节，避免引发客户困惑！） |

`POST /api/public/submit/:code` Body：
```ts
interface PublicSubmitBody {
  captchaId: string;
  captchaCode: string;
  privacyAccepted: boolean; // 必须为 true
  fullName: string;         // 2~30字
  gender: 'male' | 'female';
  birthYear?: number;       // 1940 ~ (当年-18)
  birthDate?: string;       // YYYY-MM-DD 可选
  phone: string;            // 11位大陆手机号 1[3-9]xxxxxxxxx
  wechat?: string;
  idCard?: string;          // 选填；若非空则强制 GB 11643-1999 校验（含满18周岁）
  heightCm?: number;        // 120~230
  weightKg?: number;        // 30~200
  education?: string;
  occupation?: string;
  annualIncome?: string;
  maritalStatus?: string;
  city?: string;
  partnerExpectation?: string;
  extraAnswers?: Array<{ id: string; label: string; type: string; value: string | string[] }>;
  photos?: Array<{ photoId: string; uploadToken: string }>; // 最多 maxPhotos 张
}
```

### C. 红娘工作台接口 (`/api/matchmaker`) — 需登录（`matchmaker` 或 `admin` 均可操作自身配置）

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/api/matchmaker/overview` | 返回个人统计：`{ totalCount, thisMonthCount, verifiedCount, dealCount, settledCount, collisionCount, qrCode, formUrl, orgName }` |
| `GET` | `/api/matchmaker/form-config` | 返回 `{ qrCode, formUrl, orgName, displayName, formConfig }` |
| `PUT` | `/api/matchmaker/form-config` | Body: `{ formConfig: FormConfig }`（校验最多15道附加题、字段合法性）-> 返回 `{ ok: true, formConfig }` |
| `GET` | `/api/matchmaker/submissions` | Query: `page=1&pageSize=20&status=&keyword=&dateFrom=&dateTo=`。服务端强制只返回 `owner_matchmaker_id = currentUser.id` 的记录（脱敏版）！返回 `{ items: SubmissionListItem[], total: number, page: number, pageSize: number }` |
| `GET` | `/api/matchmaker/submissions/:id` | 仅当 `owner_matchmaker_id = currentUser.id` 返回详情（含照片 ID 列表、附加题答案，默认脱敏）。越权返回 `403` |
| `POST` | `/api/matchmaker/submissions/:id/reveal` | 鉴权查看该名下客户的手机号/身份证号明文，并记录 `reveal_pii` 日志。返回 `{ phone: string, idCard: string }` |
| `PATCH` | `/api/matchmaker/submissions/:id` | 红娘更新名下客户的 `status`（仅允许 `new / verified / matched / deal / invalid`，禁止自设 `settled`）与 `matchmakerNote`。返回 `{ ok: true, item }` |

### D. 总管理员接口 (`/api/admin`) — 严格要求 `role === 'admin'`

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/api/admin/dashboard` | Query: `dateFrom=&dateTo=`（默认本月）。返回 `{ summary, matchmakerStats: MatchmakerStat[], storage: StorageStatus }` |
| `GET` | `/api/admin/matchmakers` | 返回 `{ items: MatchmakerAdminItem[] }`（含账号状态、短码、总客户数、本月数、成交数、已结数） |
| `POST` | `/api/admin/matchmakers` | Body: `{ username, displayName, phone?, password? }`（不传 password 则自动生成 10 位强密码）。返回 `{ user, initialPassword }` |
| `PATCH` | `/api/admin/matchmakers/:id` | Body: `{ displayName?, phone?, isActive? }`（支持启停红娘，禁止停用自身管理员账号）。返回 `{ ok: true, user }` |
| `POST` | `/api/admin/matchmakers/:id/reset-password` | Body: `{ newPassword? }`（可选，不传则后端生成随机强密码），置 `must_change_password = 1`。返回 `{ ok: true, tempPassword: string }` |
| `GET` | `/api/admin/submissions` | Query: `page=1&pageSize=20&ownerId=&status=&isCollision=&keyword=&dateFrom=&dateTo=`。支持按姓名、城市、脱敏/精确手机号、精确身份证号搜索。返回 `{ items: SubmissionListItem[], total, page, pageSize }` |
| `GET` | `/api/admin/submissions/:id` | 返回完整详情（含 `ownershipLogs` 归属变更历史、照片列表、附加题答案） |
| `POST` | `/api/admin/submissions/:id/reveal` | 返回 `{ phone, idCard }` 并记审计日志 |
| `PATCH` | `/api/admin/submissions/:id` | Body: `{ status?, adminNote? }`（管理员可设包含 `settled` 在内的全部状态） |
| `POST` | `/api/admin/submissions/:id/reassign` | 手动改派提成归属！Body: `{ toMatchmakerId: number, reason: string, refreshProtection?: boolean }`。同步更新 `submissions.owner_matchmaker_id`、`attribution_fingerprints` 并写入 `ownership_logs`。 |
| `GET` | `/api/admin/storage` | 返回详细 `StorageStatus`（磁盘总量、已用、可用、占比、三级告警级别 `ok/warn/critical/blocked`、uploads 字节数、db 字节数、总客户数、总照片数、旧数据按月分布统计） |
| `GET` | `/api/admin/export` | Query: `dateFrom=&dateTo=&ownerId=&status=&includePhotos=true`。流式返回 `application/zip` 下载（内含 `customers.xlsx` 明文汇总表 + `photos/<id>_<name>/` 照片目录，若 `includePhotos=false` 则仅含 xlsx）。 |
| `POST` | `/api/admin/storage/cleanup` | **安全清理旧数据**：Body: `{ beforeDate: string (YYYY-MM-DD), adminPassword: string, deleteRecords: boolean, deletePhotosOnly?: boolean }`。先验证管理员当前密码！删除早于 `beforeDate` 的照片文件（及记录，若 `deleteRecords=true`），**严格保留 `attribution_fingerprints` 归属指纹**，同时执行 SQLite `VACUUM` 回收空间。返回 `{ ok: true, deletedSubmissions, deletedPhotos, freedBytes, storage }` |
| `GET` | `/api/admin/settings` | 返回 `{ orgName, protectionDays, disabledQrPolicy, maxPhotos, storageWarnPercent, storageCriticalPercent, storageBlockPercent }` |
| `PUT` | `/api/admin/settings` | 更新上述系统设置并返回最新配置 |

### E. 鉴权媒体接口 (`/api/media`)

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/media/:photoId` | 登录 | Query: `type=thumb\|orig`（默认 `thumb`）。校验权限：管理员可看全部，红娘仅可看 `owner_matchmaker_id === currentUser.id` 对应的照片，否则返回 `403`。返回 `image/webp` 二进制流，带 `Cache-Control: private, max-age=86400`。 |

---

## 5. 前端路由规范 (`web/`)

- `/` -> 自动跳转：未登录跳 `/login`，已登录按角色跳 `/admin` 或 `/m`
- `/f/:code` -> 公开扫码填表 H5（不需登录、不限 App）
- `/login` -> 统一登录页（带图形验证码）
- `/m` -> 红娘端布局 (`MatchmakerLayout`)
  - `/m/dashboard` -> 概览 & 我的客户列表
  - `/m/form` -> 表单编辑与保存（核心字段锁定 + 自定义文案与附加题）
  - `/m/qrcode` -> 我的专属二维码 & 推广海报下载
- `/admin` -> 总管理员后台 (`AdminLayout`，带全局磁盘容量预警栏)
  - `/admin/dashboard` -> 业绩提成统计看板 & 磁盘状态
  - `/admin/matchmakers` -> 红娘团队管理（新建/启停/重置密码）
  - `/admin/submissions` -> 全量客户管理（筛选/状态/撞单/改派/归属日志）
  - `/admin/storage` -> 40G 存储监控、ZIP 打包导出、安全清理与系统设置


---

## 6. V1.1 增量扩展契约（平滑迁移、四大运营与安全模块）

> 所有数据库变更必须通过幂等迁移完成（启动时检查 `PRAGMA table_info(...)` 后按需 `ALTER TABLE` 与 `CREATE TABLE IF NOT EXISTS`），严禁破坏线上已有 SQLite 数据。

### 6.1 数据库增量结构

#### A. `submissions` 新增列（幂等 `ALTER TABLE`）
- 未来嘉宾体系与资料补录扩展：
  - `housing_status TEXT NOT NULL DEFAULT ''`（如：已购房有贷 / 已购房无贷 / 暂未购房 / 计划购房）
  - `car_status TEXT NOT NULL DEFAULT ''`（如：已购车 / 暂未购车）
  - `guest_public_visible INTEGER NOT NULL DEFAULT 0`（1=允许未来在嘉宾交友小程序脱敏展示，0=仅内部红娘可见）
  - `guest_nickname TEXT NOT NULL DEFAULT ''`（未来嘉宾展示昵称，如“95年·小张”）
  - `guest_tags_json TEXT NOT NULL DEFAULT '[]'`（JSON 字符串数组，如 `["热爱旅游","有房有车","体制内"]`，最多 10 个标签）
  - `next_follow_up_at TEXT NOT NULL DEFAULT ''`（下次计划跟进日期 YYYY-MM-DD）
- 提成金额精确核算（统一按 **分/整数** 存库防浮点精度误差，接口层按元小数两位或整数分清晰约定；**本契约接口层统一使用 `元` 数值（保留两位小数，数据库内部存 `*_fen INTEGER`）**）：
  - `deal_amount_fen INTEGER NOT NULL DEFAULT 0`（成交合同金额，单位：分）
  - `commission_rate REAL NOT NULL DEFAULT 0`（提成比例百分比，如 `15` 代表 `15%`，0~100）
  - `commission_amount_fen INTEGER NOT NULL DEFAULT 0`（应发提成金额，单位：分；可由成交额×比例自动计算或管理员手填固定额）
  - `settled_at TEXT NOT NULL DEFAULT ''`（提成结算打款时间 ISO）
  - `settlement_batch TEXT NOT NULL DEFAULT ''`（结算批次/单号，如 `2026-12月结`）

#### B. 新表 `submission_followups`（带时间戳的跟进记录时间线）
```sql
CREATE TABLE IF NOT EXISTS submission_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  operator_user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL DEFAULT 'contact' CHECK(category IN ('contact','verify','match','meetup','deal','other')),
  content TEXT NOT NULL,
  next_follow_up_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_followups_submission ON submission_followups(submission_id, created_at DESC);
```

#### C. `system_settings` 新增配置键
- `webhook_enabled`: `'0' | '1'`（默认 `'0'`）
- `webhook_type`: `'wecom' | 'dingtalk' | 'feishu' | 'custom'`（默认 `'wecom'`）
- `webhook_url`: string（默认 `''`）
- `webhook_notify_collision`: `'0' | '1'`（撞单重复提交是否同样发送提醒，默认 `'1'`）
- `daily_reveal_limit`: string 整数（红娘单日查看客户明文上限，默认 `'30'`，`0` 表示不限制；管理员不受此限）

#### D. `ownership_logs` 扩展审计动作 (`action`)
已有：`'initial_bind' | 'collision_locked' | 'expired_rebind' | 'admin_reassign' | 'reveal_pii' | 'cleanup_archive'`
新增：
- `'edit_profile'`：红娘或管理员补录/修改客户档案
- `'update_commission'`：管理员修改成交额/提成金额/结算批次
- `'export_data'`：管理员导出客户 ZIP 或财务提成对账 Excel
- `'reveal_limit_hit'`：红娘触发单日明文查看次数上限（防飞单高危安全告警）

---

### 6.2 V1.1 API 端点清单

#### 1. 客户资料二次补录 & 补传生活照
- `PUT /api/matchmaker/submissions/:id/profile`（登录，仅限 `owner_matchmaker_id === currentUser.id`）
- `PUT /api/admin/submissions/:id/profile`（`admin` 可编辑任意客户）
- Request Body（均为可选更新字段，传入的字段执行与扫码提交同等强度的粗判校验）：
  ```ts
  interface ProfileEditPayload {
    fullName?: string;
    gender?: 'male' | 'female';
    birthYear?: number | null;
    birthDate?: string;
    phone?: string;            // 可选；若修改则重新校验 11 位号段、AES 加密、脱敏与 HMAC
    wechat?: string;
    idCard?: string;           // 可选；若非空则强制 GB 11643-1999 校验并更新密文/脱敏/省份；传空字符串不清空除非 clearIdCard=true
    heightCm?: number | null;
    weightKg?: number | null;
    education?: string;
    occupation?: string;
    annualIncome?: string;
    maritalStatus?: string;
    city?: string;
    housingStatus?: string;
    carStatus?: string;
    partnerExpectation?: string;
    guestPublicVisible?: boolean;
    guestNickname?: string;
    guestTags?: string[];      // 最多 10 个标签，单标签 <= 16 字
    nextFollowUpAt?: string;   // YYYY-MM-DD 或 ''
  }
  ```
- 响应：`{ ok: true, item: SubmissionItem }`（同时写入 `ownership_logs` `action = 'edit_profile'`，记录改动字段清单）。

- 补传客户生活照（鉴权上传，受 `maxPhotos` 与 95% 磁盘熔断保护）：
  - `POST /api/matchmaker/submissions/:id/photos`（`multipart/form-data`，字段 `file`，仅限本人名下客户）
  - `POST /api/admin/submissions/:id/photos`（`admin`）
  - 响应：`{ ok: true, photo: SubmissionPhotoMeta }`
- 删除单张照片：
  - `DELETE /api/matchmaker/submissions/:id/photos/:photoId`（仅本人名下）
  - `DELETE /api/admin/submissions/:id/photos/:photoId`（`admin`）
  - 响应：`{ ok: true }`

#### 2. 带时间戳的跟进记录时间线
- `GET /api/matchmaker/submissions/:id/followups`（仅限本人名下）
- `GET /api/admin/submissions/:id/followups`（`admin`）
  - 返回：`{ items: FollowupItem[] }`（按 `createdAt DESC` 倒序）
- `POST /api/matchmaker/submissions/:id/followups`（仅限本人名下）
- `POST /api/admin/submissions/:id/followups`（`admin`）
  - Body：`{ category: 'contact' | 'verify' | 'match' | 'meetup' | 'deal' | 'other', content: string (1~1000字), nextFollowUpAt?: string }`
  - 若传了 `nextFollowUpAt`，同步更新 `submissions.next_follow_up_at`！
  - 返回 `201`：`{ ok: true, item: FollowupItem }`

#### 3. 提成金额精确核算 & 财务对账单
- 扩展 `PATCH /api/admin/submissions/:id`（**仅管理员可更新提成财务字段**）：
  - 新增可选 Body 字段：
    ```ts
    {
      status?: SubmissionStatus;
      adminNote?: string;
      dealAmount?: number;        // 元（>=0，最多2位小数，内部转为分）
      commissionRate?: number;    // 0~100（百分比）
      commissionAmount?: number;  // 元（>=0，最多2位小数；若未传但传了 dealAmount + commissionRate 可前端计算，后端以传入值为准）
      settlementBatch?: string;   // 结算批次/单号，<=60字
      settledAt?: string;         // 结算时间；当 status 变为 'settled' 且未传 settledAt 时后端自动填入当前 ISO 时间
    }
    ```
  - 当任一提成财务字段发生变更时，自动写入 `ownership_logs`（`action = 'update_commission'`，记录前后金额/批次）。
- 扩展 `GET /api/admin/dashboard`：
  - `summary` 新增：`totalDealAmount`（元）、`totalCommissionAmount`（元）、`settledCommissionAmount`（元）、`pendingCommissionAmount`（元，指 `status === 'deal'` 且未结算或 `commissionAmount > 0 && status !== 'settled' && status !== 'invalid'` 的应发待结提成）。
  - `matchmakerStats[]` 每项新增：`dealAmount`、`totalCommission`、`settledCommission`、`pendingCommission`。
- 扩展 `GET /api/matchmaker/overview`：
  - 新增本人只读提成汇总：`dealAmount`、`totalCommission`、`settledCommission`、`pendingCommission`、`dailyRevealUsed`、`dailyRevealLimit`。
- 新增财务提成对账 Excel 导出接口：
  - `GET /api/admin/export/commissions`
  - Query: `dateFrom=&dateTo=&ownerId=&status=`（默认导出 `deal` 与 `settled` 状态记录，若传 `status=all` 导出所有有提成/成交额记录）
  - 返回 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` 下载（两个 Sheet：`红娘提成汇总表` + `成交与提成明细表`），同时写入 `ownership_logs`（`action = 'export_data'`）。

#### 4. 新客户提交即时通知（Webhook）
- 扩展 `GET /api/admin/settings` 与 `PUT /api/admin/settings` 新增字段：
  - `webhookEnabled: boolean`
  - `webhookType: 'wecom' | 'dingtalk' | 'feishu' | 'custom'`
  - `webhookUrl: string`
  - `webhookNotifyCollision: boolean`
  - `dailyRevealLimit: number`（0~5000，0=不限）
- 新增测试发送接口：
  - `POST /api/admin/settings/test-webhook`
  - Body（可选覆盖当前已保存配置用于保存前测试）：`{ webhookType?: ..., webhookUrl?: ... }`
  - 校验 URL 格式（仅允许 `http://` / `https://`，拒绝内网回环/元数据地址如 `127.0.0.1`、`localhost`、`169.254.169.254` 防 SSRF）。
  - 同步请求目标 Webhook（超时 5 秒），返回 `{ ok: true, statusCode: number, message: string }` 或 `400/502` 可读中文错误。
- 在 `POST /api/public/submit/:code` 成功落库后：
  - 若 `webhookEnabled && webhookUrl`（且非撞单或 `webhookNotifyCollision === true`），**异步非阻塞**发送脱敏通知（含：机构名、客户姓名/性别/年龄/城市、脱敏手机号、归属红娘、是否撞单标记、提交时间、直达后台链接），绝不阻塞客户提交响应，失败仅记日志。

#### 5. 防飞单安全审计中心 & 红娘单日查看明文上限
- 在 `POST /api/matchmaker/submissions/:id/reveal` 中：
  - 若 `currentUser.role !== 'admin'` 且 `settings.dailyRevealLimit > 0`：
    - 统计当前用户当日（按北京时间 `Asia/Shanghai` 自然日 `YYYY-MM-DD`，或在 SQLite 用当日 UTC+8 起始 ISO 时间 `created_at >= todayStartIso`）在 `ownership_logs` 中 `action = 'reveal_pii'` 且 `operator_user_id = currentUser.id` 的次数（同一 `submission_id` 当日重复点查看可按次数统计或去重——为防脚本滥用按查看请求计数，但前端详情页已明文展开后不再重复请求）。
    - 若已达到上限：写入一条 `ownership_logs`（`action = 'reveal_limit_hit'`，reason 注明当日已达上限 X 次），并返回 `429` + `code: 'DAILY_REVEAL_LIMIT_EXCEEDED'` + `{ details: { used, limit } }`！
  - 正常查看返回 `{ phone, idCard, dailyRevealUsed, dailyRevealLimit }`。
- 新增总管理员安全审计中心接口：
  - `GET /api/admin/audit-logs`
  - Query: `page=1&pageSize=30&action=&operatorId=&dateFrom=&dateTo=&keyword=`
  - 返回：
    ```ts
    {
      items: AuditLogItem[];
      total: number;
      page: number;
      pageSize: number;
      todayRevealUsage: Array<{
        userId: number;
        displayName: string;
        username: string;
        usedToday: number;
        limit: number;
        hitLimitToday: number;
      }>;
      dailyRevealLimit: number;
    }
    ```
- 同时在 `GET /api/admin/export` 执行时，也自动写入 `ownership_logs`（`action = 'export_data'`）以便全量留痕！

---

### 6.3 共享前端组件契约（供红娘端与管理员端共用）

1. `web/src/components/ProfileEditModal.vue`
   - Props:
     ```ts
     {
       open: boolean;
       submission: SubmissionItem | null;
       mode: 'matchmaker' | 'admin'; // 决定调用 /api/matchmaker/... 还是 /api/admin/...
       maxPhotos?: number;           // 默认 5
     }
     ```
   - Emits:
     - `(e: 'close')`
     - `(e: 'saved', updated: SubmissionItem)`
2. `web/src/components/FollowupTimeline.vue`
   - Props:
     ```ts
     {
       submissionId: number;
       mode: 'matchmaker' | 'admin';
     }
     ```
   - Emits:
     - `(e: 'added', item: FollowupItem)`


---

## 7. V1.2 业务端收官扩展契约（批量结算、待跟进视图、定时早报、脱敏推荐卡、PWA）

### 7.1 `system_settings` 新增配置键
- `daily_digest_enabled`: `'0' | '1'`（默认 `'0'`，每日定时运营早报总开关）
- `daily_digest_hour`: string 整数 `'0'..'23'`（默认 `'9'`，北京时间推送整点小时）
- `daily_digest_last_sent_date`: 内部去重状态键 `'YYYY-MM-DD'`（北京时间日期，防止服务重启重复发早报）

### 7.2 V1.2 API 端点与扩展字段

1. **批量结算提成（Admin）**：
   - `POST /api/admin/submissions/batch-settle`
   - Body: `{ submissionIds: number[], settlementBatch: string, adminNote?: string }`
     - `submissionIds` 必填 1~200 个正整数 ID，`settlementBatch` 必填 1~60 字。
     - 事务内处理：跳过不存在或 `status === 'invalid'` 或已为 `settled`（重复）的记录，将有效未结记录更新为 `status = 'settled'`、`settlement_batch = settlementBatch`、`settled_at = now`（若为空）、`admin_note`（若传入非空则追加或更新），同时写入 1 条汇总 `ownership_logs`（`action = 'update_commission'`，注明批量结算条数、批次号与总金额）。
   - 返回：`{ ok: true, updatedCount: number, skippedCount: number, totalSettledCommission: number, settledIds: number[] }`

2. **今日/逾期需跟进一键筛选**：
   - `GET /api/matchmaker/submissions` & `GET /api/admin/submissions` 新增可选 Query：`followUpDue=true`
     - 当 `followUpDue === 'true' || followUpDue === '1'` 时，过滤：`s.next_follow_up_at != '' AND s.next_follow_up_at <= <北京时间今日 YYYY-MM-DD> AND s.status NOT IN ('settled', 'invalid')`，且按 `s.next_follow_up_at ASC, s.created_at DESC` 排序（最逾期优先展示）。
   - `GET /api/matchmaker/overview` 新增：`dueFollowUpCount: number`（该红娘名下今日及已逾期未结需跟进客户数）。
   - `GET /api/admin/dashboard` `summary` 新增：`dueFollowUpCount: number`（全公司今日及已逾期未结需跟进客户数）。

3. **每日定时运营早报（钉钉 / 企微 / 飞书 / 自定义）**：
   - `GET /api/admin/settings` & `PUT /api/admin/settings` 新增字段：
     - `dailyDigestEnabled: boolean`
     - `dailyDigestHour: number`（0~23 整数，默认 9）
   - `POST /api/admin/settings/send-daily-digest`（`admin`）：
     - 立即汇总当前运营快照并同步推送到已配置（或 Body 覆盖的 `{ webhookType?, webhookUrl? }`）的 Webhook 群聊（不改写 `daily_digest_last_sent_date`）。
     - 返回：`{ ok: true, statusCode: number, summary: DailyDigestSummary }`
   - 后台定时调度：非测试环境每 60 秒检查一次北京时间；若 `webhookEnabled && webhookUrl && dailyDigestEnabled` 且当前北京时间小时 >= `dailyDigestHour` 且 `daily_digest_last_sent_date !== todayShanghai`，原子标记已发日期并异步推送今日运营早报。

### 7.3 共享前端组件契约（脱敏嘉宾推荐卡弹窗）
- `web/src/components/GuestCardModal.vue`
  - Props:
    ```ts
    {
      open: boolean;
      submission: SubmissionItem | null;
      qrUrl: string;           // 红娘或机构推广活码完整链接
      orgName: string;
      matchmakerName: string;
      contactWechat?: string;
    }
    ```
  - Emits: `(e: 'close'): void`
  - 严禁在海报中出现真实手机号、微信号、身份证号或完整真实姓名（仅用脱敏姓氏称呼如 `张女士`/`李先生` 或 `guestNickname`）。


---

## 8. V2.0 客户端「非诚勿扰交友圈」与业务端升级契约

### 8.1 数据库增量迁移（幂等，零数据丢失）

1. **`submissions` 新增列**：
   - `guest_code TEXT NOT NULL DEFAULT ''`（唯一随机嘉宾编号，格式 `FC-` + 6 位去混淆大写字母数字，建唯一索引 `idx_submissions_guest_code`；迁移时自动为存量记录回填唯一编号）
   - `client_password_hash TEXT NOT NULL DEFAULT ''`（`bcryptjs` 密文，客户端交友圈登录密码）
   - `client_email TEXT NOT NULL DEFAULT ''`（选填备用邮箱）
   - `soul_profile_json TEXT NOT NULL DEFAULT '{}'`（JSON：`{ mbti, lifestyle[], hobbies[], lovePace, bio }`）
   - `guest_display_mode TEXT NOT NULL DEFAULT 'surname'`（`'surname' | 'nickname'`）
   - `guest_honorific TEXT NOT NULL DEFAULT ''`（自定义称呼后缀，如 `女士/美女/小姐姐/男士/帅哥/小哥哥/先生` 或自由填写）

2. **`submission_photos` 新增列**：
   - `photo_type TEXT NOT NULL DEFAULT 'raw'`（`'raw' | 'showcase'`）
     - `'raw'`：客户扫码上传或红娘内部存档照，**严禁被客户端接口访问**。
     - `'showcase'`：红娘打码/精选后专门上传的**对外公开展示照**，专门用于客户端交友圈与推荐卡海报优先展示。

3. **新表 `guest_likes`**（心动 & 双向奔赴）：
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE`
   - `to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE`
   - `created_at TEXT NOT NULL`
   - `UNIQUE(from_submission_id, to_submission_id)`

4. **新表 `match_requests`**（一键「请专属红娘牵线」意向单）：
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE`
   - `to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE`
   - `handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id)`
   - `is_mutual INTEGER NOT NULL DEFAULT 0`
   - `note TEXT NOT NULL DEFAULT ''`（客户给红娘的悄悄话，<= 300 字）
   - `status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','completed','closed'))`
   - `matchmaker_reply TEXT NOT NULL DEFAULT ''`（红娘处理记录/回复）
   - `created_at TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`

---

### 8.2 安全与鉴权强隔离规范
1. **双 Token 强隔离**：
   - 员工 JWT 携带 `tokenType: 'staff'`（旧无 `tokenType` 的有效 token 视为 `'staff'` 保证平滑过渡），前端存 `hn_auth_token`。
   - 客户端 JWT 携带 `tokenType: 'client'`, `submissionId`, `guestCode`，前端存 `hn_client_token`。
   - 员工中间件 `requireAuth` 必须拒绝 `tokenType === 'client'`（返回 `401`）；客户端中间件 `requireClientAuth` 仅接受 `tokenType === 'client'`。
2. **公开照片强隔离**：
   - `GET /api/client/media/:photoId`（Query `type=thumb|orig`，默认 `orig`）仅当该照片 `photo_type = 'showcase'` 且对应 `submissions.guest_public_visible = 1` 且 `submissions.status != 'invalid'` 时才返回 `image/webp`，否则一律返回 `404`（绝对不泄露内部 `raw` 原图！）。
3. **绝对脱敏**：
   - 所有 `/api/client/square*` 返回的嘉宾公开卡片绝不包含 `fullName`、`phone`、`phoneEnc`、`phoneMasked`、`wechat`、`idCard`、`idCardMasked`！对外仅返回 `guestCode`、`displayTitle`（按 `guestDisplayMode`/`guestHonorific`/`guestNickname` 计算）、公开条件、灵魂标签、择偶期望与 `showcasePhotos`。

---

### 8.3 V2.0 新增与扩展 API

#### A. 客户端交友圈接口 (`/api/client`)
| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/client/bootstrap` | 公开 | 返回 `{ orgName, defaultQrCode, publicGuestCount, verifiedGuestCount }`（供游客“免费登记加入”跳转） |
| `GET` | `/api/client/captcha` | 公开 | 图形验证码 `{ captchaId, svg }` |
| `POST` | `/api/client/auth/login` | 公开(限流) | Body: `{ account, password, captchaId, captchaCode }`（`account` 支持 `guestCode` 或 11 位手机号）-> `{ token, profile: ClientSelfProfile }` |
| `GET` | `/api/client/me` | 客户登录 | 返回 `{ profile: ClientSelfProfile, stats: { likedCount, receivedLikeCount, mutualCount, requestCount } }` |
| `PUT` | `/api/client/me/soul-profile` | 客户登录 | 更新本人 `soulProfile`, `clientEmail`, `guestNickname`（不改动 `guestPublicVisible` 审核位）-> `{ ok: true, profile }` |
| `POST` | `/api/client/auth/change-password` | 客户登录 | Body: `{ oldPassword, newPassword }` -> `{ ok: true }` |
| `GET` | `/api/client/square` | 公开/可选登录 | Query: `page=1&pageSize=12&gender=&ageMin=&ageMax=&city=&education=&keyword=&verifiedOnly=`. 返回 `{ items: PublicGuestCard[], total, page, pageSize }`（若带有效客户 Token 则自动附带 `matchScore`, `matchReasons`, `likedByMe`, `likedMe`, `isMutual`；且排除本人！） |
| `GET` | `/api/client/square/:guestCode` | 公开/可选登录 | 返回单个公开嘉宾完整脱敏详情 `PublicGuestCard`（含 `showcasePhotos` 列表、`soulProfile`、`partnerExpectation`） |
| `POST` | `/api/client/likes/:guestCode` | 客户登录 | 切换心动（已心动则取消，未心动则添加）。若触发**双向奔赴 (`isMutual=true`)**，自动异步发一条 🔥双向奔赴提醒到 Webhook 群聊！返回 `{ ok: true, liked: boolean, isMutual: boolean }` |
| `GET` | `/api/client/likes` | 客户登录 | 返回 `{ myLikes: PublicGuestCard[], mutualMatches: PublicGuestCard[], likedMeCount: number }`（注意：`likedMe` 仅展示已互相心动的详情或仅返回被心动数，避免泄露未公开访客隐私） |
| `GET` | `/api/client/match-requests` | 客户登录 | 返回本人提交过的牵线意向单 `{ items: ClientMatchRequestItem[] }` |
| `POST` | `/api/client/match-requests` | 客户登录(限流) | Body: `{ toGuestCode: string, note?: string }` -> 创建一条绑定到本人 `owner_matchmaker_id` 的牵线意向单，异步推送 Webhook 提醒！返回 `201`: `{ ok: true, request: ClientMatchRequestItem, matchmakerName, contactWechat }` |
| `GET` | `/api/client/media/:photoId` | 公开(强校) | 仅返回 `photo_type='showcase'` 且嘉宾 `guest_public_visible=1` 且非 `invalid` 的照片流 |

#### B. 扫码提交与业务端 V2.0 扩展
1. `POST /api/public/submit/:code` 新增可选 Body 字段：`clientPassword?: string`（6~32 位）、`clientEmail?: string`、`soulProfile?: SoulProfile`。返回扩展：`{ ok: true, submissionId, guestCode, clientToken?, matchmakerName, contactWechat, message }`。
2. `POST /api/matchmaker/submissions/:id/photos` & `POST /api/admin/submissions/:id/photos`：支持 Query `?photoType=raw|showcase`（默认 `'raw'`）；`showcase` 照片上限同样受 `maxPhotos` 保护（raw 最多 `maxPhotos` 张，showcase 最多 `maxPhotos` 张，分别独立计数）。
3. `PUT /api/matchmaker/submissions/:id/profile` & `PUT /api/admin/submissions/:id/profile`：新增可选字段 `guestDisplayMode`, `guestHonorific`, `clientEmail`, `soulProfile`。
4. `POST /api/matchmaker/submissions/:id/reset-client-password`（仅名下）& `POST /api/admin/submissions/:id/reset-client-password`（`admin`）：Body `{ newPassword?: string }` -> 返回 `{ ok: true, guestCode, tempPassword }`（同时记入审计日志）。
5. 牵线意向单管理：
   - `GET /api/matchmaker/match-requests`（仅 `handler_matchmaker_id = currentUser.id`）& `GET /api/admin/match-requests`（全公司，可按 `status` / `handlerId` 筛选）-> `{ items: StaffMatchRequestItem[], total, pendingCount }`
   - `PATCH /api/matchmaker/match-requests/:id` & `PATCH /api/admin/match-requests/:id` -> Body `{ status?, matchmakerReply? }` -> `{ ok: true, item }`
6. `GET /api/matchmaker/submissions` & `GET /api/admin/submissions` 的 `keyword` 搜索支持按 `guest_code` 精确/模糊搜索（不区分大小写）！
