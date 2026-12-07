import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { AppContext } from '../context.js';
import { withTransaction } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import type {
  BoardPostCategory,
  BoardPostItem,
  BoardPostStatus,
  SubmissionRow,
  UserRow,
} from '../types.js';
import { validateBoardContent } from '../utils/contentGuard.js';
import { AppError } from '../utils/errors.js';
import { formatDisplayIpRegion, resolveIpRegion } from '../utils/ipRegion.js';
import { sendMatchEventWebhook } from '../utils/webhook.js';
import {
  recordAndMaybeSendBoardRiskInterceptWebhook,
  resolveMatchmakerBadge,
  sendBoardQaWebhook,
} from '../utils/webhookOps.js';
import {
  createAdminOfficialBoardPost,
  deleteAdminBoardPost,
  moderateAdminBoardPost,
  moderateMatchmakerBoardPost,
  updateSubmissionBoardBan,
} from './boardAdmin.js';
import {
  assertCanSpeakOnBoard,
  countUnreadConfessionsForGuest,
  countUserBoardPostsToday,
  generateAnonymousAlias,
  getBoardQuotasForVip,
  isVipBoardMember,
} from './boardEligibility.js';
import {
  DAILY_BOARD_POST_LIMIT,
  getJoinedBoardPostById,
  listBoardPosts,
  mapBoardPostRow,
  parseBoardPostIdParam,
  VALID_BOARD_CATEGORIES,
} from './boardQueries.js';
import { computeMembershipState } from './membershipState.js';
import { isMutuallyBlocked } from './safetyAndActivity.js';

export {
  createAdminOfficialBoardPost,
  DAILY_BOARD_POST_LIMIT,
  deleteAdminBoardPost,
  generateAnonymousAlias,
  listBoardPosts,
  moderateAdminBoardPost,
  moderateMatchmakerBoardPost,
  parseBoardPostIdParam,
  updateSubmissionBoardBan,
};

const TARGET_GUEST_CODE_REGEX = /^[A-Z0-9_-]{1,20}$/;

