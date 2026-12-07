import type { PublicGuestCard } from './client.js';

export type BoardPostCategory = 'treehole' | 'confession' | 'topic' | 'qa';

export type BoardPostStatus = 'published' | 'hidden' | 'deleted';

export interface BoardEligibilityState {
  canPost: boolean;
  reasonCode?: 'BOARD_BANNED' | 'BOARD_VERIFY_REQUIRED';
  message?: string;
  isVerified: boolean;
  hasIdCard: boolean;
  isBanned: boolean;
  bannedUntil?: string;
  banReason?: string;
}

export interface BoardPostItem {
  id: number;
  category: BoardPostCategory;
  isAnonymous: boolean;
  authorLabel: string;
  authorGender: 'male' | 'female' | 'official';
  authorAge: number | null;
  authorGuestCode: string | null;
  authorIsVip: boolean;
  targetGuestCode: string;
  content: string;
  ipRegion: string;
  likeCount: number;
  likedByMe: boolean;
  replyCount?: number;
  replyLimit?: number;
  unreadReplyCount?: number;
  isTargetMe?: boolean;
  isUnreadMention?: boolean;
  isPinned: boolean;
  isMine: boolean;
  canMatchApply: boolean;
  status: BoardPostStatus;
  createdAt: string;
  // Staff moderation / patrol fields (strictly omitted on public endpoints)
  authorFullName?: string;
  authorRealGuestCode?: string;
  authorMaskedLabel?: string;
  ownerMatchmakerName?: string;
  isMyGuest?: boolean;
  submissionId?: number | null;
  authorBoardBannedUntil?: string;
  authorBoardBanReason?: string;
}

export interface BoardListResponse {
  items: BoardPostItem[];
  total: number;
  page: number;
  pageSize: number;
  remainingPostsToday?: number;
  dailyPostLimit?: number;
  remainingRepliesToday?: number;
  dailyReplyLimit?: number;
  unreadBoardReplyCount?: number;
  unreadConfessionCount?: number;
  vipPostReplyCapacity?: number;
  boardEligibility?: BoardEligibilityState;
}

// ===== V5.2: Board Replies, Moderation Ban & Desktop Ambient Stream =====
export type BoardBanDuration = '3d' | '7d' | '30d' | 'permanent' | 'unban';

export interface BoardReplyItem {
  id: number;
  postId: number;
  isAnonymous: boolean;
  isOfficial: boolean;
  isPostAuthor: boolean;
  isMine: boolean;
  authorLabel: string;
  authorGender: 'male' | 'female' | 'official';
  authorAge: number | null;
  authorGuestCode: string | null;
  authorIsVip: boolean;
  replyToAlias: string;
  content: string;
  ipRegion: string;
  status: BoardPostStatus;
  isReadByAuthor: boolean;
  createdAt: string;
  // Staff moderation / patrol fields (strictly omitted on public endpoints)
  authorFullName?: string;
  authorRealGuestCode?: string;
  authorMaskedLabel?: string;
  ownerMatchmakerName?: string;
  isMyGuest?: boolean;
  submissionId?: number | null;
  authorBoardBannedUntil?: string;
  authorBoardBanReason?: string;
}

export interface BoardRepliesResponse {
  postId: number;
  items: BoardReplyItem[];
  replyCount: number;
  replyLimit: number;
  remainingRepliesToday?: number;
  dailyReplyLimit?: number;
  unreadBoardReplyCount?: number;
  vipPostReplyCapacity?: number;
}

export interface AmbientStreamItem {
  id: string;
  type: 'celebration' | 'board';
  summary: string;
  fullContent: string;
  badge: string;
  authorLabel: string;
  ipRegion: string;
  likeCount?: number;
  replyCount?: number;
  boardPostId?: number;
  boardCategory?: BoardPostCategory;
  celebrationId?: number;
  coupleTitle?: string;
  pairedAtLabel?: string;
  matchmakerName?: string;
  createdAt: string;
}

export interface AmbientStreamResponse {
  items: AmbientStreamItem[];
}

// ===== V5.3: WeChat Copy High-Intent Bot Telemetry =====
export type WechatCopyPurpose =
  | 'vip_upgrade'
  | 'vip_renew'
  | 'unlock_liked_me'
  | 'match_apply'
  | 'board_verify'
  | 'forgot_password'
  | 'share_card_inquiry'
  | 'general_contact';

export interface WechatCopyEventPayload {
  purpose: WechatCopyPurpose;
  targetGuestCode?: string;
  targetPostId?: number;
  matchmakerQrCode?: string;
  contextNote?: string;
}

// ===== V5.1: Multi-Dimensional Verified Badges =====
export type VerifiedBadgeKey =
  | 'real_name'
  | 'education'
  | 'housing'
  | 'car'
  | 'income'
  | 'single';

// ===== V5.1: Activity Status & Profile Visitors ("Who Viewed Me") =====
export type ActivityStatusKey = 'just_now' | 'today' | 'recent_3d' | 'recent_7d' | 'inactive';

export interface ProfileViewerItem {
  guest: PublicGuestCard;
  viewedAt: string;
  viewCount: number;
}

export interface BlurredViewerPreview {
  hintGender: 'male' | 'female';
  hintAgeGroup: string;
  hintCity: string;
  viewedAt: string;
}

export interface ProfileViewsResponse {
  viewers: ProfileViewerItem[];
  totalViewers: number;
  locked: boolean;
  blurredPreviews: BlurredViewerPreview[];
}

// ===== V5.1: Mutual Blocking & Content Reporting =====
export interface BlockedGuestItem {
  guestCode: string;
  displayTitle: string;
  gender: 'male' | 'female';
  age: number | null;
  city: string;
  blockedAt: string;
}

export type ReportTargetType = 'submission' | 'board_post';

export type ReportReasonKey =
  | 'fake_info'
  | 'married_fraud'
  | 'harassment'
  | 'ads_spam'
  | 'inappropriate'
  | 'other';

export type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export interface ContentReportItem {
  id: number;
  reporterSubmissionId: number;
  reporterGuestCode: string;
  reporterFullName?: string;
  targetType: ReportTargetType;
  targetSubmissionId: number | null;
  targetGuestCode: string;
  targetFullName?: string;
  targetBoardPostId: number | null;
  targetPreviewText: string;
  reason: ReportReasonKey;
  detail: string;
  status: ReportStatus;
  handleNote: string;
  handledByName: string;
  createdAt: string;
  handledAt: string;
}

// ===== V5.1: Core 6 Marriage-Values Q&A Matching =====
export type ValuesQuestionKey =
  | 'living'
  | 'finance'
  | 'children'
  | 'conflict'
  | 'weekend'
  | 'timeline';

export type ValuesAnswersMap = Partial<Record<ValuesQuestionKey, string>>;

export interface ValuesQuestionDef {
  key: ValuesQuestionKey;
  label: string;
  options: string[];
}

export interface ValuesComparisonItem {
  key: ValuesQuestionKey;
  label: string;
  myAnswer: string;
  targetAnswer: string;
  matched: boolean;
}
