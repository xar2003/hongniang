import type { UserRole } from './auth';
import type { OwnershipLogItem } from './submission';

export type StorageAlertLevel = 'ok' | 'warn' | 'critical' | 'blocked';

export type WebhookType = 'wecom' | 'dingtalk' | 'feishu' | 'custom';

export interface AuditLogItem extends OwnershipLogItem {
  submissionFullName?: string;
  operatorRole?: UserRole | null;
}

export interface TodayRevealUsageItem {
  userId: number;
  displayName: string;
  username: string;
  usedToday: number;
  limit: number;
  hitLimitToday: number;
}

export interface AuditLogsResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  todayRevealUsage: TodayRevealUsageItem[];
  dailyRevealLimit: number;
}

export interface MatchmakerOverview {
  totalCount: number;
  thisMonthCount: number;
  verifiedCount: number;
  dealCount: number;
  settledCount: number;
  collisionCount: number;
  dealAmount: number;
  totalCommission: number;
  settledCommission: number;
  pendingCommission: number;
  dailyRevealUsed: number;
  dailyRevealLimit: number;
  dueFollowUpCount: number;
  pendingMatchRequestCount: number;
  expiringSoonCount?: number;
  pendingProfileRequestCount?: number;
  activeVipCount?: number;
  memberExpiringSoonCount?: number;
  expiredVipCount?: number;
  qrCode: string;
  formUrl: string;
  orgName: string;
}

export interface StorageMonthlyBreakdown {
  month: string;
  submissionCount: number;
  photoCount: number;
  photoBytes: number;
}

export interface StorageStatus {
  quotaBytes: number;
  usedBytes: number;
  freeBytes: number;
  usagePercent: number;
  level: StorageAlertLevel;
  warnPercent: number;
  criticalPercent: number;
  blockPercent: number;
  uploadsBytes: number;
  dbBytes: number;
  totalSubmissions: number;
  totalPhotos: number;
  totalFingerprints: number;
  monthlyBreakdown?: StorageMonthlyBreakdown[];
}

export interface MatchmakerStat {
  matchmakerId: number;
  displayName: string;
  username: string;
  isActive: boolean;
  totalCount: number;
  verifiedCount: number;
  matchedCount: number;
  dealCount: number;
  settledCount: number;
  invalidCount: number;
  collisionCount: number;
  dealAmount: number;
  totalCommission: number;
  settledCommission: number;
  pendingCommission: number;
  matchRequestCount?: number;
  pairedCount?: number;
  pairRate?: number;
}

export interface FunnelStageItem {
  key: string;
  label: string;
  count: number;
  rateFromPrev: number;
  rateFromTotal: number;
}

export interface AdminDashboardResponse {
  summary: {
    totalSubmissions: number;
    periodSubmissions: number;
    verifiedCount: number;
    dealCount: number;
    settledCount: number;
    collisionCount: number;
    activeMatchmakers: number;
    totalMatchmakers: number;
    totalDealAmount: number;
    totalCommissionAmount: number;
    settledCommissionAmount: number;
    pendingCommissionAmount: number;
    dueFollowUpCount: number;
    pendingMatchRequestCount: number;
    pairedCoupleCount?: number;
    expiringSoonCount?: number;
    pendingProfileRequestCount?: number;
    pendingReportCount?: number;
    activeVipCount?: number;
    memberExpiringSoonCount?: number;
    expiredVipCount?: number;
    membershipRevenueAmount?: number;
  };
  matchmakerStats: MatchmakerStat[];
  funnel?: FunnelStageItem[];
  storage: StorageStatus;
}

export interface SystemSettings {
  orgName: string;
  protectionDays: number;
  disabledQrPolicy: 'reject' | 'fallback_admin';
  maxPhotos: number;
  storageWarnPercent: number;
  storageCriticalPercent: number;
  storageBlockPercent: number;
  webhookEnabled: boolean;
  webhookType: WebhookType;
  webhookUrl: string;
  webhookNotifyCollision: boolean;
  webhookNotifyProfileRequest?: boolean;
  webhookNotifyWechatCopy?: boolean;
  webhookNotifyBoardQa?: boolean;
  webhookNotifyReport?: boolean;
  webhookNotifyRiskIntercept?: boolean;
  webhookNotifyClientPause?: boolean;
  webhookNotifyCelebration?: boolean;
  webhookNotifyMembership?: boolean;
  webhookNotifyMembershipAmount?: boolean;
  webhookNotifySecurityAudit?: boolean;
  dailyRevealLimit: number;
  dailyDigestEnabled: boolean;
  dailyDigestHour: number;
  celebrationEnabled: boolean;
  celebrationLimit: number;
  celebrationMode: 'continuous' | 'step';
  celebrationSortMode: 'auto_first' | 'pinned_first';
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
  vipQuarterDays?: number;
  vipQuarterQuota?: number;
  vipQuarterMeetup?: number;
  vipYearDays?: number;
  vipYearQuota?: number;
  vipYearMeetup?: number;
  vipExclusiveDays?: number;
  vipExclusiveQuota?: number;
  vipExclusiveMeetup?: number;
  boardBannedWords?: string;
}

export interface VipTierPresetConfig {
  tier: 'vip_quarter' | 'vip_year' | 'vip_exclusive';
  days: number;
  quotaTotal: number;
  meetupTotal: number;
}

export interface VipConfigResponse {
  vipRequireForMatchRequest: boolean;
  freeMatchRequestQuota: number;
  vipRequireForLikedMe: boolean;
  presets: Record<'vip_quarter' | 'vip_year' | 'vip_exclusive', VipTierPresetConfig>;
}

export interface BatchSettleResult {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  totalSettledCommission: number;
  settledIds: number[];
}

export interface DailyDigestSummary {
  dateLabel: string;
  yesterdayNewCount: number;
  yesterdayCollisionCount: number;
  dueFollowUpCount: number;
  expiringSoonCount?: number;
  memberExpiringSoonCount?: number;
  pendingCommissionAmount: number;
  storageUsagePercent: number;
  storageLevel: StorageAlertLevel;
}

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface AdminBackupsResponse {
  backupDir: string;
  items: BackupFileInfo[];
  totalBytes: number;
}

export interface AttributionFingerprintItem {
  id: number;
  phoneHashPrefix: string;
  hasIdCardHash: boolean;
  phoneMasked: string;
  guestNameHint: string;
  ownerMatchmakerId: number;
  ownerMatchmakerName: string;
  ownerMatchmakerQrCode: string;
  linkedSubmissionId: number | null;
  linkedGuestCode: string;
  linkedGuestName: string;
  isExpired: boolean;
  isOrphan: boolean;
  firstSubmissionAt: string;
  lockedUntil: string;
  updatedAt: string;
}

export interface AttributionFingerprintsResponse {
  items: AttributionFingerprintItem[];
  total: number;
  page: number;
  pageSize: number;
  activeCount: number;
  expiredCount: number;
  orphanCount: number;
  matchedByExactHash?: boolean;
}
