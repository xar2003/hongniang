import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import type { SQLInputValue } from 'node:sqlite';
import archiver from 'archiver';
import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { generateUniqueQrCode, withTransaction } from '../db/index.js';
import { mapUserRowToAuthUser, parseExtraAnswers } from '../db/mappers.js';
import { getSystemSettings, updateSystemSettings } from '../db/settings.js';
import {
  getSubmissionDetailById,
  normalizeDateEnd,
  normalizeDateStart,
  querySubmissionsPaginated,
  VALID_STATUSES,
} from '../db/submissions.js';
import { createRequireAdmin } from '../middleware/auth.js';
import type {
  AdminDashboardResponse,
  MatchmakerAdminItem,
  MatchmakerStat,
  SubmissionRow,
  SubmissionStatus,
  SystemSettings,
  UserRow,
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
           SUM(CASE WHEN is_collision = 1 THEN 1 ELSE 0 END) AS collision_count
         FROM submissions
         ${periodWhere}`
      )
      .get(...params) as {
      period_submissions: number;
      verified_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      collision_count: number | null;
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
           SUM(CASE WHEN s.is_collision = 1 THEN 1 ELSE 0 END) AS collision_count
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
    }));

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, false);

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
    });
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
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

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

      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `UPDATE submissions
           SET status = ?, admin_note = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextStatus, nextAdminNote, now, subId);

      const updated = getSubmissionDetailById(ctx.db, subId, true)!;
      return { ok: true, item: updated.item };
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
        partnerExpectation: String(r.partner_expectation ?? ''),
        extraAnswers: extraText,
        matchmakerNote: String(r.matchmaker_note ?? ''),
        adminNote: String(r.admin_note ?? ''),
        photoCount: Number(r.photo_count ?? 0),
      });
    }

    const xlsxArrayBuf = await workbook.xlsx.writeBuffer();
    const xlsxBuf = Buffer.from(xlsxArrayBuf);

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

  // 5. System settings
  app.get('/api/admin/settings', { preHandler: [requireAdmin] }, async () => {
    return getSystemSettings(ctx.db, ctx.config);
  });

  app.put('/api/admin/settings', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Partial<SystemSettings>;
    return updateSystemSettings(ctx.db, ctx.config, body);
  });
}
