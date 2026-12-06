import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { fenToYuan } from '../db/mappers.js';
import {
  createSubmissionFollowup,
  deleteSubmissionPhoto,
  listSubmissionFollowups,
  parseSubmissionIdParam,
  updateSubmissionProfile,
  uploadSubmissionPhoto,
} from '../db/profileEdit.js';
import { getSystemSettings } from '../db/settings.js';
import {
  countDueFollowUps,
  getSubmissionDetailById,
  getTodayRevealCount,
  MATCHMAKER_ALLOWED_STATUSES,
  querySubmissionsPaginated,
} from '../db/submissions.js';
import { createRequireAuth } from '../middleware/auth.js';
import type {
  MatchmakerFormConfigResponse,
  MatchmakerOverview,
  SubmissionStatus,
} from '../types.js';
import { decryptPii } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { parseFormConfig, validateAndNormalizeFormConfig } from '../utils/formConfig.js';

function getCurrentMonthPrefix(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function registerMatchmakerRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAuth = createRequireAuth(ctx);

  app.get('/api/matchmaker/overview', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser!;
    const ownerId = Number(user.id);
    const monthPrefix = getCurrentMonthPrefix();
    const settings = getSystemSettings(ctx.db, ctx.config);

    const row = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS total_count,
           SUM(CASE WHEN substr(created_at, 1, 7) = ? THEN 1 ELSE 0 END) AS this_month_count,
           SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN status = 'settled' THEN 1 ELSE 0 END) AS settled_count,
           SUM(CASE WHEN is_collision = 1 THEN 1 ELSE 0 END) AS collision_count,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN deal_amount_fen ELSE 0 END), 0) AS deal_amount_fen,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS total_commission_fen,
           COALESCE(SUM(CASE WHEN status = 'settled' THEN commission_amount_fen ELSE 0 END), 0) AS settled_commission_fen,
           COALESCE(SUM(CASE WHEN status != 'settled' AND status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS pending_commission_fen
         FROM submissions
         WHERE owner_matchmaker_id = ?`
      )
      .get(monthPrefix, ownerId) as {
      total_count: number;
      this_month_count: number | null;
      verified_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      collision_count: number | null;
      deal_amount_fen: number | null;
      total_commission_fen: number | null;
      settled_commission_fen: number | null;
      pending_commission_fen: number | null;
    };

    const dailyRevealUsed = getTodayRevealCount(ctx.db, ownerId);
    const dueFollowUpCount = countDueFollowUps(ctx.db, ownerId);

    const overview: MatchmakerOverview = {
      totalCount: Number(row?.total_count ?? 0),
      thisMonthCount: Number(row?.this_month_count ?? 0),
      verifiedCount: Number(row?.verified_count ?? 0),
      dealCount: Number(row?.deal_count ?? 0),
      settledCount: Number(row?.settled_count ?? 0),
      collisionCount: Number(row?.collision_count ?? 0),
      dealAmount: fenToYuan(row?.deal_amount_fen),
      totalCommission: fenToYuan(row?.total_commission_fen),
      settledCommission: fenToYuan(row?.settled_commission_fen),
      pendingCommission: fenToYuan(row?.pending_commission_fen),
      dailyRevealUsed,
      dailyRevealLimit: settings.dailyRevealLimit,
      dueFollowUpCount,
      qrCode: String(user.qr_code),
      formUrl: `${ctx.config.publicBaseUrl}/f/${user.qr_code}`,
      orgName: settings.orgName,
    };

    return overview;
  });

  app.get('/api/matchmaker/form-config', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser!;
    const settings = getSystemSettings(ctx.db, ctx.config);

    const res: MatchmakerFormConfigResponse = {
      qrCode: String(user.qr_code),
      formUrl: `${ctx.config.publicBaseUrl}/f/${user.qr_code}`,
      orgName: settings.orgName,
      displayName: String(user.display_name),
      formConfig: parseFormConfig(user.form_config_json, user.display_name),
    };
    return res;
  });

  app.put('/api/matchmaker/form-config', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const normalized = validateAndNormalizeFormConfig(body.formConfig ?? body);
    const now = new Date().toISOString();

    ctx.db
      .prepare(`UPDATE users SET form_config_json = ?, updated_at = ? WHERE id = ?`)
      .run(JSON.stringify(normalized), now, Number(user.id));

    return {
      ok: true,
      formConfig: normalized,
    };
  });

  app.get('/api/matchmaker/submissions', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser!;
    const query = (request.query ?? {}) as Record<string, string | undefined>;

    return querySubmissionsPaginated(ctx.db, ctx.config, {
      page: query.page ? Number(query.page) : 1,
      pageSize: query.pageSize ? Number(query.pageSize) : 20,
      ownerId: Number(user.id), // Strictly enforce ownership isolation
      status: query.status,
      keyword: query.keyword,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      followUpDue: query.followUpDue === 'true' || query.followUpDue === '1',
    });
  });

  app.get<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }
      if (Number(detail.row.owner_matchmaker_id) !== Number(user.id)) {
        throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下的客户资料');
      }

      return detail.item;
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id/reveal',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }
      if (Number(detail.row.owner_matchmaker_id) !== Number(user.id)) {
        throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下客户的敏感联系方式');
      }

      const settings = getSystemSettings(ctx.db, ctx.config);
      const usedToday = getTodayRevealCount(ctx.db, Number(user.id));
      const now = new Date().toISOString();

      if (
        user.role !== 'admin' &&
        settings.dailyRevealLimit > 0 &&
        usedToday >= settings.dailyRevealLimit
      ) {
        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'reveal_limit_hit', NULL, NULL, ?, ?, ?)`
          )
          .run(
            subId,
            Number(user.id),
            `红娘 ${user.display_name} 触发单日明文查看上限（当日已达 ${usedToday}/${settings.dailyRevealLimit} 次）`,
            now
          );

        throw new AppError(
          429,
          'DAILY_REVEAL_LIMIT_EXCEEDED',
          `今日查看客户明文联系方式次数已达上限（${settings.dailyRevealLimit} 次），如需继续查看请联系总管理员调整限额`,
          {
            used: usedToday,
            limit: settings.dailyRevealLimit,
          }
        );
      }

      const phone = decryptPii(String(detail.row.phone_enc), ctx.config.dataEncryptionKey);
      const idCard = detail.row.id_card_enc
        ? decryptPii(String(detail.row.id_card_enc), ctx.config.dataEncryptionKey)
        : '';

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'reveal_pii', NULL, NULL, ?, ?, ?)`
        )
        .run(subId, Number(user.id), `红娘 ${user.display_name} 查看客户明文联系方式`, now);

      return {
        phone,
        idCard,
        dailyRevealUsed: usedToday + 1,
        dailyRevealLimit: settings.dailyRevealLimit,
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }
      if (Number(detail.row.owner_matchmaker_id) !== Number(user.id)) {
        throw new AppError(403, 'FORBIDDEN', '无权修改其他红娘名下的客户资料');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      let nextStatus = detail.row.status;
      let nextNote = String(detail.row.matchmaker_note ?? '');

      if (body.status !== undefined) {
        const candidate = String(body.status) as SubmissionStatus;
        if (candidate === 'settled') {
          throw new AppError(403, 'FORBIDDEN_STATUS', '仅总管理员有权将客户状态标记为「已结提成」');
        }
        if (!MATCHMAKER_ALLOWED_STATUSES.has(candidate)) {
          throw new AppError(400, 'INVALID_STATUS', '不支持的客户状态');
        }
        if (detail.row.status === 'settled' && user.role !== 'admin') {
          throw new AppError(403, 'ALREADY_SETTLED', '已结提成的记录不允许红娘自行更改状态');
        }
        nextStatus = candidate;
      }

      if (body.matchmakerNote !== undefined) {
        if (typeof body.matchmakerNote !== 'string') {
          throw new AppError(400, 'INVALID_NOTE', '备注必须为文本');
        }
        nextNote = body.matchmakerNote.trim().slice(0, 1000);
      }

      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `UPDATE submissions
           SET status = ?, matchmaker_note = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextStatus, nextNote, now, subId);

      const updated = getSubmissionDetailById(ctx.db, subId, false)!;
      return { ok: true, item: updated.item };
    }
  );

  // V1.1: Profile secondary edit (strictly own submissions)
  app.put<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id/profile',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = updateSubmissionProfile(ctx, subId, user, body, {
        requireOwnership: true,
        includeOwnershipLogs: false,
      });
      return { ok: true, item };
    }
  );

  // V1.1: Authenticated photo upload & delete (strictly own submissions)
  app.post<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id/photos',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const photo = await uploadSubmissionPhoto(ctx, request, subId, user, true);
      return reply.code(201).send({ ok: true, photo });
    }
  );

  app.delete<{ Params: { id: string; photoId: string } }>(
    '/api/matchmaker/submissions/:id/photos/:photoId',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      deleteSubmissionPhoto(ctx, subId, request.params.photoId, user, true);
      return { ok: true };
    }
  );

  // V1.1: Follow-up timeline (strictly own submissions)
  app.get<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id/followups',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const items = listSubmissionFollowups(ctx, subId, user, true);
      return { items };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/matchmaker/submissions/:id/followups',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const user = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = createSubmissionFollowup(ctx, subId, user, body, true);
      return reply.code(201).send({ ok: true, item });
    }
  );
}
