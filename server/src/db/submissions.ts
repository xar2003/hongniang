import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type {
  AuditAction,
  FollowupCategory,
  OwnershipLogItem,
  PaginatedResponse,
  SubmissionItem,
  SubmissionPhotoMeta,
  SubmissionRow,
  SubmissionStatus,
} from '../types.js';
import { hmacHash } from '../utils/crypto.js';
import {
  mapOwnershipLogRow,
  mapPhotoRow,
  mapSubmissionRow,
} from './mappers.js';

export const VALID_STATUSES = new Set<SubmissionStatus>([
  'new',
  'verified',
  'matched',
  'deal',
  'settled',
  'invalid',
]);

export const MATCHMAKER_ALLOWED_STATUSES = new Set<SubmissionStatus>([
  'new',
  'verified',
  'matched',
  'deal',
  'invalid',
]);

export const VALID_FOLLOWUP_CATEGORIES = new Set<FollowupCategory>([
  'contact',
  'verify',
  'match',
  'meetup',
  'deal',
  'other',
]);

export const VALID_AUDIT_ACTIONS = new Set<AuditAction>([
  'initial_bind',
  'collision_locked',
  'expired_rebind',
  'admin_reassign',
  'reveal_pii',
  'cleanup_archive',
  'edit_profile',
  'update_commission',
  'export_data',
  'reveal_limit_hit',
  'purge_submission',
  'client_pause',
  'profile_change_review',
  'update_membership',
  'board_ban',
  'board_moderate',
  'fingerprint_manage',
]);

export function getShanghaiTodayStartIso(nowMs = Date.now()): string {
  const tzOffsetMs = 8 * 60 * 60 * 1000;
  const local = new Date(nowMs + tzOffsetMs);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  return new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - tzOffsetMs).toISOString();
}

export function getShanghaiTodayDateString(nowMs = Date.now()): string {
  const tzOffsetMs = 8 * 60 * 60 * 1000;
  const local = new Date(nowMs + tzOffsetMs);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function countDueFollowUps(
  db: DatabaseSync,
  ownerId?: number,
  nowMs = Date.now()
): number {
  const todayShanghai = getShanghaiTodayDateString(nowMs);
  if (ownerId !== undefined && Number.isInteger(ownerId)) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM submissions
         WHERE owner_matchmaker_id = ?
           AND next_follow_up_at != ''
           AND next_follow_up_at <= ?
           AND status NOT IN ('settled', 'invalid')`
      )
      .get(ownerId, todayShanghai) as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submissions
       WHERE next_follow_up_at != ''
         AND next_follow_up_at <= ?
         AND status NOT IN ('settled', 'invalid')`
    )
    .get(todayShanghai) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function getTodayRevealCount(
  db: DatabaseSync,
  userId: number,
  nowMs = Date.now()
): number {
  const todayStartIso = getShanghaiTodayStartIso(nowMs);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM ownership_logs
       WHERE operator_user_id = ?
         AND action = 'reveal_pii'
         AND created_at >= ?`
    )
    .get(userId, todayStartIso) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function countExpiringSoonSubmissions(
  db: DatabaseSync,
  ownerId?: number,
  days = 7,
  nowMs = Date.now()
): number {
  const safeDays = Math.min(365, Math.max(1, Math.floor(days)));
  const nowIso = new Date(nowMs).toISOString();
  const endIso = new Date(nowMs + safeDays * 24 * 60 * 60 * 1000).toISOString();

  if (ownerId !== undefined && Number.isInteger(ownerId)) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM submissions
         WHERE owner_matchmaker_id = ?
           AND status NOT IN ('deal', 'settled', 'invalid')
           AND is_paired = 0
           AND locked_until != ''
           AND locked_until >= ?
           AND locked_until <= ?`
      )
      .get(ownerId, nowIso, endIso) as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submissions
       WHERE status NOT IN ('deal', 'settled', 'invalid')
         AND is_paired = 0
         AND locked_until != ''
         AND locked_until >= ?
         AND locked_until <= ?`
    )
    .get(nowIso, endIso) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export interface SubmissionQueryFilters {
  page?: number;
  pageSize?: number;
  ownerId?: number;
  publicPool?: boolean;
  status?: string;
  isCollision?: boolean;
  keyword?: string;
  dateFrom?: string;
  dateTo?: string;
  followUpDue?: boolean;
  expiringDays?: number;
  memberFilter?: 'active' | 'expiring' | 'expired' | 'free';
}

export function normalizeDateStart(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s}T00:00:00.000Z`;
  }
  return s;
}

