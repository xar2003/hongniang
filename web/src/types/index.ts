export type UserRole = 'admin' | 'matchmaker';

export type SubmissionStatus =
  | 'new'
  | 'verified'
  | 'matched'
  | 'deal'
  | 'settled'
  | 'invalid';

export type StorageAlertLevel = 'ok' | 'warn' | 'critical' | 'blocked';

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
  action:
    | 'initial_bind'
    | 'collision_locked'
    | 'expired_rebind'
    | 'admin_reassign'
    | 'reveal_pii'
    | 'cleanup_archive';
  fromMatchmakerId: number | null;
  fromMatchmakerName?: string;
  toMatchmakerId: number | null;
  toMatchmakerName?: string;
  operatorUserId: number | null;
  operatorName?: string;
  reason: string;
  createdAt: string;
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
}

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  new: '新提交',
  verified: '已核实有效',
  matched: '跟进/匹配中',
  deal: '已成交',
  settled: '已结提成',
  invalid: '无效作废',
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
