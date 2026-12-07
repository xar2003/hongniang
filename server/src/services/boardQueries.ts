import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { getBoardPolicySettings, type BoardPolicySettings } from '../db/settings.js';
import type {
  BoardListResponse,
  BoardPostCategory,
  BoardPostItem,
  BoardPostStatus,
  MemberTier,
  SubmissionRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { formatDisplayIpRegion } from '../utils/ipRegion.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';
import {
  buildAntiPoachingMaskedLabel,
  computeBoardEligibility,
  countUnreadBoardRepliesForAuthor,
  countUnreadConfessionsForGuest,
  countUserBoardPostsToday,
  countUserBoardRepliesToday,
  FREE_DAILY_BOARD_POST_LIMIT,
  FREE_POST_REPLY_LIMIT,
  generateAnonymousAlias,
  getBoardQuotasForVip,
  isVipBoardMember,
  OFFICIAL_POST_REPLY_LIMIT,
  VIP_POST_REPLY_LIMIT,
} from './boardEligibility.js';

export { countUnreadConfessionsForGuest };

export const VALID_BOARD_CATEGORIES = new Set<BoardPostCategory>([
  'treehole',
  'confession',
  'topic',
  'qa',
]);

export const VALID_BOARD_STATUSES = new Set<BoardPostStatus>([
  'published',
  'hidden',
  'deleted',
]);

export const DAILY_BOARD_POST_LIMIT = FREE_DAILY_BOARD_POST_LIMIT;
export const DEFAULT_OFFICIAL_ALIAS = '非诚勿扰红娘官方';

export type BoardViewMode = 'public' | 'admin' | 'matchmaker';

export interface BoardPostJoinedRow {
  id: number;
  submission_id: number | null;
  category: BoardPostCategory;
  is_anonymous: number;
  alias_name: string;
  target_guest_code: string;
  target_read_at: string;
  content: string;
  ip_region: string;
  like_count: number;
  status: BoardPostStatus;
  is_pinned: number;
  created_at: string;
  updated_at: string;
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
}

const BOARD_JOIN_SELECT = `
  SELECT
    bp.id,
    bp.submission_id,
    bp.category,
    bp.is_anonymous,
    bp.alias_name,
    bp.target_guest_code,
    bp.target_read_at,
    bp.content,
    bp.ip_region,
    bp.like_count,
    bp.status,
    bp.is_pinned,
    bp.created_at,
    bp.updated_at,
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
    s.board_ban_reason AS sub_board_ban_reason
  FROM board_posts bp
  LEFT JOIN submissions s ON s.id = bp.submission_id
  LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
`;

export function parseBoardPostIdParam(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的留言编号');
  }
  return id;
}

function loadLikedPostIds(
  db: DatabaseSync,
  viewerSubmissionId: number | null | undefined,
  postIds: number[]
): Set<number> {
  const set = new Set<number>();
  if (!viewerSubmissionId || postIds.length === 0) return set;

  const placeholders = postIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT post_id FROM board_likes
       WHERE submission_id = ? AND post_id IN (${placeholders})`
    )
    .all(viewerSubmissionId, ...postIds) as Array<{ post_id: number }>;

  for (const r of rows) {
    set.add(Number(r.post_id));
  }
  return set;
}

export function loadPostReplyCountMap(
  db: DatabaseSync,
  postIds: number[],
  includeHidden: boolean
): Map<number, number> {
  const map = new Map<number, number>();
  if (postIds.length === 0) return map;

  const placeholders = postIds.map(() => '?').join(',');
  const statusCond = includeHidden ? `status != 'deleted'` : `status = 'published'`;
  const rows = db
    .prepare(
      `SELECT post_id, COUNT(*) AS cnt
       FROM board_replies
       WHERE post_id IN (${placeholders}) AND ${statusCond}
       GROUP BY post_id`
    )
    .all(...postIds) as Array<{ post_id: number; cnt: number }>;

  for (const r of rows) {
    map.set(Number(r.post_id), Number(r.cnt ?? 0));
  }
  return map;
}

function loadUnreadReplyCountMap(
  db: DatabaseSync,
  viewerSubmissionId: number | null | undefined,
  ownPostIds: number[]
): Map<number, number> {
  const map = new Map<number, number>();
  if (!viewerSubmissionId || ownPostIds.length === 0) return map;

  const placeholders = ownPostIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT post_id, COUNT(*) AS cnt
       FROM board_replies
       WHERE post_id IN (${placeholders})
         AND status = 'published'
         AND is_read_by_author = 0
         AND (submission_id IS NULL OR submission_id != ?)
       GROUP BY post_id`
    )
    .all(...ownPostIds, viewerSubmissionId) as Array<{ post_id: number; cnt: number }>;

  for (const r of rows) {
    map.set(Number(r.post_id), Number(r.cnt ?? 0));
  }
  return map;
}

