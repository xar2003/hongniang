import type { DatabaseSync } from 'node:sqlite';
import type {
  MatchRequestStatus,
  StaffMatchRequestItem,
  SubmissionStatus,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import {
  closeDuplicateOpenMatchRequestsInTx,
  upsertAutoCelebrationForMatchRequest,
  validateCelebrationMessageInput,
} from './celebrations.js';
import { withTransaction } from './index.js';
import {
  MATCH_REQUEST_STATUS_LABELS,
  STAFF_SELECT_SQL,
  VALID_MATCH_REQUEST_STATUSES,
  loadMatchRequestLogsMap,
  mapStaffMatchRequestRow,
  type StaffMatchRequestRow,
} from './matchRequestQueries.js';

export {
  MATCH_REQUEST_STATUS_LABELS,
  VALID_MATCH_REQUEST_STATUSES,
  countPendingMatchRequests,
  listStaffMatchRequests,
  loadMatchRequestLogsMap,
  parseMatchRequestIdParam,
} from './matchRequestQueries.js';

export function softDeleteStaffMatchRequest(
  db: DatabaseSync,
  requestId: number,
  operator: UserRow,
  requireOwnership: boolean
): { ok: true; id: number } {
  const existing = db
    .prepare(`SELECT id, handler_matchmaker_id, is_deleted FROM match_requests WHERE id = ?`)
    .get(requestId) as
    | { id: number; handler_matchmaker_id: number; is_deleted: number }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'MATCH_REQUEST_NOT_FOUND', '未找到指定的牵线意向单');
  }

  if (requireOwnership && Number(existing.handler_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权删除其他红娘名下的牵线意向单');
  }

  const nowIso = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(
      `UPDATE match_requests
       SET is_deleted = 1,
           deleted_at = CASE WHEN deleted_at = '' THEN ? ELSE deleted_at END,
           deleted_by_user_id = COALESCE(deleted_by_user_id, ?),
           note = '',
           matchmaker_reply = '',
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, Number(operator.id), nowIso, requestId);

    db.prepare(`DELETE FROM match_request_logs WHERE match_request_id = ?`).run(requestId);
  });

  return { ok: true, id: requestId };
}

function autoMarkCouplePairedInTx(
  db: DatabaseSync,
  matchRequestId: number,
  fromSubmissionId: number,
  toSubmissionId: number,
  operator: UserRow,
  nowIso: string,
  options: { autoCelebration: boolean; customMessage?: string }
): void {
  const story = upsertAutoCelebrationForMatchRequest(db, matchRequestId, {
    customMessage: options.customMessage,
    nowIso,
    isVisible: options.autoCelebration,
  });
  const storyId = story ? Number(story.id) : null;

  const targets = db
    .prepare(
      `SELECT id, is_paired, paired_story_id, guest_public_visible, is_featured
       FROM submissions
       WHERE id IN (?, ?)`
    )
    .all(fromSubmissionId, toSubmissionId) as Array<{
    id: number;
    is_paired: number;
    paired_story_id: number | null;
    guest_public_visible: number;
    is_featured: number;
  }>;

  db.prepare(
    `UPDATE submissions
     SET is_paired = 1,
         paired_at = CASE WHEN paired_at = '' THEN ? ELSE paired_at END,
         paired_story_id = ?,
         guest_public_visible = 0,
         is_featured = 0,
         updated_at = ?
     WHERE id IN (?, ?)`
  ).run(nowIso, storyId, nowIso, fromSubmissionId, toSubmissionId);

  closeDuplicateOpenMatchRequestsInTx(
    db,
    fromSubmissionId,
    toSubmissionId,
    operator,
    nowIso,
    matchRequestId,
    '双方已通过另一条牵线单牵手成功，系统已自动合并去重并标记脱单'
  );

  const insertAudit = db.prepare(
    `INSERT INTO ownership_logs (
       submission_id, action, from_matchmaker_id, to_matchmaker_id,
       operator_user_id, reason, created_at
     ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
  );

  for (const t of targets) {
    if (
      Number(t.is_paired ?? 0) !== 1 ||
      Number(t.guest_public_visible ?? 0) !== 0 ||
      Number(t.is_featured ?? 0) !== 0 ||
      (storyId !== null && Number(t.paired_story_id ?? 0) !== storyId)
    ) {
      insertAudit.run(
        Number(t.id),
        Number(operator.id),
        '牵线成功，自动标记双方「已脱单」并撤出交友圈大厅',
        nowIso
      );
    }
  }
}

export function updateStaffMatchRequest(
  db: DatabaseSync,
  requestId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  requireOwnership: boolean
): StaffMatchRequestItem {
  const existing = db
    .prepare(
      `SELECT id, from_submission_id, to_submission_id, handler_matchmaker_id,
              status, matchmaker_reply, is_anonymous_origin, identity_unlocked
       FROM match_requests
       WHERE id = ?`
    )
    .get(requestId) as
    | {
        id: number;
        from_submission_id: number;
        to_submission_id: number;
        handler_matchmaker_id: number;
        status: MatchRequestStatus;
        matchmaker_reply: string;
        is_anonymous_origin: number;
        identity_unlocked: number;
      }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'MATCH_REQUEST_NOT_FOUND', '未找到指定的牵线意向单');
  }

  if (requireOwnership && Number(existing.handler_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权处理其他红娘名下的牵线意向单');
  }

  let nextStatus: MatchRequestStatus = existing.status;
  if (payload.status !== undefined) {
    const candidate = String(payload.status).trim() as MatchRequestStatus;
    if (!VALID_MATCH_REQUEST_STATUSES.has(candidate)) {
      throw new AppError(
        400,
        'INVALID_STATUS',
        '牵线状态仅支持 pending、contacted、evaluating、agreed、meetup、completed 或 closed'
      );
    }
    nextStatus = candidate;
  }

  let nextReply = String(existing.matchmaker_reply ?? '');
  let submittedReply = '';
  if (payload.matchmakerReply !== undefined) {
    if (payload.matchmakerReply === null) {
      nextReply = '';
    } else if (typeof payload.matchmakerReply === 'string') {
      const trimmed = payload.matchmakerReply.trim();
      if (trimmed.length > 500) {
        throw new AppError(400, 'INVALID_REPLY', '红娘回复长度不能超过 500 字');
      }
      submittedReply = trimmed;
      if (trimmed.length > 0) {
        nextReply = trimmed;
      }
    } else {
      throw new AppError(400, 'INVALID_REPLY', '红娘回复必须为文本');
    }
  }

  const celebrationMessage = validateCelebrationMessageInput(payload.celebrationMessage);
  const autoCelebration = payload.autoCelebration !== false;
  const autoMarkPaired = payload.autoMarkPaired !== false;

  // V5.4 Option A: NEVER auto-unlock on status transition alone; require explicit unlockIdentity === true
  const wantsUnlock = payload.unlockIdentity === true;
  if (wantsUnlock && nextStatus === 'closed') {
    throw new AppError(
      400,
      'CANNOT_UNLOCK_CLOSED',
      '已结束/暂不合适的牵线单不允许解锁双方匿名档案'
    );
  }
  const existingUnlocked = Number(existing.identity_unlocked ?? 0) === 1;
  const didUnlockNow =
    !existingUnlocked && wantsUnlock && nextStatus !== 'closed' && nextStatus !== 'pending';
  const nextIdentityUnlocked = existingUnlocked || didUnlockNow ? 1 : 0;

  const statusChanged = nextStatus !== existing.status;
  const shouldAppendLog =
    statusChanged || submittedReply.length > 0 || payload.appendLog === true || didUnlockNow;

  const nowIso = new Date().toISOString();
  const operatorName = String(operator.display_name || operator.username || '专属红娘');

  withTransaction(db, () => {
    db.prepare(
      `UPDATE match_requests
       SET status = ?, matchmaker_reply = ?, identity_unlocked = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, nextReply, nextIdentityUnlocked, nowIso, requestId);

    if (shouldAppendLog) {
      const unlockTag = '【红娘已确认进入牵线流程，已解锁双方公开档案】';
      const baseNote =
        submittedReply ||
        (statusChanged ? `状态更新为「${MATCH_REQUEST_STATUS_LABELS[nextStatus]}」` : '');
      const logNote = didUnlockNow
        ? baseNote
          ? `${baseNote} ${unlockTag}`
          : unlockTag
        : baseNote || `状态更新为「${MATCH_REQUEST_STATUS_LABELS[nextStatus]}」`;
      db.prepare(
        `INSERT INTO match_request_logs (
           match_request_id, status, note, operator_user_id, operator_name, created_at
         ) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(requestId, nextStatus, logNote, Number(operator.id), operatorName, nowIso);
    }

    if (nextStatus === 'completed') {
      if (autoMarkPaired) {
        autoMarkCouplePairedInTx(
          db,
          requestId,
          Number(existing.from_submission_id),
          Number(existing.to_submission_id),
          operator,
          nowIso,
          { autoCelebration, customMessage: celebrationMessage }
        );
      } else if (autoCelebration) {
        upsertAutoCelebrationForMatchRequest(db, requestId, {
          customMessage: celebrationMessage,
          nowIso,
          isVisible: true,
        });
      }
    }
  });

  const updated = db
    .prepare(`${STAFF_SELECT_SQL} WHERE mr.id = ?`)
    .get(requestId) as unknown as StaffMatchRequestRow;

  const logs = loadMatchRequestLogsMap(db, [requestId]).get(requestId) ?? [];
  return mapStaffMatchRequestRow(updated, logs);
}

