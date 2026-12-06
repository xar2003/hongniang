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
