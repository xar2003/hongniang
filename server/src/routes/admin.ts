import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import type { SQLInputValue } from 'node:sqlite';
import archiver from 'archiver';
import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { generateUniqueQrCode, withTransaction } from '../db/index.js';
import {
  fenToYuan,
  mapAuditLogRow,
  mapUserRowToAuthUser,
  parseExtraAnswers,
  yuanToFen,
} from '../db/mappers.js';
import {
  createSubmissionFollowup,
  deleteSubmissionPhoto,
  listSubmissionFollowups,
  parseSubmissionIdParam,
  updateSubmissionProfile,
  uploadSubmissionPhoto,
} from '../db/profileEdit.js';
import { getSystemSettings, updateSystemSettings } from '../db/settings.js';
import {
  countDueFollowUps,
  getShanghaiTodayStartIso,
  getSubmissionDetailById,
  normalizeDateEnd,
  normalizeDateStart,
  querySubmissionsPaginated,
  VALID_AUDIT_ACTIONS,
  VALID_STATUSES,
} from '../db/submissions.js';
import { createRequireAdmin } from '../middleware/auth.js';
import type {
  AdminDashboardResponse,
  AuditAction,
  AuditLogsResponse,
  BatchSettleResult,
  MatchmakerAdminItem,
  MatchmakerStat,
  SubmissionRow,
  SubmissionStatus,
  SystemSettings,
  TodayRevealUsageItem,
  UserRow,
  WebhookType,
} from '../types.js';
import {
  decryptPii,
  generateStrongPassword,
  hashPassword,
  verifyPassword,
} from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { getDefaultFormConfig } from '../utils/formConfig.js';
import { resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';
import {
  buildDailyDigestSnapshot,
  buildTestWebhookBody,
  postWebhookJson,
  sendDailyDigestWebhook,
  VALID_WEBHOOK_TYPES,
} from '../utils/webhook.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,32}$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_ZH_LABELS: Record<SubmissionStatus, string> = {
  new: '新提交',
  verified: '已核实有效',
  matched: '跟进/匹配中',
  deal: '已成交',
  settled: '已结提成',
  invalid: '无效作废',
};

