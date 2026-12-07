import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/index.js';
import type { BoardPostStatus, BoardReplyItem, UserRow } from '../types.js';
import { AppError } from '../utils/errors.js';
import { getJoinedBoardPostById, type BoardViewMode } from './boardQueries.js';
import {
  mapBoardReplyRow,
  REPLY_JOIN_SELECT,
  type BoardReplyJoinedRow,
} from './boardReplies.js';

export function createStaffOfficialBoardReply(
  db: DatabaseSync,
  postId: number,
  staffUser: UserRow,
  body: Record<string, unknown>
): { ok: true; item: BoardReplyItem } {
  const post = getJoinedBoardPostById(db, postId);
  if (!post || post.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }

  if (typeof body.content !== 'string') {
    throw new AppError(400, 'INVALID_CONTENT', '官方回复内容必须为文本');
  }
  const content = body.content.trim();
  if (content.length < 2 || content.length > 500) {
    throw new AppError(400, 'INVALID_CONTENT', '官方回复内容长度须在 2~500 字之间');
  }

  const aliasName =
    typeof body.aliasName === 'string' && body.aliasName.trim()
      ? body.aliasName.trim().slice(0, 40)
      : `${String(staffUser.display_name).trim() || '红娘老师'}（红娘）`;

  const replyToAlias =
    typeof body.replyToAlias === 'string' ? body.replyToAlias.trim().slice(0, 40) : '';

  const nowIso = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO board_replies (
         post_id, submission_id, staff_user_id, is_anonymous, alias_name,
         reply_to_alias, content, ip_region, status, is_read_by_author, created_at
       ) VALUES (?, NULL, ?, 0, ?, ?, ?, '官方认证', 'published', 0, ?)`
    )
    .run(postId, Number(staffUser.id), aliasName, replyToAlias, content, nowIso);

  const replyId = Number(res.lastInsertRowid);
  const joined = db
    .prepare(`${REPLY_JOIN_SELECT} WHERE br.id = ? LIMIT 1`)
    .get(replyId) as unknown as BoardReplyJoinedRow | undefined;

  if (!joined) {
    throw new AppError(500, 'REPLY_CREATE_FAILED', '官方回复发布失败');
  }

  const viewMode: BoardViewMode = staffUser.role === 'admin' ? 'admin' : 'matchmaker';
  return {
    ok: true,
    item: mapBoardReplyRow(joined, post, viewMode, null, Number(staffUser.id)),
  };
}

export function moderateStaffBoardReply(
  db: DatabaseSync,
  replyId: number,
  staffUser: UserRow,
  body: Record<string, unknown>
): { ok: true; item: BoardReplyItem } {
  const existing = db
    .prepare(
      `SELECT id, post_id, submission_id, status FROM board_replies WHERE id = ? LIMIT 1`
    )
    .get(replyId) as
    | { id: number; post_id: number; submission_id: number | null; status: BoardPostStatus }
    | undefined;

  if (!existing || existing.status === 'deleted') {
    throw new AppError(404, 'REPLY_NOT_FOUND', '该回复不存在或已删除');
  }

  const nextStatus = body.status;
  if (nextStatus !== 'published' && nextStatus !== 'hidden') {
    throw new AppError(400, 'INVALID_STATUS', '回复状态仅支持 published 或 hidden');
  }

  const nowIso = new Date().toISOString();
  const reason = `留言墙巡查：将回复(#${replyId})状态调整为 ${nextStatus === 'hidden' ? '隐藏' : '公开'}`;

  withTransaction(db, () => {
    db.prepare(`UPDATE board_replies SET status = ? WHERE id = ?`).run(nextStatus, replyId);
    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'board_moderate', NULL, NULL, ?, ?, ?)`
    ).run(existing.submission_id, Number(staffUser.id), reason, nowIso);
  });

  const post = getJoinedBoardPostById(db, Number(existing.post_id));
  const joined = db
    .prepare(`${REPLY_JOIN_SELECT} WHERE br.id = ? LIMIT 1`)
    .get(replyId) as unknown as BoardReplyJoinedRow | undefined;

  if (!post || !joined) {
    throw new AppError(404, 'REPLY_NOT_FOUND', '该回复不存在');
  }

  const viewMode: BoardViewMode = staffUser.role === 'admin' ? 'admin' : 'matchmaker';
  return {
    ok: true,
    item: mapBoardReplyRow(joined, post, viewMode, null, Number(staffUser.id)),
  };
}

export function deleteAdminBoardReply(
  db: DatabaseSync,
  replyId: number,
  admin: UserRow
): { ok: true } {
  const existing = db
    .prepare(`SELECT id, submission_id FROM board_replies WHERE id = ? LIMIT 1`)
    .get(replyId) as { id: number; submission_id: number | null } | undefined;

  if (!existing) {
    throw new AppError(404, 'REPLY_NOT_FOUND', '该回复不存在');
  }

  const nowIso = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(`UPDATE board_replies SET status = 'deleted' WHERE id = ?`).run(replyId);
    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'board_moderate', NULL, NULL, ?, ?, ?)`
    ).run(existing.submission_id, Number(admin.id), `管理员删除留言墙回复(#${replyId})`, nowIso);
  });

  return { ok: true };
}
