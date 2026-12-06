import type { FastifyRequest } from 'fastify';
import type { AppContext } from '../context.js';
import type {
  FollowupCategory,
  FollowupItem,
  FollowupRow,
  SubmissionItem,
  SubmissionPhotoMeta,
  UserRow,
} from '../types.js';
import { encryptPii, hmacHash, maskIdCard, maskPhone } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { calculateAge, isValidCalendarDate, validateChineseIdCard } from '../utils/idcard.js';
import { processUploadedPhoto, resolveUploadPath, safeUnlinkFile } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';
import { withTransaction } from './index.js';
import { mapFollowupRow } from './mappers.js';
import { getSystemSettings } from './settings.js';
import { getSubmissionDetailById, VALID_FOLLOWUP_CATEGORIES } from './submissions.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PHONE_REGEX = /^1[3-9]\d{9}$/;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) return Number.NaN;
  return n;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function validateCalendarDateString(raw: string, errCode: string, label: string): {
  y: number;
  m: number;
  d: number;
} {
  const match = raw.match(DATE_REGEX);
  if (!match) {
    throw new AppError(400, errCode, `${label}格式须为 YYYY-MM-DD`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!isValidCalendarDate(y, m, d)) {
    throw new AppError(400, errCode, `${label}不是有效的日历日期`);
  }
  return { y, m, d };
}

export function parseSubmissionIdParam(raw: string): number {
  const subId = Number.parseInt(raw, 10);
  if (!Number.isInteger(subId) || subId <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
  }
  return subId;
}

export interface ProfileEditOptions {
  requireOwnership: boolean;
  includeOwnershipLogs: boolean;
}

export function updateSubmissionProfile(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  options: ProfileEditOptions
): SubmissionItem {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  const row = detail.row;

  if (options.requireOwnership && Number(row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权编辑其他红娘名下的客户资料');
  }

  const changedLabels: string[] = [];

  // 1. fullName
  let nextFullName = String(row.full_name);
  if (payload.fullName !== undefined) {
    const candidate = sanitizeText(payload.fullName, 30);
    if (candidate.length < 2 || candidate.length > 30) {
      throw new AppError(400, 'INVALID_FULL_NAME', '请输入真实姓名（2~30个字符）');
    }
    if (candidate !== nextFullName) {
      changedLabels.push('姓名');
    }
    nextFullName = candidate;
  }

  // 2. gender
  let nextGender: 'male' | 'female' = row.gender;
  if (payload.gender !== undefined) {
    if (payload.gender !== 'male' && payload.gender !== 'female') {
      throw new AppError(400, 'INVALID_GENDER', '请选择有效的性别');
    }
    if (payload.gender !== nextGender) {
      changedLabels.push('性别');
    }
    nextGender = payload.gender;
  }

  // 3. phone (optional; empty string means unchanged)
  const oldPhoneHash = String(row.phone_hash);
  let nextPhoneEnc = String(row.phone_enc);
  let nextPhoneMasked = String(row.phone_masked);
  let nextPhoneHash = oldPhoneHash;
  let phoneChanged = false;

  if (payload.phone !== undefined) {
    if (typeof payload.phone !== 'string') {
      throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
    }
    const rawPhone = payload.phone.replace(/\s+/g, '');
    if (rawPhone.length > 0) {
      if (!PHONE_REGEX.test(rawPhone)) {
        throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
      }
      const candidateHash = hmacHash(rawPhone, ctx.config.dataHashPepper, 'phone');
      if (candidateHash !== oldPhoneHash) {
        nextPhoneEnc = encryptPii(rawPhone, ctx.config.dataEncryptionKey);
        nextPhoneMasked = maskPhone(rawPhone);
        nextPhoneHash = candidateHash;
        phoneChanged = true;
        changedLabels.push('手机号');
      }
    }
  }

  // 4. birthYear / birthDate / age + idCard (with GB 11643-1999 check & auto-fill)
  const currentYear = new Date().getFullYear();
  let nextBirthYear: number | null =
    row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null;
  let nextBirthDate = String(row.birth_date ?? '');
  let nextAge: number | null =
    row.age !== null && row.age !== undefined ? Number(row.age) : null;

  const oldBirthYear = nextBirthYear;
  const oldBirthDate = nextBirthDate;

  const birthYearProvided = payload.birthYear !== undefined;
  const birthDateProvided = payload.birthDate !== undefined;

  if (birthYearProvided) {
    const parsed = parseOptionalInt(payload.birthYear);
    if (Number.isNaN(parsed)) {
      throw new AppError(400, 'INVALID_BIRTH_YEAR', '出生年份格式不正确');
    }
    if (parsed !== null && (parsed < 1940 || parsed > currentYear - 18)) {
      throw new AppError(
        400,
        'INVALID_BIRTH_YEAR',
        `出生年份须在 1940~${currentYear - 18} 之间（须年满18周岁）`
      );
    }
    nextBirthYear = parsed;
  }

  if (birthDateProvided) {
    if (payload.birthDate === null || payload.birthDate === '') {
      nextBirthDate = '';
    } else if (typeof payload.birthDate === 'string') {
      const trimmed = payload.birthDate.trim();
      if (trimmed === '') {
        nextBirthDate = '';
      } else {
        const { y, m, d } = validateCalendarDateString(trimmed, 'INVALID_BIRTH_DATE', '出生日期');
        const computedAge = calculateAge(y, m, d);
        if (computedAge < 18 || computedAge > 100) {
          throw new AppError(400, 'INVALID_AGE', '登记人年龄须在 18~100 周岁之间');
        }
        nextBirthDate = trimmed;
        if (!birthYearProvided || nextBirthYear === null) {
          nextBirthYear = y;
        }
        nextAge = computedAge;
      }
    } else {
      throw new AppError(400, 'INVALID_BIRTH_DATE', '出生日期格式须为 YYYY-MM-DD');
    }
  }

  let nextIdCardEnc = String(row.id_card_enc ?? '');
  let nextIdCardMasked = String(row.id_card_masked ?? '');
  let nextIdCardHash = String(row.id_card_hash ?? '');
  let nextIdCardVerified = Number(row.id_card_verified_format ?? 0);
  let nextIdCardRegion = String(row.id_card_region ?? '');
  let idCardUpdated = false;

  if (payload.clearIdCard === true) {
    if (nextIdCardHash !== '' || nextIdCardEnc !== '') {
      changedLabels.push('身份证号');
    }
    nextIdCardEnc = '';
    nextIdCardMasked = '';
    nextIdCardHash = '';
    nextIdCardVerified = 0;
    nextIdCardRegion = '';
  } else if (payload.idCard !== undefined) {
    if (typeof payload.idCard !== 'string') {
      throw new AppError(400, 'INVALID_ID_CARD', '身份证号格式不正确');
    }
    const rawIdCard = payload.idCard.trim();
    if (rawIdCard.length > 0) {
      const check = validateChineseIdCard(rawIdCard);
      if (!check.valid) {
        throw new AppError(400, 'INVALID_ID_CARD', check.error);
      }
      const candidateHash = hmacHash(check.normalized, ctx.config.dataHashPepper, 'idcard');
      if (candidateHash !== nextIdCardHash || nextIdCardVerified !== 1) {
        changedLabels.push('身份证号');
      }
      nextIdCardEnc = encryptPii(check.normalized, ctx.config.dataEncryptionKey);
      nextIdCardMasked = maskIdCard(check.normalized);
      nextIdCardHash = candidateHash;
      nextIdCardVerified = 1;
      nextIdCardRegion = check.region;
      idCardUpdated = true;

      // Auto-fill missing birthDate / birthYear / age from ID card
      if (!nextBirthDate) {
        nextBirthDate = check.birthDate;
      }
      if (nextBirthYear === null) {
        nextBirthYear = check.birthYear;
      }
      if (nextAge === null) {
        nextAge = check.age;
      }
    }
  }

  // Reconcile age when birthDate or birthYear changed
  if (nextBirthDate) {
    const match = nextBirthDate.match(DATE_REGEX);
    if (match && (birthDateProvided || nextAge === null || idCardUpdated)) {
      nextAge = calculateAge(Number(match[1]), Number(match[2]), Number(match[3]));
    }
  } else if (nextBirthYear !== null) {
    if (birthYearProvided || birthDateProvided || nextAge === null) {
      nextAge = currentYear - nextBirthYear;
    }
  } else if (birthYearProvided || birthDateProvided) {
    nextAge = null;
  }

  if (nextBirthYear !== oldBirthYear) {
    changedLabels.push('出生年份');
  }
  if (nextBirthDate !== oldBirthDate) {
    changedLabels.push('出生日期');
  }

  // 5. heightCm & weightKg
  let nextHeightCm: number | null =
    row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null;
  if (payload.heightCm !== undefined) {
    const parsed = parseOptionalInt(payload.heightCm);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 120 || parsed > 230))) {
      throw new AppError(400, 'INVALID_HEIGHT', '身高须为 120~230 cm 之间的整数');
    }
    if (parsed !== nextHeightCm) {
      changedLabels.push('身高');
    }
    nextHeightCm = parsed;
  }

  let nextWeightKg: number | null =
    row.weight_kg !== null && row.weight_kg !== undefined ? Number(row.weight_kg) : null;
  if (payload.weightKg !== undefined) {
    const parsed = parseOptionalInt(payload.weightKg);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 30 || parsed > 200))) {
      throw new AppError(400, 'INVALID_WEIGHT', '体重须为 30~200 kg 之间的整数');
    }
    if (parsed !== nextWeightKg) {
      changedLabels.push('体重');
    }
    nextWeightKg = parsed;
  }

  // 6. Text profile fields
  const updateStr = (
    rawVal: unknown,
    currentVal: string,
    maxLen: number,
    label: string
  ): string => {
    if (rawVal === undefined) return currentVal;
    const next = rawVal === null ? '' : sanitizeText(rawVal, maxLen);
    if (next !== currentVal) {
      changedLabels.push(label);
    }
    return next;
  };

  const nextWechat = updateStr(payload.wechat, String(row.wechat ?? ''), 64, '微信号');
  const nextEducation = updateStr(payload.education, String(row.education ?? ''), 32, '学历');
  const nextOccupation = updateStr(payload.occupation, String(row.occupation ?? ''), 64, '职业');
  const nextAnnualIncome = updateStr(
    payload.annualIncome,
    String(row.annual_income ?? ''),
    32,
    '年收入'
  );
  const nextMaritalStatus = updateStr(
    payload.maritalStatus,
    String(row.marital_status ?? ''),
    32,
    '婚姻状况'
  );
  const nextCity = updateStr(payload.city, String(row.city ?? ''), 64, '现居城市');
  const nextHousingStatus = updateStr(
    payload.housingStatus,
    String(row.housing_status ?? ''),
    32,
    '房产情况'
  );
  const nextCarStatus = updateStr(payload.carStatus, String(row.car_status ?? ''), 32, '车辆情况');
  const nextPartnerExpectation = updateStr(
    payload.partnerExpectation,
    String(row.partner_expectation ?? ''),
    1000,
    '择偶期望'
  );
  const nextGuestNickname = updateStr(
    payload.guestNickname,
    String(row.guest_nickname ?? ''),
    40,
    '嘉宾展示昵称'
  );

  // 7. guestPublicVisible
  let nextGuestPublicVisible = Number(row.guest_public_visible ?? 0);
  if (payload.guestPublicVisible !== undefined) {
    const candidate = Boolean(payload.guestPublicVisible) ? 1 : 0;
    if (candidate !== nextGuestPublicVisible) {
      changedLabels.push('嘉宾展示开关');
    }
    nextGuestPublicVisible = candidate;
  }

  // 8. guestTags
  let nextGuestTagsJson = String(row.guest_tags_json ?? '[]');
  if (payload.guestTags !== undefined) {
    if (!Array.isArray(payload.guestTags)) {
      throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签必须为字符串数组');
    }
    const cleanTags: string[] = [];
    const seen = new Set<string>();
    for (const rawTag of payload.guestTags) {
      if (typeof rawTag !== 'string') {
        throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签内容必须为文本');
      }
      const trimmed = rawTag.trim();
      if (!trimmed) continue;
      if (trimmed.length > 16) {
        throw new AppError(400, 'INVALID_GUEST_TAGS', '单个嘉宾标签长度不能超过 16 个字符');
      }
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        cleanTags.push(trimmed);
      }
    }
    if (cleanTags.length > 10) {
      throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签最多只能设置 10 个');
    }
    const serialized = JSON.stringify(cleanTags);
    if (serialized !== nextGuestTagsJson) {
      changedLabels.push('嘉宾标签');
    }
    nextGuestTagsJson = serialized;
  }

  // 9. nextFollowUpAt
  let nextFollowUpAt = String(row.next_follow_up_at ?? '');
  if (payload.nextFollowUpAt !== undefined) {
    if (payload.nextFollowUpAt === null || payload.nextFollowUpAt === '') {
      if (nextFollowUpAt !== '') {
        changedLabels.push('下次跟进日期');
      }
      nextFollowUpAt = '';
    } else if (typeof payload.nextFollowUpAt === 'string') {
      const trimmed = payload.nextFollowUpAt.trim();
      if (trimmed === '') {
        if (nextFollowUpAt !== '') {
          changedLabels.push('下次跟进日期');
        }
        nextFollowUpAt = '';
      } else {
        validateCalendarDateString(trimmed, 'INVALID_FOLLOWUP_DATE', '下次跟进日期');
        if (trimmed !== nextFollowUpAt) {
          changedLabels.push('下次跟进日期');
        }
        nextFollowUpAt = trimmed;
      }
    } else {
      throw new AppError(400, 'INVALID_FOLLOWUP_DATE', '下次跟进日期格式须为 YYYY-MM-DD');
    }
  }

  const nowIso = new Date().toISOString();
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';
  const reason =
    changedLabels.length > 0
      ? `${roleLabel} ${operator.display_name} 补录/修改档案：${changedLabels.join('、')}`
      : `${roleLabel} ${operator.display_name} 保存客户档案`;

  withTransaction(ctx.db, () => {
    ctx.db
      .prepare(
        `UPDATE submissions
         SET full_name = ?,
             gender = ?,
             birth_year = ?,
             birth_date = ?,
             age = ?,
             phone_enc = ?,
             phone_masked = ?,
             phone_hash = ?,
             wechat = ?,
             id_card_enc = ?,
             id_card_masked = ?,
             id_card_hash = ?,
             id_card_verified_format = ?,
             id_card_region = ?,
             height_cm = ?,
             weight_kg = ?,
             education = ?,
             occupation = ?,
             annual_income = ?,
             marital_status = ?,
             city = ?,
             housing_status = ?,
             car_status = ?,
             guest_public_visible = ?,
             guest_nickname = ?,
             guest_tags_json = ?,
             next_follow_up_at = ?,
             partner_expectation = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextFullName,
        nextGender,
        nextBirthYear,
        nextBirthDate,
        nextAge,
        nextPhoneEnc,
        nextPhoneMasked,
        nextPhoneHash,
        nextWechat,
        nextIdCardEnc,
        nextIdCardMasked,
        nextIdCardHash,
        nextIdCardVerified,
        nextIdCardRegion,
        nextHeightCm,
        nextWeightKg,
        nextEducation,
        nextOccupation,
        nextAnnualIncome,
        nextMaritalStatus,
        nextCity,
        nextHousingStatus,
        nextCarStatus,
        nextGuestPublicVisible,
        nextGuestNickname,
        nextGuestTagsJson,
        nextFollowUpAt,
        nextPartnerExpectation,
        nowIso,
        subId
      );

    // Safely sync attribution_fingerprints without breaking existing locks or unique constraints
    if (phoneChanged) {
      const existingNewFp = ctx.db
        .prepare(`SELECT id FROM attribution_fingerprints WHERE phone_hash = ?`)
        .get(nextPhoneHash) as { id: number } | undefined;

      if (!existingNewFp) {
        const otherUsingOld = ctx.db
          .prepare(`SELECT 1 FROM submissions WHERE phone_hash = ? AND id != ? LIMIT 1`)
          .get(oldPhoneHash, subId);

        const oldFp = ctx.db
          .prepare(`SELECT id, owner_matchmaker_id FROM attribution_fingerprints WHERE phone_hash = ?`)
          .get(oldPhoneHash) as { id: number; owner_matchmaker_id: number } | undefined;

        if (!otherUsingOld && oldFp && Number(oldFp.owner_matchmaker_id) === Number(row.owner_matchmaker_id)) {
          ctx.db
            .prepare(
              `UPDATE attribution_fingerprints
               SET phone_hash = ?,
                   id_card_hash = CASE WHEN COALESCE(id_card_hash, '') = '' AND ? != '' THEN ? ELSE id_card_hash END,
                   updated_at = ?
               WHERE id = ?`
            )
            .run(nextPhoneHash, nextIdCardHash, nextIdCardHash, nowIso, Number(oldFp.id));
        } else {
          ctx.db
            .prepare(
              `INSERT OR IGNORE INTO attribution_fingerprints (
                 phone_hash, id_card_hash, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(
              nextPhoneHash,
              nextIdCardHash,
              Number(row.owner_matchmaker_id),
              String(row.created_at),
              String(row.locked_until),
              nowIso
            );
        }
      }
    }

    if (idCardUpdated && nextIdCardHash !== '') {
      ctx.db
        .prepare(
          `UPDATE attribution_fingerprints
           SET id_card_hash = ?, updated_at = ?
           WHERE phone_hash = ? AND COALESCE(id_card_hash, '') = ''`
        )
        .run(nextIdCardHash, nowIso, nextPhoneHash);
    }

    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      )
      .run(subId, Number(operator.id), reason, nowIso);
  });

  const updated = getSubmissionDetailById(ctx.db, subId, options.includeOwnershipLogs)!;
  return updated.item;
}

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
       WHERE submission_id = ?`
    )
    .get(subId) as { cnt: number; max_sort: number };

  if (Number(countRow?.cnt ?? 0) >= settings.maxPhotos) {
    throw new AppError(400, 'TOO_MANY_PHOTOS', `最多只能上传 ${settings.maxPhotos} 张生活照`);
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
      // Re-check photo limit inside transaction against concurrent uploads
      const latestCount = ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM submission_photos WHERE submission_id = ?`)
        .get(subId) as { cnt: number };
      if (Number(latestCount?.cnt ?? 0) >= settings.maxPhotos) {
        throw new AppError(400, 'TOO_MANY_PHOTOS', `最多只能上传 ${settings.maxPhotos} 张生活照`);
      }

      ctx.db
        .prepare(
          `INSERT INTO submission_photos (
             id, submission_id, upload_token, orig_path, thumb_path,
             size_bytes, mime_type, sort_order, created_at
           ) VALUES (?, ?, NULL, ?, ?, ?, 'image/webp', ?, ?)`
        )
        .run(
          processed.photoId,
          subId,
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
    sizeBytes: processed.sizeBytes,
    sortOrder: nextSortOrder,
    createdAt: nowIso,
  };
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
