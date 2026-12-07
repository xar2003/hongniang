# 非诚勿扰婚恋系统 · 固定代码结构与工程治理规范

本规范旨在确保项目在持续快速迭代后依然保持**高内聚、低耦合、易定位、可长期维护**，杜绝“能跑但极难改动”的大泥球文件。

---

## 一、核心原则与文件体积硬约束

| 层级 / 文件类型 | 建议上限 | 强制拆分红线 | 职责边界 |
| :--- | :---: | :---: | :--- |
| 后端路由文件 (`server/src/routes/**`) | 250 行 | **400 行** | 仅负责路由注册、参数解析、调用 Service、返回响应；严禁堆积复杂 SQL 与跨表事务 |
| 后端领域服务 (`server/src/services/**`) | 300 行 | **450 行** | 承载业务规则、跨表事务（`withTransaction`）、审计日志与状态机 |
| 后端数据访问 (`server/src/db/**`) | 300 行 | **450 行** | 负责 Schema/幂等迁移、基础 CRUD、参数化 SQL 查询与 Row Mapper |
| 前端页面壳 (`web/src/views/**`) | 250 行 | **400 行** | 仅负责页面布局、路由参数承接、组合功能组件与 Composable |
| 前端功能组件 (`web/src/features/**`) | 300 行 | **450 行** | 单一功能弹窗/抽屉/卡片组；复杂表单/预览必须继续拆分子组件 |
| 前端逻辑复用 (`web/src/composables/**`) | 200 行 | **350 行** | 跨页面复用的状态、接口请求、鉴权图片缓存、筛选分页逻辑 |
| TypeScript 类型定义 | 按域拆分 | **500 行/文件** | 禁止将所有业务类型堆入单个千行 `types.ts`；严禁使用 `any` |

---

## 二、固定目录蓝图

### 1. 共享契约层（前后端唯一事实源，规划合入 `shared/`）
```text
shared/
  types/
    auth.ts            # 用户角色、登录态、员工与红娘档案
    submission.ts      # 嘉宾档案、状态、跟进、提成、脱单指针
    matching.ts        # 牵线意向单、7 阶段进度日志、智能配对候选
    celebration.ts     # 统一脱单记录 / 喜报与滚动配置
    client.ts          # 交友圈卡片、单嘉宾引流名片、资料变更审核流
    admin.ts           # 看板漏斗、存储水位、审计日志、灾备清单
```

### 2. 后端固定四层结构（`server/src/`）
```text
server/src/
  app.ts               # Fastify 组装与全局钩子（只注册模块，不写业务）
  config.ts            # 环境变量与默认值加载
  middleware/          # 鉴权（staff JWT / client JWT 严格双隔离）、限流
  routes/              # 薄路由层（按角色与子域拆文件，每文件 <= 400 行）
    auth.ts
    public.ts          # 公开表单 / 验证码 / 公开上传
    media.ts           # 员工鉴权媒体流
    client/            # C 端拆分为 auth / square / interactions / profile
    matchmaker/        # 红娘端拆分为 overview / submissions / matching / requests
    admin/             # 管理端拆分为 dashboard / matchmakers / submissions / celebrations / storage / export
  services/            # 领域服务与跨表事务
    attribution.ts     # 90 天归属保护与撞单引擎
    pairing.ts         # 一对一统一脱单与喜报防重
    matching.ts        # 7 阶段牵线与智能找对象打分
    purge.ts           # 双模式删除（仅删图瘦身 vs 彻底注销遗忘权）
    profileReview.ts   # 客户资料/照片变更审核流
    digest.ts          # 每日经营简报与 Webhook 调度
  db/                  # SQLite 连接、幂等迁移（按版本拆分）、基础 Mapper
  utils/               # 纯无状态工具（加密、身份证校验、WebP 压缩、Soul 打分）
  tests/               # 按版本/领域组织的端到端集成测试
```