function getCurrentMonthRange(): { startIso: string; endIso: string; monthPrefix: string } {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const monthPrefix = `${year}-${month}`;
  const startIso = `${monthPrefix}-01T00:00:00.000Z`;
  const endOfMonth = new Date(Date.UTC(year, now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  return { startIso, endIso: endOfMonth.toISOString(), monthPrefix };
}

function sanitizeZipSegment(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'client';
}

export function registerAdminRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAdmin = createRequireAdmin(ctx);

  // 1. Dashboard summary + matchmaker stats + storage status
  app.get('/api/admin/dashboard', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const currentMonth = getCurrentMonthRange();

    const dateFromIso = query.dateFrom?.trim()
      ? normalizeDateStart(query.dateFrom)
      : !query.dateTo?.trim()
        ? currentMonth.startIso
        : undefined;
    const dateToIso = query.dateTo?.trim()
      ? normalizeDateEnd(query.dateTo)
      : !query.dateFrom?.trim()
        ? currentMonth.endIso
        : undefined;

    const whereParts: string[] = [];
    const params: SQLInputValue[] = [];
    if (dateFromIso) {
      whereParts.push('created_at >= ?');
      params.push(dateFromIso);
    }
    if (dateToIso) {
      whereParts.push('created_at <= ?');
      params.push(dateToIso);
    }
    const periodWhere = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

    const totalAllRow = ctx.db
      .prepare(`SELECT COUNT(*) AS cnt FROM submissions`)
      .get() as { cnt: number };

    const periodAgg = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS period_submissions,
           SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN status = 'settled' THEN 1 ELSE 0 END) AS settled_count,
           SUM(CASE WHEN is_collision = 1 THEN 1 ELSE 0 END) AS collision_count,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN deal_amount_fen ELSE 0 END), 0) AS total_deal_fen,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS total_commission_fen,
           COALESCE(SUM(CASE WHEN status = 'settled' THEN commission_amount_fen ELSE 0 END), 0) AS settled_commission_fen,
           COALESCE(SUM(CASE WHEN status != 'settled' AND status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS pending_commission_fen
         FROM submissions
         ${periodWhere}`
      )
      .get(...params) as {
      period_submissions: number;
      verified_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      collision_count: number | null;
      total_deal_fen: number | null;
      total_commission_fen: number | null;
      settled_commission_fen: number | null;
      pending_commission_fen: number | null;
    };

    const mmCountRow = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS total_mm,
           SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_mm
         FROM users
         WHERE role = 'matchmaker'`
      )
      .get() as { total_mm: number; active_mm: number | null };

    const joinConds: string[] = ['s.owner_matchmaker_id = u.id'];
    const statParams: SQLInputValue[] = [];
    if (dateFromIso) {
      joinConds.push('s.created_at >= ?');
      statParams.push(dateFromIso);
    }
    if (dateToIso) {
      joinConds.push('s.created_at <= ?');
      statParams.push(dateToIso);
    }

    const statRows = ctx.db
      .prepare(
        `SELECT
           u.id AS matchmaker_id,
           u.display_name,
           u.username,
           u.role,
           u.is_active,
           COUNT(s.id) AS total_count,
           SUM(CASE WHEN s.status = 'verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN s.status = 'matched' THEN 1 ELSE 0 END) AS matched_count,
           SUM(CASE WHEN s.status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN s.status = 'settled' THEN 1 ELSE 0 END) AS settled_count,
           SUM(CASE WHEN s.status = 'invalid' THEN 1 ELSE 0 END) AS invalid_count,
           SUM(CASE WHEN s.is_collision = 1 THEN 1 ELSE 0 END) AS collision_count,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'invalid' THEN s.deal_amount_fen ELSE 0 END), 0) AS deal_amount_fen,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'invalid' THEN s.commission_amount_fen ELSE 0 END), 0) AS total_commission_fen,
           COALESCE(SUM(CASE WHEN s.status = 'settled' THEN s.commission_amount_fen ELSE 0 END), 0) AS settled_commission_fen,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'settled' AND s.status != 'invalid' THEN s.commission_amount_fen ELSE 0 END), 0) AS pending_commission_fen
         FROM users u
         LEFT JOIN submissions s ON ${joinConds.join(' AND ')}
         GROUP BY u.id
         HAVING u.role = 'matchmaker' OR COUNT(s.id) > 0
         ORDER BY (COALESCE(SUM(CASE WHEN s.status IN ('deal','settled') THEN 1 ELSE 0 END), 0)) DESC,
                  COUNT(s.id) DESC,
                  u.id ASC`
      )
      .all(...statParams) as Array<{
      matchmaker_id: number;
      display_name: string;
      username: string;
      role: string;
      is_active: number;
      total_count: number;
      verified_count: number | null;
      matched_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      invalid_count: number | null;
      collision_count: number | null;
      deal_amount_fen: number | null;
      total_commission_fen: number | null;
      settled_commission_fen: number | null;
      pending_commission_fen: number | null;
    }>;

    const matchmakerStats: MatchmakerStat[] = statRows.map((r) => ({
      matchmakerId: Number(r.matchmaker_id),
      displayName: String(r.display_name),
      username: String(r.username),
      isActive: Number(r.is_active) === 1,
      totalCount: Number(r.total_count ?? 0),
      verifiedCount: Number(r.verified_count ?? 0),
      matchedCount: Number(r.matched_count ?? 0),
      dealCount: Number(r.deal_count ?? 0),
      settledCount: Number(r.settled_count ?? 0),
      invalidCount: Number(r.invalid_count ?? 0),
      collisionCount: Number(r.collision_count ?? 0),
      dealAmount: fenToYuan(r.deal_amount_fen),
      totalCommission: fenToYuan(r.total_commission_fen),
      settledCommission: fenToYuan(r.settled_commission_fen),
      pendingCommission: fenToYuan(r.pending_commission_fen),
    }));

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
    const dueFollowUpCount = countDueFollowUps(ctx.db);

    const response: AdminDashboardResponse = {
      summary: {
        totalSubmissions: Number(totalAllRow?.cnt ?? 0),
        periodSubmissions: Number(periodAgg?.period_submissions ?? 0),
        verifiedCount: Number(periodAgg?.verified_count ?? 0),
        dealCount: Number(periodAgg?.deal_count ?? 0),
        settledCount: Number(periodAgg?.settled_count ?? 0),
        collisionCount: Number(periodAgg?.collision_count ?? 0),
        activeMatchmakers: Number(mmCountRow?.active_mm ?? 0),
        totalMatchmakers: Number(mmCountRow?.total_mm ?? 0),
        totalDealAmount: fenToYuan(periodAgg?.total_deal_fen),
        totalCommissionAmount: fenToYuan(periodAgg?.total_commission_fen),
        settledCommissionAmount: fenToYuan(periodAgg?.settled_commission_fen),
        pendingCommissionAmount: fenToYuan(periodAgg?.pending_commission_fen),
        dueFollowUpCount,
      },
      matchmakerStats,
      storage,
    };

    return response;
  });

  // 2. Matchmaker team management
  app.get('/api/admin/matchmakers', { preHandler: [requireAdmin] }, async () => {
    const { monthPrefix } = getCurrentMonthRange();

    const rows = ctx.db
      .prepare(
        `SELECT
           u.*,
           COUNT(s.id) AS total_count,
           SUM(CASE WHEN substr(s.created_at, 1, 7) = ? THEN 1 ELSE 0 END) AS this_month_count,
           SUM(CASE WHEN s.status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN s.status = 'settled' THEN 1 ELSE 0 END) AS settled_count
         FROM users u
         LEFT JOIN submissions s ON s.owner_matchmaker_id = u.id
         GROUP BY u.id
         ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.id ASC`
      )
      .all(monthPrefix) as unknown as Array<
      UserRow & {
        total_count: number;
        this_month_count: number | null;
        deal_count: number | null;
        settled_count: number | null;
      }
    >;

    const items: MatchmakerAdminItem[] = rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      role: r.role,
      displayName: String(r.display_name),
      phone: String(r.phone ?? ''),
      qrCode: String(r.qr_code),
      formUrl: `${ctx.config.publicBaseUrl}/f/${r.qr_code}`,
      isActive: Number(r.is_active) === 1,
      mustChangePassword: Number(r.must_change_password) === 1,
      totalCount: Number(r.total_count ?? 0),
      thisMonthCount: Number(r.this_month_count ?? 0),
      dealCount: Number(r.deal_count ?? 0),
      settledCount: Number(r.settled_count ?? 0),
      createdAt: String(r.created_at),
    }));

    return { items };
  });

  app.post('/api/admin/matchmakers', { preHandler: [requireAdmin] }, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_REGEX.test(username)) {
      throw new AppError(
        400,
        'INVALID_USERNAME',
        '登录账号须为 3~32 位字母、数字、下划线、点或连字符'
      );
    }
    if (displayName.length < 1 || displayName.length > 30) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', '展示姓名长度须在 1~30 字之间');
    }

    let initialPassword: string;
    if (rawPassword.length > 0) {
      if (rawPassword.length < 6 || rawPassword.length > 64) {
        throw new AppError(400, 'INVALID_PASSWORD', '初始密码长度须在 6~64 位之间');
      }
      initialPassword = rawPassword;
    } else {
      initialPassword = generateStrongPassword(10);
    }

    const exists = ctx.db.prepare(`SELECT id FROM users WHERE username = ?`).get(username);
    if (exists) {
      throw new AppError(409, 'USERNAME_EXISTS', `登录账号「${username}」已存在`);
    }

    const passwordHash = await hashPassword(initialPassword, ctx.config.bcryptRounds);
    const qrCode = generateUniqueQrCode(ctx.db, 8);
    const formConfigJson = JSON.stringify(getDefaultFormConfig(displayName));
    const now = new Date().toISOString();

    const res = ctx.db
      .prepare(
        `INSERT INTO users (
           username, password_hash, role, display_name, phone, qr_code,
           is_active, must_change_password, form_config_json, created_at, updated_at
         ) VALUES (?, ?, 'matchmaker', ?, ?, ?, 1, 0, ?, ?, ?)`
      )
      .run(username, passwordHash, displayName, phone, qrCode, formConfigJson, now, now);

    const createdRow = ctx.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(Number(res.lastInsertRowid)) as unknown as UserRow;

    return reply.code(201).send({
      user: {
        ...mapUserRowToAuthUser(createdRow),
        formUrl: `${ctx.config.publicBaseUrl}/f/${createdRow.qr_code}`,
      },
      initialPassword,
    });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/admin/matchmakers/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const targetId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的用户 ID');
      }

      const existing = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as UserRow | undefined;
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', '未找到指定的红娘账号');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      let displayName = String(existing.display_name);
      let phone = String(existing.phone ?? '');
      let isActive = Number(existing.is_active);

      if (body.displayName !== undefined) {
        const nextName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        if (nextName.length < 1 || nextName.length > 30) {
          throw new AppError(400, 'INVALID_DISPLAY_NAME', '展示姓名长度须在 1~30 字之间');
        }
        displayName = nextName;
      }

      if (body.phone !== undefined) {
        phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
      }

      if (body.isActive !== undefined) {
        const nextActive = Boolean(body.isActive);
        if (!nextActive && targetId === Number(request.currentUser!.id)) {
          throw new AppError(400, 'CANNOT_DISABLE_SELF', '禁止停用当前登录的总管理员账号');
        }
        isActive = nextActive ? 1 : 0;
      }

      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `UPDATE users
           SET display_name = ?, phone = ?, is_active = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(displayName, phone, isActive, now, targetId);

      const updated = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as unknown as UserRow;

      return { ok: true, user: mapUserRowToAuthUser(updated) };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/matchmakers/:id/reset-password',
    { preHandler: [requireAdmin] },
    async (request) => {
      const targetId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的用户 ID');
      }

      const existing = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as UserRow | undefined;
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', '未找到指定的账号');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const rawNew = typeof body.newPassword === 'string' ? body.newPassword : '';
      let tempPassword: string;

      if (rawNew.length > 0) {
        if (rawNew.length < 6 || rawNew.length > 64) {
          throw new AppError(400, 'INVALID_PASSWORD', '重置密码长度须在 6~64 位之间');
        }
        tempPassword = rawNew;
      } else {
        tempPassword = generateStrongPassword(10);
      }

      const hash = await hashPassword(tempPassword, ctx.config.bcryptRounds);
      const now = new Date().toISOString();

      ctx.db
        .prepare(
          `UPDATE users
           SET password_hash = ?, must_change_password = 1, updated_at = ?
           WHERE id = ?`
        )
        .run(hash, now, targetId);

      return { ok: true, tempPassword };
    }
  );

  // 3. Global Submissions Management
  app.get('/api/admin/submissions', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    let ownerId: number | undefined;
    if (query.ownerId && query.ownerId.trim() !== '') {
      const parsed = Number.parseInt(query.ownerId, 10);
      if (Number.isInteger(parsed)) ownerId = parsed;
    }

    let isCollision: boolean | undefined;
    if (query.isCollision === '1' || query.isCollision === 'true') {
      isCollision = true;
    } else if (query.isCollision === '0' || query.isCollision === 'false') {
      isCollision = false;
    }

    return querySubmissionsPaginated(ctx.db, ctx.config, {
      page: query.page ? Number(query.page) : 1,
      pageSize: query.pageSize ? Number(query.pageSize) : 20,
      ownerId,
      status: query.status,
      isCollision,
      keyword: query.keyword,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      followUpDue: query.followUpDue === 'true' || query.followUpDue === '1',
    });
  });

  // V1.2: Batch Commission Settlement
  app.post('/api/admin/submissions/batch-settle', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;

    if (!Array.isArray(body.submissionIds)) {
      throw new AppError(400, 'INVALID_SUBMISSION_IDS', '请选择至少 1 条要结算的客户记录');
    }

    const uniqueIds: number[] = [];
    const seen = new Set<number>();
    for (const raw of body.submissionIds) {
      if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
        throw new AppError(400, 'INVALID_SUBMISSION_IDS', 'submissionIds 必须为正整数数组');
      }
      if (!seen.has(raw)) {
        seen.add(raw);
        uniqueIds.push(raw);
      }
    }

    if (uniqueIds.length < 1 || uniqueIds.length > 200) {
      throw new AppError(400, 'INVALID_SUBMISSION_IDS', '单次批量结算仅支持 1~200 条记录');
    }

    const settlementBatch =
      typeof body.settlementBatch === 'string' ? body.settlementBatch.trim() : '';
    if (settlementBatch.length < 1 || settlementBatch.length > 60) {
      throw new AppError(400, 'INVALID_SETTLEMENT_BATCH', '结算批次名称长度须在 1~60 字之间');
    }

    let adminNote = '';
    if (body.adminNote !== undefined && body.adminNote !== null) {
      if (typeof body.adminNote !== 'string') {
        throw new AppError(400, 'INVALID_NOTE', '管理员备注必须为文本');
      }
      adminNote = body.adminNote.trim();
      if (adminNote.length > 500) {
        throw new AppError(400, 'INVALID_NOTE', '管理员备注长度不能超过 500 字');
      }
    }

    const admin = request.currentUser!;
    const nowIso = new Date().toISOString();
    const settledIds: number[] = [];
    let skippedCount = 0;
    let totalSettledFen = 0;

    withTransaction(ctx.db, () => {
      const placeholders = uniqueIds.map(() => '?').join(',');
      const rows = ctx.db
        .prepare(
          `SELECT id, status, commission_amount_fen, settled_at, admin_note
           FROM submissions
           WHERE id IN (${placeholders})`
        )
        .all(...uniqueIds) as Array<{
        id: number;
        status: SubmissionStatus;
        commission_amount_fen: number | null;
        settled_at: string | null;
        admin_note: string | null;
      }>;

      const rowById = new Map<number, (typeof rows)[number]>();
      for (const r of rows) {
        rowById.set(Number(r.id), r);
      }

      const updateStmt = ctx.db.prepare(
        `UPDATE submissions
         SET status = 'settled',
             settlement_batch = ?,
             settled_at = COALESCE(NULLIF(settled_at, ''), ?),
             admin_note = ?,
             updated_at = ?
         WHERE id = ?`
      );

      for (const id of uniqueIds) {
        const row = rowById.get(id);
        if (!row || row.status === 'invalid' || row.status === 'settled') {
          skippedCount += 1;
          continue;
        }

        const existingNote = String(row.admin_note ?? '').trim();
        const nextAdminNote = adminNote
          ? (existingNote ? `${existingNote}\n${adminNote}` : adminNote).slice(0, 1000)
          : String(row.admin_note ?? '');

        updateStmt.run(settlementBatch, nowIso, nextAdminNote, nowIso, id);
        totalSettledFen += Number(row.commission_amount_fen ?? 0);
        settledIds.push(id);
      }

      if (settledIds.length > 0) {
        const totalSettledCommission = fenToYuan(totalSettledFen);
        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'update_commission', NULL, NULL, ?, ?, ?)`
          )
          .run(
            settledIds.length === 1 ? settledIds[0] : null,
            Number(admin.id),
            `管理员批量结算提成 ${settledIds.length} 单（批次：${settlementBatch}，合计 ¥${totalSettledCommission.toFixed(2)}）`,
            nowIso
          );
      }
    });

    const result: BatchSettleResult = {
      ok: true,
      updatedCount: settledIds.length,
      skippedCount,
      totalSettledCommission: fenToYuan(totalSettledFen),
      settledIds,
    };

    return result;
  });

  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

      const detail = getSubmissionDetailById(ctx.db, subId, true);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      return detail.item;
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/reveal',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      const phone = decryptPii(String(detail.row.phone_enc), ctx.config.dataEncryptionKey);
      const idCard = detail.row.id_card_enc
        ? decryptPii(String(detail.row.id_card_enc), ctx.config.dataEncryptionKey)
        : '';

      const admin = request.currentUser!;
      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'reveal_pii', NULL, NULL, ?, ?, ?)`
        )
        .run(subId, Number(admin.id), `管理员 ${admin.display_name} 查看客户明文联系方式`, now);

      return { phone, idCard };
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/admin/submissions/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = parseSubmissionIdParam(request.params.id);

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      let nextStatus = detail.row.status;
      let nextAdminNote = String(detail.row.admin_note ?? '');

      if (body.status !== undefined) {
        const candidate = String(body.status) as SubmissionStatus;
        if (!VALID_STATUSES.has(candidate)) {
          throw new AppError(400, 'INVALID_STATUS', '不支持的客户状态');
        }
        nextStatus = candidate;
      }

      if (body.adminNote !== undefined) {
        if (typeof body.adminNote !== 'string') {
          throw new AppError(400, 'INVALID_NOTE', '管理员备注必须为文本');
        }
        nextAdminNote = body.adminNote.trim().slice(0, 1000);
      }

      // V1.1 Commission accounting fields (admin only)
      const oldDealAmountFen = Number(detail.row.deal_amount_fen ?? 0);
      const oldCommissionRate = Number(detail.row.commission_rate ?? 0);
      const oldCommissionAmountFen = Number(detail.row.commission_amount_fen ?? 0);
      const oldSettlementBatch = String(detail.row.settlement_batch ?? '');
      const oldSettledAt = String(detail.row.settled_at ?? '');

      let nextDealAmountFen = oldDealAmountFen;
      if (body.dealAmount !== undefined) {
        const val = Number(body.dealAmount);
        if (!Number.isFinite(val) || val < 0 || val > 100_000_000) {
          throw new AppError(400, 'INVALID_COMMISSION_FIELD', '成交金额须为 ≥ 0 的有效数值');
        }
        nextDealAmountFen = yuanToFen(val);
      }

      let nextCommissionRate = oldCommissionRate;
      if (body.commissionRate !== undefined) {
        const val = Number(body.commissionRate);
        if (!Number.isFinite(val) || val < 0 || val > 100) {
          throw new AppError(400, 'INVALID_COMMISSION_FIELD', '提成比例须在 0~100% 之间');
        }
        nextCommissionRate = Math.round(val * 100) / 100;
      }

      let nextCommissionAmountFen = oldCommissionAmountFen;
      if (body.commissionAmount !== undefined) {
        const val = Number(body.commissionAmount);
        if (!Number.isFinite(val) || val < 0 || val > 100_000_000) {
          throw new AppError(400, 'INVALID_COMMISSION_FIELD', '提成金额须为 ≥ 0 的有效数值');
        }
        nextCommissionAmountFen = yuanToFen(val);
      }

      let nextSettlementBatch = oldSettlementBatch;
      if (body.settlementBatch !== undefined) {
        if (typeof body.settlementBatch !== 'string') {
          throw new AppError(400, 'INVALID_COMMISSION_FIELD', '结算批次必须为文本');
        }
        nextSettlementBatch = body.settlementBatch.trim().slice(0, 60);
      }

      const now = new Date().toISOString();
      let nextSettledAt = oldSettledAt;
      if (body.settledAt !== undefined) {
        if (body.settledAt === null) {
          nextSettledAt = '';
        } else if (typeof body.settledAt === 'string') {
          nextSettledAt = body.settledAt.trim().slice(0, 64);
        } else {
          throw new AppError(400, 'INVALID_COMMISSION_FIELD', '结算时间必须为文本');
        }
      } else if (nextStatus === 'settled' && !oldSettledAt) {
        nextSettledAt = now;
      }

      const commissionChanged =
        nextDealAmountFen !== oldDealAmountFen ||
        nextCommissionRate !== oldCommissionRate ||
        nextCommissionAmountFen !== oldCommissionAmountFen ||
        nextSettlementBatch !== oldSettlementBatch ||
        nextSettledAt !== oldSettledAt;

      const admin = request.currentUser!;

      withTransaction(ctx.db, () => {
        ctx.db
          .prepare(
            `UPDATE submissions
             SET status = ?,
                 admin_note = ?,
                 deal_amount_fen = ?,
                 commission_rate = ?,
                 commission_amount_fen = ?,
                 settlement_batch = ?,
                 settled_at = ?,
                 updated_at = ?
             WHERE id = ?`
          )
          .run(
            nextStatus,
            nextAdminNote,
            nextDealAmountFen,
            nextCommissionRate,
            nextCommissionAmountFen,
            nextSettlementBatch,
            nextSettledAt,
            now,
            subId
          );

        if (commissionChanged) {
          const summaryParts = [
            `成交额 ¥${fenToYuan(oldDealAmountFen)}→¥${fenToYuan(nextDealAmountFen)}`,
            `比例 ${oldCommissionRate}%→${nextCommissionRate}%`,
            `提成 ¥${fenToYuan(oldCommissionAmountFen)}→¥${fenToYuan(nextCommissionAmountFen)}`,
          ];
          if (nextSettlementBatch !== oldSettlementBatch || nextSettlementBatch) {
            summaryParts.push(`批次 ${nextSettlementBatch || '（清空）'}`);
          }
          if (nextSettledAt !== oldSettledAt && nextSettledAt) {
            summaryParts.push(`结算时间 ${nextSettledAt.slice(0, 10)}`);
          }
          ctx.db
            .prepare(
              `INSERT INTO ownership_logs (
                 submission_id, action, from_matchmaker_id, to_matchmaker_id,
                 operator_user_id, reason, created_at
               ) VALUES (?, 'update_commission', NULL, NULL, ?, ?, ?)`
            )
            .run(
              subId,
              Number(admin.id),
              `管理员 ${admin.display_name} 更新提成核算：${summaryParts.join('，')}`,
              now
            );
        }
      });

      const updated = getSubmissionDetailById(ctx.db, subId, true)!;
      return { ok: true, item: updated.item };
    }
  );

  // V1.1: Admin profile edit, photo upload/delete, follow-up timeline
  app.put<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/profile',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = updateSubmissionProfile(ctx, subId, admin, body, {
        requireOwnership: false,
        includeOwnershipLogs: true,
      });
      return { ok: true, item };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/photos',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const photo = await uploadSubmissionPhoto(ctx, request, subId, admin, false);
      return reply.code(201).send({ ok: true, photo });
    }
  );

  app.delete<{ Params: { id: string; photoId: string } }>(
    '/api/admin/submissions/:id/photos/:photoId',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      deleteSubmissionPhoto(ctx, subId, request.params.photoId, admin, false);
      return { ok: true };
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/followups',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const items = listSubmissionFollowups(ctx, subId, admin, false);
      return { items };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/followups',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = createSubmissionFollowup(ctx, subId, admin, body, false);
      return reply.code(201).send({ ok: true, item });
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/reassign',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const toMatchmakerId = Number(body.toMatchmakerId);
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      const refreshProtection = Boolean(body.refreshProtection);

      if (!Number.isInteger(toMatchmakerId) || toMatchmakerId <= 0) {
        throw new AppError(400, 'INVALID_MATCHMAKER', '请选择有效的目标归属红娘');
      }
      if (reason.length < 1 || reason.length > 300) {
        throw new AppError(400, 'INVALID_REASON', '请填写归属改派原因（1~300字）');
      }

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      const targetUser = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(toMatchmakerId) as UserRow | undefined;
      if (!targetUser) {
        throw new AppError(404, 'USER_NOT_FOUND', '目标红娘账号不存在');
      }

      const settings = getSystemSettings(ctx.db, ctx.config);
      const admin = request.currentUser!;

      withTransaction(ctx.db, () => {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const nextLockedUntil = refreshProtection
          ? new Date(nowMs + settings.protectionDays * 24 * 60 * 60 * 1000).toISOString()
          : String(detail.row.locked_until);

        const fromMatchmakerId = Number(detail.row.owner_matchmaker_id);

        ctx.db
          .prepare(
            `UPDATE submissions
             SET owner_matchmaker_id = ?, locked_until = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(toMatchmakerId, nextLockedUntil, nowIso, subId);

        const phoneHash = String(detail.row.phone_hash);
        const idCardHash = String(detail.row.id_card_hash ?? '');

        const existingFp = ctx.db
          .prepare(
            `SELECT id FROM attribution_fingerprints
             WHERE phone_hash = ? OR (? != '' AND id_card_hash = ?)`
          )
          .all(phoneHash, idCardHash, idCardHash) as Array<{ id: number }>;

        if (existingFp.length > 0) {
          const updateFp = ctx.db.prepare(
            `UPDATE attribution_fingerprints
             SET owner_matchmaker_id = ?,
                 locked_until = ?,
                 updated_at = ?
             WHERE id = ?`
          );
          for (const fp of existingFp) {
            updateFp.run(toMatchmakerId, nextLockedUntil, nowIso, Number(fp.id));
          }
        } else {
          ctx.db
            .prepare(
              `INSERT INTO attribution_fingerprints (
                 phone_hash, id_card_hash, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(
              phoneHash,
              idCardHash,
              toMatchmakerId,
              String(detail.row.created_at),
              nextLockedUntil,
              nowIso
            );
        }

        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'admin_reassign', ?, ?, ?, ?, ?)`
          )
          .run(subId, fromMatchmakerId, toMatchmakerId, Number(admin.id), reason, nowIso);
      });

      const updated = getSubmissionDetailById(ctx.db, subId, true)!;
      return { ok: true, item: updated.item };
    }
  );

  // 4. Storage monitoring, ZIP export, safe cleanup
  app.get('/api/admin/storage', { preHandler: [requireAdmin] }, async () => {
    const settings = getSystemSettings(ctx.db, ctx.config);
    return getStorageStatus(ctx.db, ctx.config, settings, true);
  });

  app.get('/api/admin/export', { preHandler: [requireAdmin] }, async (request, reply) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const includePhotos = query.includePhotos !== 'false';

    const whereClauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (query.dateFrom && query.dateFrom.trim()) {
      whereClauses.push('s.created_at >= ?');
      params.push(normalizeDateStart(query.dateFrom));
    }
    if (query.dateTo && query.dateTo.trim()) {
      whereClauses.push('s.created_at <= ?');
      params.push(normalizeDateEnd(query.dateTo));
    }
    if (query.ownerId && query.ownerId.trim()) {
      const parsedOwner = Number.parseInt(query.ownerId, 10);
      if (Number.isInteger(parsedOwner)) {
        whereClauses.push('s.owner_matchmaker_id = ?');
        params.push(parsedOwner);
      }
    }
    if (query.status && VALID_STATUSES.has(query.status as SubmissionStatus)) {
      whereClauses.push('s.status = ?');
      params.push(query.status);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const rows = ctx.db
      .prepare(
        `SELECT
           s.*,
           ou.display_name AS owner_display_name,
           su.display_name AS source_display_name,
           (SELECT COUNT(*) FROM submission_photos p WHERE p.submission_id = s.id) AS photo_count
         FROM submissions s
         LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
         LEFT JOIN users su ON su.id = s.source_matchmaker_id
         ${whereSql}
         ORDER BY s.created_at DESC, s.id DESC`
      )
      .all(...params) as unknown as SubmissionRow[];

    const workbook = new ExcelJS.Workbook();
    workbook.creator = '红娘信息收集与提成归属管理系统';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('客户信息汇总', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'ID', key: 'id', width: 10 },
      { header: '提交时间', key: 'createdAt', width: 22 },
      { header: '提成归属红娘', key: 'ownerName', width: 16 },
      { header: '扫码来源红娘', key: 'sourceName', width: 16 },
      { header: '是否撞单', key: 'isCollision', width: 10 },
      { header: '撞单说明', key: 'collisionNote', width: 32 },
      { header: '保护期至', key: 'lockedUntil', width: 22 },
      { header: '状态', key: 'status', width: 14 },
      { header: '姓名', key: 'fullName', width: 14 },
      { header: '性别', key: 'gender', width: 8 },
      { header: '年龄', key: 'age', width: 8 },
      { header: '出生日期', key: 'birthDate', width: 14 },
      { header: '手机号(明文)', key: 'phone', width: 16 },
      { header: '微信号', key: 'wechat', width: 18 },
      { header: '身份证号(明文)', key: 'idCard', width: 22 },
      { header: '籍贯省份', key: 'idCardRegion', width: 16 },
      { header: '身高(cm)', key: 'heightCm', width: 10 },
      { header: '体重(kg)', key: 'weightKg', width: 10 },
      { header: '学历', key: 'education', width: 12 },
      { header: '职业', key: 'occupation', width: 18 },
      { header: '年收入', key: 'annualIncome', width: 14 },
      { header: '婚姻状况', key: 'maritalStatus', width: 12 },
      { header: '现居城市', key: 'city', width: 14 },
      { header: '房产', key: 'housingStatus', width: 14 },
      { header: '车辆', key: 'carStatus', width: 12 },
      { header: '成交金额(元)', key: 'dealAmount', width: 14 },
      { header: '提成金额(元)', key: 'commissionAmount', width: 14 },
      { header: '结算批次', key: 'settlementBatch', width: 18 },
      { header: '下次跟进日期', key: 'nextFollowUpAt', width: 14 },
      { header: '择偶期望', key: 'partnerExpectation', width: 32 },
      { header: '附加题问答汇总', key: 'extraAnswers', width: 36 },
      { header: '红娘备注', key: 'matchmakerNote', width: 24 },
      { header: '管理员备注', key: 'adminNote', width: 24 },
      { header: '照片数量', key: 'photoCount', width: 10 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };

    for (const r of rows) {
      let phonePlain = '';
      let idCardPlain = '';
      try {
        phonePlain = decryptPii(String(r.phone_enc), ctx.config.dataEncryptionKey);
      } catch {
        phonePlain = String(r.phone_masked ?? '');
      }
      try {
        idCardPlain = r.id_card_enc
          ? decryptPii(String(r.id_card_enc), ctx.config.dataEncryptionKey)
          : '';
      } catch {
        idCardPlain = String(r.id_card_masked ?? '');
      }

      const extras = parseExtraAnswers(r.extra_answers_json);
      const extraText = extras
        .map((e) => `${e.label}: ${Array.isArray(e.value) ? e.value.join('、') : e.value}`)
        .join('\n');

      sheet.addRow({
        id: Number(r.id),
        createdAt: String(r.created_at),
        ownerName: String(r.owner_display_name ?? ''),
        sourceName: String(r.source_display_name ?? ''),
        isCollision: Number(r.is_collision) === 1 ? '是' : '否',
        collisionNote: String(r.collision_note ?? ''),
        lockedUntil: String(r.locked_until),
        status: STATUS_ZH_LABELS[r.status] ?? String(r.status),
        fullName: String(r.full_name),
        gender: r.gender === 'male' ? '男' : '女',
        age: r.age !== null && r.age !== undefined ? Number(r.age) : '',
        birthDate: String(r.birth_date ?? ''),
        phone: phonePlain,
        wechat: String(r.wechat ?? ''),
        idCard: idCardPlain,
        idCardRegion: String(r.id_card_region ?? ''),
        heightCm: r.height_cm !== null && r.height_cm !== undefined ? Number(r.height_cm) : '',
        weightKg: r.weight_kg !== null && r.weight_kg !== undefined ? Number(r.weight_kg) : '',
        education: String(r.education ?? ''),
        occupation: String(r.occupation ?? ''),
        annualIncome: String(r.annual_income ?? ''),
        maritalStatus: String(r.marital_status ?? ''),
        city: String(r.city ?? ''),
        housingStatus: String(r.housing_status ?? ''),
        carStatus: String(r.car_status ?? ''),
        dealAmount: fenToYuan(r.deal_amount_fen),
        commissionAmount: fenToYuan(r.commission_amount_fen),
        settlementBatch: String(r.settlement_batch ?? ''),
        nextFollowUpAt: String(r.next_follow_up_at ?? ''),
        partnerExpectation: String(r.partner_expectation ?? ''),
        extraAnswers: extraText,
        matchmakerNote: String(r.matchmaker_note ?? ''),
        adminNote: String(r.admin_note ?? ''),
        photoCount: Number(r.photo_count ?? 0),
      });
    }

    const xlsxArrayBuf = await workbook.xlsx.writeBuffer();
    const xlsxBuf = Buffer.from(xlsxArrayBuf);

    // Audit log for data export
    const admin = request.currentUser!;
    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (NULL, 'export_data', NULL, NULL, ?, ?, ?)`
      )
      .run(
        Number(admin.id),
        `导出客户档案 ZIP（共 ${rows.length} 条，${includePhotos ? '含生活照' : '仅汇总表'}）`,
        new Date().toISOString()
      );

    const archive = archiver('zip', { zlib: { level: 6 } });
    const stream = new PassThrough();
    archive.on('error', (err) => {
      stream.destroy(err);
    });
    archive.pipe(stream);

    archive.append(xlsxBuf, { name: 'customers.xlsx' });

    if (includePhotos && rows.length > 0) {
      const photoQuery = ctx.db.prepare(
        `SELECT id, orig_path FROM submission_photos
         WHERE submission_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      );
      for (const r of rows) {
        const photos = photoQuery.all(Number(r.id)) as Array<{ id: string; orig_path: string }>;
        if (photos.length === 0) continue;
        const folder = `photos/${Number(r.id)}_${sanitizeZipSegment(String(r.full_name))}`;
        for (let i = 0; i < photos.length; i++) {
          try {
            const absPath = resolveUploadPath(ctx.config.uploadsDir, String(photos[i].orig_path));
            if (fs.existsSync(absPath)) {
              archive.file(absPath, { name: `${folder}/${i + 1}.webp` });
            }
          } catch {
            // skip missing or invalid path
          }
        }
      }
    }

    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const filename = `hongniang-export-${stamp}.zip`;

    void archive.finalize();

    reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .header('Cache-Control', 'no-store');

    return reply.send(stream);
  });

  // V1.1: Financial Commission Statement Excel Export
  app.get(
    '/api/admin/export/commissions',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const query = (request.query ?? {}) as Record<string, string | undefined>;
      const whereClauses: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.dateFrom && query.dateFrom.trim()) {
        whereClauses.push('s.created_at >= ?');
        params.push(normalizeDateStart(query.dateFrom));
      }
      if (query.dateTo && query.dateTo.trim()) {
        whereClauses.push('s.created_at <= ?');
        params.push(normalizeDateEnd(query.dateTo));
      }
      if (query.ownerId && query.ownerId.trim()) {
        const parsedOwner = Number.parseInt(query.ownerId, 10);
        if (Number.isInteger(parsedOwner)) {
          whereClauses.push('s.owner_matchmaker_id = ?');
          params.push(parsedOwner);
        }
      }

      const rawStatus = (query.status || '').trim();
      if (!rawStatus) {
        whereClauses.push(
          `s.status != 'invalid' AND (s.status IN ('deal', 'settled') OR s.commission_amount_fen > 0 OR s.deal_amount_fen > 0)`
        );
      } else if (rawStatus === 'all') {
        whereClauses.push(`s.status != 'invalid'`);
      } else if (VALID_STATUSES.has(rawStatus as SubmissionStatus)) {
        whereClauses.push('s.status = ?');
        params.push(rawStatus);
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

      const rows = ctx.db
        .prepare(
          `SELECT
             s.*,
             ou.display_name AS owner_display_name,
             ou.username AS owner_username,
             ou.is_active AS owner_is_active
           FROM submissions s
           LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
           ${whereSql}
           ORDER BY s.created_at DESC, s.id DESC`
        )
        .all(...params) as unknown as Array<
        SubmissionRow & {
          owner_username?: string;
          owner_is_active?: number;
        }
      >;

      const workbook = new ExcelJS.Workbook();
      workbook.creator = '红娘信息收集与提成归属管理系统';
      workbook.created = new Date();

      // Sheet 1: 红娘提成汇总表
      const summarySheet = workbook.addWorksheet('红娘提成汇总表', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      summarySheet.columns = [
        { header: '红娘姓名', key: 'displayName', width: 16 },
        { header: '账号', key: 'username', width: 18 },
        { header: '状态', key: 'accountStatus', width: 12 },
        { header: '成交单数', key: 'dealCount', width: 12 },
        { header: '已结单数', key: 'settledCount', width: 12 },
        { header: '总成交额(元)', key: 'dealAmount', width: 16 },
        { header: '应发提成总额(元)', key: 'totalCommission', width: 18 },
        { header: '已发提成(元)', key: 'settledCommission', width: 16 },
        { header: '待发提成(元)', key: 'pendingCommission', width: 16 },
      ];

      const summaryHeader = summarySheet.getRow(1);
      summaryHeader.font = { bold: true };
      summaryHeader.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };

      type SummaryBucket = {
        ownerId: number;
        displayName: string;
        username: string;
        isActive: boolean;
        dealCount: number;
        settledCount: number;
        dealAmountFen: number;
        totalCommissionFen: number;
        settledCommissionFen: number;
        pendingCommissionFen: number;
      };

      const buckets = new Map<number, SummaryBucket>();
      for (const r of rows) {
        const oid = Number(r.owner_matchmaker_id);
        let bucket = buckets.get(oid);
        if (!bucket) {
          bucket = {
            ownerId: oid,
            displayName: String(r.owner_display_name ?? `ID:${oid}`),
            username: String(r.owner_username ?? ''),
            isActive: Number(r.owner_is_active ?? 1) === 1,
            dealCount: 0,
            settledCount: 0,
            dealAmountFen: 0,
            totalCommissionFen: 0,
            settledCommissionFen: 0,
            pendingCommissionFen: 0,
          };
          buckets.set(oid, bucket);
        }

        const isNonInvalid = r.status !== 'invalid';
        const dealFen = isNonInvalid ? Number(r.deal_amount_fen ?? 0) : 0;
        const commFen = isNonInvalid ? Number(r.commission_amount_fen ?? 0) : 0;

        if (r.status === 'deal' || r.status === 'settled') {
          bucket.dealCount += 1;
        }
        if (r.status === 'settled') {
          bucket.settledCount += 1;
          bucket.settledCommissionFen += commFen;
        } else if (isNonInvalid) {
          bucket.pendingCommissionFen += commFen;
        }
        bucket.dealAmountFen += dealFen;
        bucket.totalCommissionFen += commFen;
      }

      const sortedBuckets = Array.from(buckets.values()).sort(
        (a, b) =>
          b.totalCommissionFen - a.totalCommissionFen ||
          b.dealAmountFen - a.dealAmountFen ||
          a.ownerId - b.ownerId
      );

      let grandDealCount = 0;
      let grandSettledCount = 0;
      let grandDealFen = 0;
      let grandTotalCommFen = 0;
      let grandSettledCommFen = 0;
      let grandPendingCommFen = 0;

      for (const b of sortedBuckets) {
        grandDealCount += b.dealCount;
        grandSettledCount += b.settledCount;
        grandDealFen += b.dealAmountFen;
        grandTotalCommFen += b.totalCommissionFen;
        grandSettledCommFen += b.settledCommissionFen;
        grandPendingCommFen += b.pendingCommissionFen;

        summarySheet.addRow({
          displayName: b.displayName,
          username: b.username,
          accountStatus: b.isActive ? '启用' : '已停用',
          dealCount: b.dealCount,
          settledCount: b.settledCount,
          dealAmount: fenToYuan(b.dealAmountFen),
          totalCommission: fenToYuan(b.totalCommissionFen),
          settledCommission: fenToYuan(b.settledCommissionFen),
          pendingCommission: fenToYuan(b.pendingCommissionFen),
        });
      }

      const totalRow = summarySheet.addRow({
        displayName: '合计',
        username: '',
        accountStatus: '',
        dealCount: grandDealCount,
        settledCount: grandSettledCount,
        dealAmount: fenToYuan(grandDealFen),
        totalCommission: fenToYuan(grandTotalCommFen),
        settledCommission: fenToYuan(grandSettledCommFen),
        pendingCommission: fenToYuan(grandPendingCommFen),
      });
      totalRow.font = { bold: true };
      totalRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFEF2F2' },
      };

      for (const key of ['dealAmount', 'totalCommission', 'settledCommission', 'pendingCommission']) {
        summarySheet.getColumn(key).numFmt = '#,##0.00';
      }

      // Sheet 2: 成交与提成明细表
      const detailSheet = workbook.addWorksheet('成交与提成明细表', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      detailSheet.columns = [
        { header: 'ID', key: 'id', width: 10 },
        { header: '客户姓名', key: 'fullName', width: 14 },
        { header: '脱敏手机号', key: 'phoneMasked', width: 16 },
        { header: '归属红娘', key: 'ownerName', width: 16 },
        { header: '状态', key: 'status', width: 14 },
        { header: '成交金额(元)', key: 'dealAmount', width: 16 },
        { header: '提成比例(%)', key: 'commissionRate', width: 14 },
        { header: '提成金额(元)', key: 'commissionAmount', width: 16 },
        { header: '结算批次', key: 'settlementBatch', width: 20 },
        { header: '结算时间', key: 'settledAt', width: 22 },
        { header: '提交时间', key: 'createdAt', width: 22 },
        { header: '管理员备注', key: 'adminNote', width: 28 },
      ];

      const detailHeader = detailSheet.getRow(1);
      detailHeader.font = { bold: true };
      detailHeader.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };

      for (const r of rows) {
        detailSheet.addRow({
          id: Number(r.id),
          fullName: String(r.full_name),
          phoneMasked: String(r.phone_masked ?? ''),
          ownerName: String(r.owner_display_name ?? ''),
          status: STATUS_ZH_LABELS[r.status] ?? String(r.status),
          dealAmount: fenToYuan(r.deal_amount_fen),
          commissionRate: Number(r.commission_rate ?? 0),
          commissionAmount: fenToYuan(r.commission_amount_fen),
          settlementBatch: String(r.settlement_batch ?? ''),
          settledAt: String(r.settled_at ?? ''),
          createdAt: String(r.created_at),
          adminNote: String(r.admin_note ?? ''),
        });
      }

      detailSheet.getColumn('dealAmount').numFmt = '#,##0.00';
      detailSheet.getColumn('commissionAmount').numFmt = '#,##0.00';

      const xlsxBuf = Buffer.from(await workbook.xlsx.writeBuffer());

      const admin = request.currentUser!;
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (NULL, 'export_data', NULL, NULL, ?, ?, ?)`
        )
        .run(
          Number(admin.id),
          `导出财务提成对账单 Excel（共 ${rows.length} 条明细）`,
          new Date().toISOString()
        );

      const shanghaiNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const yyyymmdd = `${shanghaiNow.getUTCFullYear()}${String(
        shanghaiNow.getUTCMonth() + 1
      ).padStart(2, '0')}${String(shanghaiNow.getUTCDate()).padStart(2, '0')}`;
      const filename = `hongniang-commissions-${yyyymmdd}.xlsx`;

      reply
        .header(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .header('Cache-Control', 'no-store');

      return reply.send(xlsxBuf);
    }
  );

  app.post('/api/admin/storage/cleanup', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const beforeDate = typeof body.beforeDate === 'string' ? body.beforeDate.trim() : '';
    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const deleteRecords = Boolean(body.deleteRecords);
    const deletePhotosOnly = Boolean(body.deletePhotosOnly);

    if (!DATE_ONLY_REGEX.test(beforeDate)) {
      throw new AppError(400, 'INVALID_DATE', '请选择有效的清理截止日期（YYYY-MM-DD）');
    }
    const parsedDate = new Date(`${beforeDate}T00:00:00.000Z`);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new AppError(400, 'INVALID_DATE', '清理截止日期无效');
    }

    if (!adminPassword) {
      throw new AppError(400, 'ADMIN_PASSWORD_REQUIRED', '请输入当前管理员密码以确认清理操作');
    }

    const admin = request.currentUser!;
    const pwdOk = await verifyPassword(adminPassword, String(admin.password_hash));
    if (!pwdOk) {
      throw new AppError(403, 'INVALID_ADMIN_PASSWORD', '管理员密码验证失败，已取消清理操作');
    }

    const shouldDeleteRecords = deleteRecords && !deletePhotosOnly;
    const cutoffIso = `${beforeDate}T00:00:00.000Z`;

    const targetSubs = ctx.db
      .prepare(`SELECT id FROM submissions WHERE created_at < ?`)
      .all(cutoffIso) as Array<{ id: number }>;
    const subIds = targetSubs.map((r) => Number(r.id));

    let photosToDelete: Array<{
      id: string;
      orig_path: string;
      thumb_path: string;
      size_bytes: number;
    }> = [];

    if (subIds.length > 0) {
      const placeholders = subIds.map(() => '?').join(',');
      photosToDelete = ctx.db
        .prepare(
          `SELECT id, orig_path, thumb_path, size_bytes
           FROM submission_photos
           WHERE submission_id IN (${placeholders})
              OR (submission_id IS NULL AND created_at < ?)`
        )
        .all(...subIds, cutoffIso) as typeof photosToDelete;
    } else {
      photosToDelete = ctx.db
        .prepare(
          `SELECT id, orig_path, thumb_path, size_bytes
           FROM submission_photos
           WHERE submission_id IS NULL AND created_at < ?`
        )
        .all(cutoffIso) as typeof photosToDelete;
    }

    let freedBytes = 0;
    for (const p of photosToDelete) {
      try {
        const freedOrig = safeUnlinkFile(
          resolveUploadPath(ctx.config.uploadsDir, String(p.orig_path))
        );
        const freedThumb = safeUnlinkFile(
          resolveUploadPath(ctx.config.uploadsDir, String(p.thumb_path))
        );
        freedBytes += freedOrig + freedThumb || Number(p.size_bytes ?? 0);
      } catch {
        // continue cleaning other files
      }
    }

    const deletedPhotos = photosToDelete.length;
    const deletedSubmissions = shouldDeleteRecords ? subIds.length : 0;

    withTransaction(ctx.db, () => {
      if (photosToDelete.length > 0) {
        const delPhotoStmt = ctx.db.prepare(`DELETE FROM submission_photos WHERE id = ?`);
        for (const p of photosToDelete) {
          delPhotoStmt.run(String(p.id));
        }
      }

      if (shouldDeleteRecords && subIds.length > 0) {
        const delSubStmt = ctx.db.prepare(`DELETE FROM submissions WHERE id = ?`);
        for (const id of subIds) {
          delSubStmt.run(id);
        }
      }

      // IMPORTANT: NEVER delete attribution_fingerprints!
      const now = new Date().toISOString();
      const modeText = shouldDeleteRecords ? '清理旧记录及照片' : '仅清理旧照片文件';
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (NULL, 'cleanup_archive', NULL, NULL, ?, ?, ?)`
        )
        .run(
          Number(admin.id),
          `${modeText}（早于 ${beforeDate}）：删除记录 ${deletedSubmissions} 条、照片 ${deletedPhotos} 张，保留归属指纹`,
          now
        );
    });

    // Reclaim freed SQLite pages outside transaction
    try {
      ctx.db.exec('VACUUM;');
    } catch {
      // ignore if busy
    }

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, true);

    return {
      ok: true,
      deletedSubmissions,
      deletedPhotos,
      freedBytes,
      storage,
    };
  });

  // 5. System settings & Webhook testing
  app.get('/api/admin/settings', { preHandler: [requireAdmin] }, async () => {
    return getSystemSettings(ctx.db, ctx.config);
  });

  app.put('/api/admin/settings', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Partial<SystemSettings>;
    return updateSystemSettings(ctx.db, ctx.config, body);
  });

  app.post(
    '/api/admin/settings/test-webhook',
    { preHandler: [requireAdmin] },
    async (request) => {
      const settings = getSystemSettings(ctx.db, ctx.config);
      const body = (request.body ?? {}) as Record<string, unknown>;

      const webhookType = (
        body.webhookType !== undefined ? String(body.webhookType) : settings.webhookType
      ) as WebhookType;
      if (!VALID_WEBHOOK_TYPES.has(webhookType)) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_TYPE',
          'Webhook 类型仅支持 wecom、dingtalk、feishu 或 custom'
        );
      }

      const webhookUrl =
        body.webhookUrl !== undefined ? String(body.webhookUrl).trim() : settings.webhookUrl;

      const testPayload = buildTestWebhookBody(
        webhookType,
        settings.orgName,
        `${ctx.config.publicBaseUrl}/admin/submissions`
      );

      const { statusCode } = await postWebhookJson(
        webhookUrl,
        testPayload,
        ctx.config.nodeEnv === 'test'
      );

      return {
        ok: true,
        statusCode,
        message: `测试消息发送成功（目标响应 HTTP ${statusCode}）`,
      };
    }
  );

  // V1.2: Manual Daily Operational Digest trigger (does not modify daily_digest_last_sent_date)
  app.post(
    '/api/admin/settings/send-daily-digest',
    { preHandler: [requireAdmin] },
    async (request) => {
      const settings = getSystemSettings(ctx.db, ctx.config);
      const body = (request.body ?? {}) as Record<string, unknown>;

      const webhookType = (
        body.webhookType !== undefined ? String(body.webhookType) : settings.webhookType
      ) as WebhookType;
      if (!VALID_WEBHOOK_TYPES.has(webhookType)) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_TYPE',
          'Webhook 类型仅支持 wecom、dingtalk、feishu 或 custom'
        );
      }

      const webhookUrl =
        body.webhookUrl !== undefined ? String(body.webhookUrl).trim() : settings.webhookUrl;

      const { summary, topDueMatchmakers } = buildDailyDigestSnapshot(
        ctx.db,
        ctx.config,
        settings
      );

      const { statusCode } = await sendDailyDigestWebhook(
        {
          webhookType,
          webhookUrl,
          orgName: settings.orgName,
          adminUrl: `${ctx.config.publicBaseUrl}/admin/dashboard`,
          allowTestLoopback: ctx.config.nodeEnv === 'test',
        },
        summary,
        topDueMatchmakers
      );

      return {
        ok: true,
        statusCode,
        summary,
      };
    }
  );

  // 6. V1.1: Anti-Poaching Security Audit Logs Center
  app.get('/api/admin/audit-logs', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(query.pageSize) || 30)));
    const offset = (page - 1) * pageSize;

    const whereClauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (query.action && query.action.trim()) {
      const action = query.action.trim() as AuditAction;
      if (VALID_AUDIT_ACTIONS.has(action)) {
        whereClauses.push('l.action = ?');
        params.push(action);
      } else {
        // Non-existent action yields empty result set cleanly
        whereClauses.push('1 = 0');
      }
    }

    if (query.operatorId && query.operatorId.trim()) {
      const opId = Number.parseInt(query.operatorId, 10);
      if (Number.isInteger(opId)) {
        whereClauses.push('l.operator_user_id = ?');
        params.push(opId);
      }
    }

    if (query.dateFrom && query.dateFrom.trim()) {
      whereClauses.push('l.created_at >= ?');
      params.push(normalizeDateStart(query.dateFrom));
    }

    if (query.dateTo && query.dateTo.trim()) {
      whereClauses.push('l.created_at <= ?');
      params.push(normalizeDateEnd(query.dateTo));
    }

    if (query.keyword && query.keyword.trim()) {
      const like = `%${query.keyword.trim()}%`;
      whereClauses.push(
        `(l.reason LIKE ? OR opu.display_name LIKE ? OR opu.username LIKE ? OR s.full_name LIKE ? OR fu.display_name LIKE ? OR tu.display_name LIKE ?)`
      );
      params.push(like, like, like, like, like, like);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM ownership_logs l
         LEFT JOIN users fu ON fu.id = l.from_matchmaker_id
         LEFT JOIN users tu ON tu.id = l.to_matchmaker_id
         LEFT JOIN users opu ON opu.id = l.operator_user_id
         LEFT JOIN submissions s ON s.id = l.submission_id
         ${whereSql}`
      )
      .get(...params) as { cnt: number };

    const logRows = ctx.db
      .prepare(
        `SELECT
           l.*,
           fu.display_name AS from_display_name,
           tu.display_name AS to_display_name,
           opu.display_name AS operator_display_name,
           opu.role AS operator_role,
           s.full_name AS submission_full_name
         FROM ownership_logs l
         LEFT JOIN users fu ON fu.id = l.from_matchmaker_id
         LEFT JOIN users tu ON tu.id = l.to_matchmaker_id
         LEFT JOIN users opu ON opu.id = l.operator_user_id
         LEFT JOIN submissions s ON s.id = l.submission_id
         ${whereSql}
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Array<{
      id: number;
      submission_id: number | null;
      action: string;
      from_matchmaker_id: number | null;
      from_display_name: string | null;
      to_matchmaker_id: number | null;
      to_display_name: string | null;
      operator_user_id: number | null;
      operator_display_name: string | null;
      operator_role: string | null;
      submission_full_name: string | null;
      reason: string;
      created_at: string;
    }>;

    const settings = getSystemSettings(ctx.db, ctx.config);
    const todayStartIso = getShanghaiTodayStartIso();

    const usageRows = ctx.db
      .prepare(
        `SELECT
           u.id AS user_id,
           u.display_name,
           u.username,
           COALESCE(SUM(CASE WHEN l.action = 'reveal_pii' THEN 1 ELSE 0 END), 0) AS used_today,
           COALESCE(SUM(CASE WHEN l.action = 'reveal_limit_hit' THEN 1 ELSE 0 END), 0) AS hit_limit_today
         FROM users u
         LEFT JOIN ownership_logs l
           ON l.operator_user_id = u.id
          AND l.created_at >= ?
          AND l.action IN ('reveal_pii', 'reveal_limit_hit')
         WHERE u.role = 'matchmaker'
         GROUP BY u.id
         ORDER BY used_today DESC, hit_limit_today DESC, u.id ASC`
      )
      .all(todayStartIso) as Array<{
      user_id: number;
      display_name: string;
      username: string;
      used_today: number | null;
      hit_limit_today: number | null;
    }>;

    const todayRevealUsage: TodayRevealUsageItem[] = usageRows.map((u) => ({
      userId: Number(u.user_id),
      displayName: String(u.display_name),
      username: String(u.username),
      usedToday: Number(u.used_today ?? 0),
      limit: settings.dailyRevealLimit,
      hitLimitToday: Number(u.hit_limit_today ?? 0),
    }));

    const response: AuditLogsResponse = {
      items: logRows.map(mapAuditLogRow),
      total: Number(countRow?.cnt ?? 0),
      page,
      pageSize,
      todayRevealUsage,
      dailyRevealLimit: settings.dailyRevealLimit,
    };

    return response;
  });
}
