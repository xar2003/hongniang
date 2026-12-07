import type { DatabaseSync } from 'node:sqlite';
import type {
  ProfileChangePayload,
  ProfileChangeRequestItem,
  ProfileChangeRequestStatus,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { validateAndNormalizeSoulProfile } from '../utils/soul.js';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PENDING_SHOWCASE_PHOTOS = 5;

export const VALID_PROFILE_CHANGE_STATUSES = new Set<ProfileChangeRequestStatus>([
  'pending',
  'approved',
  'rejected',
]);

export interface ProfileChangeRequestRow {
  id: number;
  submission_id: number;
  guest_code: string;
  full_name: string;
  owner_matchmaker_id: number;
  owner_display_name: string | null;
  payload_json: string;
  uploaded_photo_ids_json: string;
  client_note: string;
  status: ProfileChangeRequestStatus;
  review_note: string;
  reviewed_by_user_id: number | null;
  reviewed_by_name: string | null;
  created_at: string;
  reviewed_at: string;
}

export const SELECT_SQL = `
  SELECT
    pcr.id,
    pcr.submission_id,
    s.guest_code,
    s.full_name,
    pcr.owner_matchmaker_id,
    ou.display_name AS owner_display_name,
    pcr.payload_json,
    pcr.uploaded_photo_ids_json,
    pcr.client_note,
    pcr.status,
    pcr.review_note,
    pcr.reviewed_by_user_id,
    ru.display_name AS reviewed_by_name,
    pcr.created_at,
    pcr.reviewed_at
  FROM profile_change_requests pcr
  INNER JOIN submissions s ON s.id = pcr.submission_id
  LEFT JOIN users ou ON ou.id = pcr.owner_matchmaker_id
  LEFT JOIN users ru ON ru.id = pcr.reviewed_by_user_id
`;

export function parsePayloadJson(raw: string | null | undefined): ProfileChangePayload {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ProfileChangePayload;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

export function parsePhotoIdsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

export function mapProfileChangeRow(
  r: ProfileChangeRequestRow,
  includeStaffFields: boolean
): ProfileChangeRequestItem {
  const item: ProfileChangeRequestItem = {
    id: Number(r.id),
    submissionId: Number(r.submission_id),
    guestCode: String(r.guest_code ?? ''),
    ownerMatchmakerId: Number(r.owner_matchmaker_id),
    payload: parsePayloadJson(r.payload_json),
    uploadedPhotoIds: parsePhotoIdsJson(r.uploaded_photo_ids_json),
    clientNote: String(r.client_note ?? ''),
    status: r.status,
    reviewNote: String(r.review_note ?? ''),
    reviewedByName: String(r.reviewed_by_name ?? ''),
    createdAt: String(r.created_at),
    reviewedAt: String(r.reviewed_at ?? ''),
  };
  if (includeStaffFields) {
    item.fullName = String(r.full_name ?? '');
    item.ownerMatchmakerName = String(r.owner_display_name ?? '');
  }
  return item;
}

export function parseProfileChangeRequestIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的资料修改申请 ID');
  }
  return id;
}

export function countPendingProfileRequests(db: DatabaseSync, ownerId?: number): number {
  const row =
    ownerId !== undefined && Number.isInteger(ownerId)
      ? (db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM profile_change_requests
             WHERE owner_matchmaker_id = ? AND status = 'pending'`
          )
          .get(ownerId) as { cnt: number } | undefined)
      : (db
          .prepare(`SELECT COUNT(*) AS cnt FROM profile_change_requests WHERE status = 'pending'`)
          .get() as { cnt: number } | undefined);
  return Number(row?.cnt ?? 0);
}

function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) return Number.NaN;
  return n;
}

export function validateAndSanitizeClientChangePayload(raw: unknown): ProfileChangePayload {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError(400, 'INVALID_PAYLOAD', '修改资料内容格式不正确');
  }
  const src = raw as Record<string, unknown>;
  const out: ProfileChangePayload = {};

  if (src.heightCm !== undefined) {
    const parsed = parseOptionalInt(src.heightCm);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 120 || parsed > 230))) {
      throw new AppError(400, 'INVALID_HEIGHT', '身高须为 120~230 cm 之间的整数');
    }
    out.heightCm = parsed;
  }

  if (src.weightKg !== undefined) {
    const parsed = parseOptionalInt(src.weightKg);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 30 || parsed > 200))) {
      throw new AppError(400, 'INVALID_WEIGHT', '体重须为 30~200 kg 之间的整数');
    }
    out.weightKg = parsed;
  }

  const strFields: Array<[keyof ProfileChangePayload, number, string]> = [
    ['education', 32, '学历'],
    ['occupation', 64, '职业'],
    ['annualIncome', 32, '年收入'],
    ['maritalStatus', 32, '婚姻状况'],
    ['city', 64, '现居城市'],
    ['housingStatus', 32, '房产情况'],
    ['carStatus', 32, '车辆情况'],
    ['partnerExpectation', 1000, '择偶期望'],
    ['guestNickname', 40, '展示昵称'],
    ['guestHonorific', 16, '称呼后缀'],
  ];

  for (const [key, maxLen, label] of strFields) {
    if (src[key] !== undefined) {
      if (src[key] === null) {
        (out as Record<string, unknown>)[key] = '';
      } else if (typeof src[key] === 'string') {
        const trimmed = src[key].trim();
        if (trimmed.length > maxLen) {
          throw new AppError(400, 'INVALID_PARAMS', `${label}长度不能超过 ${maxLen} 字`);
        }
        (out as Record<string, unknown>)[key] = trimmed;
      } else {
        throw new AppError(400, 'INVALID_PARAMS', `${label}必须为文本`);
      }
    }
  }

  if (src.guestDisplayMode !== undefined) {
    if (src.guestDisplayMode !== 'surname' && src.guestDisplayMode !== 'nickname') {
      throw new AppError(400, 'INVALID_DISPLAY_MODE', '展示称呼模式仅支持 surname 或 nickname');
    }
    out.guestDisplayMode = src.guestDisplayMode;
  }

  if (src.guestTags !== undefined) {
    if (!Array.isArray(src.guestTags)) {
      throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签必须为字符串数组');
    }
    const cleanTags: string[] = [];
    const seen = new Set<string>();
    for (const t of src.guestTags) {
      if (typeof t !== 'string') {
        throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签内容必须为文本');
      }
      const trimmed = t.trim();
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
    out.guestTags = cleanTags;
  }

  if (src.soulProfile !== undefined) {
    const normalized = validateAndNormalizeSoulProfile(src.soulProfile);
    const rawSoul = src.soulProfile as Record<string, unknown>;
    const partialSoul: ProfileChangePayload['soulProfile'] = {};
    if (rawSoul.mbti !== undefined) partialSoul.mbti = normalized.mbti;
    if (rawSoul.lifestyle !== undefined) partialSoul.lifestyle = normalized.lifestyle;
    if (rawSoul.hobbies !== undefined) partialSoul.hobbies = normalized.hobbies;
    if (rawSoul.lovePace !== undefined) partialSoul.lovePace = normalized.lovePace;
    if (rawSoul.bio !== undefined) partialSoul.bio = normalized.bio;
    if (Object.keys(partialSoul).length > 0) {
      out.soulProfile = partialSoul;
    }
  }

  return out;
}
