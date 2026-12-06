export type UserRole = 'admin' | 'matchmaker';

export type SubmissionStatus =
  | 'new'
  | 'verified'
  | 'matched'
  | 'deal'
  | 'settled'
  | 'invalid';

export type StorageAlertLevel = 'ok' | 'warn' | 'critical' | 'blocked';

export type FollowupCategory =
  | 'contact'
  | 'verify'
  | 'match'
  | 'meetup'
  | 'deal'
  | 'other';

export type WebhookType = 'wecom' | 'dingtalk' | 'feishu' | 'custom';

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
  | 'reveal_limit_hit';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  displayName: string;
  phone: string;
  qrCode: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface ExtraFieldDef {
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'multiselect';
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface FormConfig {
  title: string;
  subtitle: string;
  intro: string;
  contactWechat: string;
  themeColor: string;
  privacyNotice: string;
  extraFields: ExtraFieldDef[];
}

export interface ExtraAnswerItem {
  id: string;
  label: string;
  type: string;
  value: string | string[];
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
}

export interface PublicSubmitResponse {
  ok: true;
  submissionId: number;
  matchmakerName: string;
  contactWechat: string;
  message: string;
}

export interface SubmissionPhotoMeta {
  id: string;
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
  guestNickname?: string;
  guestTags?: string[];
  nextFollowUpAt?: string;
}

export interface SubmissionItem {
  id: number;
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
  guestNickname: string;
  guestTags: string[];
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
  qrCode: string;
  formUrl: string;
  orgName: string;
}

export interface MatchmakerFormConfigResponse {
  qrCode: string;
  formUrl: string;
  orgName: string;
  displayName: string;
  formConfig: FormConfig;
}

export interface MatchmakerAdminItem {
  id: number;
  username: string;
  role: UserRole;
  displayName: string;
  phone: string;
  qrCode: string;
  formUrl: string;
  isActive: boolean;
  mustChangePassword: boolean;
  totalCount: number;
  thisMonthCount: number;
  dealCount: number;
  settledCount: number;
  createdAt: string;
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
  };
  matchmakerStats: MatchmakerStat[];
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
  dailyRevealLimit: number;
  dailyDigestEnabled: boolean;
  dailyDigestHour: number;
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
  pendingCommissionAmount: number;
  storageUsagePercent: number;
  storageLevel: StorageAlertLevel;
}

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  new: '新提交',
  verified: '已核实有效',
  matched: '跟进/匹配中',
  deal: '已成交',
  settled: '已结提成',
  invalid: '无效作废',
};

export const FOLLOWUP_CATEGORY_LABELS: Record<FollowupCategory, string> = {
  contact: '沟通联系',
  verify: '资料核实',
  match: '方案匹配',
  meetup: '线下约见',
  deal: '签约成交',
  other: '其他跟进',
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  initial_bind: '首次扫码归属',
  collision_locked: '保护期撞单锁定',
  expired_rebind: '超期重新归属',
  admin_reassign: '管理员改派归属',
  reveal_pii: '查看明文联系方式',
  cleanup_archive: '存储归档清理',
  edit_profile: '补录/修改档案',
  update_commission: '更新提成核算',
  export_data: '导出客户/财务数据',
  reveal_limit_hit: '触发明文查看上限',
};

export const WEBHOOK_TYPE_LABELS: Record<WebhookType, string> = {
  wecom: '企业微信群机器人',
  dingtalk: '钉钉群机器人',
  feishu: '飞书群机器人',
  custom: '自定义 JSON Webhook',
};

export const EDUCATION_OPTIONS = [
  '高中及以下',
  '大专',
  '本科',
  '硕士',
  '博士及以上',
];

export const MARITAL_OPTIONS = [
  '未婚',
  '离异无孩',
  '离异有孩',
  '丧偶',
];

export const INCOME_OPTIONS = [
  '5万以下',
  '5-10万',
  '10-20万',
  '20-50万',
  '50-100万',
  '100万以上',
];

export const HOUSING_OPTIONS = [
  '已购房无贷',
  '已购房有贷',
  '计划近期购房',
  '暂未购房',
  '与父母同住',
];

export const CAR_OPTIONS = [
  '已购车',
  '计划购车',
  '暂未购车',
];