interface TargetSubmissionRow {
  id: number;
  guest_code: string;
  owner_matchmaker_id: number;
  status: SubmissionStatus;
}

function parseOptionalPositiveInt(raw: unknown, fieldLabel: string): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const val = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isInteger(val) || val <= 0) {
    throw new AppError(400, 'INVALID_SUBMISSION_ID', `无效的${fieldLabel} ID`);
  }
  return val;
}

function resolveStaffTargetSubmission(
  db: DatabaseSync,
  idVal: number | null,
  codeVal: unknown,
  fieldLabel: string
): TargetSubmissionRow {
  if (idVal !== null) {
    const row = db
      .prepare(`SELECT id, guest_code, owner_matchmaker_id, status FROM submissions WHERE id = ?`)
      .get(idVal) as unknown as TargetSubmissionRow | undefined;
    if (!row || row.status === 'invalid') {
      throw new AppError(404, 'SUBMISSION_NOT_FOUND', `未找到有效的${fieldLabel}档案（或已作废）`);
    }
    return row;
  }

  if (typeof codeVal === 'string' && codeVal.trim() !== '') {
    const code = codeVal.trim().toUpperCase();
    const row = db
      .prepare(
        `SELECT id, guest_code, owner_matchmaker_id, status
         FROM submissions
         WHERE UPPER(guest_code) = ?
         LIMIT 1`
      )
      .get(code) as unknown as TargetSubmissionRow | undefined;
    if (!row || row.status === 'invalid') {
      throw new AppError(404, 'SUBMISSION_NOT_FOUND', `未找到编号为 ${code} 的有效${fieldLabel}档案`);
    }
    return row;
  }

  throw new AppError(400, 'INVALID_PARAMS', `请指定${fieldLabel}`);
}