export async function createClientBoardPost(
  db: DatabaseSync,
  config: AppConfig,
  viewer: SubmissionRow,
  body: Record<string, unknown>,
  clientIp: string
): Promise<{
  ok: true;
  item: BoardPostItem;
  remainingPostsToday: number;
  dailyPostLimit: number;
}> {
  const settings = getSystemSettings(db, config);
  assertCanSpeakOnBoard(viewer, {
    requireVerifiedId: settings.boardRequireVerifiedId !== false,
  });

  const viewerId = Number(viewer.id);

  let category: BoardPostCategory = 'treehole';
  if (body.category !== undefined && body.category !== null && body.category !== '') {
    if (
      typeof body.category !== 'string' ||
      !VALID_BOARD_CATEGORIES.has(body.category as BoardPostCategory)
    ) {
      throw new AppError(400, 'INVALID_CATEGORY', '无效的留言分类');
    }
    category = body.category as BoardPostCategory;
  }

  let content: string;
  try {
    content = validateBoardContent(body.content, settings.boardBannedWords);
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.code === 'CONTACT_INFO_BLOCKED' || err.code === 'SENSITIVE_WORD_BLOCKED')
    ) {
      recordAndMaybeSendBoardRiskInterceptWebhook(db, config, {
        viewer,
        errorCode: err.code,
        source: 'post',
      });
    }
    throw err;
  }
  const isAnonymous = body.isAnonymous === false ? false : true;

  let targetGuestCode = '';
  if (body.targetGuestCode !== undefined && body.targetGuestCode !== null) {
    if (typeof body.targetGuestCode !== 'string') {
      throw new AppError(400, 'INVALID_TARGET_GUEST_CODE', '嘉宾编号格式不正确');
    }
    const cleaned = body.targetGuestCode.trim().toUpperCase();
    if (cleaned) {
      if (
        cleaned.length > 20 ||
        !TARGET_GUEST_CODE_REGEX.test(cleaned) ||
        /\d{8,}/.test(cleaned)
      ) {
        throw new AppError(
          400,
          'INVALID_TARGET_GUEST_CODE',
          '嘉宾编号格式不正确（示例：FC-XXXXXX）'
        );
      }
      targetGuestCode = cleaned;
    }
  }

  const resolvedRegion = await resolveIpRegion(clientIp);
  const effectiveIpRegion =
    resolvedRegion && resolvedRegion !== '本地'
      ? resolvedRegion
      : String(viewer.ip_region ?? '').trim();
  const postIpRegion = formatDisplayIpRegion(effectiveIpRegion, viewer.city) || '本地';

  const aliasName = isAnonymous ? generateAnonymousAlias(viewerId, category) : '';
  const quotas = getBoardQuotasForVip(isVipBoardMember(viewer), settings);
  const nowIso = new Date().toISOString();

  const { postId, remainingPostsToday } = withTransaction(db, () => {
    if (quotas.dailyPostLimit <= 0) {
      throw new AppError(
        403,
        'DAILY_BOARD_LIMIT',
        '当前会员等级暂未开放留言墙发帖权限（管理员已将每日发帖额度设为 0）'
      );
    }

    const usedToday = countUserBoardPostsToday(db, viewerId);
    if (usedToday >= quotas.dailyPostLimit) {
      throw new AppError(
        429,
        'DAILY_BOARD_LIMIT',
        `今日留言次数已达上限（每日最多 ${quotas.dailyPostLimit} 条），明天再来分享吧`
      );
    }

    const res = db
      .prepare(
        `INSERT INTO board_posts (
           submission_id, category, is_anonymous, alias_name, target_guest_code,
           content, ip_region, like_count, status, is_pinned, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'published', 0, ?, ?)`
      )
      .run(
        viewerId,
        category,
        isAnonymous ? 1 : 0,
        aliasName,
        targetGuestCode,
        content,
        postIpRegion,
        nowIso,
        nowIso
      );

    return {
      postId: Number(res.lastInsertRowid),
      remainingPostsToday: Math.max(0, quotas.dailyPostLimit - (usedToday + 1)),
    };
  });

  const joined = getJoinedBoardPostById(db, postId);
  if (!joined) {
    throw new AppError(500, 'BOARD_CREATE_FAILED', '留言发布失败，请稍后重试');
  }

  const item = mapBoardPostRow(joined, 'public', viewerId, new Set<number>(), {
    replyCount: 0,
    unreadReplyCount: 0,
    viewerGuestCode: String(viewer.guest_code ?? ''),
    postReplyLimits: {
      free: settings.freePostReplyCapacity ?? 5,
      vip: settings.vipPostReplyCapacity ?? 50,
    },
  });

  if (category === 'qa') {
    sendBoardQaWebhook(db, config, {
      viewer,
      postId,
      aliasName: item.authorLabel,
      ipRegion: item.ipRegion,
      content,
      createdAt: nowIso,
    });
  }

  return {
    ok: true,
    item,
    remainingPostsToday,
    dailyPostLimit: quotas.dailyPostLimit,
  };
}

