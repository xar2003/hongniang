import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/index.js';
import { getBoardPolicySettings } from '../db/settings.js';
import type {
  BoardBanDuration,
  BoardPostCategory,
  BoardPostItem,
  BoardPostStatus,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import {
  DEFAULT_OFFICIAL_ALIAS,
  getJoinedBoardPostById,
  loadPostReplyCountMap,
  mapBoardPostRow,
  VALID_BOARD_CATEGORIES,
  type BoardViewMode,
} from './boardQueries.js';

const BAN_DURATION_DAYS: Record<Exclude<BoardBanDuration, 'permanent' | 'unban'>, number> = {
  '3d': 3,
  '7d': 7,
  '30d': 30,
};

export function createAdminOfficialBoardPost(
  db: DatabaseSync,
  body: Record<string, unknown>
): { ok: true; item: BoardPostItem } {
  let category: BoardPostCategory = 'topic';
  if (body.category !== undefined && body.category !== null && body.category !== '') {
    if (
      typeof body.category !== 'string' ||
      !VALID_BOARD_CATEGORIES.has(body.category as BoardPostCategory)
    ) {
      throw new AppError(400, 'INVALID_CATEGORY', '无效的留言分类');
    }
    category = body.category as BoardPostCategory;
  }

  if (typeof body.content !== 'string') {
    throw new AppError(400, 'INVALID_CONTENT', '官方话题内容必须为文本');
  }
  const content = body.content.trim();
  if (content.length < 2 || content.length > 500) {
    throw new AppError(400, 'INVALID_CONTENT', '官方话题内容长度须在 2~500 字之间');
  }

  const aliasName =
    typeof body.aliasName === 'string' && body.aliasName.trim()
      ? body.aliasName.trim().slice(0, 40)
      : DEFAULT_OFFICIAL_ALIAS;
  const isPinned = body.isPinned === false ? 0 : 1;
  const ipRegion =
    typeof body.ipRegion === 'string' && body.ipRegion.trim()
      ? body.ipRegion.trim().slice(0, 32)
      : '官方认证';
  const targetGuestCode =
    typeof body.targetGuestCode === 'string'
      ? body.targetGuestCode.trim().toUpperCase().slice(0, 20)
      : '';

  const nowIso = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO board_posts (
         submission_id, category, is_anonymous, alias_name, target_guest_code,
         content, ip_region, like_count, status, is_pinned, created_at, updated_at
       ) VALUES (NULL, ?, 0, ?, ?, ?, ?, 0, 'published', ?, ?, ?)`
    )
    .run(category, aliasName, targetGuestCode, content, ipRegion, isPinned, nowIso, nowIso);

  const postId = Number(res.lastInsertRowid);
  const joined = getJoinedBoardPostById(db, postId);
  if (!joined) {
    throw new AppError(500, 'BOARD_CREATE_FAILED', '官方话题发布失败');
  }

  const policy = getBoardPolicySettings(db);
  return {
    ok: true,
    item: mapBoardPostRow(joined, 'admin', null, new Set<number>(), {
      replyCount: 0,
      postReplyLimits: {
        free: policy.freePostReplyCapacity,
        vip: policy.vipPostReplyCapacity,
      },
    }),
  };
}

export function moderateAdminBoardPost(
  db: DatabaseSync,
  postId: number,
  body: Record<string, unknown>
): { ok: true; item: BoardPostItem } {
  const existing = db
    .prepare(`SELECT id, status, is_pinned FROM board_posts WHERE id = ? LIMIT 1`)
    .get(postId) as
    | { id: number; status: BoardPostStatus; is_pinned: number }
    | undefined;

  if (!existing || existing.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }

  let nextPinned = Number(existing.is_pinned);
  let nextStatus: BoardPostStatus = existing.status;
  let changed = false;

  if (body.isPinned !== undefined) {
    if (typeof body.isPinned !== 'boolean') {
      throw new AppError(400, 'INVALID_PARAMS', '置顶状态必须为布尔值');
    }
    nextPinned = body.isPinned ? 1 : 0;
    changed = true;
  }

  if (body.status !== undefined) {
    if (body.status !== 'published' && body.status !== 'hidden') {
      throw new AppError(400, 'INVALID_STATUS', '状态仅支持 published 或 hidden');
    }
    nextStatus = body.status;
    changed = true;
  }

  if (!changed) {
    throw new AppError(400, 'INVALID_PARAMS', '请提供需要修改的置顶或展示状态');
  }

  db.prepare(
    `UPDATE board_posts
     SET is_pinned = ?, status = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextPinned, nextStatus, new Date().toISOString(), postId);

  const joined = getJoinedBoardPostById(db, postId);
  if (!joined) {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在');
  }

  const replyMap = loadPostReplyCountMap(db, [postId], false);
  const policy = getBoardPolicySettings(db);
  return {
    ok: true,
    item: mapBoardPostRow(joined, 'admin', null, new Set<number>(), {
      replyCount: replyMap.get(postId) ?? 0,
      postReplyLimits: {
        free: policy.freePostReplyCapacity,
        vip: policy.vipPostReplyCapacity,
      },
    }),
  };
}

