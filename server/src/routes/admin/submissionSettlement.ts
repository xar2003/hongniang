import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { withTransaction } from '../../db/index.js';
import { fenToYuan, yuanToFen } from '../../db/mappers.js';
import { parseSubmissionIdParam } from '../../db/profileEdit.js';
import { getSystemSettings } from '../../db/settings.js';
import { getSubmissionDetailById, VALID_STATUSES } from '../../db/submissions.js';
import { batchReassignSubmissions } from '../../services/batchReassign.js';
import type { BatchSettleResult, SubmissionStatus, UserRow } from '../../types.js';
import { AppError } from '../../utils/errors.js';

export function registerAdminSubmissionSettlementRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // V5.5: Batch reassign submissions (e.g. from admin public pool to regional matchmaker)
  app.post(
    '/api/admin/submissions/batch-reassign',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      return batchReassignSubmissions(ctx, admin, body);
    }
  );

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
        const phoneMasked = String(detail.row.phone_masked ?? '');
        const guestNameHint = String(detail.row.full_name ?? '').slice(0, 12);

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
                 phone_masked = CASE WHEN COALESCE(phone_masked, '') = '' THEN ? ELSE phone_masked END,
                 guest_name_hint = CASE WHEN COALESCE(guest_name_hint, '') = '' THEN ? ELSE guest_name_hint END,
                 updated_at = ?
             WHERE id = ?`
          );
          for (const fp of existingFp) {
            updateFp.run(toMatchmakerId, nextLockedUntil, phoneMasked, guestNameHint, nowIso, Number(fp.id));
          }
        } else {
          ctx.db
            .prepare(
              `INSERT INTO attribution_fingerprints (
                 phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              phoneHash,
              idCardHash,
              phoneMasked,
              guestNameHint,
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
}