export function normalizeDateEnd(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s}T23:59:59.999Z`;
  }
  return s;
}

export function querySubmissionsPaginated(
  db: DatabaseSync,
  config: AppConfig,
  filters: SubmissionQueryFilters
): PaginatedResponse<SubmissionItem> {
  const page = Math.max(1, Math.floor(Number(filters.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(filters.pageSize) || 20)));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (filters.publicPool) {
    whereClauses.push(
      `s.owner_matchmaker_id IN (SELECT id FROM users WHERE role = 'admin') AND s.status != 'invalid'`
    );
  } else if (filters.ownerId !== undefined && Number.isInteger(filters.ownerId)) {
    whereClauses.push('s.owner_matchmaker_id = ?');
    params.push(filters.ownerId);
  }

  if (filters.status && VALID_STATUSES.has(filters.status as SubmissionStatus)) {
    whereClauses.push('s.status = ?');
    params.push(filters.status);
  }

  if (filters.isCollision !== undefined) {
    whereClauses.push('s.is_collision = ?');
    params.push(filters.isCollision ? 1 : 0);
  }

  if (filters.dateFrom && filters.dateFrom.trim()) {
    whereClauses.push('s.created_at >= ?');
    params.push(normalizeDateStart(filters.dateFrom));
  }

  if (filters.dateTo && filters.dateTo.trim()) {
    whereClauses.push('s.created_at <= ?');
    params.push(normalizeDateEnd(filters.dateTo));
  }

  if (filters.followUpDue) {
    const todayShanghai = getShanghaiTodayDateString();
    whereClauses.push(
      `s.next_follow_up_at != '' AND s.next_follow_up_at <= ? AND s.status NOT IN ('settled', 'invalid')`
    );
    params.push(todayShanghai);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const hasExpiringFilter =
    filters.expiringDays !== undefined &&
    Number.isFinite(filters.expiringDays) &&
    filters.expiringDays > 0;

  if (hasExpiringFilter) {
    const safeDays = Math.min(365, Math.max(1, Math.floor(filters.expiringDays!)));
    const endIso = new Date(nowMs + safeDays * 24 * 60 * 60 * 1000).toISOString();
    whereClauses.push(
      `s.status NOT IN ('deal', 'settled', 'invalid') AND s.is_paired = 0 AND s.locked_until != '' AND s.locked_until >= ? AND s.locked_until <= ?`
    );
    params.push(nowIso, endIso);
  }

  if (filters.memberFilter === 'active') {
    whereClauses.push(
      `s.member_tier != 'free' AND (s.member_expires_at = '' OR s.member_expires_at >= ?) AND s.is_paired = 0 AND s.status != 'invalid'`
    );
    params.push(nowIso);
  } else if (filters.memberFilter === 'expiring') {
    const plus7Iso = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
    whereClauses.push(
      `s.member_tier != 'free' AND s.member_expires_at != '' AND s.member_expires_at >= ? AND s.member_expires_at <= ? AND s.is_paired = 0 AND s.status != 'invalid'`
    );
    params.push(nowIso, plus7Iso);
  } else if (filters.memberFilter === 'expired') {
    whereClauses.push(
      `s.member_tier != 'free' AND s.member_expires_at != '' AND s.member_expires_at < ? AND s.status != 'invalid'`
    );
    params.push(nowIso);
  } else if (filters.memberFilter === 'free') {
    whereClauses.push(`s.member_tier = 'free' AND s.status != 'invalid'`);
  }

  if (filters.keyword && filters.keyword.trim()) {
    const kw = filters.keyword.trim();
    const like = `%${kw}%`;
    const upperLike = `%${kw.toUpperCase()}%`;
    const kwOr: string[] = [
      's.full_name LIKE ?',
      's.city LIKE ?',
      's.wechat LIKE ?',
      's.phone_masked LIKE ?',
      's.id_card_masked LIKE ?',
      's.guest_nickname LIKE ?',
      'UPPER(s.guest_code) LIKE ?',
    ];
    params.push(like, like, like, like, like, like, upperLike);

    const digits = kw.replace(/\D/g, '');
    if (digits.length === 11) {
      kwOr.push('s.phone_hash = ?');
      params.push(hmacHash(digits, config.dataHashPepper, 'phone'));
    }
    const upper = kw.replace(/\s+/g, '').toUpperCase();
    if (upper.length === 18) {
      kwOr.push('s.id_card_hash = ?');
      params.push(hmacHash(upper, config.dataHashPepper, 'idcard'));
    }
    whereClauses.push(`(${kwOr.join(' OR ')})`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const orderParams: SQLInputValue[] = [];
  let orderBySql: string;
  if (filters.followUpDue) {
    orderBySql = 'ORDER BY s.next_follow_up_at ASC, s.created_at DESC, s.id DESC';
  } else if (hasExpiringFilter) {
    orderBySql = 'ORDER BY s.locked_until ASC, s.created_at DESC, s.id DESC';
  } else {
    orderBySql = `ORDER BY
      CASE
        WHEN s.status = 'invalid' THEN 4
        WHEN s.is_paired = 1 THEN 3
        WHEN s.member_tier != 'free' AND s.member_expires_at != '' AND s.member_expires_at < ? THEN 2
        WHEN s.locked_until != '' AND s.locked_until < ? THEN 1
        ELSE 0
      END ASC,
      CASE
        WHEN s.member_tier != 'free' AND (s.member_expires_at = '' OR s.member_expires_at >= ?) THEN 0
        ELSE 1
      END ASC,
      s.created_at DESC,
      s.id DESC`;
    orderParams.push(nowIso, nowIso, nowIso);
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM submissions s ${whereSql}`)
    .get(...params) as { cnt: number };
  const total = Number(totalRow?.cnt ?? 0);

  const rows = db
    .prepare(
      `SELECT
         s.*,
         ou.display_name AS owner_display_name,
         su.display_name AS source_display_name,
         COALESCE(partner_sub.guest_code, '') AS paired_partner_code,
         CASE
           WHEN ps.id IS NULL THEN ''
           WHEN ps.guest_a_submission_id = s.id THEN COALESCE(ps.guest_b_label, '')
           WHEN ps.guest_b_submission_id = s.id THEN COALESCE(ps.guest_a_label, '')
           ELSE ''
         END AS paired_partner_label,
         (SELECT COUNT(*) FROM submission_photos p WHERE p.submission_id = s.id) AS photo_count
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       LEFT JOIN users su ON su.id = s.source_matchmaker_id
       LEFT JOIN success_stories ps ON ps.id = s.paired_story_id
       LEFT JOIN submissions partner_sub
         ON partner_sub.id = CASE
           WHEN ps.guest_a_submission_id = s.id THEN ps.guest_b_submission_id
           WHEN ps.guest_b_submission_id = s.id THEN ps.guest_a_submission_id
           ELSE NULL
         END
       ${whereSql}
       ${orderBySql}
       LIMIT ? OFFSET ?`
    )
    .all(...params, ...orderParams, pageSize, offset) as unknown as SubmissionRow[];

  return {
    items: rows.map((r) => mapSubmissionRow(r)),
    total,
    page,
    pageSize,
  };
}

