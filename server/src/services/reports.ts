import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { withTransaction } from '../db/index.js';
import type {
  ContentReportItem,
  ReportReasonKey,
  ReportStatus,
  ReportTargetType,
  SubmissionRow,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';

export const VALID_REPORT_REASONS = new Set<ReportReasonKey>([
  'fake_info',
  'married_fraud',
  'harassment',
  'ads_spam',
  'inappropriate',
  'other',
]);

export const VALID_REPORT_STATUSES = new Set<ReportStatus>(['pending', 'resolved', 'dismissed']);

interface ContentReportJoinedRow {
  id: number;
  reporter_submission_id: number;
  reporter_guest_code: string | null;
  reporter_full_name: string | null;
  target_type: ReportTargetType;
  target_submission_id: number | null;
  target_guest_code: string | null;
  target_full_name: string | null;
  target_gender: 'male' | 'female' | null;
  target_birth_year: number | null;
  target_city: string | null;
  target_guest_nickname: string | null;
  target_guest_display_mode: 'surname' | 'nickname' | null;
  target_guest_honorific: string | null;
  target_board_post_id: number | null;
  target_board_content: string | null;
  reason: ReportReasonKey;
  detail: string;
  status: ReportStatus;
  handle_note: string;
  handled_by_name: string | null;
  created_at: string;
  handled_at: string;
}

const REPORT_JOIN_SELECT = `
  SELECT
    cr.id,
    cr.reporter_submission_id,
    rs.guest_code AS reporter_guest_code,
    rs.full_name AS reporter_full_name,
    cr.target_type,
    cr.target_submission_id,
    ts.guest_code AS target_guest_code,
    ts.full_name AS target_full_name,
    ts.gender AS target_gender,
    ts.birth_year AS target_birth_year,
    ts.city AS target_city,
    ts.guest_nickname AS target_guest_nickname,
    ts.guest_display_mode AS target_guest_display_mode,
    ts.guest_honorific AS target_guest_honorific,
    cr.target_board_post_id,
    bp.content AS target_board_content,
    cr.reason,
    cr.detail,
    cr.status,
    cr.handle_note,
    hu.display_name AS handled_by_name,
    cr.created_at,
    cr.handled_at
  FROM content_reports cr
  LEFT JOIN submissions rs ON rs.id = cr.reporter_submission_id
  LEFT JOIN submissions ts ON ts.id = cr.target_submission_id
  LEFT JOIN board_posts bp ON bp.id = cr.target_board_post_id
  LEFT JOIN users hu ON hu.id = cr.handled_by_user_id
`;

export function parseReportIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的举报记录编号');
  }
  return id;
}

