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

export interface SubmissionQueryFilters {
  page?: number;
  pageSize?: number;
  ownerId?: number;
  status?: string;
  isCollision?: boolean;
  keyword?: string;
  dateFrom?: string;
  dateTo?: string;
  followUpDue?: boolean;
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

  if (filters.ownerId !== undefined && Number.isInteger(filters.ownerId)) {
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

  if (filters.keyword && filters.keyword.trim()) {
    const kw = filters.keyword.trim();
    const like = `%${kw}%`;
    const kwOr: string[] = [
      's.full_name LIKE ?',
      's.city LIKE ?',
      's.wechat LIKE ?',
      's.phone_masked LIKE ?',
      's.id_card_masked LIKE ?',
      's.guest_nickname LIKE ?',
    ];
    params.push(like, like, like, like, like, like);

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
  const orderBySql = filters.followUpDue
    ? 'ORDER BY s.next_follow_up_at ASC, s.created_at DESC, s.id DESC'
    : 'ORDER BY s.created_at DESC, s.id DESC';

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
         (SELECT COUNT(*) FROM submission_photos p WHERE p.submission_id = s.id) AS photo_count
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       LEFT JOIN users su ON su.id = s.source_matchmaker_id
       ${whereSql}
       ${orderBySql}
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset) as unknown as SubmissionRow[];

  return {
    items: rows.map((r) => mapSubmissionRow(r)),
    total,
    page,
    pageSize,
  };
}

export function getSubmissionPhotos(db: DatabaseSync, submissionId: number): SubmissionPhotoMeta[] {
  const rows = db
    .prepare(
      `SELECT id, size_bytes, sort_order, created_at
       FROM submission_photos
       WHERE submission_id = ?
       ORDER BY sort_order ASC, created_at ASC`
    )
    .all(submissionId) as Array<{
    id: string;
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
         su.display_name AS source_display_name
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       LEFT JOIN users su ON su.id = s.source_matchmaker_id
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
