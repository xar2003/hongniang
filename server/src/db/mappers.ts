import type {
  AuditAction,
  AuditLogItem,
  AuthUser,
  ExtraAnswerItem,
  FollowupItem,
  FollowupRow,
  GuestDisplayMode,
  OwnershipLogItem,
  PhotoType,
  SubmissionItem,
  SubmissionPhotoMeta,
  SubmissionRow,
  UserRole,
  UserRow,
} from '../types.js';
import { computeMembershipState } from '../services/membershipState.js';
import { computeActivityState, parseVerifiedBadges } from '../utils/activityBadges.js';
import { formatDisplayIpRegion } from '../utils/ipRegion.js';
import { parseSoulProfile } from '../utils/soul.js';

export function yuanToFen(yuan: number): number {
  return Math.round(yuan * 100);
}

export function fenToYuan(fen: number | null | undefined): number {
  const n = Number(fen ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n) / 100;
}

export function mapUserRowToAuthUser(row: UserRow): AuthUser {
  return {
    id: Number(row.id),
    username: String(row.username),
    role: row.role,
    displayName: String(row.display_name),
    phone: String(row.phone ?? ''),
    region: String(row.region ?? ''),
    note: String(row.note ?? ''),
    qrCode: String(row.qr_code),
    isActive: Number(row.is_active) === 1,
    mustChangePassword: Number(row.must_change_password) === 1,
    createdAt: String(row.created_at),
  };
}

export function parseExtraAnswers(rawJson: string | null | undefined): ExtraAnswerItem[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === 'object')
      .map((x) => ({
        id: String(x.id ?? ''),
        label: String(x.label ?? ''),
        type: String(x.type ?? 'text'),
        value: Array.isArray(x.value) ? x.value.map((v: unknown) => String(v)) : String(x.value ?? ''),
      }));
  } catch {
    return [];
  }
}

export function parseGuestTags(rawJson: string | null | undefined): string[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .slice(0, 10);
  } catch {
    return [];
  }
}