export function countPendingContentReports(db: DatabaseSync): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM content_reports WHERE status = 'pending'`)
    .get() as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

function mapReportRow(row: ContentReportJoinedRow): ContentReportItem {
  let targetPreviewText = '';
  if (row.target_type === 'board_post') {
    const rawContent = String(row.target_board_content ?? '').trim();
    targetPreviewText =
      rawContent.length > 80 ? `${rawContent.slice(0, 80)}…` : rawContent || '(留言已删除)';
  } else if (row.target_submission_id !== null && row.target_full_name) {
    const title = buildPublicDisplayTitle({
      full_name: String(row.target_full_name),
      gender: row.target_gender === 'female' ? 'female' : 'male',
      birth_year: row.target_birth_year,
      guest_nickname: String(row.target_guest_nickname ?? ''),
      guest_display_mode:
        row.target_guest_display_mode === 'nickname' ? 'nickname' : 'surname',
      guest_honorific: String(row.target_guest_honorific ?? ''),
    });
    const citySuffix = String(row.target_city ?? '').trim();
    targetPreviewText = citySuffix ? `${title} · ${citySuffix}` : title;
  }

  return {
    id: Number(row.id),
    reporterSubmissionId: Number(row.reporter_submission_id),
    reporterGuestCode: String(row.reporter_guest_code ?? ''),
    reporterFullName: String(row.reporter_full_name ?? ''),
    targetType: row.target_type,
    targetSubmissionId:
      row.target_submission_id !== null ? Number(row.target_submission_id) : null,
    targetGuestCode: String(row.target_guest_code ?? ''),
    targetFullName: String(row.target_full_name ?? ''),
    targetBoardPostId:
      row.target_board_post_id !== null ? Number(row.target_board_post_id) : null,
    targetPreviewText,
    reason: row.reason,
    detail: String(row.detail ?? ''),
    status: row.status,
    handleNote: String(row.handle_note ?? ''),
    handledByName: String(row.handled_by_name ?? ''),
    createdAt: String(row.created_at),
    handledAt: String(row.handled_at ?? ''),
  };
}

export function createClientReport(
  db: DatabaseSync,
  viewer: SubmissionRow,
  body: Record<string, unknown>
): { ok: true; reportId: number; message: string } {
  const viewerId = Number(viewer.id);
  const targetType = body.targetType;
  if (targetType !== 'submission' && targetType !== 'board_post') {
    throw new AppError(400, 'INVALID_TARGET_TYPE', '请选择有效的举报对象类型');
  }

  const rawReason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!VALID_REPORT_REASONS.has(rawReason as ReportReasonKey)) {
    throw new AppError(400, 'INVALID_REPORT_REASON', '请选择有效的举报原因');
  }
  const reason = rawReason as ReportReasonKey;

  let detail = '';
  if (body.detail !== undefined && body.detail !== null) {
    if (typeof body.detail !== 'string') {
      throw new AppError(400, 'INVALID_DETAIL', '举报补充说明必须为文本');
    }
    detail = body.detail.trim();
    if (detail.length > 300) {
      throw new AppError(400, 'INVALID_DETAIL', '举报补充说明不能超过 300 字');
    }
  }

  let targetSubmissionId: number | null = null;
  let targetBoardPostId: number | null = null;

  if (targetType === 'submission') {
    const guestCode =
      typeof body.targetGuestCode === 'string' ? body.targetGuestCode.trim().toUpperCase() : '';
    if (!guestCode) {
      throw new AppError(400, 'INVALID_GUEST_CODE', '请提供被举报嘉宾的编号');
    }
    const targetSub = db
      .prepare(`SELECT id, status FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
      .get(guestCode) as { id: number; status: string } | undefined;
    if (!targetSub || targetSub.status === 'invalid') {
      throw new AppError(404, 'TARGET_NOT_FOUND', '未找到该被举报嘉宾');
    }
    if (Number(targetSub.id) === viewerId) {
      throw new AppError(400, 'CANNOT_REPORT_SELF', '不能举报自己');
    }
    targetSubmissionId = Number(targetSub.id);
  } else {
    const postId = Number(body.targetBoardPostId);
    if (!Number.isInteger(postId) || postId <= 0) {
      throw new AppError(400, 'INVALID_POST_ID', '请提供有效的留言编号');
    }
    const post = db
      .prepare(
        `SELECT id, submission_id, status FROM board_posts WHERE id = ? AND status != 'deleted' LIMIT 1`
      )
      .get(postId) as { id: number; submission_id: number | null; status: string } | undefined;
    if (!post) {
      throw new AppError(404, 'TARGET_NOT_FOUND', '未找到该被举报留言');
    }
    if (post.submission_id !== null && Number(post.submission_id) === viewerId) {
      throw new AppError(400, 'CANNOT_REPORT_SELF', '不能举报自己发布的留言');
    }
    targetBoardPostId = Number(post.id);
    targetSubmissionId = post.submission_id !== null ? Number(post.submission_id) : null;
  }

  const nowIso = new Date().toISOString();
  const reportId = withTransaction(db, () => {
    const dup =
      targetType === 'submission'
        ? (db
            .prepare(
              `SELECT id FROM content_reports
               WHERE reporter_submission_id = ?
                 AND target_type = 'submission'
                 AND target_submission_id = ?
                 AND status = 'pending'
               LIMIT 1`
            )
            .get(viewerId, targetSubmissionId) as { id: number } | undefined)
        : (db
            .prepare(
              `SELECT id FROM content_reports
               WHERE reporter_submission_id = ?
                 AND target_type = 'board_post'
                 AND target_board_post_id = ?
                 AND status = 'pending'
               LIMIT 1`
            )
            .get(viewerId, targetBoardPostId) as { id: number } | undefined);

    if (dup) {
      throw new AppError(409, 'ALREADY_REPORTED', '您已举报过该内容，平台风控团队正在核查中');
    }

    const res = db
      .prepare(
        `INSERT INTO content_reports (
           reporter_submission_id, target_type, target_submission_id, target_board_post_id,
           reason, detail, status, handle_note, handled_by_user_id, created_at, handled_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending', '', NULL, ?, '')`
      )
      .run(viewerId, targetType, targetSubmissionId, targetBoardPostId, reason, detail, nowIso);

    return Number(res.lastInsertRowid);
  });

  return {
    ok: true,
    reportId,
    message: '举报已提交，平台风控与红娘团队将在 24 小时内核查处理',
  };
}

