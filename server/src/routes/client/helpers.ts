import type { DatabaseSync } from 'node:sqlite';
import { parseGuestTags } from '../../db/mappers.js';
import { getBoardPolicySettings } from '../../db/settings.js';
import {
  computeBoardEligibility,
  countMyBoardPosts,
  countUnreadBoardRepliesForAuthor,
  countUnreadConfessionsForGuest,
} from '../../services/boardEligibility.js';
import { computeMembershipState } from '../../services/membershipState.js';
import type {
  ClientMatchRequestItem,
  ClientSelfProfile,
  MatchRequestLogItem,
  MatchRequestStatus,
  PublicGuestCard,
  SubmissionRow,
} from '../../types.js';
import { parseFormConfig } from '../../utils/formConfig.js';
import { computeActivityState, parseVerifiedBadges } from '../../utils/activityBadges.js';
import { formatDisplayIpRegion } from '../../utils/ipRegion.js';
import {
  buildPublicDisplayTitle,
  computeSoulCompatibility,
  parseSoulProfile,
} from '../../utils/soul.js';

export const GUEST_CODE_REGEX = /^FC-[A-Z0-9]{6,8}$/i;
export const PHONE_REGEX = /^1[3-9]\d{9}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const VERIFIED_STATUSES = new Set(['verified', 'matched', 'deal', 'settled']);
export const GUEST_PREVIEW_LIMIT = 6;

export interface ViewerLikeContext {
  viewerRow: SubmissionRow;
  likedByMeSet: Set<number>;
  likedMeSet: Set<number>;
}

export interface ClientMatchRequestQueryRow {
  id: number;
  from_submission_id: number;
  from_guest_code: string;
  from_full_name: string;
  from_gender: 'male' | 'female';
  from_birth_year: number | null;
  from_age: number | null;
  from_city: string;
  from_guest_public_visible: number;
  from_is_paired: number;
  from_guest_nickname: string;
  from_guest_display_mode: 'surname' | 'nickname';
  from_guest_honorific: string;
  from_status: string;
  to_submission_id: number;
  to_guest_code: string;
  to_full_name: string;
  to_gender: 'male' | 'female';
  to_birth_year: number | null;
  to_age: number | null;
  to_city: string;
  to_guest_public_visible: number;
  to_is_paired: number;
  to_guest_nickname: string;
  to_guest_display_mode: 'surname' | 'nickname';
  to_guest_honorific: string;
  to_status: string;
  source_board_post_id: number | null;
  source_anonymous_alias: string;
  is_anonymous_origin: number;
  identity_unlocked: number;
  is_mutual: number;
  note: string;
  status: MatchRequestStatus;
  matchmaker_reply: string;
  handler_display_name: string | null;
  handler_form_config_json: string | null;
  created_at: string;
  updated_at: string;
}