export function moderateMatchmakerBoardPost(
  db: DatabaseSync,
  postId: number,
  staffUser: UserRow,
  body: Record<string, unknown>
): { ok: true; item: BoardPostItem } {
  const existing = db
    .prepare(`SELECT id, submission_id, status FROM board_posts WHERE id = ? LIMIT 1`)
    .get(postId) as
    | { id: number; submission_id: number | null; status: BoardPostStatus }
    | undefined;

  if (!existing || existing.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }

  const nextStatus = body.status;
  if (nextStatus !== 'published' && nextStatus !== 'hidden') {
    throw new AppError(400, 'INVALID_STATUS', '状态仅支持 published 或 hidden');
  }

  const nowIso = new Date().toISOString();
  const reason = `留言墙巡查：将主帖(#${postId})状态调整为 ${nextStatus === 'hidden' ? '隐藏' : '公开'}`;

  withTransaction(db, () => {
    db.prepare(`UPDATE board_posts SET status = ?, updated_at = ? WHERE id = ?`).run(
      nextStatus,
      nowIso,
      postId
    );
    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'board_moderate', NULL, NULL, ?, ?, ?)`
    ).run(existing.submission_id, Number(staffUser.id), reason, nowIso);
  });

  const joined = getJoinedBoardPostById(db, postId);
  if (!joined) {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在');
  }

  const replyMap = loadPostReplyCountMap(db, [postId], false);
  const policy = getBoardPolicySettings(db);
  const mode: BoardViewMode = staffUser.role === 'admin' ? 'admin' : 'matchmaker';
  return {
    ok: true,
    item: mapBoardPostRow(joined, mode, null, new Set<number>(), {
      staffUserId: Number(staffUser.id),
      replyCount: replyMap.get(postId) ?? 0,
      postReplyLimits: {
        free: policy.freePostReplyCapacity,
        vip: policy.vipPostReplyCapacity,
      },
    }),
  };
}

export function deleteAdminBoardPost(db: DatabaseSync, postId: number): { ok: true } {
  const existing = db
    .prepare(`SELECT id FROM board_posts WHERE id = ? LIMIT 1`)
    .get(postId) as { id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在');
  }

  db.prepare(`UPDATE board_posts SET status = 'deleted', updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    postId
  );

  return { ok: true };
}

export function updateSubmissionBoardBan(
  db: DatabaseSync,
  submissionId: number,
  admin: UserRow,
  body: Record<string, unknown>
): {
  ok: true;
  submissionId: number;
  boardBannedUntil: string;
  boardBanReason: string;
} {
  const existing = db
    .prepare(`SELECT id FROM submissions WHERE id = ? LIMIT 1`)
    .get(submissionId) as { id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户档案');
  }

  const duration = body.duration;
  if (
    duration !== '3d' &&
    duration !== '7d' &&
    duration !== '30d' &&
    duration !== 'permanent' &&
    duration !== 'unban'
  ) {
    throw new AppError(
      400,
      'INVALID_DURATION',
      '禁言时长仅支持 3d、7d、30d、permanent 或 unban'
    );
  }

  let reason = '';
  if (body.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== 'string') {
      throw new AppError(400, 'INVALID_REASON', '禁言原因必须为文本');
    }
    reason = body.reason.trim().slice(0, 200);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let boardBannedUntil = '';
  let boardBanReason = '';
  let auditSummary = '';

  if (duration === 'unban') {
    boardBannedUntil = '';
    boardBanReason = '';
    auditSummary = reason ? `解除留言墙禁言：${reason}` : '解除留言墙禁言';
  } else if (duration === 'permanent') {
    boardBannedUntil = 'permanent';
    boardBanReason = reason || '违反社区规范';
    auditSummary = `留言墙永久禁言：${boardBanReason}`;
  } else {
    const days = BAN_DURATION_DAYS[duration];
    boardBannedUntil = new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
    boardBanReason = reason || '违反社区规范';
    auditSummary = `留言墙禁言 ${days} 天（至 ${boardBannedUntil.slice(0, 10)}）：${boardBanReason}`;
  }

  withTransaction(db, () => {
    db.prepare(
      `UPDATE submissions
       SET board_banned_until = ?, board_ban_reason = ?, updated_at = ?
       WHERE id = ?`
    ).run(boardBannedUntil, boardBanReason, nowIso, submissionId);

    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'board_ban', NULL, NULL, ?, ?, ?)`
    ).run(submissionId, Number(admin.id), auditSummary, nowIso);
  });

  return {
    ok: true,
    submissionId,
    boardBannedUntil,
    boardBanReason,
  };
}
