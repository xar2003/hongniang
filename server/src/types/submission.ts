import type { FormConfig, UserRole } from './auth.js';
import type { ActivityStatusKey, ValuesAnswersMap, VerifiedBadgeKey } from './community.js';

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

export type OwnershipAction = AuditAction;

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
  memberMeetupTotal: number;
  memberMeetupUsed: number;
  memberNote: string;
  logs: MembershipLogItem[];
}

export type PhotoType = 'raw' | 'showcase' | 'pending_showcase';

export type GuestDisplayMode = 'surname' | 'nickname';

export interface ExtraAnswerItem {
  id: string;
  label: string;
  type: string;
  value: string | string[];
}

export interface SoulProfile {
  mbti: string;
  lifestyle: string[];
  hobbies: string[];
  lovePace: string;
  bio: string;
  valuesAnswers?: ValuesAnswersMap;
}

export interface PublicFormResponse {
  available: boolean;
  reason?: string;
  orgName: string;
  matchmaker: {
    displayName: string;
    qrCode: string;
  };
  formConfig: FormConfig;
  maxPhotos: number;
  uploadBlocked: boolean;
}

export interface CaptchaResponse {
  captchaId: string;
  svg: string;
}

export interface UploadedPhotoRef {
  photoId: string;
  uploadToken: string;
  previewDataUrl: string;
  sizeBytes: number;
}

export interface PublicSubmitPayload {
  captchaId: string;
  captchaCode: string;
  privacyAccepted: boolean;
  fullName: string;
  gender: 'male' | 'female';
  birthYear?: number;
  birthDate?: string;
  phone: string;
  wechat?: string;
  idCard?: string;
  heightCm?: number;
  weightKg?: number;
  education?: string;
  occupation?: string;
  annualIncome?: string;
  maritalStatus?: string;
  city?: string;
  partnerExpectation?: string;
  extraAnswers?: ExtraAnswerItem[];
  photos?: Array<{ photoId: string; uploadToken: string }>;
  clientPassword?: string;
  clientEmail?: string;
  soulProfile?: Partial<SoulProfile>;
}

export interface PublicSubmitResponse {
  ok: true;
  submissionId: number;
  guestCode: string;
  clientToken?: string;
  matchmakerName: string;
  contactWechat: string;
  message: string;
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
  clearIdCard?: boolean;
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
  memberTier: MemberTier;
  memberStatus: MemberStatus;
  memberStartedAt: string;
  memberExpiresAt: string;
  memberDaysLeft: number | null;
  memberQuotaTotal: number;
  memberQuotaUsed: number;
  memberMeetupTotal: number;
  memberMeetupUsed: number;
  memberNote: string;
  ipRegion?: string;
  lastActiveAt?: string;
  activityStatus?: ActivityStatusKey;
  activityLabel?: string;
  verifiedBadges?: VerifiedBadgeKey[];
  boardBannedUntil?: string;
  boardBanReason?: string;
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

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BatchSettleResult {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  totalSettledCommission: number;
  settledIds: number[];
}

export interface AdoptShowcasePhotoResult {
  ok: true;
  photo: SubmissionPhotoMeta;
  alreadyShowcase?: boolean;
}

export interface BatchPublishResult {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  adoptedPhotoCount: number;
  updatedIds: number[];
}

export interface BatchReassignResult {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  reassignedIds: number[];
  targetMatchmakerId: number;
  targetMatchmakerName: string;
}

export interface SubmissionRow {
  id: number;
  guest_code?: string;
  client_password_hash?: string;
  client_email?: string;
  soul_profile_json?: string;
  guest_display_mode?: GuestDisplayMode;
  guest_honorific?: string;
  owner_matchmaker_id: number;
  source_matchmaker_id: number;
  owner_display_name?: string;
  source_display_name?: string;
  status: SubmissionStatus;
  is_collision: number;
  collision_note: string;
  locked_until: string;
  full_name: string;
  gender: 'male' | 'female';
  birth_year: number | null;
  birth_date: string;
  age: number | null;
  phone_enc: string;
  phone_masked: string;
  phone_hash: string;
  wechat: string;
  id_card_enc: string;
  id_card_masked: string;
  id_card_hash: string;
  id_card_verified_format: number;
  id_card_region: string;
  height_cm: number | null;
  weight_kg: number | null;
  education: string;
  occupation: string;
  annual_income: string;
  marital_status: string;
  city: string;
  housing_status?: string;
  car_status?: string;
  guest_public_visible?: number;
  is_featured: number;
  is_paired: number;
  paired_at: string;
  paired_story_id?: number | null;
  paired_partner_code?: string | null;
  paired_partner_label?: string | null;
  is_slimmed?: number;
  member_tier?: MemberTier | string;
  member_started_at?: string;
  member_expires_at?: string;
  member_quota_total?: number;
  member_quota_used?: number;
  member_meetup_total?: number;
  member_meetup_used?: number;
  member_note?: string;
  guest_nickname?: string;
  guest_tags_json?: string;
  next_follow_up_at?: string;
  deal_amount_fen?: number;
  commission_rate?: number;
  commission_amount_fen?: number;
  settled_at?: string;
  settlement_batch?: string;
  partner_expectation: string;
  extra_answers_json: string;
  matchmaker_note: string;
  admin_note: string;
  submit_ip: string;
  last_ip?: string;
  ip_region?: string;
  last_active_at?: string;
  verified_badges_json?: string;
  board_banned_until?: string;
  board_ban_reason?: string;
  user_agent: string;
  created_at: string;
  updated_at: string;
  photo_count?: number;
}

export interface FollowupRow {
  id: number;
  submission_id: number;
  operator_user_id: number;
  operator_name?: string | null;
  operator_role?: UserRole | null;
  category: FollowupCategory;
  content: string;
  next_follow_up_at: string;
  created_at: string;
}