export function countAdminPublicPoolSubmissions(db: DatabaseSync): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submissions s
       INNER JOIN users u ON u.id = s.owner_matchmaker_id
       WHERE u.role = 'admin' AND s.status != 'invalid'`
    )
    .get() as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function getSubmissionPhotos(db: DatabaseSync, submissionId: number): SubmissionPhotoMeta[] {
  const rows = db
    .prepare(
      `SELECT id, photo_type, size_bytes, sort_order, created_at
       FROM submission_photos
       WHERE submission_id = ?
       ORDER BY photo_type ASC, sort_order ASC, created_at ASC`
    )
    .all(submissionId) as Array<{
    id: string;
    photo_type: string;
    size_bytes: number;
    sort_order: number;
    created_at: string;
  }>;
  return rows.map(mapPhotoRow);
}

export function getSubmissionOwnershipLogs(
  db: DatabaseSync,
  submissionId: number
): OwnershipLogItem[] {
  const rows = db
    .prepare(
      `SELECT
         l.*,
         fu.display_name AS from_display_name,
         tu.display_name AS to_display_name,
         opu.display_name AS operator_display_name
       FROM ownership_logs l
       LEFT JOIN users fu ON fu.id = l.from_matchmaker_id
       LEFT JOIN users tu ON tu.id = l.to_matchmaker_id
       LEFT JOIN users opu ON opu.id = l.operator_user_id
       WHERE l.submission_id = ?
       ORDER BY l.created_at DESC, l.id DESC`
    )
    .all(submissionId) as Array<{
    id: number;
    submission_id: number | null;
    action: string;
    from_matchmaker_id: number | null;
    from_display_name: string | null;
    to_matchmaker_id: number | null;
    to_display_name: string | null;
    operator_user_id: number | null;
    operator_display_name: string | null;
    reason: string;
    created_at: string;
  }>;
  return rows.map(mapOwnershipLogRow);
}

export function getSubmissionDetailById(
  db: DatabaseSync,
  submissionId: number,
  includeOwnershipLogs: boolean
): { row: SubmissionRow; item: SubmissionItem } | null {
  const row = db
    .prepare(
      `SELECT
         s.*,
         ou.display_name AS owner_display_name,
         su.display_name AS source_display_name,
         COALESCE(partner_sub.guest_code, '') AS paired_partner_code,
         CASE
           WHEN ps.id IS NULL THEN ''
           WHEN ps.guest_a_submission_id = s.id THEN COALESCE(ps.guest_b_label, '')
           WHEN ps.guest_b_submission_id = s.id THEN COALESCE(ps.guest_a_label, '')
           ELSE ''
         END AS paired_partner_label
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       LEFT JOIN users su ON su.id = s.source_matchmaker_id
       LEFT JOIN success_stories ps ON ps.id = s.paired_story_id
       LEFT JOIN submissions partner_sub
         ON partner_sub.id = CASE
           WHEN ps.guest_a_submission_id = s.id THEN ps.guest_b_submission_id
           WHEN ps.guest_b_submission_id = s.id THEN ps.guest_a_submission_id
           ELSE NULL
         END
       WHERE s.id = ?`
    )
    .get(submissionId) as unknown as SubmissionRow | undefined;

  if (!row) return null;

  const photos = getSubmissionPhotos(db, submissionId);
  const logs = includeOwnershipLogs ? getSubmissionOwnershipLogs(db, submissionId) : undefined;

  return {
    row,
    item: mapSubmissionRow(row, photos, logs),
  };
}
