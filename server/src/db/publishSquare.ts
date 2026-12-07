import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AppContext } from '../context.js';
import type {
  AdoptShowcasePhotoResult,
  BatchPublishResult,
  SubmissionStatus,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';
import { withTransaction } from './index.js';
import { mapPhotoRow } from './mappers.js';
import { getSystemSettings } from './settings.js';
import { getSubmissionDetailById } from './submissions.js';

interface PhotoDbRow {
  id: string;
  submission_id?: number;
  photo_type: string;
  orig_path: string;
  thumb_path: string;
  size_bytes: number;
  mime_type: string;
  sort_order: number;
  created_at: string;
}

interface CopiedPhotoFiles {
  newPhotoId: string;
  origRelPath: string;
  thumbRelPath: string;
  destOrigAbs: string;
  destThumbAbs: string;
  sizeBytes: number;
  mimeType: string;
}

export interface BatchPublishInput {
  submissionIds: unknown;
  visible: unknown;
  adoptRawPhotoIfEmpty?: unknown;
  isFeatured?: unknown;
}

function cleanupCopiedFiles(copied: CopiedPhotoFiles): void {
  safeUnlinkFile(copied.destOrigAbs);
  safeUnlinkFile(copied.destThumbAbs);
}

function copyPhotoFilesOnDisk(uploadsDir: string, source: PhotoDbRow): CopiedPhotoFiles {
  const srcOrigAbs = resolveUploadPath(uploadsDir, String(source.orig_path));
  const srcThumbAbs = resolveUploadPath(uploadsDir, String(source.thumb_path));

  if (!fs.existsSync(srcOrigAbs) || !fs.existsSync(srcThumbAbs)) {
    throw new AppError(404, 'PHOTO_FILE_NOT_FOUND', '原始照片文件不存在，无法采纳为对外展示照');
  }

  const now = new Date();
  const monthFolder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const targetDir = resolveUploadPath(uploadsDir, monthFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  const newPhotoId = crypto.randomUUID().replace(/-/g, '');
  const origRelPath = `${monthFolder}/orig_${newPhotoId}.webp`;
  const thumbRelPath = `${monthFolder}/thumb_${newPhotoId}.webp`;
  const destOrigAbs = resolveUploadPath(uploadsDir, origRelPath);
  const destThumbAbs = resolveUploadPath(uploadsDir, thumbRelPath);

  try {
    fs.copyFileSync(srcOrigAbs, destOrigAbs);
    fs.copyFileSync(srcThumbAbs, destThumbAbs);
  } catch (err) {
    safeUnlinkFile(destOrigAbs);
    safeUnlinkFile(destThumbAbs);
    throw err;
  }

  const sizeBytes = fs.statSync(destOrigAbs).size + fs.statSync(destThumbAbs).size;

  return {
    newPhotoId,
    origRelPath,
    thumbRelPath,
    destOrigAbs,
    destThumbAbs,
    sizeBytes,
    mimeType: String(source.mime_type || 'image/webp'),
  };
}

export function adoptRawPhotoAsShowcase(
  ctx: AppContext,
  submissionId: number,
  photoId: string,
  operatorUser: UserRow,
  requireOwnership = false
): AdoptShowcasePhotoResult {
  const cleanPhotoId = (photoId || '').trim();
  if (!cleanPhotoId) {
    throw new AppError(400, 'INVALID_PHOTO_ID', '无效的照片 ID');
  }

  const detail = getSubmissionDetailById(ctx.db, submissionId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }

  const mustOwn = requireOwnership || operatorUser.role !== 'admin';
  if (mustOwn && Number(detail.row.owner_matchmaker_id) !== Number(operatorUser.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权操作其他红娘名下客户的照片');
  }

  const sourcePhoto = ctx.db
    .prepare(
      `SELECT id, photo_type, orig_path, thumb_path, size_bytes, mime_type, sort_order, created_at
       FROM submission_photos
       WHERE id = ? AND submission_id = ?`
    )
    .get(cleanPhotoId, submissionId) as PhotoDbRow | undefined;

  if (!sourcePhoto) {
    throw new AppError(404, 'PHOTO_NOT_FOUND', '未找到该客户下的指定照片');
  }

  if (sourcePhoto.photo_type === 'showcase') {
    return {
      ok: true,
      photo: mapPhotoRow(sourcePhoto),
      alreadyShowcase: true,
    };
  }

  const settings = getSystemSettings(ctx.db, ctx.config);
  const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
  if (storage.level === 'blocked') {
    throw new AppError(
      507,
      'STORAGE_FULL_BLOCKED',
      '服务器存储空间已达熔断阈值，暂停生成对外展示照，请联系管理员清理存储'
    );
  }

  const preCount = ctx.db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submission_photos
       WHERE submission_id = ? AND photo_type = 'showcase'`
    )
    .get(submissionId) as { cnt: number };

  if (Number(preCount?.cnt ?? 0) >= settings.maxPhotos) {
    throw new AppError(
      400,
      'TOO_MANY_PHOTOS',
      `最多只能拥有 ${settings.maxPhotos} 张对外展示照`
    );
  }

  const copied = copyPhotoFilesOnDisk(ctx.config.uploadsDir, sourcePhoto);
  const nowIso = new Date().toISOString();

  try {
    const nextSortOrder = withTransaction(ctx.db, () => {
      const latestCount = ctx.db
        .prepare(
          `SELECT COUNT(*) AS cnt, COALESCE(MAX(sort_order), -1) AS max_sort
           FROM submission_photos
           WHERE submission_id = ? AND photo_type = 'showcase'`
        )
        .get(submissionId) as { cnt: number; max_sort: number };

      if (Number(latestCount?.cnt ?? 0) >= settings.maxPhotos) {
        throw new AppError(
          400,
          'TOO_MANY_PHOTOS',
          `最多只能拥有 ${settings.maxPhotos} 张对外展示照`
        );
      }

      const sortOrder = Number(latestCount?.max_sort ?? -1) + 1;

      ctx.db
        .prepare(
          `INSERT INTO submission_photos (
             id, submission_id, upload_token, photo_type, orig_path, thumb_path,
             size_bytes, mime_type, sort_order, created_at
           ) VALUES (?, ?, NULL, 'showcase', ?, ?, ?, ?, ?, ?)`
        )
        .run(
          copied.newPhotoId,
          submissionId,
          copied.origRelPath,
          copied.thumbRelPath,
          copied.sizeBytes,
          copied.mimeType,
          sortOrder,
          nowIso
        );

      ctx.db.prepare(`UPDATE submissions SET updated_at = ? WHERE id = ?`).run(nowIso, submissionId);

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
        )
        .run(
          submissionId,
          Number(operatorUser.id),
          '采纳客户原始照片为对外公开展示照',
          nowIso
        );

      return sortOrder;
    });

    return {
      ok: true,
      photo: {
        id: copied.newPhotoId,
        photoType: 'showcase',
        sizeBytes: copied.sizeBytes,
        sortOrder: nextSortOrder,
        createdAt: nowIso,
      },
    };
  } catch (err) {
    cleanupCopiedFiles(copied);
    throw err;
  }
}

export function batchPublishToSquare(
  ctx: AppContext,
  input: BatchPublishInput,
  operatorUser: UserRow,
  requireOwnership = false
): BatchPublishResult {
  if (!Array.isArray(input.submissionIds)) {
    throw new AppError(400, 'INVALID_SUBMISSION_IDS', '请选择至少 1 条要操作的客户记录');
  }

  const uniqueIds: number[] = [];
  const seen = new Set<number>();
  for (const raw of input.submissionIds) {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
      throw new AppError(400, 'INVALID_SUBMISSION_IDS', 'submissionIds 必须为正整数数组');
    }
    if (!seen.has(raw)) {
      seen.add(raw);
      uniqueIds.push(raw);
    }
  }

  if (uniqueIds.length < 1 || uniqueIds.length > 100) {
    throw new AppError(400, 'INVALID_SUBMISSION_IDS', '单次批量发布仅支持 1~100 条记录');
  }

  if (typeof input.visible !== 'boolean') {
    throw new AppError(400, 'INVALID_VISIBLE', 'visible 必须为布尔值');
  }

  if (
    input.isFeatured !== undefined &&
    input.isFeatured !== null &&
    typeof input.isFeatured !== 'boolean'
  ) {
    throw new AppError(400, 'INVALID_FEATURED', 'isFeatured 必须为布尔值');
  }

  const visible = input.visible;
  const hasFeaturedUpdate = typeof input.isFeatured === 'boolean';
  const featuredInt = input.isFeatured === true ? 1 : 0;
  const adoptRawPhotoIfEmpty = input.adoptRawPhotoIfEmpty === true;
  const mustOwn = requireOwnership || operatorUser.role !== 'admin';

  const placeholders = uniqueIds.map(() => '?').join(',');
  const preRows = ctx.db
    .prepare(
      `SELECT id, owner_matchmaker_id, status, is_paired
       FROM submissions
       WHERE id IN (${placeholders})`
    )
    .all(...uniqueIds) as Array<{
    id: number;
    owner_matchmaker_id: number;
    status: SubmissionStatus;
    is_paired: number;
  }>;

  const preRowById = new Map<number, (typeof preRows)[number]>();
  for (const r of preRows) {
    preRowById.set(Number(r.id), r);
  }

  const eligibleIds: number[] = [];
  for (const subId of uniqueIds) {
    const row = preRowById.get(subId);
    if (!row || row.status === 'invalid') {
      continue;
    }
    if (visible && Number(row.is_paired ?? 0) === 1) {
      continue;
    }
    if (mustOwn && Number(row.owner_matchmaker_id) !== Number(operatorUser.id)) {
      continue;
    }
    eligibleIds.push(subId);
  }

  const preparedCopies = new Map<number, CopiedPhotoFiles>();

  try {
    // Only check storage & copy raw photos if visible && adoptRawPhotoIfEmpty actually needs file copies
    if (visible && adoptRawPhotoIfEmpty && eligibleIds.length > 0) {
      const settings = getSystemSettings(ctx.db, ctx.config);
      if (settings.maxPhotos >= 1) {
        const eligPlaceholders = eligibleIds.map(() => '?').join(',');
        const showcaseRows = ctx.db
          .prepare(
            `SELECT submission_id, COUNT(*) AS cnt
             FROM submission_photos
             WHERE submission_id IN (${eligPlaceholders})
               AND photo_type = 'showcase'
             GROUP BY submission_id`
          )
          .all(...eligibleIds) as Array<{ submission_id: number; cnt: number }>;

        const showcaseCountBySub = new Map<number, number>();
        for (const r of showcaseRows) {
          showcaseCountBySub.set(Number(r.submission_id), Number(r.cnt));
        }

        const needPhotoSubIds = eligibleIds.filter((id) => (showcaseCountBySub.get(id) ?? 0) === 0);

        if (needPhotoSubIds.length > 0) {
          const needPlaceholders = needPhotoSubIds.map(() => '?').join(',');
          const rawRows = ctx.db
            .prepare(
              `SELECT id, submission_id, photo_type, orig_path, thumb_path, size_bytes, mime_type, sort_order, created_at
               FROM submission_photos
               WHERE submission_id IN (${needPlaceholders})
                 AND photo_type = 'raw'
               ORDER BY submission_id ASC, sort_order ASC, created_at ASC`
            )
            .all(...needPhotoSubIds) as unknown as PhotoDbRow[];

          const firstRawBySub = new Map<number, PhotoDbRow>();
          for (const r of rawRows) {
            const sid = Number(r.submission_id);
            if (!firstRawBySub.has(sid)) {
              firstRawBySub.set(sid, r);
            }
          }

          if (firstRawBySub.size > 0) {
            const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
            if (storage.level !== 'blocked') {
              for (const [subId, rawPhoto] of firstRawBySub.entries()) {
                try {
                  const copied = copyPhotoFilesOnDisk(ctx.config.uploadsDir, rawPhoto);
                  preparedCopies.set(subId, copied);
                } catch (copyErr) {
                  // Skip missing raw file for this individual submission without breaking batch publish
                  if (copyErr instanceof AppError && copyErr.code === 'PHOTO_FILE_NOT_FOUND') {
                    continue;
                  }
                  throw copyErr;
                }
              }
            }
          }
        }
      }
    }

    const nowIso = new Date().toISOString();
    const updatedIds: number[] = [];
    const committedPhotoSubIds = new Set<number>();
    let adoptedPhotoCount = 0;

    withTransaction(ctx.db, () => {
      const txRows = ctx.db
        .prepare(
          `SELECT id, owner_matchmaker_id, status, is_paired
           FROM submissions
           WHERE id IN (${placeholders})`
        )
        .all(...uniqueIds) as Array<{
        id: number;
        owner_matchmaker_id: number;
        status: SubmissionStatus;
        is_paired: number;
      }>;

      const txRowById = new Map<number, (typeof txRows)[number]>();
      for (const r of txRows) {
        txRowById.set(Number(r.id), r);
      }

      const updateVisStmt = ctx.db.prepare(
        `UPDATE submissions
         SET guest_public_visible = ?, updated_at = ?
         WHERE id = ?`
      );

      const updateVisAndFeaturedStmt = ctx.db.prepare(
        `UPDATE submissions
         SET guest_public_visible = ?, is_featured = ?, updated_at = ?
         WHERE id = ?`
      );

      const countShowcaseStmt = ctx.db.prepare(
        `SELECT COUNT(*) AS cnt
         FROM submission_photos
         WHERE submission_id = ? AND photo_type = 'showcase'`
      );

      const insertShowcaseStmt = ctx.db.prepare(
        `INSERT INTO submission_photos (
           id, submission_id, upload_token, photo_type, orig_path, thumb_path,
           size_bytes, mime_type, sort_order, created_at
         ) VALUES (?, ?, NULL, 'showcase', ?, ?, ?, ?, 0, ?)`
      );

      for (const subId of uniqueIds) {
        const row = txRowById.get(subId);
        if (!row || row.status === 'invalid') {
          continue;
        }
        if (visible && Number(row.is_paired ?? 0) === 1) {
          continue;
        }
        if (mustOwn && Number(row.owner_matchmaker_id) !== Number(operatorUser.id)) {
          continue;
        }

        if (hasFeaturedUpdate) {
          updateVisAndFeaturedStmt.run(visible ? 1 : 0, featuredInt, nowIso, subId);
        } else {
          updateVisStmt.run(visible ? 1 : 0, nowIso, subId);
        }
        updatedIds.push(subId);

        if (visible && adoptRawPhotoIfEmpty) {
          const copied = preparedCopies.get(subId);
          if (copied) {
            const scRow = countShowcaseStmt.get(subId) as { cnt: number };
            if (Number(scRow?.cnt ?? 0) === 0) {
              insertShowcaseStmt.run(
                copied.newPhotoId,
                subId,
                copied.origRelPath,
                copied.thumbRelPath,
                copied.sizeBytes,
                copied.mimeType,
                nowIso
              );
              committedPhotoSubIds.add(subId);
              adoptedPhotoCount += 1;
            }
          }
        }
      }

      if (updatedIds.length > 0) {
        const roleLabel = operatorUser.role === 'admin' ? '管理员' : '红娘';
        const actionLabel = visible ? '批量发布至嘉宾广场' : '批量下架嘉宾广场展示';
        const featuredNote = hasFeaturedUpdate
          ? featuredInt === 1
            ? '，并设为红娘精选'
            : '，并取消红娘精选'
          : '';
        const photoNote =
          adoptedPhotoCount > 0 ? `，自动采纳原始照为展示照 ${adoptedPhotoCount} 张` : '';
        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
          )
          .run(
            updatedIds.length === 1 ? updatedIds[0] : null,
            Number(operatorUser.id),
            `${roleLabel} ${operatorUser.display_name} ${actionLabel} ${updatedIds.length} 人${featuredNote}${photoNote}`,
            nowIso
          );
      }
    });

    // Clean up any prepared file copies that were not committed (e.g. concurrent showcase upload)
    for (const [subId, copied] of preparedCopies.entries()) {
      if (!committedPhotoSubIds.has(subId)) {
        cleanupCopiedFiles(copied);
      }
    }

    return {
      ok: true,
      updatedCount: updatedIds.length,
      skippedCount: uniqueIds.length - updatedIds.length,
      adoptedPhotoCount,
      updatedIds,
    };
  } catch (err) {
    for (const copied of preparedCopies.values()) {
      cleanupCopiedFiles(copied);
    }
    throw err;
  }
}
