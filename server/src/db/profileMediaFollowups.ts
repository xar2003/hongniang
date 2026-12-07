import type { FastifyRequest } from 'fastify';
import type { AppContext } from '../context.js';
import type {
  FollowupCategory,
  FollowupItem,
  FollowupRow,
  PhotoType,
  SubmissionPhotoMeta,
  UserRow,
} from '../types.js';
import { generateClientTempPassword, hashPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { processUploadedPhoto, resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';
import { generateUniqueGuestCode, withTransaction } from './index.js';
import { mapFollowupRow } from './mappers.js';
import { validateCalendarDateString } from './profileEditValidators.js';
import { getSystemSettings } from './settings.js';
import { getSubmissionDetailById, VALID_FOLLOWUP_CATEGORIES } from './submissions.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export async function uploadSubmissionPhoto(
  ctx: AppContext,
  request: FastifyRequest,
  subId: number,
  operator: UserRow,
  requireOwnership: boolean
): Promise<SubmissionPhotoMeta> {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权为其他红娘名下的客户补传照片');
  }

  const query = (request.query ?? {}) as Record<string, string | undefined>;
  const rawPhotoType = (query.photoType ?? 'raw').trim();
  if (rawPhotoType !== 'raw' && rawPhotoType !== 'showcase') {
    throw new AppError(400, 'INVALID_PHOTO_TYPE', '照片类型仅支持 raw 或 showcase');
  }
  const photoType: PhotoType = rawPhotoType;
  const photoTypeLabel = photoType === 'showcase' ? '对外展示照' : '生活照';

  const settings = getSystemSettings(ctx.db, ctx.config);
  const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
  if (storage.level === 'blocked') {
    throw new AppError(
      507,
      'STORAGE_FULL_BLOCKED',
      '服务器存储空间已达熔断阈值，暂停上传新图片，请联系管理员清理存储'
    );
  }

  const countRow = ctx.db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(MAX(sort_order), -1) AS max_sort
       FROM submission_photos
       WHERE submission_id = ? AND photo_type = ?`
    )
    .get(subId, photoType) as { cnt: number; max_sort: number };

  if (Number(countRow?.cnt ?? 0) >= settings.maxPhotos) {
    throw new AppError(400, 'TOO_MANY_PHOTOS', `最多只能上传 ${settings.maxPhotos} 张${photoTypeLabel}`);
  }

  const file = await request.file();
  if (!file) {
    throw new AppError(400, 'NO_FILE', '请选择要上传的图片文件');
  }

  const buffer = await file.toBuffer();
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', '单张图片大小不能超过 10MB');
  }

  const processed = await processUploadedPhoto(buffer, ctx.config.uploadsDir);
  const nowIso = new Date().toISOString();
  const nextSortOrder = Number(countRow?.max_sort ?? -1) + 1;

  try {
    withTransaction(ctx.db, () => {
      // Re-check photo limit inside transaction against concurrent uploads (independently per photoType)
      const latestCount = ctx.db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM submission_photos
           WHERE submission_id = ? AND photo_type = ?`
        )
        .get(subId, photoType) as { cnt: number };
      if (Number(latestCount?.cnt ?? 0) >= settings.maxPhotos) {
        throw new AppError(
          400,
          'TOO_MANY_PHOTOS',
          `最多只能上传 ${settings.maxPhotos} 张${photoTypeLabel}`
        );
      }

      ctx.db
        .prepare(
          `INSERT INTO submission_photos (
             id, submission_id, upload_token, photo_type, orig_path, thumb_path,
             size_bytes, mime_type, sort_order, created_at
           ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'image/webp', ?, ?)`
        )
        .run(
          processed.photoId,
          subId,
          photoType,
          processed.origRelPath,
          processed.thumbRelPath,
          processed.sizeBytes,
          nextSortOrder,
          nowIso
        );

      ctx.db.prepare(`UPDATE submissions SET updated_at = ? WHERE id = ?`).run(nowIso, subId);
    });
  } catch (err) {
    // Roll back written disk files if DB insertion failed
    try {
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, processed.origRelPath));
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, processed.thumbRelPath));
    } catch {
      // ignore cleanup error
    }
    throw err;
  }

  return {
    id: processed.photoId,
    photoType,
    sizeBytes: processed.sizeBytes,
    sortOrder: nextSortOrder,
    createdAt: nowIso,
  };
}

export async function resetSubmissionClientPassword(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  rawNewPassword: unknown,
  requireOwnership: boolean
): Promise<{ guestCode: string; tempPassword: string }> {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权为其他红娘名下的客户重置交友圈密码');
  }

  let tempPassword: string;
  if (rawNewPassword !== undefined && rawNewPassword !== null && rawNewPassword !== '') {
    if (typeof rawNewPassword !== 'string') {
      throw new AppError(400, 'INVALID_PASSWORD', '登录密码必须为文本');
    }
    if (rawNewPassword.length < 6 || rawNewPassword.length > 64) {
      throw new AppError(400, 'INVALID_PASSWORD', '登录密码长度须在 6~64 位之间');
    }
    tempPassword = rawNewPassword;
  } else {
    tempPassword = generateClientTempPassword(8);
  }

  const passwordHash = await hashPassword(tempPassword, ctx.config.bcryptRounds);
  const nowIso = new Date().toISOString();
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';

  const guestCode = withTransaction(ctx.db, () => {
    let code = String(detail.row.guest_code ?? '').trim();
    if (!code) {
      code = generateUniqueGuestCode(ctx.db);
      ctx.db
        .prepare(
          `UPDATE submissions
           SET guest_code = ?, client_password_hash = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(code, passwordHash, nowIso, subId);
    } else {
      ctx.db
        .prepare(
          `UPDATE submissions
           SET client_password_hash = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(passwordHash, nowIso, subId);
    }

    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      )
      .run(
        subId,
        Number(operator.id),
        `${roleLabel} ${operator.display_name} 为客户开通/重置交友圈登录密码`,
        nowIso
      );

    return code;
  });

  return { guestCode, tempPassword };
}