export function loadShowcasePhotosMap(
  db: DatabaseSync,
  submissionIds: number[]
): Map<number, Array<{ id: string; sortOrder: number }>> {
  const map = new Map<number, Array<{ id: string; sortOrder: number }>>();
  if (submissionIds.length === 0) return map;

  const placeholders = submissionIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, submission_id, sort_order
       FROM submission_photos
       WHERE submission_id IN (${placeholders})
         AND photo_type = 'showcase'
       ORDER BY sort_order ASC, created_at ASC`
    )
    .all(...submissionIds) as Array<{
    id: string;
    submission_id: number;
    sort_order: number;
  }>;

  for (const r of rows) {
    const sid = Number(r.submission_id);
    let list = map.get(sid);
    if (!list) {
      list = [];
      map.set(sid, list);
    }
    list.push({
      id: String(r.id),
      sortOrder: Number(r.sort_order),
    });
  }
  return map;
}

export function loadViewerLikeContext(
  db: DatabaseSync,
  viewerRow: SubmissionRow
): ViewerLikeContext {
  const viewerId = Number(viewerRow.id);
  const myLikeRows = db
    .prepare(`SELECT to_submission_id FROM guest_likes WHERE from_submission_id = ?`)
    .all(viewerId) as Array<{ to_submission_id: number }>;
  const likedMeRows = db
    .prepare(`SELECT from_submission_id FROM guest_likes WHERE to_submission_id = ?`)
    .all(viewerId) as Array<{ from_submission_id: number }>;

  return {
    viewerRow,
    likedByMeSet: new Set(myLikeRows.map((r) => Number(r.to_submission_id))),
    likedMeSet: new Set(likedMeRows.map((r) => Number(r.from_submission_id))),
  };
}

export function mapPublicGuestCard(
  row: SubmissionRow,
  showcasePhotos: Array<{ id: string; sortOrder: number }>,
  viewerCtx?: ViewerLikeContext
): PublicGuestCard {
  const memberState = computeMembershipState(row);
  const activity = computeActivityState(row.last_active_at);
  const card: PublicGuestCard = {
    guestCode: String(row.guest_code ?? ''),
    displayTitle: buildPublicDisplayTitle(row),
    gender: row.gender,
    birthYear:
      row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null,
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    heightCm:
      row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null,
    weightKg:
      row.weight_kg !== null && row.weight_kg !== undefined ? Number(row.weight_kg) : null,
    education: String(row.education ?? ''),
    occupation: String(row.occupation ?? ''),
    annualIncome: String(row.annual_income ?? ''),
    maritalStatus: String(row.marital_status ?? ''),
    city: String(row.city ?? ''),
    ipRegion: formatDisplayIpRegion(row.ip_region, row.city),
    activityStatus: activity.activityStatus,
    activityLabel: activity.activityLabel,
    verifiedBadges: parseVerifiedBadges(row.verified_badges_json),
    housingStatus: String(row.housing_status ?? ''),
    carStatus: String(row.car_status ?? ''),
    guestTags: parseGuestTags(row.guest_tags_json),
    soulProfile: parseSoulProfile(row.soul_profile_json),
    partnerExpectation: String(row.partner_expectation ?? ''),
    verifiedByMatchmaker: VERIFIED_STATUSES.has(row.status),
    isFeatured: Number(row.is_featured ?? 0) === 1,
    isVip: memberState.isActiveVip,
    memberTierLabel: memberState.isActiveVip ? memberState.memberTierLabel : '',
    idCardVerifiedFormat: Number(row.id_card_verified_format ?? 0) === 1,
    showcasePhotos,
    createdAt: String(row.created_at),
  };

  if (viewerCtx && Number(viewerCtx.viewerRow.id) !== Number(row.id)) {
    const targetId = Number(row.id);
    const compat = computeSoulCompatibility(viewerCtx.viewerRow, row);
    const likedByMe = viewerCtx.likedByMeSet.has(targetId);
    const likedMe = viewerCtx.likedMeSet.has(targetId);
    card.matchScore = compat.score;
    card.matchReasons = compat.reasons;
    card.likedByMe = likedByMe;
    card.likedMe = likedMe;
    card.isMutual = likedByMe && likedMe;
  }

  return card;
}

export function mapClientSelfProfile(db: DatabaseSync, row: SubmissionRow): ClientSelfProfile {
  const owner = db
    .prepare(`SELECT display_name, form_config_json FROM users WHERE id = ?`)
    .get(Number(row.owner_matchmaker_id)) as
    | { display_name: string; form_config_json: string }
    | undefined;

  const ownerName = owner ? String(owner.display_name) : String(row.owner_display_name ?? '');
  const ownerWechat = owner
    ? parseFormConfig(owner.form_config_json, owner.display_name).contactWechat
    : '';

  const photoCountRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM submission_photos
       WHERE submission_id = ? AND photo_type = 'showcase'`
    )
    .get(Number(row.id)) as { cnt: number } | undefined;

  let pairedPartnerLabel = '';
  if (Number(row.is_paired ?? 0) === 1 && row.paired_story_id) {
    const storyRow = db
      .prepare(
        `SELECT guest_a_submission_id, guest_b_submission_id, guest_a_label, guest_b_label
         FROM success_stories
         WHERE id = ?`
      )
      .get(Number(row.paired_story_id)) as
      | {
          guest_a_submission_id: number | null;
          guest_b_submission_id: number | null;
          guest_a_label: string;
          guest_b_label: string;
        }
      | undefined;

    if (storyRow) {
      if (Number(storyRow.guest_a_submission_id) === Number(row.id)) {
        pairedPartnerLabel = String(storyRow.guest_b_label ?? '');
      } else if (Number(storyRow.guest_b_submission_id) === Number(row.id)) {
        pairedPartnerLabel = String(storyRow.guest_a_label ?? '');
      }
    }
  }

  const memberState = computeMembershipState(row);
  const activity = computeActivityState(row.last_active_at);
  const boardPolicy = getBoardPolicySettings(db);
  const boardEligibility = computeBoardEligibility(row, Date.now(), {
    requireVerifiedId: boardPolicy.boardRequireVerifiedId,
  });
  const unreadBoardReplyCount = countUnreadBoardRepliesForAuthor(db, Number(row.id));
  const unreadConfessionCount = countUnreadConfessionsForGuest(
    db,
    Number(row.id),
    String(row.guest_code ?? '')
  );
  const myBoardPostCount = countMyBoardPosts(db, Number(row.id));

  return {
    submissionId: Number(row.id),
    guestCode: String(row.guest_code ?? ''),
    displayTitle: buildPublicDisplayTitle(row),
    gender: row.gender,
    birthYear:
      row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null,
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    city: String(row.city ?? ''),
    ipRegion: formatDisplayIpRegion(row.ip_region, row.city),
    lastActiveAt: String(row.last_active_at ?? ''),
    activityStatus: activity.activityStatus,
    activityLabel: activity.activityLabel,
    verifiedBadges: parseVerifiedBadges(row.verified_badges_json),
    idCardVerifiedFormat: Number(row.id_card_verified_format ?? 0) === 1,
    boardEligibility,
    unreadBoardReplyCount,
    unreadConfessionCount,
    myBoardPostCount,
    education: String(row.education ?? ''),
    occupation: String(row.occupation ?? ''),
    phoneMasked: String(row.phone_masked ?? ''),
    clientEmail: String(row.client_email ?? ''),
    guestPublicVisible: Number(row.guest_public_visible ?? 0) === 1,
    isFeatured: Number(row.is_featured ?? 0) === 1,
    isPaired: Number(row.is_paired ?? 0) === 1,
    pairedAt: String(row.paired_at ?? ''),
    pairedPartnerLabel,
    memberTier: memberState.memberTier,
    memberStatus: memberState.memberStatus,
    memberExpiresAt: String(row.member_expires_at ?? ''),
    memberDaysLeft: memberState.memberDaysLeft,
    memberQuotaTotal: Number(row.member_quota_total ?? 0),
    memberQuotaUsed: Number(row.member_quota_used ?? 0),
    memberMeetupTotal: Number(row.member_meetup_total ?? 0),
    memberMeetupUsed: Number(row.member_meetup_used ?? 0),
    memberNote: String(row.member_note ?? ''),
    guestNickname: String(row.guest_nickname ?? ''),
    guestDisplayMode: row.guest_display_mode === 'nickname' ? 'nickname' : 'surname',
    guestHonorific: String(row.guest_honorific ?? ''),
    guestTags: parseGuestTags(row.guest_tags_json),
    soulProfile: parseSoulProfile(row.soul_profile_json),
    partnerExpectation: String(row.partner_expectation ?? ''),
    status: row.status,
    ownerMatchmakerName: ownerName,
    ownerMatchmakerWechat: ownerWechat,
    showcasePhotoCount: Number(photoCountRow?.cnt ?? 0),
    createdAt: String(row.created_at),
  };
}