export function createStaffMatchRequest(
  db: DatabaseSync,
  payload: Record<string, unknown>,
  currentUser: UserRow
): StaffMatchRequestItem {
  const fromIdInput = parseOptionalPositiveInt(payload.fromSubmissionId, '发起方嘉宾');
  const toIdInput = parseOptionalPositiveInt(payload.toSubmissionId, '心仪目标嘉宾');

  if (fromIdInput !== null && toIdInput !== null && fromIdInput === toIdInput) {
    throw new AppError(400, 'CANNOT_MATCH_SELF', '不能为同一位嘉宾发起牵线');
  }

  const fromRow = resolveStaffTargetSubmission(db, fromIdInput, payload.fromGuestCode, '发起方嘉宾');
  const toRow = resolveStaffTargetSubmission(db, toIdInput, payload.toGuestCode, '心仪目标嘉宾');

  const fromId = Number(fromRow.id);
  const toId = Number(toRow.id);

  if (fromId === toId) {
    throw new AppError(400, 'CANNOT_MATCH_SELF', '不能为同一位嘉宾发起牵线');
  }

  if (currentUser.role !== 'admin') {
    const userId = Number(currentUser.id);
    const ownsFrom = Number(fromRow.owner_matchmaker_id) === userId;
    const ownsTo = Number(toRow.owner_matchmaker_id) === userId;
    if (!ownsFrom && !ownsTo) {
      throw new AppError(
        403,
        'FORBIDDEN',
        '无权为均不属于您名下的两位嘉宾创建牵线意向单'
      );
    }
  }

  let status: MatchRequestStatus = 'contacted';
  if (payload.status !== undefined && payload.status !== null && String(payload.status).trim() !== '') {
    const candidate = String(payload.status).trim() as MatchRequestStatus;
    if (!VALID_MATCH_REQUEST_STATUSES.has(candidate)) {
      throw new AppError(
        400,
        'INVALID_STATUS',
        '牵线状态仅支持 pending、contacted、evaluating、agreed、meetup、completed 或 closed'
      );
    }
    status = candidate;
  }

  let note = '';
  if (payload.note !== undefined && payload.note !== null) {
    if (typeof payload.note !== 'string') {
      throw new AppError(400, 'INVALID_NOTE', '撮合备注必须为文本');
    }
    note = payload.note.trim();
    if (note.length > 500) {
      throw new AppError(400, 'INVALID_NOTE', '撮合备注长度不能超过 500 字');
    }
  }

  const rawReply =
    payload.initialReply !== undefined ? payload.initialReply : payload.matchmakerReply;
  let initialReply = '';
  if (rawReply !== undefined && rawReply !== null) {
    if (typeof rawReply !== 'string') {
      throw new AppError(400, 'INVALID_REPLY', '初始进展说明必须为文本');
    }
    initialReply = rawReply.trim();
    if (initialReply.length > 500) {
      throw new AppError(400, 'INVALID_REPLY', '初始进展说明长度不能超过 500 字');
    }
  }

  const celebrationMessage = validateCelebrationMessageInput(payload.celebrationMessage);
  const autoCelebration = payload.autoCelebration !== false;
  const autoMarkPaired = payload.autoMarkPaired !== false;

  const handlerMatchmakerId =
    currentUser.role === 'admin'
      ? Number(fromRow.owner_matchmaker_id)
      : Number(currentUser.id);

  const nowIso = new Date().toISOString();
  const operatorName = String(currentUser.display_name || currentUser.username || '专属红娘');
  const initialLogNote = initialReply || note || '红娘主动发起牵线撮合';

  const requestId = withTransaction(db, () => {
    const fromLiked = db
      .prepare(`SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`)
      .get(fromId, toId);
    const toLiked = db
      .prepare(`SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`)
      .get(toId, fromId);
    const isMutual = Boolean(fromLiked && toLiked) ? 1 : 0;

    const insertRes = db
      .prepare(
        `INSERT INTO match_requests (
           from_submission_id, to_submission_id, handler_matchmaker_id,
           is_mutual, note, status, matchmaker_reply, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        fromId,
        toId,
        handlerMatchmakerId,
        isMutual,
        note,
        status,
        initialReply,
        nowIso,
        nowIso
      );

    const newReqId = Number(insertRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO match_request_logs (
         match_request_id, status, note, operator_user_id, operator_name, created_at
       ) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(newReqId, status, initialLogNote, Number(currentUser.id), operatorName, nowIso);

    if (status === 'completed') {
      if (autoMarkPaired) {
        autoMarkCouplePairedInTx(
          db,
          newReqId,
          fromId,
          toId,
          currentUser,
          nowIso,
          { autoCelebration, customMessage: celebrationMessage }
        );
      } else if (autoCelebration) {
        upsertAutoCelebrationForMatchRequest(db, newReqId, {
          customMessage: celebrationMessage,
          nowIso,
          isVisible: true,
        });
      }
    }

    return newReqId;
  });

  const created = db
    .prepare(`${STAFF_SELECT_SQL} WHERE mr.id = ?`)
    .get(requestId) as unknown as StaffMatchRequestRow;

  const logs = loadMatchRequestLogsMap(db, [requestId]).get(requestId) ?? [];
  return mapStaffMatchRequestRow(created, logs);
}
