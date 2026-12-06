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

export type OwnershipAction = AuditAction;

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

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  display_name: string;
  phone: string;
  qr_code: string;
  is_active: number;
  must_change_password: number;
  form_config_json: string;
  created_at: string;
  updated_at: string;
}

export interface SubmissionRow {
  id: number;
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
