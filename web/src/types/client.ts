import type { ExtraAnswerItem, FormConfig, PaginatedResponse } from './auth';
import type {
  GuestDisplayMode,
  MemberStatus,
  MemberTier,
  SoulProfile,
  SubmissionStatus,
} from './submission';
import type { ActivityStatusKey, BoardEligibilityState, VerifiedBadgeKey } from './community';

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

export interface ClientBootstrapResponse {
  orgName: string;
  defaultQrCode: string;
  publicGuestCount: number;
  verifiedGuestCount: number;
  vipRequireForMatchRequest?: boolean;
  freeMatchRequestQuota?: number;
  vipRequireForLikedMe?: boolean;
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
  likedMeCount?: number;
  likedMeLocked?: boolean;
  likedMeBlurredPreviews?: BlurredLikedMePreview[];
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
  housingStatus: string;
  carStatus: string;
  guestTags: string[];
  soulProfile: SoulProfile;
  partnerExpectation: string;
  verifiedByMatchmaker: boolean;
  idCardVerifiedFormat: boolean;
  isFeatured: boolean;
  isVip?: boolean;
  memberTierLabel?: string;
  ipRegion?: string;
  activityStatus?: ActivityStatusKey;
  activityLabel?: string;
  verifiedBadges?: VerifiedBadgeKey[];
  showcasePhotos: Array<{ id: string; sortOrder: number }>;
  matchScore?: number;
  matchReasons?: string[];
  likedByMe?: boolean;
  likedMe?: boolean;
  isMutual?: boolean;
  createdAt: string;
}

export interface SquareListResponse extends PaginatedResponse<PublicGuestCard> {
  featuredCount: number;
  guestPreviewLimited: boolean;
  guestPreviewLimit: number;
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

export interface ClientSelfProfile {
  submissionId: number;
  guestCode: string;
  displayTitle: string;
  gender: 'male' | 'female';
  birthYear: number | null;
  age: number | null;
  city: string;
  education: string;
  occupation: string;
  phoneMasked: string;
  clientEmail: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  isPaired: boolean;
  pairedAt: string;
  pairedPartnerLabel: string;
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
  memberTier?: MemberTier;
  memberStatus?: MemberStatus;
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
  partnerExpectation: string;
  status: SubmissionStatus;
  ownerMatchmakerName: string;
  ownerMatchmakerWechat: string;
  showcasePhotoCount: number;
  createdAt: string;
}
