import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { withTransaction } from '../db/index.js';
import {
  getBoardPolicySettings,
  getSystemSettings,
  type BoardPolicySettings,
} from '../db/settings.js';
import type {
  BoardPostStatus,
  BoardRepliesResponse,
  BoardReplyItem,
  MemberTier,
  SubmissionRow,
} from '../types.js';
import { validateBoardReplyContent } from '../utils/contentGuard.js';
import { AppError } from '../utils/errors.js';
import { formatDisplayIpRegion, resolveIpRegion } from '../utils/ipRegion.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';
import { recordAndMaybeSendBoardRiskInterceptWebhook } from '../utils/webhookOps.js';
import {
  assertCanSpeakOnBoard,
  buildAntiPoachingMaskedLabel,
  countUnreadBoardRepliesForAuthor,
  countUserBoardRepliesToday,
  FREE_POST_REPLY_LIMIT,
  generateAnonymousAlias,
  getBoardQuotasForVip,
  isVipBoardMember,
  OFFICIAL_POST_REPLY_LIMIT,
  VIP_POST_REPLY_LIMIT,
} from './boardEligibility.js';
import {
  getJoinedBoardPostById,
  type BoardPostJoinedRow,
  type BoardViewMode,
} from './boardQueries.js';
import { isMutuallyBlocked } from './safetyAndActivity.js';

export interface BoardReplyJoinedRow {
  id: number;
  post_id: number;
  submission_id: number | null;
  staff_user_id: number | null;
  is_anonymous: number;
  alias_name: string;
  reply_to_alias: string;
  content: string;
  ip_region: string;
  status: BoardPostStatus;
  is_read_by_author: number;
  created_at: string;
  sub_id: number | null;
  sub_owner_matchmaker_id: number | null;
  sub_owner_display_name: string | null;
  sub_guest_code: string | null;
  sub_full_name: string | null;
  sub_gender: 'male' | 'female' | null;
  sub_birth_year: number | null;
  sub_age: number | null;
  sub_city: string | null;
  sub_ip_region: string | null;
  sub_status: string | null;
  sub_guest_public_visible: number | null;
  sub_is_paired: number | null;
  sub_guest_nickname: string | null;
  sub_guest_display_mode: 'surname' | 'nickname' | null;
  sub_guest_honorific: string | null;
  sub_member_tier: MemberTier | null;
  sub_member_expires_at: string | null;
  sub_board_banned_until: string | null;
  sub_board_ban_reason: string | null;
  staff_display_name: string | null;
}

export const REPLY_JOIN_SELECT = `
  SELECT
    br.id,
    br.post_id,
    br.submission_id,
    br.staff_user_id,
    br.is_anonymous,
    br.alias_name,
    br.reply_to_alias,
    br.content,
    br.ip_region,
    br.status,
    br.is_read_by_author,
    br.created_at,
    s.id AS sub_id,
    s.owner_matchmaker_id AS sub_owner_matchmaker_id,
    ou.display_name AS sub_owner_display_name,
    s.guest_code AS sub_guest_code,
    s.full_name AS sub_full_name,
    s.gender AS sub_gender,
    s.birth_year AS sub_birth_year,
    s.age AS sub_age,
    s.city AS sub_city,
    s.ip_region AS sub_ip_region,
    s.status AS sub_status,
    s.guest_public_visible AS sub_guest_public_visible,
    s.is_paired AS sub_is_paired,
    s.guest_nickname AS sub_guest_nickname,
    s.guest_display_mode AS sub_guest_display_mode,
    s.guest_honorific AS sub_guest_honorific,
    s.member_tier AS sub_member_tier,
    s.member_expires_at AS sub_member_expires_at,
    s.board_banned_until AS sub_board_banned_until,
    s.board_ban_reason AS sub_board_ban_reason,
    su.display_name AS staff_display_name
  FROM board_replies br
  LEFT JOIN submissions s ON s.id = br.submission_id
  LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
  LEFT JOIN users su ON su.id = br.staff_user_id
`;

export function parseBoardReplyIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的回复编号');
  }
  return id;
}