export function mapSubmissionRow(
  row: SubmissionRow,
  photos?: SubmissionPhotoMeta[],
  ownershipLogs?: OwnershipLogItem[]
): SubmissionItem {
  const rawRate = Number(row.commission_rate ?? 0);
  const commissionRate = Number.isFinite(rawRate) ? Math.round(rawRate * 100) / 100 : 0;

  const guestDisplayMode: GuestDisplayMode =
    row.guest_display_mode === 'nickname' ? 'nickname' : 'surname';
  const memberState = computeMembershipState(row);
  const activity = computeActivityState(row.last_active_at);

  const item: SubmissionItem = {
    id: Number(row.id),
    guestCode: String(row.guest_code ?? ''),
    hasClientPassword: Boolean(row.client_password_hash && String(row.client_password_hash).trim().length > 0),
    clientEmail: String(row.client_email ?? ''),
    ownerMatchmakerId: Number(row.owner_matchmaker_id),
    ownerMatchmakerName: String(row.owner_display_name ?? ''),
    sourceMatchmakerId: Number(row.source_matchmaker_id),
    sourceMatchmakerName: String(row.source_display_name ?? ''),
    status: row.status,
    isCollision: Number(row.is_collision) === 1,
    collisionNote: String(row.collision_note ?? ''),
    lockedUntil: String(row.locked_until),
    fullName: String(row.full_name),
    gender: row.gender,
    birthYear: row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null,
    birthDate: String(row.birth_date ?? ''),
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    phoneMasked: String(row.phone_masked),
    wechat: String(row.wechat ?? ''),
    idCardMasked: String(row.id_card_masked ?? ''),
    idCardVerifiedFormat: Number(row.id_card_verified_format) === 1,
    idCardRegion: String(row.id_card_region ?? ''),
    heightCm: row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null,
    weightKg: row.weight_kg !== null && row.weight_kg !== undefined ? Number(row.weight_kg) : null,
    education: String(row.education ?? ''),
    occupation: String(row.occupation ?? ''),
    annualIncome: String(row.annual_income ?? ''),
    maritalStatus: String(row.marital_status ?? ''),
    city: String(row.city ?? ''),
    ipRegion: formatDisplayIpRegion(row.ip_region, row.city),
    lastActiveAt: String(row.last_active_at ?? ''),
    activityStatus: activity.activityStatus,
    activityLabel: activity.activityLabel,
    verifiedBadges: parseVerifiedBadges(row.verified_badges_json),
    boardBannedUntil: String(row.board_banned_until ?? ''),
    boardBanReason: String(row.board_ban_reason ?? ''),
    housingStatus: String(row.housing_status ?? ''),
    carStatus: String(row.car_status ?? ''),
    guestPublicVisible: Number(row.guest_public_visible ?? 0) === 1,
    isFeatured: Number(row.is_featured ?? 0) === 1,
    isPaired: Number(row.is_paired ?? 0) === 1,
    pairedAt: String(row.paired_at ?? ''),
    pairedStoryId:
      row.paired_story_id !== null && row.paired_story_id !== undefined
        ? Number(row.paired_story_id)
        : null,
    pairedPartnerCode: String(row.paired_partner_code ?? ''),
    pairedPartnerLabel: String(row.paired_partner_label ?? ''),
    isSlimmed: Number(row.is_slimmed ?? 0) === 1,
    memberTier: memberState.memberTier,
    memberStatus: memberState.memberStatus,
    memberStartedAt: String(row.member_started_at ?? ''),
    memberExpiresAt: String(row.member_expires_at ?? ''),
    memberDaysLeft: memberState.memberDaysLeft,
    memberQuotaTotal: Number(row.member_quota_total ?? 0),
    memberQuotaUsed: Number(row.member_quota_used ?? 0),
    memberMeetupTotal: Number(row.member_meetup_total ?? 0),
    memberMeetupUsed: Number(row.member_meetup_used ?? 0),
    memberNote: String(row.member_note ?? ''),
    guestNickname: String(row.guest_nickname ?? ''),
    guestDisplayMode,
    guestHonorific: String(row.guest_honorific ?? ''),
    guestTags: parseGuestTags(row.guest_tags_json),
    soulProfile: parseSoulProfile(row.soul_profile_json),
    nextFollowUpAt: String(row.next_follow_up_at ?? ''),
    dealAmount: fenToYuan(row.deal_amount_fen),
    commissionRate,
    commissionAmount: fenToYuan(row.commission_amount_fen),
    settledAt: String(row.settled_at ?? ''),
    settlementBatch: String(row.settlement_batch ?? ''),
    partnerExpectation: String(row.partner_expectation ?? ''),
    extraAnswers: parseExtraAnswers(row.extra_answers_json),
    matchmakerNote: String(row.matchmaker_note ?? ''),
    adminNote: String(row.admin_note ?? ''),
    photoCount: photos ? photos.length : Number(row.photo_count ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };

  if (photos !== undefined) {
    item.photos = photos;
  }
  if (ownershipLogs !== undefined) {
    item.ownershipLogs = ownershipLogs;
  }

  return item;
}

export function mapPhotoRow(row: {
  id: string;
  photo_type?: string | null;
  size_bytes: number;
  sort_order: number;
  created_at: string;
}): SubmissionPhotoMeta {
  const photoType: PhotoType =
    row.photo_type === 'showcase'
      ? 'showcase'
      : row.photo_type === 'pending_showcase'
        ? 'pending_showcase'
        : 'raw';
  return {
    id: String(row.id),
    photoType,
    sizeBytes: Number(row.size_bytes),
    sortOrder: Number(row.sort_order),
    createdAt: String(row.created_at),
  };
}

export function mapOwnershipLogRow(row: {
  id: number;
  submission_id: number | null;
  action: string;
  from_matchmaker_id: number | null;
  from_display_name?: string | null;
  to_matchmaker_id: number | null;
  to_display_name?: string | null;
  operator_user_id: number | null;
  operator_display_name?: string | null;
  reason: string;
  created_at: string;
}): OwnershipLogItem {
  return {
    id: Number(row.id),
    submissionId: row.submission_id !== null && row.submission_id !== undefined ? Number(row.submission_id) : null,
    action: String(row.action) as AuditAction,
    fromMatchmakerId:
      row.from_matchmaker_id !== null && row.from_matchmaker_id !== undefined
        ? Number(row.from_matchmaker_id)
        : null,
    fromMatchmakerName: row.from_display_name ? String(row.from_display_name) : undefined,
    toMatchmakerId:
      row.to_matchmaker_id !== null && row.to_matchmaker_id !== undefined
        ? Number(row.to_matchmaker_id)
        : null,
    toMatchmakerName: row.to_display_name ? String(row.to_display_name) : undefined,
    operatorUserId:
      row.operator_user_id !== null && row.operator_user_id !== undefined
        ? Number(row.operator_user_id)
        : null,
    operatorName: row.operator_display_name ? String(row.operator_display_name) : undefined,
    reason: String(row.reason ?? ''),
    createdAt: String(row.created_at),
  };
}

export function mapAuditLogRow(row: {
  id: number;
  submission_id: number | null;
  action: string;
  from_matchmaker_id: number | null;
  from_display_name?: string | null;
  to_matchmaker_id: number | null;
  to_display_name?: string | null;
  operator_user_id: number | null;
  operator_display_name?: string | null;
  operator_role?: string | null;
  submission_full_name?: string | null;
  reason: string;
  created_at: string;
}): AuditLogItem {
  return {
    ...mapOwnershipLogRow(row),
    submissionFullName: row.submission_full_name ? String(row.submission_full_name) : undefined,
    operatorRole:
      row.operator_role === 'admin' || row.operator_role === 'matchmaker'
        ? (row.operator_role as UserRole)
        : null,
  };
}

export function mapFollowupRow(row: FollowupRow): FollowupItem {
  return {
    id: Number(row.id),
    submissionId: Number(row.submission_id),
    operatorUserId: Number(row.operator_user_id),
    operatorName: String(row.operator_name ?? ''),
    operatorRole: row.operator_role === 'admin' ? 'admin' : 'matchmaker',
    category: row.category,
    content: String(row.content ?? ''),
    nextFollowUpAt: String(row.next_follow_up_at ?? ''),
    createdAt: String(row.created_at),
  };
}
