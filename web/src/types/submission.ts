import type { ExtraAnswerItem, UserRole } from './auth';
import type { ActivityStatusKey, ValuesAnswersMap, VerifiedBadgeKey } from './community';

export type SubmissionStatus =
  | 'new'
  | 'verified'
  | 'matched'
  | 'deal'
  | 'settled'
  | 'invalid';

export type FollowupCategory =
  | 'contact'
  | 'verify'
  | 'match'
  | 'meetup'
  | 'deal'
  | 'other';

export type AuditAction =
  | 'initial_bind'
  | 'collision_locked'
  | 'expired_rebind'
  | 'admin_reassign'
  | 'reveal_pii'
  | 'cleanup_archive'
  | 'edit_profile'
  | 'update_commission'
  | 'export_data'
  | 'reveal_limit_hit'
  | 'purge_submission'
  | 'client_pause'
  | 'profile_change_review'
  | 'update_membership'
  | 'board_ban'
  | 'board_moderate'
  | 'fingerprint_manage';

export type MemberTier = 'free' | 'vip_quarter' | 'vip_year' | 'vip_exclusive';

export type MemberStatus = 'free' | 'active' | 'expiring_soon' | 'expired';

export type MembershipLogAction =
  | 'activate'
  | 'renew'
  | 'upgrade'
  | 'adjust_quota'
  | 'consume_quota'
  | 'consume_meetup'
  | 'cancel';

export interface MembershipLogItem {
  id: number;
  submissionId: number;
  action: MembershipLogAction;
  prevTier: MemberTier;
  nextTier: MemberTier;
  prevExpiresAt: string;
  nextExpiresAt: string;
  deltaDays: number;
  deltaQuota: number;
  deltaMeetup?: number;
  amountYuan: number;
  note: string;
  operatorUserId: number | null;
  operatorName: string;
  createdAt: string;
}

export interface MembershipUpdatePayload {
  action: MembershipLogAction;
  tier?: MemberTier;
  addDays?: number;
  expiresAt?: string;
  quotaTotal?: number;
  deltaQuota?: number;
  meetupTotal?: number;
  deltaMeetup?: number;
  amountYuan?: number;
  note?: string;
}

export interface SubmissionMembershipResponse {
  submissionId: number;
  guestCode: string;
  fullName: string;
  memberTier: MemberTier;
  memberStatus: MemberStatus;
  memberStartedAt: string;
  memberExpiresAt: string;
  memberDaysLeft: number | null;
  memberQuotaTotal: number;
  memberQuotaUsed: number;
  memberMeetupTotal?: number;
  memberMeetupUsed?: number;
  memberNote: string;
  logs: MembershipLogItem[];
}

export type PhotoType = 'raw' | 'showcase' | 'pending_showcase';

export type GuestDisplayMode = 'surname' | 'nickname';

export interface SoulProfile {
  mbti: string;
  lifestyle: string[];
  hobbies: string[];
  lovePace: string;
  bio: string;
  valuesAnswers?: ValuesAnswersMap;
}

export interface SubmissionPhotoMeta {
  id: string;
  photoType: PhotoType;
  sizeBytes: number;
  sortOrder: number;
  createdAt: string;
}

export interface OwnershipLogItem {
  id: number;
  submissionId: number | null;
  action: AuditAction;
  fromMatchmakerId: number | null;
  fromMatchmakerName?: string;
  toMatchmakerId: number | null;
  toMatchmakerName?: string;
  operatorUserId: number | null;
  operatorName?: string;
  reason: string;
  createdAt: string;
}

export interface FollowupItem {
  id: number;
  submissionId: number;
  operatorUserId: number;
  operatorName: string;
  operatorRole: UserRole;
  category: FollowupCategory;
  content: string;
  nextFollowUpAt: string;
  createdAt: string;
}