function resolvePostReplyLimit(
  post: BoardPostJoinedRow,
  policy: Pick<BoardPolicySettings, 'freePostReplyCapacity' | 'vipPostReplyCapacity'>
): number {
  if (post.submission_id === null) {
    return Math.max(policy.vipPostReplyCapacity, OFFICIAL_POST_REPLY_LIMIT);
  }
  const authorIsVip = isVipBoardMember({
    member_tier: post.sub_member_tier ?? 'free',
    member_expires_at: post.sub_member_expires_at ?? '',
  });
  return authorIsVip ? policy.vipPostReplyCapacity : policy.freePostReplyCapacity;
}

export function mapBoardReplyRow(
  row: BoardReplyJoinedRow,
  post: Pick<BoardPostJoinedRow, 'submission_id' | 'category'>,
  mode: BoardViewMode,
  viewerSubmissionId: number | null,
  staffUserId?: number | null
): BoardReplyItem {
  const isOfficial = row.staff_user_id !== null || row.submission_id === null;
  const hasValidSub = row.submission_id !== null && row.sub_id !== null;
  const isAnonymous = !isOfficial && Number(row.is_anonymous ?? 1) === 1;
  const isPaired = Number(row.sub_is_paired ?? 0) === 1;
  const isInvalidSub = row.sub_status === 'invalid';
  const isPublicVisible = Number(row.sub_guest_public_visible ?? 0) === 1;

  let authorGender: 'male' | 'female' | 'official' = 'official';
  let authorAge: number | null = null;
  let authorIsVip = false;
  let authorLabel = String(row.alias_name ?? '').trim();
  let authorGuestCode: string | null = null;

  if (isOfficial) {
    authorGender = 'official';
    authorLabel =
      authorLabel ||
      (row.staff_display_name ? `${row.staff_display_name}（红娘）` : '非诚勿扰红娘官方');
  } else if (hasValidSub) {
    authorGender = row.sub_gender === 'female' ? 'female' : 'male';
    authorAge =
      row.sub_age !== null && row.sub_age !== undefined ? Number(row.sub_age) : null;
    authorIsVip = isVipBoardMember({
      member_tier: row.sub_member_tier ?? 'free',
      member_expires_at: row.sub_member_expires_at ?? '',
    });

    if (isAnonymous) {
      authorLabel =
        authorLabel || generateAnonymousAlias(Number(row.submission_id), post.category);
      authorGuestCode = null;
    } else {
      authorLabel = buildPublicDisplayTitle({
        full_name: String(row.sub_full_name ?? ''),
        gender: authorGender,
        birth_year: row.sub_birth_year,
        guest_nickname: String(row.sub_guest_nickname ?? ''),
        guest_display_mode:
          row.sub_guest_display_mode === 'nickname' ? 'nickname' : 'surname',
        guest_honorific: String(row.sub_guest_honorific ?? ''),
      });
      authorGuestCode =
        isPublicVisible && !isPaired && !isInvalidSub && row.sub_guest_code
          ? String(row.sub_guest_code)
          : null;
    }
  } else {
    authorLabel = authorLabel || '往期嘉宾';
  }

  const isPostAuthor = Boolean(
    !isOfficial &&
      post.submission_id !== null &&
      row.submission_id !== null &&
      Number(row.submission_id) === Number(post.submission_id)
  );

  const isMine = Boolean(
    viewerSubmissionId &&
      row.submission_id !== null &&
      Number(row.submission_id) === viewerSubmissionId
  );

  const item: BoardReplyItem = {
    id: Number(row.id),
    postId: Number(row.post_id),
    isAnonymous,
    isOfficial,
    isPostAuthor,
    isMine,
    authorLabel,
    authorGender,
    authorAge,
    authorGuestCode,
    authorIsVip,
    replyToAlias: String(row.reply_to_alias ?? ''),
    content: String(row.content ?? ''),
    ipRegion: isOfficial
      ? String(row.ip_region ?? '').trim() || '官方认证'
      : formatDisplayIpRegion(
          row.ip_region && row.ip_region !== '本地' ? row.ip_region : row.sub_ip_region,
          row.sub_city
        ),
    status: row.status,
    isReadByAuthor: Number(row.is_read_by_author ?? 0) === 1,
    createdAt: String(row.created_at),
  };

  if (mode === 'admin') {
    item.submissionId = row.submission_id !== null ? Number(row.submission_id) : null;
    item.authorFullName = hasValidSub ? String(row.sub_full_name ?? '') : '';
    item.authorRealGuestCode = hasValidSub ? String(row.sub_guest_code ?? '') : '';
    item.ownerMatchmakerName = hasValidSub ? String(row.sub_owner_display_name ?? '') : '';
    item.isMyGuest = hasValidSub;
    item.authorBoardBannedUntil = hasValidSub ? String(row.sub_board_banned_until ?? '') : '';
    item.authorBoardBanReason = hasValidSub ? String(row.sub_board_ban_reason ?? '') : '';
  } else if (mode === 'matchmaker') {
    const isMyGuest = Boolean(
      hasValidSub &&
        staffUserId &&
        Number(row.sub_owner_matchmaker_id) === Number(staffUserId)
    );
    item.ownerMatchmakerName = hasValidSub ? String(row.sub_owner_display_name ?? '') : '';
    item.isMyGuest = isMyGuest;
    item.authorBoardBannedUntil = hasValidSub ? String(row.sub_board_banned_until ?? '') : '';
    item.authorBoardBanReason = hasValidSub ? String(row.sub_board_ban_reason ?? '') : '';
    if (isMyGuest) {
      item.submissionId = row.submission_id !== null ? Number(row.submission_id) : null;
      item.authorFullName = String(row.sub_full_name ?? '');
      item.authorRealGuestCode = String(row.sub_guest_code ?? '');
    } else if (hasValidSub) {
      item.authorMaskedLabel = buildAntiPoachingMaskedLabel(
        row.sub_full_name,
        row.sub_gender,
        row.sub_guest_honorific
      );
    }
  }

  return item;
}

