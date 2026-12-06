export type UserRole = 'admin' | 'matchmaker';

export type SubmissionStatus =
  | 'new'
  | 'verified'
  | 'matched'
  | 'deal'
  | 'settled'
  | 'invalid';

export type StorageAlertLevel = 'ok' | 'warn' | 'critical' | 'blocked';

export type OwnershipAction =
  | 'initial_bind'
  | 'collision_locked'
  | 'expired_rebind'
  | 'admin_reassign'
  | 'reveal_pii'
  | 'cleanup_archive';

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
  action: OwnershipAction;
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