export interface ProfileEditPayload {
  fullName?: string;
  gender?: 'male' | 'female';
  birthYear?: number | null;
  birthDate?: string;
  phone?: string;
  wechat?: string;
  idCard?: string;
  heightCm?: number | null;
  weightKg?: number | null;
  education?: string;
  occupation?: string;
  annualIncome?: string;
  maritalStatus?: string;
  city?: string;
  housingStatus?: string;
  carStatus?: string;
  partnerExpectation?: string;
  guestPublicVisible?: boolean;
  isFeatured?: boolean;
  isPaired?: boolean;
  guestNickname?: string;
  guestDisplayMode?: GuestDisplayMode;
  guestHonorific?: string;
  guestTags?: string[];
  clientEmail?: string;
  soulProfile?: Partial<SoulProfile>;
  nextFollowUpAt?: string;
}

export interface SubmissionItem {
  id: number;
  guestCode: string;
  hasClientPassword: boolean;
  clientEmail: string;
  ownerMatchmakerId: number;
  ownerMatchmakerName: string;
  sourceMatchmakerId: number;
  sourceMatchmakerName: string;
  status: SubmissionStatus;
  isCollision: boolean;
  collisionNote: string;
  lockedUntil: string;
  fullName: string;
  gender: 'male' | 'female';
  birthYear: number | null;
  birthDate: string;
  age: number | null;
  phoneMasked: string;
  wechat: string;
  idCardMasked: string;
  idCardVerifiedFormat: boolean;
  idCardRegion: string;
  heightCm: number | null;
  weightKg: number | null;
  education: string;
  occupation: string;
  annualIncome: string;
  maritalStatus: string;
  city: string;
  housingStatus: string;
  carStatus: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  isPaired: boolean;
  pairedAt: string;
  pairedStoryId: number | null;
  pairedPartnerCode: string;
  pairedPartnerLabel: string;
  isSlimmed?: boolean;
  ipRegion?: string;
  lastActiveAt?: string;
  activityStatus?: ActivityStatusKey;
  activityLabel?: string;
  verifiedBadges?: VerifiedBadgeKey[];
  boardBannedUntil?: string;
  boardBanReason?: string;
  memberTier?: MemberTier;
  memberStatus?: MemberStatus;
  memberStartedAt?: string;
  memberExpiresAt?: string;
  memberDaysLeft?: number | null;
  memberQuotaTotal?: number;
  memberQuotaUsed?: number;
  memberMeetupTotal?: number;
  memberMeetupUsed?: number;
  memberNote?: string;
  guestNickname: string;
  guestDisplayMode: GuestDisplayMode;
  guestHonorific: string;
  guestTags: string[];
  soulProfile: SoulProfile;
  nextFollowUpAt: string;
  dealAmount: number;
  commissionRate: number;
  commissionAmount: number;
  settledAt: string;
  settlementBatch: string;
  partnerExpectation: string;
  extraAnswers: ExtraAnswerItem[];
  matchmakerNote: string;
  adminNote: string;
  photoCount: number;
  photos?: SubmissionPhotoMeta[];
  ownershipLogs?: OwnershipLogItem[];
  createdAt: string;
  updatedAt: string;
}

export type ProfileChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ProfileChangePayload {
  heightCm?: number | null;
  weightKg?: number | null;
  education?: string;
  occupation?: string;
  annualIncome?: string;
  maritalStatus?: string;
  city?: string;
  housingStatus?: string;
  carStatus?: string;
  partnerExpectation?: string;
  guestNickname?: string;
  guestDisplayMode?: GuestDisplayMode;
  guestHonorific?: string;
  guestTags?: string[];
  soulProfile?: Partial<SoulProfile>;
}

export interface ProfileChangeRequestItem {
  id: number;
  submissionId: number;
  guestCode: string;
  fullName?: string;
  ownerMatchmakerId: number;
  ownerMatchmakerName?: string;
  payload: ProfileChangePayload;
  uploadedPhotoIds: string[];
  clientNote: string;
  status: ProfileChangeRequestStatus;
  reviewNote: string;
  reviewedByName: string;
  createdAt: string;
  reviewedAt: string;
}

export interface BatchReassignResult {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  reassignedIds: number[];
  targetMatchmakerId: number;
  targetMatchmakerName: string;
}