export function listBoardReplies(
  db: DatabaseSync,
  postId: number,
  options: {
    mode: BoardViewMode;
    viewer?: SubmissionRow | null;
    staffUserId?: number | null;
    autoMarkRead?: boolean;
  }
): BoardRepliesResponse {
  const post = getJoinedBoardPostById(db, postId);
  if (!post || post.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }
  if (options.mode === 'public' && post.status !== 'published') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已下架');
  }

  const viewer = options.viewer ?? null;
  const viewerId = viewer ? Number(viewer.id) : null;

  if (
    options.mode === 'public' &&
    viewerId &&
    post.submission_id !== null &&
    Number(post.submission_id) === viewerId &&
    options.autoMarkRead !== false
  ) {
    db.prepare(
      `UPDATE board_replies
       SET is_read_by_author = 1
       WHERE post_id = ? AND status = 'published' AND is_read_by_author = 0`
    ).run(postId);
  }

  const whereClauses: string[] = ['br.post_id = ?'];
  const params: SQLInputValue[] = [postId];

  if (options.mode === 'public') {
    whereClauses.push(`br.status = 'published'`);
    if (viewerId) {
      whereClauses.push(
        `(br.submission_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = br.submission_id)
             OR (ub.blocker_submission_id = br.submission_id AND ub.blocked_submission_id = ?)
        ))`
      );
      params.push(viewerId, viewerId);
    }
  } else {
    whereClauses.push(`br.status != 'deleted'`);
  }

  const rows = db
    .prepare(
      `${REPLY_JOIN_SELECT}
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY br.created_at ASC, br.id ASC`
    )
    .all(...params) as unknown as BoardReplyJoinedRow[];

  const publishedCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM board_replies WHERE post_id = ? AND status = 'published'`)
    .get(postId) as { cnt: number } | undefined;

  const policy = getBoardPolicySettings(db);
  const replyLimit = resolvePostReplyLimit(post, policy);
  const items = rows.map((r) =>
    mapBoardReplyRow(r, post, options.mode, viewerId, options.staffUserId ?? null)
  );

  const response: BoardRepliesResponse = {
    postId,
    items,
    replyCount: Number(publishedCountRow?.cnt ?? 0),
    replyLimit,
    vipPostReplyCapacity: policy.vipPostReplyCapacity,
  };

  if (options.mode === 'public' && viewer && viewerId) {
    const quotas = getBoardQuotasForVip(isVipBoardMember(viewer), policy);
    const usedToday = countUserBoardRepliesToday(db, viewerId);
    response.dailyReplyLimit = quotas.dailyReplyLimit;
    response.remainingRepliesToday = Math.max(0, quotas.dailyReplyLimit - usedToday);
    response.unreadBoardReplyCount = countUnreadBoardRepliesForAuthor(db, viewerId);
  }

  return response;
}

export async function createClientBoardReply(
  db: DatabaseSync,
  config: AppConfig,
  postId: number,
  viewer: SubmissionRow,
  body: Record<string, unknown>,
  clientIp: string
): Promise<{
  ok: true;
  item: BoardReplyItem;
  replyCount: number;
  replyLimit: number;
  remainingRepliesToday: number;
  dailyReplyLimit: number;
}> {
  const settings = getSystemSettings(db, config);
  const policy: BoardPolicySettings = {
    boardRequireVerifiedId: settings.boardRequireVerifiedId ?? true,
    freeDailyBoardPostLimit: settings.freeDailyBoardPostLimit ?? 5,
    vipDailyBoardPostLimit: settings.vipDailyBoardPostLimit ?? 40,
    freeDailyBoardReplyLimit: settings.freeDailyBoardReplyLimit ?? 30,
    vipDailyBoardReplyLimit: settings.vipDailyBoardReplyLimit ?? 200,
    freePostReplyCapacity: settings.freePostReplyCapacity ?? FREE_POST_REPLY_LIMIT,
    vipPostReplyCapacity: settings.vipPostReplyCapacity ?? VIP_POST_REPLY_LIMIT,
  };
  assertCanSpeakOnBoard(viewer, { requireVerifiedId: policy.boardRequireVerifiedId });

  const viewerId = Number(viewer.id);
  const post = getJoinedBoardPostById(db, postId);
  if (!post || post.status !== 'published') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已下架');
  }

  if (
    post.submission_id !== null &&
    Number(post.submission_id) !== viewerId &&
    isMutuallyBlocked(db, viewerId, Number(post.submission_id))
  ) {
    throw new AppError(403, 'BLOCKED', '双方存在屏蔽关系，无法回复该留言');
  }

  let content: string;
  try {
    content = validateBoardReplyContent(body.content, settings.boardBannedWords);
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.code === 'CONTACT_INFO_BLOCKED' || err.code === 'SENSITIVE_WORD_BLOCKED')
    ) {
      recordAndMaybeSendBoardRiskInterceptWebhook(db, config, {
        viewer,
        errorCode: err.code,
        source: 'reply',
      });
    }
    throw err;
  }
  const isAnonymous = body.isAnonymous === false ? false : true;
  const replyToAlias =
    typeof body.replyToAlias === 'string' ? body.replyToAlias.trim().slice(0, 40) : '';

  const isPostAuthor = post.submission_id !== null && Number(post.submission_id) === viewerId;

  // Preserve original anonymous alias when post author replies to own post (even days later)
  const aliasName = isAnonymous
    ? isPostAuthor && Number(post.is_anonymous ?? 1) === 1 && String(post.alias_name ?? '').trim()
      ? String(post.alias_name).trim()
      : generateAnonymousAlias(viewerId, post.category)
    : '';

  const resolvedRegion = await resolveIpRegion(clientIp);
  const effectiveIpRegion =
    resolvedRegion && resolvedRegion !== '本地'
      ? resolvedRegion
      : String(viewer.ip_region ?? '').trim();
  const replyIpRegion = formatDisplayIpRegion(effectiveIpRegion, viewer.city) || '本地';

  const replyLimit = resolvePostReplyLimit(post, policy);
  const viewerQuotas = getBoardQuotasForVip(isVipBoardMember(viewer), policy);
  const nowIso = new Date().toISOString();

  const { replyId, replyCount, remainingRepliesToday } = withTransaction(db, () => {
    const cntRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM board_replies WHERE post_id = ? AND status = 'published'`
      )
      .get(postId) as { cnt: number } | undefined;
    const currentReplies = Number(cntRow?.cnt ?? 0);

    if (replyLimit <= 0) {
      const zeroMsg =
        policy.vipPostReplyCapacity > 0
          ? `当前帖主等级暂未开放接收回复（升级 VIP 会员单帖最多可接收 ${policy.vipPostReplyCapacity} 条回复）`
          : '管理员已暂关闭留言墙回复接收功能';
      throw new AppError(403, 'BOARD_REPLY_LIMIT_REACHED', zeroMsg);
    }

    if (currentReplies >= replyLimit) {
      const capMsg =
        replyLimit < policy.vipPostReplyCapacity
          ? `该帖回复已达 ${replyLimit} 条上限（升级 VIP 会员单帖最多可接收 ${policy.vipPostReplyCapacity} 条回复）`
          : `该帖回复已达 ${replyLimit} 条上限，暂无法继续回复`;
      throw new AppError(403, 'BOARD_REPLY_LIMIT_REACHED', capMsg);
    }

    if (viewerQuotas.dailyReplyLimit <= 0) {
      throw new AppError(
        403,
        'DAILY_REPLY_LIMIT',
        '当前会员等级暂未开放留言墙回复权限（管理员已将每日回复额度设为 0）'
      );
    }

    const usedRepliesToday = countUserBoardRepliesToday(db, viewerId);
    if (usedRepliesToday >= viewerQuotas.dailyReplyLimit) {
      throw new AppError(
        429,
        'DAILY_REPLY_LIMIT',
        `今日回复次数已达上限（每日最多 ${viewerQuotas.dailyReplyLimit} 条），明天再来互动吧`
      );
    }

    const res = db
      .prepare(
        `INSERT INTO board_replies (
           post_id, submission_id, staff_user_id, is_anonymous, alias_name,
           reply_to_alias, content, ip_region, status, is_read_by_author, created_at
         ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'published', ?, ?)`
      )
      .run(
        postId,
        viewerId,
        isAnonymous ? 1 : 0,
        aliasName,
        replyToAlias,
        content,
        replyIpRegion,
        isPostAuthor ? 1 : 0,
        nowIso
      );

    return {
      replyId: Number(res.lastInsertRowid),
      replyCount: currentReplies + 1,
      remainingRepliesToday: Math.max(0, viewerQuotas.dailyReplyLimit - (usedRepliesToday + 1)),
    };
  });

  const joined = db
    .prepare(`${REPLY_JOIN_SELECT} WHERE br.id = ? LIMIT 1`)
    .get(replyId) as unknown as BoardReplyJoinedRow | undefined;

  if (!joined) {
    throw new AppError(500, 'REPLY_CREATE_FAILED', '回复发布失败，请稍后重试');
  }

  return {
    ok: true,
    item: mapBoardReplyRow(joined, post, 'public', viewerId, null),
    replyCount,
    replyLimit,
    remainingRepliesToday,
    dailyReplyLimit: viewerQuotas.dailyReplyLimit,
  };
}

