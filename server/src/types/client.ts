import type { ActivityStatusKey, BoardEligibilityState, VerifiedBadgeKey } from './community.js';
import type {
  GuestDisplayMode,
  MemberStatus,
  MemberTier,
  SoulProfile,
  SubmissionStatus,
} from './submission.js';

export interface ClientBootstrapResponse {
  orgName: string;
  defaultQrCode: string;
  publicGuestCount: number;
  verifiedGuestCount: number;
  vipRequireForMatchRequest: boolean;
  freeMatchRequestQuota: number;
  vipRequireForLikedMe: boolean;
  vipRequireForViewedMe?: boolean;
  guestPreviewLimit?: number;
  boardRequireVerifiedId?: boolean;
  freeDailyBoardPostLimit?: number;
  vipDailyBoardPostLimit?: number;
  freeDailyBoardReplyLimit?: number;
  vipDailyBoardReplyLimit?: number;
  freePostReplyCapacity?: number;
  vipPostReplyCapacity?: number;
}

export interface BlurredLikedMePreview {
  hintGender: 'male' | 'female';
  hintAgeGroup: string;
  hintCity: string;
  likedAt: string;
}

export interface ClientLikesResponse {
  myLikes: PublicGuestCard[];
  likedMe: PublicGuestCard[];
  mutuals: PublicGuestCard[];
  mutualMatches: PublicGuestCard[];
  likedMeCount: number;
  likedMeLocked: boolean;
  likedMeBlurredPreviews: BlurredLikedMePreview[];
}

export interface PublicGuestCard {
  guestCode: string;
  displayTitle: string;
  gender: 'male' | 'female';
  birthYear: number | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  education: string;
  occupation: string;
  annualIncome: string;
  maritalStatus: string;
  city: string;
  ipRegion?: string;
  activityStatus?: ActivityStatusKey;
  activityLabel?: string;
  verifiedBadges?: VerifiedBadgeKey[];
  housingStatus: string;
  carStatus: string;
  guestTags: string[];
  soulProfile: SoulProfile;
  partnerExpectation: string;
  verifiedByMatchmaker: boolean;
  isFeatured: boolean;
  isVip?: boolean;
  memberTierLabel?: string;
  idCardVerifiedFormat: boolean;
  showcasePhotos: Array<{ id: string; sortOrder: number }>;
  matchScore?: number;
  matchReasons?: string[];
  likedByMe?: boolean;
  likedMe?: boolean;
  isMutual?: boolean;
  createdAt: string;
}

export interface ClientSelfProfile {
  submissionId: number;
  guestCode: string;
  displayTitle: string;
  gender: 'male' | 'female';
  birthYear: number | null;
  age: number | null;
  city: string;
  ipRegion?: string;
  lastActiveAt?: string;
  activityStatus?: ActivityStatusKey;
  activityLabel?: string;
  verifiedBadges?: VerifiedBadgeKey[];
  idCardVerifiedFormat?: boolean;
  boardEligibility?: BoardEligibilityState;
  unreadBoardReplyCount?: number;
  unreadConfessionCount?: number;
  myBoardPostCount?: number;
  education: string;
  occupation: string;
  phoneMasked: string;
  clientEmail: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  isPaired: boolean;
  pairedAt: string;
  pairedPartnerLabel: string;
  memberTier: MemberTier;
  memberStatus: MemberStatus;
  memberExpiresAt: string;
  memberDaysLeft: number | null;
  memberQuotaTotal: number;
  memberQuotaUsed: number;
  memberMeetupTotal: number;
  memberMeetupUsed: number;
  memberNote: string;
  guestNickname: string;
  guestDisplayMode: GuestDisplayMode;
  guestHonorific: string;
  guestTags: string[];
  soulProfile: SoulProfile;
  partnerExpectation: string;
  status: SubmissionStatus;
  ownerMatchmakerName: string;
  ownerMatchmakerWechat: string;
  showcasePhotoCount: number;
  createdAt: string;
}

export interface PublicGuestShareCardResponse {
  orgName: string;
  guest: PublicGuestCard;
  matchmaker: {
    qrCode: string;
    displayName: string;
    contactWechat: string;
  };
}

export interface ForgotPasswordGuideResponse {
  found: boolean;
  matchmakerName: string;
  contactWechat: string;
  message: string;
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
