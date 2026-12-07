import type { AppContext } from '../context.js';
import type { SubmissionItem, UserRow } from '../types.js';
import { verifyPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { sendSecurityAuditWebhook } from '../utils/webhookOps.js';
import { withTransaction } from './index.js';
import { getSubmissionDetailById } from './submissions.js';

export type SubmissionDeleteMode = 'slim_photos' | 'delete_all';

export interface SlimPhotosResult {
  ok: true;
  mode: 'slim_photos';
  deletedPhotoCount: number;
  freedBytes: number;
  submission: SubmissionItem;
}

export interface DeleteAllResult {
  ok: true;
  mode: 'delete_all';
  deletedPhotoCount: number;
  freedBytes: number;
  submissionId: number;
}

interface PhotoPathRow {
  id: string;
  orig_path: string;
  thumb_path: string;
  size_bytes: number;
}

function unlinkPhotoRows(uploadsDir: string, photos: PhotoPathRow[]): number {
  let freedBytes = 0;
  for (const p of photos) {
    try {
      const freedOrig = safeUnlinkFile(resolveUploadPath(uploadsDir, String(p.orig_path)));
      const freedThumb = safeUnlinkFile(resolveUploadPath(uploadsDir, String(p.thumb_path)));
      freedBytes += freedOrig + freedThumb || Number(p.size_bytes ?? 0);
    } catch {
      // ignore individual unlink failures (e.g. already removed file)
    }
  }
  return freedBytes;
}

export async function deleteOrSlimSubmission(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  requireOwnership: boolean
): Promise<SlimPhotosResult | DeleteAllResult> {
  const rawMode = typeof payload.mode === 'string' ? payload.mode.trim() : '';
  if (rawMode !== 'slim_photos' && rawMode !== 'delete_all') {
    throw new AppError(400, 'INVALID_MODE', '删除模式仅支持 slim_photos 或 delete_all');
  }
  const mode: SubmissionDeleteMode = rawMode;

  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  const row = detail.row;

  const isAdmin = operator.role === 'admin' && !requireOwnership;
  if (!isAdmin && Number(row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权删除其他红娘名下的客户档案');
  }

  let customReason = '';
  if (payload.reason !== undefined && payload.reason !== null) {
    if (typeof payload.reason !== 'string') {
      throw new AppError(400, 'INVALID_REASON', '操作原因必须为文本');
    }
    customReason = payload.reason.trim().slice(0, 200);
  }

  const nowIso = new Date().toISOString();
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';

  // Mode 1: slim_photos — remove photos & bulky metadata, keep core identity & contact fields
  if (mode === 'slim_photos') {
    const photos = ctx.db
      .prepare(
        `SELECT id, orig_path, thumb_path, size_bytes
         FROM submission_photos
         WHERE submission_id = ?`
      )
      .all(subId) as unknown as PhotoPathRow[];

    const reasonText = customReason
      ? `仅删图片与冗余资料释放空间（保留姓名/性别/联系方式）：${customReason}`
      : '仅删图片与冗余资料释放空间（保留姓名/性别/联系方式）';

    withTransaction(ctx.db, () => {
      ctx.db.prepare(`DELETE FROM submission_photos WHERE submission_id = ?`).run(subId);

      ctx.db
        .prepare(
          `UPDATE submissions
           SET is_slimmed = 1,
               guest_public_visible = 0,
               is_featured = 0,
               extra_answers_json = '[]',
               soul_profile_json = '{}',
               guest_tags_json = '[]',
               partner_expectation = '',
               matchmaker_note = '',
               admin_note = '',
               updated_at = ?
           WHERE id = ?`
        )
        .run(nowIso, subId);

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'purge_submission', NULL, NULL, ?, ?, ?)`
        )
        .run(subId, Number(operator.id), `${roleLabel} ${operator.display_name} ${reasonText}`, nowIso);
    });

    const freedBytes = unlinkPhotoRows(ctx.config.uploadsDir, photos);
    const updated = getSubmissionDetailById(ctx.db, subId, isAdmin)!;

    return {
      ok: true,
      mode: 'slim_photos',
      deletedPhotoCount: photos.length,
      freedBytes,
      submission: updated.item,
    };
  }

  // Mode 2: delete_all — full purge (right to be forgotten), requires current user's password!
  const password = typeof payload.password === 'string' ? payload.password : '';
  if (!password) {
    throw new AppError(401, 'INVALID_PASSWORD', '彻底删除客户档案必须验证当前登录密码');
  }

  const pwdOk = await verifyPassword(password, String(operator.password_hash));
  if (!pwdOk) {
    throw new AppError(401, 'INVALID_PASSWORD', '当前登录密码校验失败，已取消彻底删除操作');
  }

  if (operator.role !== 'admin' && (row.status === 'deal' || row.status === 'settled')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      '已成交或已结提成的客户档案仅限总管理员处理'
    );
  }

  // Matchmaker delete_all ALWAYS preserves collision hash; admin defaults to true unless explicitly false
  const keepCollisionHash =
    operator.role === 'admin' ? payload.keepCollisionHash !== false : true;

  const photos = ctx.db
    .prepare(
      `SELECT id, orig_path, thumb_path, size_bytes
       FROM submission_photos
       WHERE submission_id = ?`
    )
    .all(subId) as unknown as PhotoPathRow[];

  const guestCode = String(row.guest_code ?? '');
  const phoneHash = String(row.phone_hash ?? '');
  const idCardHash = String(row.id_card_hash ?? '');

  withTransaction(ctx.db, () => {
    if (!keepCollisionHash) {
      if (phoneHash || idCardHash) {
        ctx.db
          .prepare(
            `DELETE FROM attribution_fingerprints
             WHERE (? != '' AND phone_hash = ?)
                OR (? != '' AND id_card_hash = ?)`
          )
          .run(phoneHash, phoneHash, idCardHash, idCardHash);
      }
    }

    // Clear stale pair_key on any success_stories referencing this submission while keeping historical banner text intact
    ctx.db
      .prepare(
        `UPDATE success_stories
         SET pair_key = ''
         WHERE guest_a_submission_id = ? OR guest_b_submission_id = ?`
      )
      .run(subId, subId);

    ctx.db.prepare(`DELETE FROM submission_photos WHERE submission_id = ?`).run(subId);
    ctx.db
      .prepare(`DELETE FROM guest_likes WHERE from_submission_id = ? OR to_submission_id = ?`)
      .run(subId, subId);
    ctx.db
      .prepare(`DELETE FROM match_requests WHERE from_submission_id = ? OR to_submission_id = ?`)
      .run(subId, subId);
    ctx.db.prepare(`DELETE FROM submission_followups WHERE submission_id = ?`).run(subId);
    ctx.db.prepare(`DELETE FROM profile_change_requests WHERE submission_id = ?`).run(subId);
    ctx.db.prepare(`DELETE FROM submissions WHERE id = ?`).run(subId);

    const hashLabel = keepCollisionHash ? '保留撞单防挖指纹' : '同步清除撞单指纹';
    const extraReason = customReason ? `；原因：${customReason}` : '';
    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (NULL, 'purge_submission', NULL, NULL, ?, ?, ?)`
      )
      .run(
        Number(operator.id),
        `${roleLabel} ${operator.display_name} 彻底删除客户档案（编号：${guestCode || `#${subId}`}，${hashLabel}，清理照片 ${photos.length} 张）${extraReason}`,
        nowIso
      );
  });

  const freedBytes = unlinkPhotoRows(ctx.config.uploadsDir, photos);
  const hashLabelText = keepCollisionHash ? '保留撞单防挖指纹' : '同步清除撞单指纹';
  sendSecurityAuditWebhook(ctx.db, ctx.config, {
    eventType: 'purge_submission',
    operator,
    targetGuestCode: guestCode,
    targetFullName: String(row.full_name),
    detail: `彻底删除档案（${hashLabelText}，清理照片 ${photos.length} 张）${customReason ? `；原因：${customReason}` : ''}`,
    createdAt: nowIso,
  });

  return {
    ok: true,
    mode: 'delete_all',
    deletedPhotoCount: photos.length,
    freedBytes,
    submissionId: subId,
  };
}
