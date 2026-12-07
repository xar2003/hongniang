import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { FastifyRequest } from 'fastify';
import type { AppContext } from '../context.js';
import type {
  GuestDisplayMode,
  ProfileChangeRequestItem,
  ProfileChangeRequestStatus,
  SubmissionRow,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { processUploadedPhoto, resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { parseSoulProfile, validateAndNormalizeSoulProfile } from '../utils/soul.js';
import { getStorageStatus } from '../utils/storage.js';
import { withTransaction } from './index.js';
import {
  MAX_PENDING_SHOWCASE_PHOTOS,
  MAX_UPLOAD_BYTES,
  SELECT_SQL,
  VALID_PROFILE_CHANGE_STATUSES,
  countPendingProfileRequests,
  mapProfileChangeRow,
  parsePayloadJson,
  parsePhotoIdsJson,
  validateAndSanitizeClientChangePayload,
  type ProfileChangeRequestRow,
} from './profileRequestsHelpers.js';
import { getSystemSettings } from './settings.js';

export {
  VALID_PROFILE_CHANGE_STATUSES,
  countPendingProfileRequests,
  parseProfileChangeRequestIdParam,
} from './profileRequestsHelpers.js';

export async function uploadClientPendingPhoto(
  ctx: AppContext,
  request: FastifyRequest,
  clientRow: SubmissionRow
): Promise<{ ok: true; photoId: string; sizeBytes: number }> {
  const subId = Number(clientRow.id);
  const settings = getSystemSettings(ctx.db, ctx.config);
  const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
  if (storage.level === 'blocked') {
    throw new AppError(
      507,
      'STORAGE_FULL_BLOCKED',
      '服务器存储空间已达上限，暂停上传新图片，请联系专属红娘'
    );
  }

  const preCount = ctx.db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submission_photos
       WHERE submission_id = ? AND photo_type = 'pending_showcase'`
    )
    .get(subId) as { cnt: number };

  if (Number(preCount?.cnt ?? 0) >= MAX_PENDING_SHOWCASE_PHOTOS) {
    throw new AppError(
      400,
      'TOO_MANY_PENDING_PHOTOS',
      `待审核展示照最多同时暂存 ${MAX_PENDING_SHOWCASE_PHOTOS} 张，请等待红娘审核后再传`
    );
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

  try {
    withTransaction(ctx.db, () => {
      const latest = ctx.db
        .prepare(
          `SELECT COUNT(*) AS cnt, COALESCE(MAX(sort_order), -1) AS max_sort
           FROM submission_photos
           WHERE submission_id = ? AND photo_type = 'pending_showcase'`
        )
        .get(subId) as { cnt: number; max_sort: number };

      if (Number(latest?.cnt ?? 0) >= MAX_PENDING_SHOWCASE_PHOTOS) {
        throw new AppError(
          400,
          'TOO_MANY_PENDING_PHOTOS',
          `待审核展示照最多同时暂存 ${MAX_PENDING_SHOWCASE_PHOTOS} 张`
        );
      }

      ctx.db
        .prepare(
          `INSERT INTO submission_photos (
             id, submission_id, upload_token, photo_type, orig_path, thumb_path,
             size_bytes, mime_type, sort_order, created_at
           ) VALUES (?, ?, NULL, 'pending_showcase', ?, ?, ?, 'image/webp', ?, ?)`
        )
        .run(
          processed.photoId,
          subId,
          processed.origRelPath,
          processed.thumbRelPath,
          processed.sizeBytes,
          Number(latest?.max_sort ?? -1) + 1,
          nowIso
        );
    });
  } catch (err) {
    try {
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, processed.origRelPath));
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, processed.thumbRelPath));
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }

  return {
    ok: true,
    photoId: processed.photoId,
    sizeBytes: processed.sizeBytes,
  };
}

export function createClientProfileChangeRequest(
  db: DatabaseSync,
  clientRow: SubmissionRow,
  body: Record<string, unknown>
): ProfileChangeRequestItem {
  const subId = Number(clientRow.id);
  const cleanPayload = validateAndSanitizeClientChangePayload(body.payload ?? body);

  const cleanPhotoIds: string[] = [];
  if (body.uploadedPhotoIds !== undefined) {
    if (!Array.isArray(body.uploadedPhotoIds)) {
      throw new AppError(400, 'INVALID_PHOTO_IDS', 'uploadedPhotoIds 必须为字符串数组');
    }
    const seen = new Set<string>();
    for (const rawId of body.uploadedPhotoIds) {
      if (typeof rawId !== 'string') {
        throw new AppError(400, 'INVALID_PHOTO_IDS', '照片 ID 必须为文本');
      }
      const trimmed = rawId.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      cleanPhotoIds.push(trimmed);
    }
    if (cleanPhotoIds.length > MAX_PENDING_SHOWCASE_PHOTOS) {
      throw new AppError(
        400,
        'TOO_MANY_PENDING_PHOTOS',
        `单次申请最多提交 ${MAX_PENDING_SHOWCASE_PHOTOS} 张待审核照片`
      );
    }
  }

  let clientNote = '';
  if (body.clientNote !== undefined && body.clientNote !== null) {
    if (typeof body.clientNote !== 'string') {
      throw new AppError(400, 'INVALID_NOTE', '补充说明必须为文本');
    }
    clientNote = body.clientNote.trim();
    if (clientNote.length > 300) {
      throw new AppError(400, 'INVALID_NOTE', '补充说明长度不能超过 300 字');
    }
  }

  if (Object.keys(cleanPayload).length === 0 && cleanPhotoIds.length === 0) {
    throw new AppError(400, 'EMPTY_CHANGE', '请至少修改一项资料或上传一张待审核展示照');
  }

  // Verify every uploadedPhotoId belongs to this client AND is pending_showcase
  if (cleanPhotoIds.length > 0) {
    const placeholders = cleanPhotoIds.map(() => '?').join(',');
    const matched = db
      .prepare(
        `SELECT id FROM submission_photos
         WHERE id IN (${placeholders})
           AND submission_id = ?
           AND photo_type = 'pending_showcase'`
      )
      .all(...cleanPhotoIds, subId) as Array<{ id: string }>;

    if (matched.length !== cleanPhotoIds.length) {
      throw new AppError(
        400,
        'INVALID_PHOTO_IDS',
        '包含无效或不属于当前账号的待审核照片 ID'
      );
    }
  }

  const nowIso = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO profile_change_requests (
         submission_id, owner_matchmaker_id, payload_json, uploaded_photo_ids_json,
         client_note, status, review_note, reviewed_by_user_id, created_at, reviewed_at
       ) VALUES (?, ?, ?, ?, ?, 'pending', '', NULL, ?, '')`
    )
    .run(
      subId,
      Number(clientRow.owner_matchmaker_id),
      JSON.stringify(cleanPayload),
      JSON.stringify(cleanPhotoIds),
      clientNote,
      nowIso
    );

  const created = db
    .prepare(`${SELECT_SQL} WHERE pcr.id = ?`)
    .get(Number(res.lastInsertRowid)) as unknown as ProfileChangeRequestRow;

  return mapProfileChangeRow(created, false);
}

export function listClientProfileChangeRequests(
  db: DatabaseSync,
  submissionId: number
): ProfileChangeRequestItem[] {
  const rows = db
    .prepare(
      `${SELECT_SQL}
       WHERE pcr.submission_id = ?
       ORDER BY pcr.created_at DESC, pcr.id DESC
       LIMIT 20`
    )
    .all(submissionId) as unknown as ProfileChangeRequestRow[];

  return rows.map((r) => mapProfileChangeRow(r, false));
}

export function listStaffProfileChangeRequests(
  db: DatabaseSync,
  filters: { ownerId?: number; status?: string }
): { items: ProfileChangeRequestItem[]; pendingCount: number } {
  const whereClauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (filters.ownerId !== undefined && Number.isInteger(filters.ownerId)) {
    whereClauses.push('pcr.owner_matchmaker_id = ?');
    params.push(filters.ownerId);
  }

  if (filters.status && filters.status.trim()) {
    const st = filters.status.trim() as ProfileChangeRequestStatus;
    if (VALID_PROFILE_CHANGE_STATUSES.has(st)) {
      whereClauses.push('pcr.status = ?');
      params.push(st);
    } else {
      whereClauses.push('1 = 0');
    }
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `${SELECT_SQL}
       ${whereSql}
       ORDER BY CASE WHEN pcr.status = 'pending' THEN 0 ELSE 1 END, pcr.created_at DESC, pcr.id DESC`
    )
    .all(...params) as unknown as ProfileChangeRequestRow[];

  return {
    items: rows.map((r) => mapProfileChangeRow(r, true)),
    pendingCount: countPendingProfileRequests(db, filters.ownerId),
  };
}

export function reviewProfileChangeRequest(
  ctx: AppContext,
  requestId: number,
  operator: UserRow,
  body: Record<string, unknown>,
  requireOwnership: boolean
): ProfileChangeRequestItem {
  const action = typeof body.action === 'string' ? body.action.trim() : '';
  if (action !== 'approve' && action !== 'reject') {
    throw new AppError(400, 'INVALID_ACTION', '审核操作仅支持 approve 或 reject');
  }

  let reviewNote = '';
  if (body.reviewNote !== undefined && body.reviewNote !== null) {
    if (typeof body.reviewNote !== 'string') {
      throw new AppError(400, 'INVALID_NOTE', '审核备注必须为文本');
    }
    reviewNote = body.reviewNote.trim();
    if (reviewNote.length > 300) {
      throw new AppError(400, 'INVALID_NOTE', '审核备注长度不能超过 300 字');
    }
  }

  const existing = ctx.db
    .prepare(`SELECT * FROM profile_change_requests WHERE id = ?`)
    .get(requestId) as
    | {
        id: number;
        submission_id: number;
        owner_matchmaker_id: number;
        payload_json: string;
        uploaded_photo_ids_json: string;
        status: ProfileChangeRequestStatus;
      }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'REQUEST_NOT_FOUND', '未找到指定的资料修改申请');
  }

  if (requireOwnership && Number(existing.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权审核其他红娘名下的客户资料修改申请');
  }

  if (existing.status !== 'pending') {
    throw new AppError(400, 'ALREADY_REVIEWED', '该资料修改申请已处理，不可重复审核');
  }

  const subId = Number(existing.submission_id);
  const payload = parsePayloadJson(existing.payload_json);
  const photoIds = parsePhotoIdsJson(existing.uploaded_photo_ids_json);
  const nowIso = new Date().toISOString();
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';

  const filesToDeleteAfterReject: Array<{ orig_path: string; thumb_path: string }> = [];

  withTransaction(ctx.db, () => {
    const txCheck = ctx.db
      .prepare(`SELECT status FROM profile_change_requests WHERE id = ?`)
      .get(requestId) as { status: ProfileChangeRequestStatus } | undefined;
    if (!txCheck || txCheck.status !== 'pending') {
      throw new AppError(400, 'ALREADY_REVIEWED', '该资料修改申请已处理，不可重复审核');
    }

    if (action === 'approve') {
      const subRow = ctx.db
        .prepare(`SELECT * FROM submissions WHERE id = ?`)
        .get(subId) as unknown as SubmissionRow | undefined;
      if (!subRow) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '关联客户档案不存在');
      }

      const setParts: string[] = [];
      const setVals: SQLInputValue[] = [];

      if (payload.heightCm !== undefined) {
        setParts.push('height_cm = ?');
        setVals.push(payload.heightCm);
      }
      if (payload.weightKg !== undefined) {
        setParts.push('weight_kg = ?');
        setVals.push(payload.weightKg);
      }
      if (payload.education !== undefined) {
        setParts.push('education = ?');
        setVals.push(payload.education);
      }
      if (payload.occupation !== undefined) {
        setParts.push('occupation = ?');
        setVals.push(payload.occupation);
      }
      if (payload.annualIncome !== undefined) {
        setParts.push('annual_income = ?');
        setVals.push(payload.annualIncome);
      }
      if (payload.maritalStatus !== undefined) {
        setParts.push('marital_status = ?');
        setVals.push(payload.maritalStatus);
      }
      if (payload.city !== undefined) {
        setParts.push('city = ?');
        setVals.push(payload.city);
      }
      if (payload.housingStatus !== undefined) {
        setParts.push('housing_status = ?');
        setVals.push(payload.housingStatus);
      }
      if (payload.carStatus !== undefined) {
        setParts.push('car_status = ?');
        setVals.push(payload.carStatus);
      }
      if (payload.partnerExpectation !== undefined) {
        setParts.push('partner_expectation = ?');
        setVals.push(payload.partnerExpectation);
      }
      if (payload.guestNickname !== undefined) {
        setParts.push('guest_nickname = ?');
        setVals.push(payload.guestNickname);
      }
      if (payload.guestDisplayMode !== undefined) {
        setParts.push('guest_display_mode = ?');
        setVals.push(payload.guestDisplayMode as GuestDisplayMode);
      }
      if (payload.guestHonorific !== undefined) {
        setParts.push('guest_honorific = ?');
        setVals.push(payload.guestHonorific);
      }
      if (payload.guestTags !== undefined) {
        setParts.push('guest_tags_json = ?');
        setVals.push(JSON.stringify(payload.guestTags));
      }
      if (payload.soulProfile !== undefined) {
        const currentSoul = parseSoulProfile(subRow.soul_profile_json);
        const mergedSoul = validateAndNormalizeSoulProfile(payload.soulProfile, currentSoul);
        setParts.push('soul_profile_json = ?');
        setVals.push(JSON.stringify(mergedSoul));
      }

      setParts.push('updated_at = ?');
      setVals.push(nowIso);

      ctx.db
        .prepare(`UPDATE submissions SET ${setParts.join(', ')} WHERE id = ?`)
        .run(...setVals, subId);

      // Promote pending_showcase photos to showcase
      if (photoIds.length > 0) {
        const sortRow = ctx.db
          .prepare(
            `SELECT COALESCE(MAX(sort_order), -1) AS max_sort
             FROM submission_photos
             WHERE submission_id = ? AND photo_type = 'showcase'`
          )
          .get(subId) as { max_sort: number };
        let nextSort = Number(sortRow?.max_sort ?? -1) + 1;

        const promoteStmt = ctx.db.prepare(
          `UPDATE submission_photos
           SET photo_type = 'showcase', sort_order = ?
           WHERE id = ? AND submission_id = ? AND photo_type = 'pending_showcase'`
        );
        for (const pid of photoIds) {
          promoteStmt.run(nextSort++, pid, subId);
        }
      }

      ctx.db
        .prepare(
          `UPDATE profile_change_requests
           SET status = 'approved', review_note = ?, reviewed_by_user_id = ?, reviewed_at = ?
           WHERE id = ?`
        )
        .run(reviewNote, Number(operator.id), nowIso, requestId);

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'profile_change_review', NULL, NULL, ?, ?, ?)`
        )
        .run(
          subId,
          Number(operator.id),
          `${roleLabel} ${operator.display_name} 审核通过嘉宾资料修改申请 #${requestId}（字段 ${Object.keys(payload).length} 项，公开照 ${photoIds.length} 张）${reviewNote ? `；备注：${reviewNote}` : ''}`,
          nowIso
        );
    } else {
      // action === 'reject'
      if (photoIds.length > 0) {
        const placeholders = photoIds.map(() => '?').join(',');
        const pendingRows = ctx.db
          .prepare(
            `SELECT id, orig_path, thumb_path
             FROM submission_photos
             WHERE id IN (${placeholders})
               AND submission_id = ?
               AND photo_type = 'pending_showcase'`
          )
          .all(...photoIds, subId) as Array<{
          id: string;
          orig_path: string;
          thumb_path: string;
        }>;

        for (const pr of pendingRows) {
          filesToDeleteAfterReject.push({
            orig_path: String(pr.orig_path),
            thumb_path: String(pr.thumb_path),
          });
        }

        ctx.db
          .prepare(
            `DELETE FROM submission_photos
             WHERE id IN (${placeholders})
               AND submission_id = ?
               AND photo_type = 'pending_showcase'`
          )
          .run(...photoIds, subId);
      }

      ctx.db
        .prepare(
          `UPDATE profile_change_requests
           SET status = 'rejected', review_note = ?, reviewed_by_user_id = ?, reviewed_at = ?
           WHERE id = ?`
        )
        .run(reviewNote, Number(operator.id), nowIso, requestId);

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'profile_change_review', NULL, NULL, ?, ?, ?)`
        )
        .run(
          subId,
          Number(operator.id),
          `${roleLabel} ${operator.display_name} 驳回嘉宾资料修改申请 #${requestId}${reviewNote ? `；原因：${reviewNote}` : ''}`,
          nowIso
        );
    }
  });

  // Unlink rejected physical photo files after transaction commit
  for (const f of filesToDeleteAfterReject) {
    try {
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, f.orig_path));
      safeUnlinkFile(resolveUploadPath(ctx.config.uploadsDir, f.thumb_path));
    } catch {
      // ignore unlink error
    }
  }

  const updated = ctx.db
    .prepare(`${SELECT_SQL} WHERE pcr.id = ?`)
    .get(requestId) as unknown as ProfileChangeRequestRow;

  return mapProfileChangeRow(updated, true);
}
