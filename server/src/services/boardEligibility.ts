import type { DatabaseSync } from 'node:sqlite';
import type { BoardPolicySettings } from '../db/settings.js';
import { getShanghaiTodayDateString, getShanghaiTodayStartIso } from '../db/submissions.js';
import type { BoardEligibilityState, BoardPostCategory, SubmissionRow } from '../types.js';
import { parseVerifiedBadges } from '../utils/activityBadges.js';
import { AppError } from '../utils/errors.js';
import { computeMembershipState } from './membershipState.js';

export const FREE_DAILY_BOARD_POST_LIMIT = 5;
export const VIP_DAILY_BOARD_POST_LIMIT = 40;
export const FREE_DAILY_BOARD_REPLY_LIMIT = 30;
export const VIP_DAILY_BOARD_REPLY_LIMIT = 200;
export const FREE_POST_REPLY_LIMIT = 5;
export const VIP_POST_REPLY_LIMIT = 50;
export const OFFICIAL_POST_REPLY_LIMIT = 50;

const VERIFIED_BOARD_STATUSES = new Set(['verified', 'matched', 'deal', 'settled']);

const ALIAS_PREFIXES = [
  '星河',
  '微风',
  '晚霞',
  '清晨',
  '云端',
  '月光',
  '松林',
  '海屿',
  '暖阳',
  '白露',
  '流萤',
  '雪松',
  '晴空',
  '繁花',
  '青禾',
  '暮雨',
];

const ALIAS_NOUNS = [
  '旅人',
  '拾光者',
  '漫步者',
  '听风客',
  '追星人',
  '诗人',
  '岛民',
  '茶客',
  '画师',
  '船长',
  '书生',
  '牧云者',
  '候鸟',
  '行者',
  '知音',
  '信使',
];

export interface BoardQuotas {
  dailyPostLimit: number;
  dailyReplyLimit: number;
  postReplyLimit: number;
}

export function isVipBoardMember(
  row: Pick<SubmissionRow, 'member_tier' | 'member_expires_at'>,
  nowMs = Date.now()
): boolean {
  const state = computeMembershipState(row, nowMs);
  return state.memberStatus === 'active' || state.memberStatus === 'expiring_soon';
}

export function getBoardQuotasForVip(
  isVip: boolean,
  policy?: Partial<BoardPolicySettings>
): BoardQuotas {
  const freePost = policy?.freeDailyBoardPostLimit ?? FREE_DAILY_BOARD_POST_LIMIT;
  const vipPost = policy?.vipDailyBoardPostLimit ?? VIP_DAILY_BOARD_POST_LIMIT;
  const freeReply = policy?.freeDailyBoardReplyLimit ?? FREE_DAILY_BOARD_REPLY_LIMIT;
  const vipReply = policy?.vipDailyBoardReplyLimit ?? VIP_DAILY_BOARD_REPLY_LIMIT;
  const freeCap = policy?.freePostReplyCapacity ?? FREE_POST_REPLY_LIMIT;
  const vipCap = policy?.vipPostReplyCapacity ?? VIP_POST_REPLY_LIMIT;
  return {
    dailyPostLimit: isVip ? vipPost : freePost,
    dailyReplyLimit: isVip ? vipReply : freeReply,
    postReplyLimit: isVip ? vipCap : freeCap,
  };
}

export function isBoardBanned(
  boardBannedUntil: string | null | undefined,
  nowMs = Date.now()
): boolean {
  const raw = String(boardBannedUntil ?? '').trim();
  if (!raw) return false;
  if (raw === 'permanent') return true;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) && ts > nowMs;
}

export function computeBoardEligibility(
  row: Pick<
    SubmissionRow,
    | 'status'
    | 'verified_badges_json'
    | 'id_card_enc'
    | 'id_card_verified_format'
    | 'board_banned_until'
    | 'board_ban_reason'
  >,
  nowMs = Date.now(),
  options?: { requireVerifiedId?: boolean }
): BoardEligibilityState {
  const bannedUntil = String(row.board_banned_until ?? '').trim();
  const banReason = String(row.board_ban_reason ?? '').trim();
  const isBanned = isBoardBanned(bannedUntil, nowMs);

  const badges = parseVerifiedBadges(row.verified_badges_json);
  const isVerified =
    VERIFIED_BOARD_STATUSES.has(String(row.status ?? '')) || badges.includes('real_name');
  const hasIdCard =
    Boolean(String(row.id_card_enc ?? '').trim()) &&
    Number(row.id_card_verified_format ?? 0) === 1;

  const requireVerifiedId = options?.requireVerifiedId !== false;
  const canPost = !isBanned && (!requireVerifiedId || (isVerified && hasIdCard));

  if (isBanned) {
    const untilLabel =
      bannedUntil === 'permanent'
        ? '永久禁言'
        : `禁言至 ${bannedUntil.slice(0, 16).replace('T', ' ')}`;
    const reasonText = banReason ? `（原因：${banReason}）` : '';
    return {
      canPost: false,
      reasonCode: 'BOARD_BANNED',
      message: `您的账号已被限制在缘分留言墙发言：${untilLabel}${reasonText}`,
      isVerified,
      hasIdCard,
      isBanned: true,
      bannedUntil,
      banReason,
    };
  }

  if (!canPost) {
    let message =
      '需经红娘核验通过并完善合法 18 位身份证号后，方可在缘分留言墙发帖或回复';
    if (!isVerified && hasIdCard) {
      message =
        '您的档案尚待红娘核验通过，完成实名核验后即可在缘分留言墙发帖或回复';
    } else if (isVerified && !hasIdCard) {
      message =
        '需先联系专属红娘完善合法 18 位身份证号核验，完成后即可在缘分留言墙发帖或回复';
    }
    return {
      canPost: false,
      reasonCode: 'BOARD_VERIFY_REQUIRED',
      message,
      isVerified,
      hasIdCard,
      isBanned: false,
    };
  }

  return {
    canPost: true,
    isVerified,
    hasIdCard,
    isBanned: false,
  };
}