export function mapClientMatchRequestRow(
  r: ClientMatchRequestQueryRow,
  viewerId: number,
  coverPhotoId: string | null,
  progressLogs: MatchRequestLogItem[]
): ClientMatchRequestItem {
  const handlerName = String(r.handler_display_name ?? '');
  const handlerWechat = r.handler_form_config_json
    ? parseFormConfig(r.handler_form_config_json, handlerName).contactWechat
    : '';

  const isIncoming =
    Number(r.to_submission_id) === viewerId && Number(r.from_submission_id) !== viewerId;
  const direction: 'outgoing' | 'incoming' = isIncoming ? 'incoming' : 'outgoing';
  const isAnonymousOrigin = Number(r.is_anonymous_origin ?? 0) === 1;
  const identityUnlocked = Number(r.identity_unlocked ?? 0) === 1;
  const isAnonymousLocked = isAnonymousOrigin && !identityUnlocked;
  const sourceBoardPostId =
    r.source_board_post_id !== null && r.source_board_post_id !== undefined
      ? Number(r.source_board_post_id)
      : null;
  const sourceAnonymousAlias = String(r.source_anonymous_alias ?? '');

  let toGuestCode = '';
  let toDisplayTitle = '';
  let toGender: 'male' | 'female' = isIncoming ? r.from_gender : r.to_gender;
  let toAge: number | null = null;
  let toCity = '';
  let toCoverPhotoId: string | null = null;

  if (isAnonymousLocked) {
    toDisplayTitle = isIncoming
      ? '心动有缘人（红娘匿名核实中）'
      : sourceAnonymousAlias
        ? `匿名嘉宾 · ${sourceAnonymousAlias}`
        : '匿名留言嘉宾';
  } else if (isIncoming) {
    toGuestCode = String(r.from_guest_code ?? '');
    toDisplayTitle = buildPublicDisplayTitle({
      full_name: String(r.from_full_name ?? ''),
      gender: r.from_gender,
      birth_year: r.from_birth_year,
      guest_nickname: String(r.from_guest_nickname ?? ''),
      guest_display_mode: r.from_guest_display_mode === 'nickname' ? 'nickname' : 'surname',
      guest_honorific: String(r.from_guest_honorific ?? ''),
    });
    toGender = r.from_gender;
    toAge = r.from_age !== null && r.from_age !== undefined ? Number(r.from_age) : null;
    toCity = String(r.from_city ?? '');
    toCoverPhotoId = coverPhotoId;
  } else {
    toGuestCode = String(r.to_guest_code ?? '');
    toDisplayTitle = buildPublicDisplayTitle({
      full_name: String(r.to_full_name ?? ''),
      gender: r.to_gender,
      birth_year: r.to_birth_year,
      guest_nickname: String(r.to_guest_nickname ?? ''),
      guest_display_mode: r.to_guest_display_mode === 'nickname' ? 'nickname' : 'surname',
      guest_honorific: String(r.to_guest_honorific ?? ''),
    });
    toGender = r.to_gender;
    toAge = r.to_age !== null && r.to_age !== undefined ? Number(r.to_age) : null;
    toCity = String(r.to_city ?? '');
    toCoverPhotoId = coverPhotoId;
  }

  return {
    id: Number(r.id),
    direction,
    isAnonymousOrigin,
    identityUnlocked,
    isAnonymousLocked,
    sourceBoardPostId,
    sourceAnonymousAlias,
    toGuestCode,
    toDisplayTitle,
    toGender,
    toAge,
    toCity,
    toCoverPhotoId,
    isMutual: Number(r.is_mutual) === 1,
    note: String(r.note ?? ''),
    status: r.status,
    matchmakerReply: String(r.matchmaker_reply ?? ''),
    handlerMatchmakerName: handlerName,
    handlerMatchmakerWechat: handlerWechat,
    progressLogs,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}