export function markBoardPostRepliesRead(
  db: DatabaseSync,
  postId: number,
  viewerSubmissionId: number
): { ok: true; unreadBoardReplyCount: number } {
  const post = db
    .prepare(`SELECT id, submission_id, status FROM board_posts WHERE id = ? LIMIT 1`)
    .get(postId) as { id: number; submission_id: number | null; status: string } | undefined;

  if (!post || post.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }
  if (post.submission_id === null || Number(post.submission_id) !== viewerSubmissionId) {
    throw new AppError(403, 'FORBIDDEN', '仅帖主本人可标记该帖回复为已读');
  }

  db.prepare(
    `UPDATE board_replies
     SET is_read_by_author = 1
     WHERE post_id = ? AND status = 'published' AND is_read_by_author = 0`
  ).run(postId);

  return {
    ok: true,
    unreadBoardReplyCount: countUnreadBoardRepliesForAuthor(db, viewerSubmissionId),
  };
}

export function deleteClientBoardReply(
  db: DatabaseSync,
  replyId: number,
  viewerSubmissionId: number
): { ok: true } {
  const existing = db
    .prepare(`SELECT id, submission_id, status FROM board_replies WHERE id = ? LIMIT 1`)
    .get(replyId) as
    | { id: number; submission_id: number | null; status: BoardPostStatus }
    | undefined;

  if (!existing || existing.status === 'deleted') {
    throw new AppError(404, 'REPLY_NOT_FOUND', '该回复不存在或已删除');
  }
  if (existing.submission_id === null || Number(existing.submission_id) !== viewerSubmissionId) {
    throw new AppError(403, 'FORBIDDEN', '您只能删除自己发布的回复');
  }

  db.prepare(`UPDATE board_replies SET status = 'deleted' WHERE id = ?`).run(replyId);
  return { ok: true };
}

export {
  createStaffOfficialBoardReply,
  deleteAdminBoardReply,
  moderateStaffBoardReply,
} from './boardReplyModeration.js';
