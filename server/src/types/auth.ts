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

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  display_name: string;
  phone: string;
  region?: string;
  note?: string;
  qr_code: string;
  is_active: number;
  must_change_password: number;
  form_config_json: string;
  created_at: string;
  updated_at: string;
}
