import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  MatchRequestLogItem,
  MatchRequestStatus,
  StaffMatchRequestItem,
} from '../types.js';
import { AppError } from '../utils/errors.js';

export const VALID_MATCH_REQUEST_STATUSES = new Set<MatchRequestStatus>([
  'pending',
  'contacted',
  'evaluating',
  'agreed',
  'meetup',
  'completed',
  'closed',
]);

export const MATCH_REQUEST_STATUS_LABELS: Record<MatchRequestStatus, string> = {
  pending: '已提交待受理',
  contacted: '红娘已沟通',
  evaluating: '对方了解中',
  agreed: '双方有意向',
  meetup: '已安排约见',
  completed: '牵线成功',
  closed: '暂不合适/已结束',
};

export interface StaffMatchRequestRow {
  id: number;
  from_submission_id: number;
  from_guest_code: string;
  from_full_name: string;
  from_gender: 'male' | 'female';
  from_age: number | null;
  from_phone_masked: string;
  to_submission_id: number;
  to_guest_code: string;
  to_full_name: string;
  to_gender: 'male' | 'female';
  to_age: number | null;
  to_owner_matchmaker_name: string | null;
  handler_matchmaker_id: number;
  handler_matchmaker_name: string | null;
  is_mutual: number;
  note: string;
  status: MatchRequestStatus;
  matchmaker_reply: string;
  source_board_post_id: number | null;
  source_anonymous_alias: string;
  is_anonymous_origin: number;
  identity_unlocked: number;
  is_deleted: number;
  deleted_at: string;
  deleted_by_name: string | null;
  created_at: string;
  updated_at: string;
}

interface MatchRequestLogRow {
  id: number;
  match_request_id: number;
  status: MatchRequestStatus;
  note: string;
  operator_user_id: number | null;
  operator_name: string;
  created_at: string;
}

export const STAFF_SELECT_SQL = `
  SELECT
    mr.id,
    mr.from_submission_id,
    fs.guest_code AS from_guest_code,
    fs.full_name AS from_full_name,
    fs.gender AS from_gender,
    fs.age AS from_age,
    fs.phone_masked AS from_phone_masked,
    mr.to_submission_id,
    ts.guest_code AS to_guest_code,
    ts.full_name AS to_full_name,
    ts.gender AS to_gender,
    ts.age AS to_age,
    tou.display_name AS to_owner_matchmaker_name,
    mr.handler_matchmaker_id,
    hu.display_name AS handler_matchmaker_name,
    mr.is_mutual,
    mr.note,
    mr.status,
    mr.matchmaker_reply,
    mr.source_board_post_id,
    mr.source_anonymous_alias,
    mr.is_anonymous_origin,
    mr.identity_unlocked,
    mr.is_deleted,
    mr.deleted_at,
    du.display_name AS deleted_by_name,
    mr.created_at,
    mr.updated_at
  FROM match_requests mr
  INNER JOIN submissions fs ON fs.id = mr.from_submission_id
  INNER JOIN submissions ts ON ts.id = mr.to_submission_id
  LEFT JOIN users tou ON tou.id = ts.owner_matchmaker_id
  LEFT JOIN users hu ON hu.id = mr.handler_matchmaker_id
  LEFT JOIN users du ON du.id = mr.deleted_by_user_id
`;