export function listAdminReports(
  db: DatabaseSync,
  options: { status?: string }
): { items: ContentReportItem[]; pendingCount: number } {
  const whereClauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (options.status && VALID_REPORT_STATUSES.has(options.status as ReportStatus)) {
    whereClauses.push(`cr.status = ?`);
    params.push(options.status);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `${REPORT_JOIN_SELECT}
       ${whereSql}
       ORDER BY CASE WHEN cr.status = 'pending' THEN 0 ELSE 1 END ASC, cr.created_at DESC, cr.id DESC
       LIMIT 100`
    )
    .all(...params) as unknown as ContentReportJoinedRow[];

  return {
    items: rows.map(mapReportRow),
    pendingCount: countPendingContentReports(db),
  };
}

export function handleAdminReport(
  db: DatabaseSync,
  reportId: number,
  admin: UserRow,
  body: Record<string, unknown>
): { ok: true; item: ContentReportItem } {
  const action = body.action;
  if (
    action !== 'unlist_guest' &&
    action !== 'hide_post' &&
    action !== 'resolve_only' &&
    action !== 'dismiss'
  ) {
    throw new AppError(400, 'INVALID_ACTION', '无效的风控处置动作');
  }

  let handleNote = '';
  if (body.handleNote !== undefined && body.handleNote !== null) {
    if (typeof body.handleNote !== 'string') {
      throw new AppError(400, 'INVALID_HANDLE_NOTE', '处理备注必须为文本');
    }
    handleNote = body.handleNote.trim().slice(0, 300);
  }

  const nowIso = new Date().toISOString();

  withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id, target_type, target_submission_id, target_board_post_id
         FROM content_reports
         WHERE id = ?
         LIMIT 1`
      )
      .get(reportId) as
      | {
          id: number;
          target_type: ReportTargetType;
          target_submission_id: number | null;
          target_board_post_id: number | null;
        }
      | undefined;

    if (!existing) {
      throw new AppError(404, 'REPORT_NOT_FOUND', '未找到该举报记录');
    }

    let nextStatus: ReportStatus = 'resolved';
    if (action === 'dismiss') {
      nextStatus = 'dismissed';
    } else if (action === 'unlist_guest') {
      if (existing.target_submission_id === null) {
        throw new AppError(400, 'NO_TARGET_SUBMISSION', '该举报未关联客户档案，无法执行下架操作');
      }
      db.prepare(
        `UPDATE submissions
         SET guest_public_visible = 0, is_featured = 0, updated_at = ?
         WHERE id = ?`
      ).run(nowIso, Number(existing.target_submission_id));

      const auditReason = handleNote
        ? `风控举报(#${reportId})核实下架大厅展示：${handleNote}`
        : `风控举报(#${reportId})核实下架大厅展示`;

      db.prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      ).run(Number(existing.target_submission_id), Number(admin.id), auditReason, nowIso);
    } else if (action === 'hide_post') {
      if (existing.target_board_post_id === null) {
        throw new AppError(400, 'NO_TARGET_POST', '该举报未关联留言墙帖子，无法执行隐藏操作');
      }
      db.prepare(
        `UPDATE board_posts
         SET status = 'hidden', updated_at = ?
         WHERE id = ?`
      ).run(nowIso, Number(existing.target_board_post_id));
    }

    db.prepare(
      `UPDATE content_reports
       SET status = ?, handle_note = ?, handled_by_user_id = ?, handled_at = ?
       WHERE id = ?`
    ).run(nextStatus, handleNote, Number(admin.id), nowIso, reportId);
  });

  const updatedRow = db
    .prepare(`${REPORT_JOIN_SELECT} WHERE cr.id = ? LIMIT 1`)
    .get(reportId) as unknown as ContentReportJoinedRow | undefined;

  if (!updatedRow) {
    throw new AppError(404, 'REPORT_NOT_FOUND', '未找到该举报记录');
  }

  return {
    ok: true,
    item: mapReportRow(updatedRow),
  };
}