export function mapBoardPostRow(
  row: BoardPostJoinedRow,
  mode: BoardViewMode,
  viewerSubmissionId: number | null,
  likedPostIds: Set<number>,
  options?: {
    staffUserId?: number | null;
    replyCount?: number;
    unreadReplyCount?: number;
    viewerGuestCode?: string | null;
    postReplyLimits?: { free: number; vip: number };
  }
): BoardPostItem {
  const isOfficial = row.submission_id === null;
  const hasValidSub = row.submission_id !== null && row.sub_id !== null;
  const isAnonymous = Number(row.is_anonymous ?? 1) === 1;
  const isPaired = Number(row.sub_is_paired ?? 0) === 1;
  const isInvalidSub = row.sub_status === 'invalid';
  const isPublicVisible = Number(row.sub_guest_public_visible ?? 0) === 1;

  let authorGender: 'male' | 'female' | 'official' = 'official';
  let authorAge: number | null = null;
  let authorIsVip = false;
  let authorLabel = DEFAULT_OFFICIAL_ALIAS;
  let authorGuestCode: string | null = null;

  if (isOfficial) {
    authorGender = 'official';
    authorLabel = String(row.alias_name ?? '').trim() || DEFAULT_OFFICIAL_ALIAS;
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
        String(row.alias_name ?? '').trim() ||
        generateAnonymousAlias(Number(row.submission_id), row.category);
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
    authorLabel = String(row.alias_name ?? '').trim() || '往期嘉宾';
  }

  const isMine = Boolean(
    viewerSubmissionId &&
      row.submission_id !== null &&
      Number(row.submission_id) === viewerSubmissionId
  );

  const canMatchApply = Boolean(
    hasValidSub &&
      !isPaired &&
      !isInvalidSub &&
      (!viewerSubmissionId || Number(row.submission_id) !== viewerSubmissionId)
  );

  const freeCap = options?.postReplyLimits?.free ?? FREE_POST_REPLY_LIMIT;
  const vipCap = options?.postReplyLimits?.vip ?? VIP_POST_REPLY_LIMIT;
  const officialCap = Math.max(vipCap, OFFICIAL_POST_REPLY_LIMIT);
  const replyLimit = isOfficial ? officialCap : authorIsVip ? vipCap : freeCap;

  const targetCodeUpper = String(row.target_guest_code ?? '').trim().toUpperCase();
  const viewerCodeUpper = String(options?.viewerGuestCode ?? '').trim().toUpperCase();
  const isTargetMe = Boolean(
    mode === 'public' &&
      viewerCodeUpper &&
      targetCodeUpper &&
      targetCodeUpper === viewerCodeUpper &&
      !isMine
  );
  const isUnreadMention = Boolean(
    isTargetMe && row.category === 'confession' && !String(row.target_read_at ?? '').trim()
  );

  const item: BoardPostItem = {
    id: Number(row.id),
    category: row.category,
    isAnonymous,
    authorLabel,
    authorGender,
    authorAge,
    authorGuestCode,
    authorIsVip,
    targetGuestCode: String(row.target_guest_code ?? ''),
    content: String(row.content ?? ''),
    ipRegion: isOfficial
      ? String(row.ip_region ?? '').trim() || '官方认证'
      : formatDisplayIpRegion(
          row.ip_region && row.ip_region !== '本地' ? row.ip_region : row.sub_ip_region,
          row.sub_city
        ),
    likeCount: Number(row.like_count ?? 0),
    likedByMe: likedPostIds.has(Number(row.id)),
    replyCount: Number(options?.replyCount ?? 0),
    replyLimit,
    ...(isMine ? { unreadReplyCount: Number(options?.unreadReplyCount ?? 0) } : {}),
    ...(mode === 'public' ? { isTargetMe, isUnreadMention } : {}),
    isPinned: Number(row.is_pinned ?? 0) === 1,
    isMine,
    canMatchApply,
    status: row.status,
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
        options?.staffUserId &&
        Number(row.sub_owner_matchmaker_id) === Number(options.staffUserId)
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
      // Strictly omit authorFullName & authorRealGuestCode to prevent cross-matchmaker poaching
      item.authorMaskedLabel = buildAntiPoachingMaskedLabel(
        row.sub_full_name,
        row.sub_gender,
        row.sub_guest_honorific
      );
    }
  }

  return item;
}