export function deleteSubmissionPhoto(
  ctx: AppContext,
  subId: number,
  photoId: string,
  operator: UserRow,
  requireOwnership: boolean
): void {
  const cleanPhotoId = (photoId || '').trim();
  if (!cleanPhotoId) {
    throw new AppError(400, 'INVALID_PHOTO_ID', '无效的照片 ID');
  }

  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权删除其他红娘名下客户的照片');
  }

  const photoRow = ctx.db
    .prepare(
      `SELECT id, orig_path, thumb_path
       FROM submission_photos
       WHERE id = ? AND submission_id = ?`
    )
    .get(cleanPhotoId, subId) as { id: string; orig_path: string; thumb_path: string } | undefined;

  if (!photoRow) {
    throw new AppError(404, 'PHOTO_NOT_FOUND', '未找到该客户下的指定照片');
  }

  const nowIso = new Date().toISOString();
  withTransaction(ctx.db, () => {
    ctx.db
      .prepare(`DELETE FROM submission_photos WHERE id = ? AND submission_id = ?`)
      .run(cleanPhotoId, subId);
    ctx.db.prepare(`UPDATE submissions SET updated_at = ? WHERE id = ?`).run(nowIso, subId);
  });

  try {
    safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, String(photoRow.orig_path)));
    safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, String(photoRow.thumb_path)));
  } catch {
    // non-fatal if already absent on disk
  }
}

export function listSubmissionFollowups(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  requireOwnership: boolean
): FollowupItem[] {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下客户的跟进记录');
  }

  const rows = ctx.db
    .prepare(
      `SELECT
         f.id,
         f.submission_id,
         f.operator_user_id,
         f.category,
         f.content,
         f.next_follow_up_at,
         f.created_at,
         u.display_name AS operator_name,
         u.role AS operator_role
       FROM submission_followups f
       LEFT JOIN users u ON u.id = f.operator_user_id
       WHERE f.submission_id = ?
       ORDER BY f.created_at DESC, f.id DESC`
    )
    .all(subId) as unknown as FollowupRow[];

  return rows.map(mapFollowupRow);
}

export function createSubmissionFollowup(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  requireOwnership: boolean
): FollowupItem {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权为其他红娘名下客户添加跟进记录');
  }

  const rawCategory =
    payload.category !== undefined ? String(payload.category).trim() : 'contact';
  if (!VALID_FOLLOWUP_CATEGORIES.has(rawCategory as FollowupCategory)) {
    throw new AppError(
      400,
      'INVALID_FOLLOWUP_CATEGORY',
      '跟进分类仅支持 contact、verify、match、meetup、deal 或 other'
    );
  }
  const category = rawCategory as FollowupCategory;

  const content = typeof payload.content === 'string' ? payload.content.trim() : '';
  if (content.length < 1 || content.length > 1000) {
    throw new AppError(400, 'INVALID_FOLLOWUP_CONTENT', '请填写跟进内容（1~1000字）');
  }

  const hasNextFollowUp = payload.nextFollowUpAt !== undefined;
  let nextFollowUpAt = '';
  if (hasNextFollowUp) {
    if (payload.nextFollowUpAt === null || payload.nextFollowUpAt === '') {
      nextFollowUpAt = '';
    } else if (typeof payload.nextFollowUpAt === 'string') {
      const trimmed = payload.nextFollowUpAt.trim();
      if (trimmed !== '') {
        validateCalendarDateString(trimmed, 'INVALID_FOLLOWUP_DATE', '下次跟进日期');
      }
      nextFollowUpAt = trimmed;
    } else {
      throw new AppError(400, 'INVALID_FOLLOWUP_DATE', '下次跟进日期格式须为 YYYY-MM-DD');
    }
  }

  const nowIso = new Date().toISOString();
  const insertedId = withTransaction(ctx.db, () => {
    const res = ctx.db
      .prepare(
        `INSERT INTO submission_followups (
           submission_id, operator_user_id, category, content, next_follow_up_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(subId, Number(operator.id), category, content, nextFollowUpAt, nowIso);

    if (hasNextFollowUp) {
      ctx.db
        .prepare(`UPDATE submissions SET next_follow_up_at = ?, updated_at = ? WHERE id = ?`)
        .run(nextFollowUpAt, nowIso, subId);
    }

    return Number(res.lastInsertRowid);
  });

  return {
    id: insertedId,
    submissionId: subId,
    operatorUserId: Number(operator.id),
    operatorName: String(operator.display_name),
    operatorRole: operator.role,
    category,
    content,
    nextFollowUpAt,
    createdAt: nowIso,
  };
}