export function loadMatchRequestLogsMap(
  db: DatabaseSync,
  requestIds: number[]
): Map<number, MatchRequestLogItem[]> {
  const map = new Map<number, MatchRequestLogItem[]>();
  const uniqueIds = Array.from(
    new Set(requestIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (uniqueIds.length === 0) return map;

  const placeholders = uniqueIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT
         id, match_request_id, status, note,
         operator_user_id, operator_name, created_at
       FROM match_request_logs
       WHERE match_request_id IN (${placeholders})
       ORDER BY created_at DESC, id DESC`
    )
    .all(...uniqueIds) as unknown as MatchRequestLogRow[];

  for (const r of rows) {
    const reqId = Number(r.match_request_id);
    let list = map.get(reqId);
    if (!list) {
      list = [];
      map.set(reqId, list);
    }
    list.push({
      id: Number(r.id),
      matchRequestId: reqId,
      status: r.status,
      note: String(r.note ?? ''),
      operatorUserId:
        r.operator_user_id !== null && r.operator_user_id !== undefined
          ? Number(r.operator_user_id)
          : null,
      operatorName: String(r.operator_name ?? ''),
      createdAt: String(r.created_at),
    });
  }

  return map;
}

export function countPendingMatchRequests(db: DatabaseSync, handlerId?: number): number {
  const row =
    handlerId !== undefined && Number.isInteger(handlerId)
      ? (db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM match_requests
             WHERE handler_matchmaker_id = ?
               AND status = 'pending'
               AND is_deleted = 0`
          )
          .get(handlerId) as { cnt: number } | undefined)
      : (db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM match_requests
             WHERE status = 'pending'
               AND is_deleted = 0`
          )
          .get() as { cnt: number } | undefined);

  return Number(row?.cnt ?? 0);
}

export function mapStaffMatchRequestRow(
  r: StaffMatchRequestRow,
  progressLogs: MatchRequestLogItem[]
): StaffMatchRequestItem {
  return {
    id: Number(r.id),
    fromSubmissionId: Number(r.from_submission_id),
    fromGuestCode: String(r.from_guest_code ?? ''),
    fromFullName: String(r.from_full_name ?? ''),
    fromGender: r.from_gender,
    fromAge: r.from_age !== null && r.from_age !== undefined ? Number(r.from_age) : null,
    fromPhoneMasked: String(r.from_phone_masked ?? ''),
    toSubmissionId: Number(r.to_submission_id),
    toGuestCode: String(r.to_guest_code ?? ''),
    toFullName: String(r.to_full_name ?? ''),
    toGender: r.to_gender,
    toAge: r.to_age !== null && r.to_age !== undefined ? Number(r.to_age) : null,
    toOwnerMatchmakerName: String(r.to_owner_matchmaker_name ?? ''),
    handlerMatchmakerId: Number(r.handler_matchmaker_id),
    handlerMatchmakerName: String(r.handler_matchmaker_name ?? ''),
    isMutual: Number(r.is_mutual) === 1,
    note: String(r.note ?? ''),
    status: r.status,
    matchmakerReply: String(r.matchmaker_reply ?? ''),
    progressLogs,
    isAnonymousOrigin: Number(r.is_anonymous_origin ?? 0) === 1,
    identityUnlocked: Number(r.identity_unlocked ?? 0) === 1,
    sourceBoardPostId:
      r.source_board_post_id !== null && r.source_board_post_id !== undefined
        ? Number(r.source_board_post_id)
        : null,
    sourceAnonymousAlias: String(r.source_anonymous_alias ?? ''),
    isDeleted: Number(r.is_deleted ?? 0) === 1,
    deletedAt: String(r.deleted_at ?? ''),
    deletedByName: String(r.deleted_by_name ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function parseMatchRequestIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的牵线申请 ID');
  }
  return id;
}

export function listStaffMatchRequests(
  db: DatabaseSync,
  filters: {
    handlerId?: number;
    status?: string;
    keyword?: string;
    search?: string;
    deletedMode?: 'active' | 'only';
  }
): { items: StaffMatchRequestItem[]; total: number; pendingCount: number } {
  const whereClauses: string[] = [];
  const params: SQLInputValue[] = [];

  const rawStatus = (filters.status ?? '').trim();
  const isDeletedOnly = filters.deletedMode === 'only' || rawStatus === 'deleted';

  whereClauses.push(isDeletedOnly ? 'mr.is_deleted = 1' : 'mr.is_deleted = 0');

  if (filters.handlerId !== undefined && Number.isInteger(filters.handlerId)) {
    whereClauses.push('mr.handler_matchmaker_id = ?');
    params.push(filters.handlerId);
  }

  if (rawStatus && rawStatus !== 'deleted') {
    const st = rawStatus as MatchRequestStatus;
    if (VALID_MATCH_REQUEST_STATUSES.has(st)) {
      whereClauses.push('mr.status = ?');
      params.push(st);
    } else {
      whereClauses.push('1 = 0');
    }
  }

  const rawSearch = (filters.search ?? filters.keyword ?? '').trim();
  if (rawSearch) {
    const like = `%${rawSearch}%`;
    const upperLike = `%${rawSearch.toUpperCase()}%`;
    whereClauses.push(
      `(fs.full_name LIKE ?
        OR UPPER(fs.guest_code) LIKE ?
        OR ts.full_name LIKE ?
        OR UPPER(ts.guest_code) LIKE ?
        OR fs.phone_masked LIKE ?
        OR COALESCE(hu.display_name, '') LIKE ?
        OR mr.note LIKE ?
        OR mr.matchmaker_reply LIKE ?)`
    );
    params.push(like, upperLike, like, upperLike, like, like, like, like);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const orderSql = isDeletedOnly
    ? `ORDER BY mr.deleted_at DESC, mr.id DESC`
    : `ORDER BY CASE WHEN mr.status = 'pending' THEN 0 ELSE 1 END, mr.updated_at DESC, mr.created_at DESC, mr.id DESC`;

  const rows = db
    .prepare(
      `${STAFF_SELECT_SQL}
       ${whereSql}
       ${orderSql}`
    )
    .all(...params) as unknown as StaffMatchRequestRow[];

  const logsMap = loadMatchRequestLogsMap(
    db,
    rows.map((r) => Number(r.id))
  );
  const items = rows.map((r) =>
    mapStaffMatchRequestRow(r, logsMap.get(Number(r.id)) ?? [])
  );

  return {
    items,
    total: items.length,
    pendingCount: countPendingMatchRequests(db, filters.handlerId),
  };
}
