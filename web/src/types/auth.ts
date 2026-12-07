export type UserRole = 'admin' | 'matchmaker';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  displayName: string;
  phone: string;
  region?: string;
  note?: string;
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
  region?: string;
  note?: string;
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

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
