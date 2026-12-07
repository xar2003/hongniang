import type { PublicGuestCard } from './client';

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

export const BOARD_CATEGORY_LABELS: Record<BoardPostCategory, string> = {
  treehole: '情感树洞',
  confession: '匿名喊话',
  topic: '择偶讨论',
  qa: '红娘答疑',
};

// ===== V5.1: Multi-Dimensional Verified Badges =====
export type VerifiedBadgeKey =
  | 'real_name'
  | 'education'
  | 'housing'
  | 'car'
  | 'income'
  | 'single';

export const VERIFIED_BADGE_LABELS: Record<VerifiedBadgeKey, string> = {
  real_name: '实名已核',
  education: '学历已核',
  housing: '房产已核',
  car: '购车已核',
  income: '收入已核',
  single: '单身承诺',
};

export const ALL_VERIFIED_BADGES: VerifiedBadgeKey[] = [
  'real_name',
  'education',
  'housing',
  'car',
  'income',
  'single',
];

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
export type ReportReasonKey = 'fake_info' | 'married_fraud' | 'harassment' | 'ads_spam' | 'inappropriate' | 'other';
export type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export const REPORT_REASON_LABELS: Record<ReportReasonKey, string> = {
  fake_info: '虚假资料 / 照骗',
  married_fraud: '疑似已婚 / 隐瞒婚史',
  harassment: '言语不当 / 骚扰引流',
  ads_spam: '广告营销 / 杀猪盘嫌疑',
  inappropriate: '内容低俗 / 违规信息',
  other: '其他问题',
};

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

export const MARRIAGE_VALUES_QUESTIONS: ValuesQuestionDef[] = [
  {
    key: 'living',
    label: '婚后居住倾向',
    options: ['倾向二人独立小家', '就近居住方便照顾父母', '视实际情况共同商量'],
  },
  {
    key: 'finance',
    label: '家庭消费与理财观',
    options: ['理性规划稳健储蓄', '重视生活品质适度享受', '建立家庭共同透明账户'],
  },
  {
    key: 'children',
    label: '生育计划态度',
    options: ['期待婚后 1-2 年迎接宝宝', '顺其自然尊重伴侣身体', '优先享受几年二人世界'],
  },
  {
    key: 'conflict',
    label: '产生分歧的处理方式',
    options: ['当日事当日温和说开', '各自冷静半小时再复盘', '换位思考不冷战不翻旧账'],
  },
  {
    key: 'weekend',
    label: '理想周末相处节奏',
    options: ['一起买菜做饭窝家看剧', '户外自驾探店看展旅行', '动静皆宜留足彼此空间'],
  },
  {
    key: 'timeline',
    label: '理想步入婚姻周期',
    options: ['合拍的话 1 年内领证', '认真相处 1-2 年水到渠成', '看感情深度不盲目催婚'],
  },
];

export interface ValuesComparisonItem {
  key: ValuesQuestionKey;
  label: string;
  myAnswer: string;
  targetAnswer: string;
  matched: boolean;
}
