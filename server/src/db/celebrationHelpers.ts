import type { DatabaseSync } from 'node:sqlite';
import type {
  CelebrationConfig,
  GuestDisplayMode,
  SuccessStoryItem,
  SuccessStoryPairType,
  SuccessStorySource,
  SystemSettings,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';
import { getShanghaiTodayDateString } from './submissions.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface SuccessStoryRow {
  id: number;
  match_request_id: number | null;
  source: SuccessStorySource;
  message: string;
  guest_a_label: string;
  guest_b_label: string;
  guest_a_submission_id: number | null;
  guest_b_submission_id: number | null;
  pair_key: string;
  matchmaker_name: string;
  celebrated_date: string;
  is_visible: number;
  is_pinned: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  guest_a_code?: string | null;
  guest_b_code?: string | null;
}

export interface DesensitizedGuestInput {
  guest_code?: string | null;
  full_name: string;
  gender: 'male' | 'female';
  birth_year: number | null;
  guest_nickname?: string | null;
  guest_display_mode?: GuestDisplayMode | string | null;
  guest_honorific?: string | null;
}

interface AutoCelebrationJoinRow {
  id: number;
  from_submission_id: number;
  to_submission_id: number;
  from_guest_code: string;
  from_full_name: string;
  from_gender: 'male' | 'female';
  from_birth_year: number | null;
  from_guest_nickname: string;
  from_guest_display_mode: GuestDisplayMode;
  from_guest_honorific: string;
  to_guest_code: string;
  to_full_name: string;
  to_gender: 'male' | 'female';
  to_birth_year: number | null;
  to_guest_nickname: string;
  to_guest_display_mode: GuestDisplayMode;
  to_guest_honorific: string;
  handler_display_name: string | null;
}

export const ADMIN_STORY_SELECT_SQL = `
  SELECT
    ss.*,
    ga.guest_code AS guest_a_code,
    gb.guest_code AS guest_b_code
  FROM success_stories ss
  LEFT JOIN submissions ga ON ga.id = ss.guest_a_submission_id
  LEFT JOIN submissions gb ON gb.id = ss.guest_b_submission_id
`;

export function buildCouplePairKey(aId: number, bId: number): string {
  return `${Math.min(aId, bId)}:${Math.max(aId, bId)}`;
}

export function buildSoloPairKey(id: number): string {
  return `solo:${id}`;
}

export function buildDesensitizedGuestLabel(row: DesensitizedGuestInput): string {
  const displayTitle = buildPublicDisplayTitle({
    full_name: String(row.full_name ?? ''),
    gender: row.gender,
    birth_year: row.birth_year,
    guest_nickname: String(row.guest_nickname ?? ''),
    guest_display_mode: row.guest_display_mode === 'nickname' ? 'nickname' : 'surname',
    guest_honorific: String(row.guest_honorific ?? ''),
  });
  const code = String(row.guest_code ?? '').trim();
  return [code, displayTitle].filter(Boolean).join(' ');
}

export function computeStoryPairType(
  guestAId: number | null,
  guestBId: number | null
): SuccessStoryPairType {
  if (guestAId !== null && guestBId !== null) return 'couple';
  if (guestAId !== null || guestBId !== null) return 'solo';
  return 'offline_text';
}

export function parseCelebrationIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的喜报记录 ID');
  }
  return id;
}

export function validateCelebrationMessageInput(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_CELEBRATION_MESSAGE', '喜报展示文案必须为文本');
  }
  const trimmed = raw.trim();
  if (trimmed.length > 160) {
    throw new AppError(400, 'INVALID_CELEBRATION_MESSAGE', '喜报展示文案长度不能超过 160 字');
  }
  return trimmed;
}

export function getCelebrationConfigFromSettings(settings: SystemSettings): CelebrationConfig {
  return {
    enabled: settings.celebrationEnabled,
    limit: settings.celebrationLimit,
    mode: settings.celebrationMode,
    sortMode: settings.celebrationSortMode,
  };
}

export function mapSuccessStoryRow(
  r: SuccessStoryRow,
  mode: 'public' | 'admin'
): SuccessStoryItem {
  const base: SuccessStoryItem = {
    id: Number(r.id),
    matchRequestId:
      r.match_request_id !== null && r.match_request_id !== undefined
        ? Number(r.match_request_id)
        : null,
    source: r.source === 'auto' ? 'auto' : 'manual',
    message: String(r.message ?? ''),
    guestALabel: String(r.guest_a_label ?? ''),
    guestBLabel: String(r.guest_b_label ?? ''),
    matchmakerName: String(r.matchmaker_name ?? ''),
    celebratedDate: String(r.celebrated_date ?? ''),
    isVisible: Number(r.is_visible) === 1,
    isPinned: Number(r.is_pinned) === 1,
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };

  if (mode === 'admin') {
    const guestASubmissionId =
      r.guest_a_submission_id !== null && r.guest_a_submission_id !== undefined
        ? Number(r.guest_a_submission_id)
        : null;
    const guestBSubmissionId =
      r.guest_b_submission_id !== null && r.guest_b_submission_id !== undefined
        ? Number(r.guest_b_submission_id)
        : null;
    base.guestASubmissionId = guestASubmissionId;
    base.guestBSubmissionId = guestBSubmissionId;
    base.guestACode = String(r.guest_a_code ?? '');
    base.guestBCode = String(r.guest_b_code ?? '');
    base.pairType = computeStoryPairType(guestASubmissionId, guestBSubmissionId);
  }

  return base;
}