export function getJoinedBoardPostById(
  db: DatabaseSync,
  postId: number
): BoardPostJoinedRow | undefined {
  return db
    .prepare(`${BOARD_JOIN_SELECT} WHERE bp.id = ? LIMIT 1`)
    .get(postId) as unknown as BoardPostJoinedRow | undefined;
}

export function listBoardPosts(
  db: DatabaseSync,
  options: {
    mode: BoardViewMode;
    category?: string;
    status?: string;
    q?: string;
    onlyMine?: boolean;
    onlyUnread?: boolean;
    onlyMentioned?: boolean;
    postId?: number;
    page?: number;
    pageSize?: number;
    viewerSubmissionId?: number | null;
    viewer?: SubmissionRow | null;
    staffUserId?: number | null;
    boardPolicy?: BoardPolicySettings;
  }
): BoardListResponse {
  const mode = options.mode;
  const maxPageSize = mode === 'public' ? 30 : 50;
  const page = Math.max(1, Math.floor(Number(options.page) || 1));
  const pageSize = Math.min(maxPageSize, Math.max(1, Math.floor(Number(options.pageSize) || 15)));
  const offset = (page - 1) * pageSize;

  const policy = options.boardPolicy ?? getBoardPolicySettings(db);
  const viewerId = options.viewer ? Number(options.viewer.id) : (options.viewerSubmissionId ?? null);
  const viewerRow =
    options.viewer ??
    (viewerId
      ? (db.prepare(`SELECT * FROM submissions WHERE id = ? LIMIT 1`).get(viewerId) as unknown as
          | SubmissionRow
          | undefined)
      : undefined);
  const viewerGuestCode = String(viewerRow?.guest_code ?? '').trim().toUpperCase();
  const whereClauses: string[] = [];
  const params: SQLInputValue[] = [];

  if (mode === 'public') {
    whereClauses.push(`bp.status = 'published'`);
    if (viewerId) {
      whereClauses.push(
        `(bp.submission_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = bp.submission_id)
             OR (ub.blocker_submission_id = bp.submission_id AND ub.blocked_submission_id = ?)
        ))`
      );
      params.push(viewerId, viewerId);
    }
    if (options.onlyMine) {
      if (viewerId) {
        whereClauses.push(`bp.submission_id = ?`);
        params.push(viewerId);
      } else {
        whereClauses.push(`1 = 0`);
      }
    }
    if (options.onlyUnread) {
      if (viewerId) {
        whereClauses.push(
          `bp.submission_id = ? AND EXISTS (
             SELECT 1 FROM board_replies br
             WHERE br.post_id = bp.id
               AND br.status = 'published'
               AND br.is_read_by_author = 0
               AND (br.submission_id IS NULL OR br.submission_id != ?)
           )`
        );
        params.push(viewerId, viewerId);
      } else {
        whereClauses.push(`1 = 0`);
      }
    }
    if (options.onlyMentioned) {
      if (viewerId && viewerGuestCode) {
        whereClauses.push(
          `UPPER(bp.target_guest_code) = ? AND bp.submission_id IS NOT NULL AND bp.submission_id != ?`
        );
        params.push(viewerGuestCode, viewerId);
      } else {
        whereClauses.push(`1 = 0`);
      }
    }
    if (options.postId && Number.isInteger(options.postId) && options.postId > 0) {
      whereClauses.push(`bp.id = ?`);
      params.push(options.postId);
    }
  } else if (options.status && VALID_BOARD_STATUSES.has(options.status as BoardPostStatus)) {
    whereClauses.push(`bp.status = ?`);
    params.push(options.status);
  } else {
    whereClauses.push(`bp.status != 'deleted'`);
  }

  if (options.category && VALID_BOARD_CATEGORIES.has(options.category as BoardPostCategory)) {
    whereClauses.push(`bp.category = ?`);
    params.push(options.category);
  }

  const trimmedQ = typeof options.q === 'string' ? options.q.trim() : '';
  if (trimmedQ && mode !== 'public') {
    const like = `%${trimmedQ}%`;
    const upperLike = `%${trimmedQ.toUpperCase()}%`;
    if (mode === 'admin') {
      whereClauses.push(
        `(bp.content LIKE ? OR bp.alias_name LIKE ? OR s.full_name LIKE ? OR UPPER(s.guest_code) LIKE ? OR ou.display_name LIKE ?)`
      );
      params.push(like, like, like, upperLike, like);
    } else {
      // Anti-poaching safe search: only match guest real name/code for matchmaker's OWN clients
      whereClauses.push(
        `(bp.content LIKE ? OR bp.alias_name LIKE ? OR (s.owner_matchmaker_id = ? AND (s.full_name LIKE ? OR UPPER(s.guest_code) LIKE ?)))`
      );
      params.push(like, like, Number(options.staffUserId ?? -1), like, upperLike);
    }
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_posts bp
       LEFT JOIN submissions s ON s.id = bp.submission_id
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       ${whereSql}`
    )
    .get(...params) as { cnt: number } | undefined;
  const total = Number(totalRow?.cnt ?? 0);

  const rows = db
    .prepare(
      `${BOARD_JOIN_SELECT}
       ${whereSql}
       ORDER BY bp.is_pinned DESC, bp.created_at DESC, bp.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset) as unknown as BoardPostJoinedRow[];

  const postIds = rows.map((r) => Number(r.id));
  const likedPostIds = loadLikedPostIds(db, viewerId, postIds);
  const replyCountMap = loadPostReplyCountMap(db, postIds, false);
  const ownPostIds = viewerId
    ? rows
        .filter((r) => r.submission_id !== null && Number(r.submission_id) === viewerId)
        .map((r) => Number(r.id))
    : [];
  const unreadMap = loadUnreadReplyCountMap(db, viewerId, ownPostIds);

  const postReplyLimits = {
    free: policy.freePostReplyCapacity,
    vip: policy.vipPostReplyCapacity,
  };
  const items = rows.map((r) =>
    mapBoardPostRow(r, mode, viewerId, likedPostIds, {
      staffUserId: options.staffUserId ?? null,
      replyCount: replyCountMap.get(Number(r.id)) ?? 0,
      unreadReplyCount: unreadMap.get(Number(r.id)) ?? 0,
      viewerGuestCode,
      postReplyLimits,
    })
  );

  const response: BoardListResponse = {
    items,
    total,
    page,
    pageSize,
    vipPostReplyCapacity: policy.vipPostReplyCapacity,
  };

  if (mode === 'public' && viewerId) {
    const quotas = getBoardQuotasForVip(viewerRow ? isVipBoardMember(viewerRow) : false, policy);
    const usedPostsToday = countUserBoardPostsToday(db, viewerId);
    const usedRepliesToday = countUserBoardRepliesToday(db, viewerId);

    response.dailyPostLimit = quotas.dailyPostLimit;
    response.remainingPostsToday = Math.max(0, quotas.dailyPostLimit - usedPostsToday);
    response.dailyReplyLimit = quotas.dailyReplyLimit;
    response.remainingRepliesToday = Math.max(0, quotas.dailyReplyLimit - usedRepliesToday);
    response.unreadBoardReplyCount = countUnreadBoardRepliesForAuthor(db, viewerId);
    response.unreadConfessionCount = viewerGuestCode
      ? countUnreadConfessionsForGuest(db, viewerId, viewerGuestCode)
      : 0;
    if (viewerRow) {
      response.boardEligibility = computeBoardEligibility(viewerRow, Date.now(), {
        requireVerifiedId: policy.boardRequireVerifiedId,
      });
    }
  }

  return response;
}