export function toggleBoardPostLike(
  db: DatabaseSync,
  postId: number,
  viewerSubmissionId: number
): { ok: true; liked: boolean; likeCount: number } {
  const nowIso = new Date().toISOString();

  return withTransaction(db, () => {
    const post = db
      .prepare(`SELECT id FROM board_posts WHERE id = ? AND status = 'published' LIMIT 1`)
      .get(postId) as { id: number } | undefined;

    if (!post) {
      throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已下架');
    }

    const existing = db
      .prepare(`SELECT id FROM board_likes WHERE post_id = ? AND submission_id = ? LIMIT 1`)
      .get(postId, viewerSubmissionId) as { id: number } | undefined;

    let liked: boolean;
    if (existing) {
      db.prepare(`DELETE FROM board_likes WHERE id = ?`).run(Number(existing.id));
      liked = false;
    } else {
      db.prepare(
        `INSERT INTO board_likes (post_id, submission_id, created_at) VALUES (?, ?, ?)`
      ).run(postId, viewerSubmissionId, nowIso);
      liked = true;
    }

    const cntRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM board_likes WHERE post_id = ?`)
      .get(postId) as { cnt: number } | undefined;
    const likeCount = Number(cntRow?.cnt ?? 0);

    db.prepare(`UPDATE board_posts SET like_count = ? WHERE id = ?`).run(likeCount, postId);

    return { ok: true, liked, likeCount };
  });
}

export function deleteClientBoardPost(
  db: DatabaseSync,
  postId: number,
  viewerSubmissionId: number
): { ok: true } {
  const row = db
    .prepare(`SELECT id, submission_id, status FROM board_posts WHERE id = ? LIMIT 1`)
    .get(postId) as
    | { id: number; submission_id: number | null; status: BoardPostStatus }
    | undefined;

  if (!row || row.status === 'deleted') {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已删除');
  }

  if (row.submission_id === null || Number(row.submission_id) !== viewerSubmissionId) {
    throw new AppError(403, 'FORBIDDEN', '您只能删除自己发布的留言');
  }

  db.prepare(`UPDATE board_posts SET status = 'deleted', updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    postId
  );

  return { ok: true };
}

export function markBoardMentionsRead(
  db: DatabaseSync,
  viewer: SubmissionRow,
  body: Record<string, unknown>
): { ok: true; unreadConfessionCount: number } {
  const viewerId = Number(viewer.id);
  const viewerCode = String(viewer.guest_code ?? '').trim().toUpperCase();
  if (!viewerCode) {
    return { ok: true, unreadConfessionCount: 0 };
  }

  let postId: number | null = null;
  if (body.postId !== undefined && body.postId !== null && body.postId !== '') {
    const parsed = Number(body.postId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new AppError(400, 'INVALID_ID', '无效的留言编号');
    }
    postId = parsed;
  }

  const nowIso = new Date().toISOString();
  if (postId !== null) {
    db.prepare(
      `UPDATE board_posts
       SET target_read_at = ?
       WHERE id = ?
         AND category = 'confession'
         AND status = 'published'
         AND UPPER(target_guest_code) = ?
         AND target_read_at = ''
         AND submission_id IS NOT NULL
         AND submission_id != ?`
    ).run(nowIso, postId, viewerCode, viewerId);
  } else {
    db.prepare(
      `UPDATE board_posts
       SET target_read_at = ?
       WHERE category = 'confession'
         AND status = 'published'
         AND UPPER(target_guest_code) = ?
         AND target_read_at = ''
         AND submission_id IS NOT NULL
         AND submission_id != ?`
    ).run(nowIso, viewerCode, viewerId);
  }

  return {
    ok: true,
    unreadConfessionCount: countUnreadConfessionsForGuest(db, viewerId, viewerCode),
  };
}

export function createBoardPrivateMatchRequest(
  app: FastifyInstance,
  ctx: AppContext,
  postId: number,
  viewer: SubmissionRow,
  clientIp: string,
  body: Record<string, unknown>
): { ok: true; requestId: number; message: string } {
  const viewerId = Number(viewer.id);

  const rl = ctx.rateLimiters.clientMatchRequest.consume(`${clientIp}:${viewerId}`);
  if (!rl.allowed) {
    throw new AppError(
      429,
      'TOO_MANY_REQUESTS',
      `牵线申请过于频繁，请 ${rl.retryAfterSec} 秒后再试`
    );
  }

  let userNote = '';
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') {
      throw new AppError(400, 'INVALID_NOTE', '给红娘的留言必须为文本');
    }
    userNote = body.note.trim();
    if (userNote.length > 300) {
      throw new AppError(400, 'INVALID_NOTE', '给红娘的留言不能超过 300 字');
    }
  }

  const post = ctx.db
    .prepare(
      `SELECT id, submission_id, status, is_anonymous, alias_name
       FROM board_posts
       WHERE id = ? AND status = 'published'
       LIMIT 1`
    )
    .get(postId) as
    | {
        id: number;
        submission_id: number | null;
        status: BoardPostStatus;
        is_anonymous: number;
        alias_name: string;
      }
    | undefined;

  if (!post) {
    throw new AppError(404, 'POST_NOT_FOUND', '该留言不存在或已下架');
  }

  if (post.submission_id === null) {
    throw new AppError(400, 'TARGET_UNAVAILABLE', '官方话题帖暂不支持发起私密牵线');
  }

  const targetId = Number(post.submission_id);
  if (targetId === viewerId) {
    throw new AppError(400, 'CANNOT_MATCH_SELF', '不能向自己发布的留言发起牵线申请哦');
  }
  if (isMutuallyBlocked(ctx.db, viewerId, targetId)) {
    throw new AppError(403, 'BLOCKED', '双方存在屏蔽关系，无法发起牵线申请');
  }

  const target = ctx.db
    .prepare(`SELECT * FROM submissions WHERE id = ? LIMIT 1`)
    .get(targetId) as unknown as SubmissionRow | undefined;

  if (!target || target.status === 'invalid' || Number(target.is_paired ?? 0) === 1) {
    throw new AppError(
      400,
      'TARGET_UNAVAILABLE',
      '该帖作者当前暂不可牵线（可能已脱单或暂未开放）'
    );
  }

  // Enforce the exact same V4.2 VIP paywall as POST /api/client/match-requests
  const settings = getSystemSettings(ctx.db, ctx.config);
  const membership = computeMembershipState(viewer);
  if (settings.vipRequireForMatchRequest) {
    if (membership.isActiveVip) {
      const quotaTotal = Number(viewer.member_quota_total ?? 0);
      const quotaUsed = Number(viewer.member_quota_used ?? 0);
      if (quotaTotal > 0 && quotaUsed >= quotaTotal) {
        throw new AppError(
          403,
          'VIP_QUOTA_EXHAUSTED',
          '您当前套餐的人工牵线次数已用完，请联系专属红娘续费或追加牵线额度'
        );
      }
    } else {
      const usedRow = ctx.db
        .prepare(`SELECT COUNT(*) AS cnt FROM match_requests WHERE from_submission_id = ?`)
        .get(viewerId) as { cnt: number } | undefined;
      const usedCount = Number(usedRow?.cnt ?? 0);
      if (usedCount >= settings.freeMatchRequestQuota) {
        throw new AppError(
          403,
          'VIP_REQUIRED',
          '人工牵线为 VIP 会员专属服务，开通 VIP 即可享受专属红娘一对一牵线与线下约见'
        );
      }
    }
  }

  const handlerMatchmakerId = Number(viewer.owner_matchmaker_id);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoff24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const storedNote = (userNote ? `[留言墙私密牵线] ${userNote}` : '[留言墙私密牵线]').slice(0, 500);

  const created = withTransaction(ctx.db, () => {
    const dup = ctx.db
      .prepare(
        `SELECT id FROM match_requests
         WHERE from_submission_id = ?
           AND to_submission_id = ?
           AND status = 'pending'
           AND is_deleted = 0
           AND created_at >= ?
         LIMIT 1`
      )
      .get(viewerId, targetId, cutoff24hIso) as { id: number } | undefined;

    if (dup) {
      throw new AppError(
        409,
        'DUPLICATE_MATCH_REQUEST',
        '您 24 小时内已向该帖作者提交过牵线申请，专属红娘正在跟进处理中'
      );
    }

    const viewerLiked = ctx.db
      .prepare(`SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`)
      .get(viewerId, targetId);
    const targetLiked = ctx.db
      .prepare(`SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`)
      .get(targetId, viewerId);
    const isMutual = Boolean(viewerLiked && targetLiked) ? 1 : 0;

    const isAnonymousPost = Number(post.is_anonymous ?? 1) === 1;
    const sourceAnonymousAlias = isAnonymousPost ? String(post.alias_name ?? '').trim() : '';
    const isAnonymousOrigin = isAnonymousPost ? 1 : 0;
    const identityUnlocked = isAnonymousPost ? 0 : 1;

    const insertRes = ctx.db
      .prepare(
        `INSERT INTO match_requests (
           from_submission_id, to_submission_id, handler_matchmaker_id,
           is_mutual, note, status, matchmaker_reply,
           source_board_post_id, source_anonymous_alias, is_anonymous_origin, identity_unlocked,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        viewerId,
        targetId,
        handlerMatchmakerId,
        isMutual,
        storedNote,
        postId,
        sourceAnonymousAlias,
        isAnonymousOrigin,
        identityUnlocked,
        nowIso,
        nowIso
      );

    const requestId = Number(insertRes.lastInsertRowid);
    const initialLogNote = userNote
      ? `通过留言墙(#${postId})发起私密牵线：${userNote}`
      : `通过留言墙(#${postId})发起私密牵线，等待专属红娘匿名对接`;

    ctx.db
      .prepare(
        `INSERT INTO match_request_logs (
           match_request_id, status, note, operator_user_id, operator_name, created_at
         ) VALUES (?, 'pending', ?, NULL, '嘉宾申请', ?)`
      )
      .run(requestId, initialLogNote, nowIso);

    return {
      requestId,
      isMutual: isMutual === 1,
    };
  });

  if (settings.webhookEnabled && settings.webhookUrl) {
    const handlerUser = ctx.db
      .prepare(`SELECT display_name FROM users WHERE id = ?`)
      .get(handlerMatchmakerId) as unknown as Pick<UserRow, 'display_name'> | undefined;

    void sendMatchEventWebhook(
      {
        webhookType: settings.webhookType,
        webhookUrl: settings.webhookUrl,
        allowTestLoopback: ctx.config.nodeEnv === 'test',
      },
      {
        event: 'match_request.created',
        orgName: settings.orgName,
        fromGuestCode: String(viewer.guest_code ?? ''),
        fromFullName: String(viewer.full_name),
        fromGender: viewer.gender,
        fromAge: viewer.age !== null && viewer.age !== undefined ? Number(viewer.age) : null,
        fromPhoneMasked: String(viewer.phone_masked ?? ''),
        toGuestCode: String(target.guest_code ?? ''),
        toFullName: String(target.full_name),
        toGender: target.gender,
        toAge: target.age !== null && target.age !== undefined ? Number(target.age) : null,
        handlerMatchmakerName: String(handlerUser?.display_name ?? ''),
        handlerMatchmakerBadge: resolveMatchmakerBadge(ctx.db, handlerMatchmakerId).label,
        isMutual: created.isMutual,
        note: `来源：匿名留言墙 #${postId}（请红娘严守发帖人匿名隐私，私下转介）${userNote ? `；客户留言：${userNote}` : ''}`,
        createdAt: nowIso,
        adminUrl: `${ctx.config.publicBaseUrl}/admin/match-requests`,
      }
    ).catch((err) => {
      app.log.warn(
        { err, matchRequestId: created.requestId },
        'Failed to deliver board match-request webhook'
      );
    });
  }

  // Strictly NEVER leak the anonymous post author's real identity or guestCode in response
  return {
    ok: true,
    requestId: created.requestId,
    message: '已收到您的私密牵线申请！红娘已锁定该帖作者身份，将为您匿名对接核实意向',
  };
}