export function getAdminCelebrationById(db: DatabaseSync, id: number): SuccessStoryItem | null {
  const row = db
    .prepare(`${ADMIN_STORY_SELECT_SQL} WHERE ss.id = ?`)
    .get(id) as unknown as SuccessStoryRow | undefined;
  return row ? mapSuccessStoryRow(row, 'admin') : null;
}

export function countUnifiedSuccessStories(db: DatabaseSync): number {
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM success_stories`).get() as
    | { cnt: number }
    | undefined;
  return Number(row?.cnt ?? 0);
}

/**
 * Closes any other open (non-completed, non-closed) match requests between the same undirected couple
 * and appends a progress log entry to each closed request. Safe to call inside an active transaction.
 */
export function closeDuplicateOpenMatchRequestsInTx(
  db: DatabaseSync,
  aId: number,
  bId: number,
  operator: Pick<UserRow, 'id' | 'display_name' | 'username'>,
  nowIso: string,
  excludeRequestId?: number,
  closeNote = '双方已通过另一条牵线单牵手成功，系统已自动合并去重并标记脱单'
): number[] {
  const openRows =
    excludeRequestId !== undefined
      ? (db
          .prepare(
            `SELECT id
             FROM match_requests
             WHERE id != ?
               AND (
                 (from_submission_id = ? AND to_submission_id = ?)
                 OR (from_submission_id = ? AND to_submission_id = ?)
               )
               AND status NOT IN ('completed', 'closed')
               AND is_deleted = 0`
          )
          .all(excludeRequestId, aId, bId, bId, aId) as Array<{ id: number }>)
      : (db
          .prepare(
            `SELECT id
             FROM match_requests
             WHERE (
                 (from_submission_id = ? AND to_submission_id = ?)
                 OR (from_submission_id = ? AND to_submission_id = ?)
               )
               AND status NOT IN ('completed', 'closed')
               AND is_deleted = 0`
          )
          .all(aId, bId, bId, aId) as Array<{ id: number }>);

  if (openRows.length === 0) return [];

  const operatorName = String(operator.display_name || operator.username || '专属红娘');
  const updateReqStmt = db.prepare(
    `UPDATE match_requests
     SET status = 'closed', matchmaker_reply = ?, updated_at = ?
     WHERE id = ?`
  );
  const insertLogStmt = db.prepare(
    `INSERT INTO match_request_logs (
       match_request_id, status, note, operator_user_id, operator_name, created_at
     ) VALUES (?, 'closed', ?, ?, ?, ?)`
  );

  const closedIds: number[] = [];
  for (const r of openRows) {
    const reqId = Number(r.id);
    updateReqStmt.run(closeNote, nowIso, reqId);
    insertLogStmt.run(reqId, closeNote, Number(operator.id), operatorName, nowIso);
    closedIds.push(reqId);
  }
  return closedIds;
}

export function normalizeOptionalLabel(raw: unknown, maxLen: number, fieldLabel: string): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_PARAMS', `${fieldLabel}必须为文本`);
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    throw new AppError(400, 'INVALID_PARAMS', `${fieldLabel}长度不能超过 ${maxLen} 字`);
  }
  return trimmed;
}

export function normalizeCelebratedDate(raw: unknown, fallback: string): string {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_DATE', '牵手日期格式必须为 YYYY-MM-DD');
  }
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!DATE_ONLY_REGEX.test(trimmed)) {
    throw new AppError(400, 'INVALID_DATE', '牵手日期格式必须为 YYYY-MM-DD');
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'INVALID_DATE', '牵手日期无效');
  }
  return trimmed;
}

export function normalizeSortOrder(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const val = Number(raw);
  if (!Number.isInteger(val) || val < -9999 || val > 9999) {
    throw new AppError(400, 'INVALID_PARAMS', '排序权重须为 -9999~9999 之间的整数');
  }
  return val;
}

/**
 * Automatically creates or updates the SINGLE unified success_stories record for a completed match
 * request (deduplicated undirected via pair_key = min(a,b):max(a,b)).
 * Safe to invoke inside an active transaction.
 */
export function upsertAutoCelebrationForMatchRequest(
  db: DatabaseSync,
  matchRequestId: number,
  options?: { customMessage?: string; nowIso?: string; isVisible?: boolean }
): SuccessStoryItem | null {
  const row = db
    .prepare(
      `SELECT
         mr.id,
         mr.from_submission_id,
         mr.to_submission_id,
         fs.guest_code AS from_guest_code,
         fs.full_name AS from_full_name,
         fs.gender AS from_gender,
         fs.birth_year AS from_birth_year,
         fs.guest_nickname AS from_guest_nickname,
         fs.guest_display_mode AS from_guest_display_mode,
         fs.guest_honorific AS from_guest_honorific,
         ts.guest_code AS to_guest_code,
         ts.full_name AS to_full_name,
         ts.gender AS to_gender,
         ts.birth_year AS to_birth_year,
         ts.guest_nickname AS to_guest_nickname,
         ts.guest_display_mode AS to_guest_display_mode,
         ts.guest_honorific AS to_guest_honorific,
         hu.display_name AS handler_display_name
       FROM match_requests mr
       INNER JOIN submissions fs ON fs.id = mr.from_submission_id
       INNER JOIN submissions ts ON ts.id = mr.to_submission_id
       LEFT JOIN users hu ON hu.id = mr.handler_matchmaker_id
       WHERE mr.id = ?`
    )
    .get(matchRequestId) as unknown as AutoCelebrationJoinRow | undefined;

  if (!row) return null;

  const fromId = Number(row.from_submission_id);
  const toId = Number(row.to_submission_id);
  const pairKey = buildCouplePairKey(fromId, toId);
  const customMsg = (options?.customMessage ?? '').trim();
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const guestALabel = buildDesensitizedGuestLabel({
    guest_code: row.from_guest_code,
    full_name: row.from_full_name,
    gender: row.from_gender,
    birth_year: row.from_birth_year,
    guest_nickname: row.from_guest_nickname,
    guest_display_mode: row.from_guest_display_mode,
    guest_honorific: row.from_guest_honorific,
  });
  const guestBLabel = buildDesensitizedGuestLabel({
    guest_code: row.to_guest_code,
    full_name: row.to_full_name,
    gender: row.to_gender,
    birth_year: row.to_birth_year,
    guest_nickname: row.to_guest_nickname,
    guest_display_mode: row.to_guest_display_mode,
    guest_honorific: row.to_guest_honorific,
  });
  const handlerName = String(row.handler_display_name ?? '').trim() || '专属红娘';
  const defaultMessage = `恭喜 ${guestALabel} 与 ${guestBLabel} 在 ${handlerName} 牵线下顺利牵手！`;

  // Lookup by undirected pair_key FIRST, fallback to match_request_id
  const existing =
    (db
      .prepare(`SELECT * FROM success_stories WHERE pair_key = ? LIMIT 1`)
      .get(pairKey) as unknown as SuccessStoryRow | undefined) ??
    (db
      .prepare(`SELECT * FROM success_stories WHERE match_request_id = ? LIMIT 1`)
      .get(matchRequestId) as unknown as SuccessStoryRow | undefined);

  if (existing) {
    // Preserve existing A/B alignment if both IDs already set; otherwise bind fromId/toId
    const hasBothIds =
      existing.guest_a_submission_id !== null &&
      existing.guest_a_submission_id !== undefined &&
      existing.guest_b_submission_id !== null &&
      existing.guest_b_submission_id !== undefined;

    const nextGuestAId = hasBothIds ? Number(existing.guest_a_submission_id) : fromId;
    const nextGuestBId = hasBothIds ? Number(existing.guest_b_submission_id) : toId;
    const nextLabelA = hasBothIds ? String(existing.guest_a_label || guestALabel) : guestALabel;
    const nextLabelB = hasBothIds ? String(existing.guest_b_label || guestBLabel) : guestBLabel;
    const nextMessage = customMsg ? customMsg.slice(0, 160) : String(existing.message);
    const nextIsVisible =
      options?.isVisible === true ? 1 : Number(existing.is_visible ?? 0);

    db.prepare(
      `UPDATE success_stories
       SET guest_a_submission_id = ?,
           guest_b_submission_id = ?,
           guest_a_label = ?,
           guest_b_label = ?,
           pair_key = ?,
           message = ?,
           is_visible = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextGuestAId,
      nextGuestBId,
      nextLabelA,
      nextLabelB,
      pairKey,
      nextMessage,
      nextIsVisible,
      nowIso,
      Number(existing.id)
    );

    return getAdminCelebrationById(db, Number(existing.id));
  }

  const finalMessage = (customMsg || defaultMessage).slice(0, 160);
  const celebratedDate = getShanghaiTodayDateString();
  const isVisibleInt = options?.isVisible === false ? 0 : 1;

  const res = db
    .prepare(
      `INSERT INTO success_stories (
         match_request_id, source, message, guest_a_label, guest_b_label,
         guest_a_submission_id, guest_b_submission_id, pair_key,
         matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order,
         created_at, updated_at
       ) VALUES (?, 'auto', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    )
    .run(
      matchRequestId,
      finalMessage,
      guestALabel,
      guestBLabel,
      fromId,
      toId,
      pairKey,
      handlerName,
      celebratedDate,
      isVisibleInt,
      nowIso,
      nowIso
    );

  return getAdminCelebrationById(db, Number(res.lastInsertRowid));
}