export function assertCanSpeakOnBoard(
  viewer: SubmissionRow,
  options?: { requireVerifiedId?: boolean }
): BoardEligibilityState {
  const elig = computeBoardEligibility(viewer, Date.now(), options);
  if (!elig.canPost) {
    throw new AppError(
      403,
      elig.reasonCode || 'BOARD_VERIFY_REQUIRED',
      elig.message || '当前账号暂不具备留言墙发言资格',
      elig
    );
  }
  return elig;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  // Extra avalanche mix so close category keys never collide in lower bits
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

export function generateAnonymousAlias(
  submissionId: number,
  category: BoardPostCategory = 'treehole',
  dateKey?: string
): string {
  const effectiveDate = dateKey || getShanghaiTodayDateString();
  const hash = fnv1a32(`${submissionId}:${effectiveDate}:${category}`);
  const prefix = ALIAS_PREFIXES[hash % ALIAS_PREFIXES.length];
  const noun = ALIAS_NOUNS[(hash >>> 4) % ALIAS_NOUNS.length];
  const tag = 100 + ((hash >>> 8) % 900);
  return `${prefix}${noun}#${tag}`;
}

export function buildAntiPoachingMaskedLabel(
  fullName: string | null | undefined,
  gender: 'male' | 'female' | null | undefined,
  guestHonorific?: string | null
): string {
  const surname = String(fullName ?? '').trim().slice(0, 1) || '嘉宾';
  const honorific = String(guestHonorific ?? '').trim();
  const suffix = honorific || (gender === 'female' ? '女士' : '先生');
  return `${surname}${suffix}`;
}

export function countUserBoardPostsToday(db: DatabaseSync, submissionId: number): number {
  const todayStartIso = getShanghaiTodayStartIso();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_posts
       WHERE submission_id = ?
         AND status != 'deleted'
         AND created_at >= ?`
    )
    .get(submissionId, todayStartIso) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function countUserBoardRepliesToday(db: DatabaseSync, submissionId: number): number {
  const todayStartIso = getShanghaiTodayStartIso();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_replies
       WHERE submission_id = ?
         AND status != 'deleted'
         AND created_at >= ?`
    )
    .get(submissionId, todayStartIso) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function countUnreadBoardRepliesForAuthor(
  db: DatabaseSync,
  submissionId: number
): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_replies br
       INNER JOIN board_posts bp ON bp.id = br.post_id
       WHERE bp.submission_id = ?
         AND bp.status = 'published'
         AND br.status = 'published'
         AND br.is_read_by_author = 0
         AND (br.submission_id IS NULL OR br.submission_id != ?)`
    )
    .get(submissionId, submissionId) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function countMyBoardPosts(db: DatabaseSync, submissionId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_posts
       WHERE submission_id = ?
         AND status != 'deleted'`
    )
    .get(submissionId) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function countUnreadConfessionsForGuest(
  db: DatabaseSync,
  viewerId: number,
  viewerGuestCode: string
): number {
  const code = String(viewerGuestCode ?? '').trim().toUpperCase();
  if (!code || !Number.isInteger(viewerId) || viewerId <= 0) return 0;
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM board_posts bp
       WHERE bp.category = 'confession'
         AND bp.status = 'published'
         AND UPPER(bp.target_guest_code) = ?
         AND bp.target_read_at = ''
         AND bp.submission_id IS NOT NULL
         AND bp.submission_id != ?
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks ub
           WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = bp.submission_id)
              OR (ub.blocker_submission_id = bp.submission_id AND ub.blocked_submission_id = ?)
         )`
    )
    .get(code, viewerId, viewerId, viewerId) as { cnt: number } | undefined;
  return Number(row?.cnt ?? 0);
}