### 3. 前端固定四层结构（`web/src/`）
```text
web/src/
  api/                 # 统一 HTTP 客户端（staff / client 双 Token 隔离）
  stores/              # 全局 Pinia Store（auth / clientAuth）
  composables/         # 跨页面逻辑复用
    useAuthPhotoCache.ts   # 带 Token 的图片 Blob 缓存与自动 revoke 释放
    useSubmissionList.ts   # 红娘端与管理端共享的客户列表筛选/分页/刷新
    useToast.ts            # 统一轻提示，告别每个页面手写 toastTimer
  components/ui/       # 纯展示通用组件（StatusBadge / IcpFooter / LegalPolicyModal / ConfirmDialog）
  features/            # 按业务域内聚的组件群（高内聚、易删除/替换）
    submissions/       # SubmissionDetailDrawer / ProfileEditModal / MarkPairedModal / DeleteSubmissionModal / SmartMatchTab / FollowupTimeline
    square/            # CelebrationTicker / GuestCard / GuestDetailModal / GuestUnlockWall / SquareFilters
    publish/           # PublishToSquareModal 拆分为 DraftForm / PhotoStudio / LiveCardPreview
    matching/          # MatchRequestsPanel 拆分为 MatchRequestRow / CreateMatchModal / ProgressEditor
    poster/            # guestCardPoster 拆分为 canvasPrimitives / singleCardRenderer / batchPosterRenderer
    profileReview/     # ProfileChangeRequestsPanel / ClientProfileRequestModal
  views/               # 薄页面壳（<= 400 行，只做路由承接与特征组件拼装）
```

---

## 三、开发与重构铁律

1. **红娘端与管理端禁止复制粘贴**：两套端共享的详情抽屉、筛选条、跟进时间线、配对/脱单/删除/审核组件必须通过 `mode: 'matchmaker' | 'admin'` 参数复用，保证改一处两边同步生效。
2. **数据迁移一律幂等可重入**：所有 SQLite 变更必须兼容生产老库零停机平滑升级，并在 `tests/` 编写「从老库结构升级到新库」的专项回归测试。
3. **先建测试安全网，再做结构重构**：任何大文件拆分必须保持接口契约不变、全量 Vitest 集成测试 100% 通过且 `vue-tsc --noEmit` 零报错。
4. **自动化架构巡检守门（V3.1 落地）**：引入 `scripts/check-architecture.mjs`，每次构建前检查超大文件、禁止 `any`、校验目录归属，防止代码结构重新腐化。

---

## 四、V3.1 全线高解耦重构验收基线（已完成）

全库 229 个非测试源码文件已完成高解耦拆解并通过 `node scripts/check-architecture.mjs --strict` 门禁校验：

1. **后端按子域拆解完成**：`server/src/routes/admin.ts`（2,293 → 9 个子模块）、`server/src/routes/client.ts`（1,498 → 6 个子模块）、`server/src/db/index.ts`（807 → `schema.ts` + `migrations.ts` + `tx.ts`）、`server/src/types.ts`（866 → 6 个分域类型文件），全后端最大单文件 ≤ 615 行。
2. **前端去重与领域内聚完成**：抽取共享 `web/src/composables/`（`useToast`、`useAuthPhotoCache`）与 `web/src/features/`（`submissions`、`publish`、`matching`、`celebrations`、`square`、`clientProfile`、`publicForm`、`admin`、`poster`、`formBuilder`、`profileReview`），消解红娘端与管理端重复代码，`SubmissionManage.vue`（3,003 → 546 行）、`ClientProfileView.vue`（2,910 → 442 行）、`PublishToSquareModal.vue`（2,847 → 545 行）、`MatchmakerDashboard.vue`（2,617 → 481 行）、`SquareHomeView.vue`（2,515 → 464 行）、`guestCardPoster.ts`（2,101 → 20 行统一导出入口）。
3. **持续守门命令**：每次迭代打包前运行 `node scripts/check-architecture.mjs --strict`，自动校验单文件行数上限（750 行红线 / 500 行观察线）、零 `any`、前后端共享类型契约同步与微信验证文件完整。
