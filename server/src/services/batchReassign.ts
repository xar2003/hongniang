import type { AppContext } from '../context.js';
import { withTransaction } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import type { BatchReassignResult, UserRow } from '../types.js';
import { AppError } from '../utils/errors.js';
import { sendBatchReassignWebhook } from '../utils/webhookOps.js';

interface ReassignSubmissionRow {
  id: number;
  guest_code: string;
  full_name: string;
  status: string;
  owner_matchmaker_id: number;
  phone_hash: string;
  phone_masked: string;
  id_card_hash: string;
  locked_until: string;
  created_at: string;
}

export function batchReassignSubmissions(
  ctx: AppContext,
  admin: UserRow,
  body: Record<string, unknown>
): BatchReassignResult {
  if (!Array.isArray(body.submissionIds)) {
    throw new AppError(400, 'INVALID_SUBMISSION_IDS', '请选择至少 1 条要分配的客户记录');
  }

  const uniqueIds: number[] = [];
  const seen = new Set<number>();
  for (const raw of body.submissionIds) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_SUBMISSION_IDS', '客户记录 ID 列表包含无效项');
    }
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  if (uniqueIds.length === 0) {
    throw new AppError(400, 'INVALID_SUBMISSION_IDS', '请选择至少 1 条要分配的客户记录');
  }
  if (uniqueIds.length > 200) {
    throw new AppError(400, 'TOO_MANY_SUBMISSIONS', '单次批量派单最多支持 200 条客户记录');
  }

  const toMatchmakerId = Number(body.toMatchmakerId);
  if (!Number.isInteger(toMatchmakerId) || toMatchmakerId <= 0) {
    throw new AppError(400, 'INVALID_TARGET', '请选择有效的目标红娘账号');
  }

  const targetUser = ctx.db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(toMatchmakerId) as unknown as UserRow | undefined;
  if (!targetUser) {
    throw new AppError(404, 'USER_NOT_FOUND', '目标红娘账号不存在');
  }
  if (Number(targetUser.is_active) !== 1) {
    throw new AppError(400, 'MATCHMAKER_DISABLED', '目标红娘账号已停用，无法分配客户');
  }

  let reason = '总管理员公海批量派单';
  if (body.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== 'string') {
      throw new AppError(400, 'INVALID_REASON', '派单说明必须为文本');
    }
    const trimmed = body.reason.trim();
    if (trimmed.length > 300) {
      throw new AppError(400, 'INVALID_REASON', '派单说明长度不能超过 300 字');
    }
    if (trimmed.length > 0) {
      reason = trimmed;
    }
  }

  const refreshProtection = Boolean(body.refreshProtection);
  const settings = getSystemSettings(ctx.db, ctx.config);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const refreshedLockIso = new Date(
    nowMs + settings.protectionDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const reassignedIds: number[] = [];
  const previewLabels: string[] = [];
  let skippedCount = 0;

  withTransaction(ctx.db, () => {
    const selectSub = ctx.db.prepare(
      `SELECT id, guest_code, full_name, status, owner_matchmaker_id,
              phone_hash, phone_masked, id_card_hash, locked_until, created_at
       FROM submissions
       WHERE id = ?`
    );
    const updateSub = ctx.db.prepare(
      `UPDATE submissions
       SET owner_matchmaker_id = ?, locked_until = ?, updated_at = ?
       WHERE id = ?`
    );
    const selectFp = ctx.db.prepare(
      `SELECT id FROM attribution_fingerprints
       WHERE phone_hash = ? OR (? != '' AND id_card_hash = ?)`
    );
    const updateFp = ctx.db.prepare(
      `UPDATE attribution_fingerprints
       SET owner_matchmaker_id = ?,
           locked_until = ?,
           phone_masked = CASE WHEN COALESCE(phone_masked, '') = '' THEN ? ELSE phone_masked END,
           guest_name_hint = CASE WHEN COALESCE(guest_name_hint, '') = '' THEN ? ELSE guest_name_hint END,
           updated_at = ?
       WHERE id = ?`
    );
    const insertFp = ctx.db.prepare(
      `INSERT INTO attribution_fingerprints (
         phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
         first_submission_at, locked_until, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertLog = ctx.db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'admin_reassign', ?, ?, ?, ?, ?)`
    );

    for (const subId of uniqueIds) {
      const row = selectSub.get(subId) as unknown as ReassignSubmissionRow | undefined;
      if (
        !row ||
        row.status === 'invalid' ||
        Number(row.owner_matchmaker_id) === toMatchmakerId
      ) {
        skippedCount += 1;
        continue;
      }

      const fromMatchmakerId = Number(row.owner_matchmaker_id);
      const nextLockedUntil = refreshProtection ? refreshedLockIso : String(row.locked_until);

      updateSub.run(toMatchmakerId, nextLockedUntil, nowIso, subId);

      const phoneHash = String(row.phone_hash ?? '');
      const idCardHash = String(row.id_card_hash ?? '');
      const phoneMasked = String(row.phone_masked ?? '');
      const guestNameHint = String(row.full_name ?? '').slice(0, 12);

      const existingFps = selectFp.all(phoneHash, idCardHash, idCardHash) as Array<{ id: number }>;
      if (existingFps.length > 0) {
        for (const fp of existingFps) {
          updateFp.run(
            toMatchmakerId,
            nextLockedUntil,
            phoneMasked,
            guestNameHint,
            nowIso,
            Number(fp.id)
          );
        }
      } else if (phoneHash) {
        insertFp.run(
          phoneHash,
          idCardHash,
          phoneMasked,
          guestNameHint,
          toMatchmakerId,
          String(row.created_at),
          nextLockedUntil,
          nowIso
        );
      }

      insertLog.run(subId, fromMatchmakerId, toMatchmakerId, Number(admin.id), reason, nowIso);
      reassignedIds.push(subId);

      if (previewLabels.length < 5) {
        const codePrefix = String(row.guest_code ?? '').trim() || `#${subId}`;
        previewLabels.push(`${codePrefix} ${String(row.full_name ?? '').trim()}`);
      }
    }
  });

  if (reassignedIds.length > 0) {
    sendBatchReassignWebhook(ctx.db, ctx.config, {
      operator: admin,
      targetMatchmakerId: Number(targetUser.id),
      updatedCount: reassignedIds.length,
      guestLabels: previewLabels,
      reason,
      createdAt: nowIso,
    });
  }

  return {
    ok: true,
    updatedCount: reassignedIds.length,
    skippedCount,
    reassignedIds,
    targetMatchmakerId: Number(targetUser.id),
    targetMatchmakerName: String(targetUser.display_name),
  };
}
