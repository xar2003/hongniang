import type {
  GuestDisplayMode,
  ProfileEditPayload,
  SoulProfile,
  SubmissionItem,
} from '@/types';
import { validateIdCard } from '@/utils/idcard';

export const QUICK_TAGS = [
  '有房有车',
  '体制内',
  '本科以上',
  '性格温和',
  '爱旅游',
  '不抽烟',
] as const;

export const HONORIFIC_CHIPS = [
  '女士',
  '美女',
  '小姐姐',
  '先生',
  '男士',
  '帅哥',
  '小哥哥',
] as const;

export const CLIENT_LOGIN_URL = 'https://xiao.uno/client/login';
export const MAX_GUEST_TAGS = 10;
export const MAX_TAG_LENGTH = 16;

export interface EditFormState {
  fullName: string;
  gender: 'male' | 'female';
  birthYear: string | number;
  birthDate: string;
  phone: string;
  wechat: string;
  clientEmail: string;
  idCard: string;
  heightCm: string | number;
  weightKg: string | number;
  education: string;
  occupation: string;
  annualIncome: string;
  maritalStatus: string;
  city: string;
  housingStatus: string;
  carStatus: string;
  partnerExpectation: string;
  nextFollowUpAt: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  isPaired: boolean;
  guestDisplayMode: GuestDisplayMode;
  guestHonorific: string;
  guestNickname: string;
  guestTags: string[];
  soulProfile: SoulProfile;
}

export interface ResetClientPasswordResponse {
  ok: true;
  guestCode: string;
  tempPassword: string;
}

export function toTrimmedStr(val: string | number | null | undefined): string {
  return String(val ?? '').trim();
}

export function buildSelectOptions(baseOptions: string[], currentValue: string): string[] {
  const val = currentValue.trim();
  if (val && !baseOptions.includes(val)) {
    return [val, ...baseOptions];
  }
  return baseOptions;
}

export function createEmptyEditForm(): EditFormState {
  return {
    fullName: '',
    gender: 'female',
    birthYear: '',
    birthDate: '',
    phone: '',
    wechat: '',
    clientEmail: '',
    idCard: '',
    heightCm: '',
    weightKg: '',
    education: '',
    occupation: '',
    annualIncome: '',
    maritalStatus: '',
    city: '',
    housingStatus: '',
    carStatus: '',
    partnerExpectation: '',
    nextFollowUpAt: '',
    guestPublicVisible: false,
    isFeatured: false,
    isPaired: false,
    guestDisplayMode: 'surname',
    guestHonorific: '',
    guestNickname: '',
    guestTags: [],
    soulProfile: {
      mbti: '',
      lifestyle: [],
      hobbies: [],
      lovePace: '',
      bio: '',
    },
  };
}

export function hydrateEditForm(form: EditFormState, sub: SubmissionItem) {
  form.fullName = sub.fullName || '';
  form.gender = sub.gender === 'male' ? 'male' : 'female';
  form.birthYear = sub.birthYear != null ? String(sub.birthYear) : '';
  form.birthDate = sub.birthDate || '';
  form.phone = '';
  form.wechat = sub.wechat || '';
  form.clientEmail = sub.clientEmail || '';
  form.idCard = '';
  form.heightCm = sub.heightCm != null ? String(sub.heightCm) : '';
  form.weightKg = sub.weightKg != null ? String(sub.weightKg) : '';
  form.education = sub.education || '';
  form.occupation = sub.occupation || '';
  form.annualIncome = sub.annualIncome || '';
  form.maritalStatus = sub.maritalStatus || '';
  form.city = sub.city || '';
  form.housingStatus = sub.housingStatus || '';
  form.carStatus = sub.carStatus || '';
  form.partnerExpectation = sub.partnerExpectation || '';
  form.nextFollowUpAt = sub.nextFollowUpAt || '';
  form.isPaired = Boolean(sub.isPaired);
  form.guestPublicVisible = form.isPaired ? false : Boolean(sub.guestPublicVisible);
  form.isFeatured = form.isPaired ? false : Boolean(sub.isFeatured);
  form.guestDisplayMode = sub.guestDisplayMode === 'nickname' ? 'nickname' : 'surname';
  form.guestHonorific = sub.guestHonorific || '';
  form.guestNickname = sub.guestNickname || '';
  form.guestTags = Array.isArray(sub.guestTags) ? [...sub.guestTags] : [];

  const sp = sub.soulProfile;
  form.soulProfile.mbti = sp?.mbti || '';
  form.soulProfile.lifestyle = Array.isArray(sp?.lifestyle) ? [...sp.lifestyle] : [];
  form.soulProfile.hobbies = Array.isArray(sp?.hobbies) ? [...sp.hobbies] : [];
  form.soulProfile.lovePace = sp?.lovePace || '';
  form.soulProfile.bio = sp?.bio || '';
}

export function validateProfileEditForm(form: EditFormState, maxBirthYear: number): string | null {
  const name = form.fullName.trim();
  if (name.length < 2 || name.length > 30) {
    return '客户姓名长度应为 2~30 个字';
  }
  if (form.phone.trim() && !/^1[3-9]\d{9}$/.test(form.phone.trim())) {
    return '新手机号格式不正确，请输入 11 位中国大陆手机号（或留空保持原值）';
  }
  if (
    form.clientEmail.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.clientEmail.trim())
  ) {
    return '备用邮箱格式不正确，请核对或留空';
  }
  if (form.idCard.trim()) {
    const res = validateIdCard(form.idCard);
    if (!res.valid) return res.error || '身份证号未通过国标校验';
  }
  const birthYearStr = toTrimmedStr(form.birthYear);
  if (birthYearStr) {
    const yr = Number(birthYearStr);
    if (!Number.isInteger(yr) || yr < 1940 || yr > maxBirthYear) {
      return `出生年份应在 1940 ~ ${maxBirthYear} 之间`;
    }
  }
  if (form.birthDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate.trim())) {
    return '出生日期格式应为 YYYY-MM-DD';
  }
  const heightStr = toTrimmedStr(form.heightCm);
  if (heightStr) {
    const h = Number(heightStr);
    if (!Number.isFinite(h) || h < 120 || h > 230) {
      return '身高应在 120 ~ 230 cm 之间';
    }
  }
  const weightStr = toTrimmedStr(form.weightKg);
  if (weightStr) {
    const w = Number(weightStr);
    if (!Number.isFinite(w) || w < 30 || w > 200) {
      return '体重应在 30 ~ 200 kg 之间';
    }
  }
  if (form.nextFollowUpAt.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(form.nextFollowUpAt.trim())) {
    return '下次跟进提醒日期格式不正确';
  }
  if (form.guestTags.length > MAX_GUEST_TAGS) {
    return `个性标签最多 ${MAX_GUEST_TAGS} 个`;
  }
  return null;
}

export function buildProfileEditPayload(form: EditFormState): ProfileEditPayload {
  const birthYearStr = toTrimmedStr(form.birthYear);
  const heightStr = toTrimmedStr(form.heightCm);
  const weightStr = toTrimmedStr(form.weightKg);

  const payload: ProfileEditPayload = {
    fullName: form.fullName.trim(),
    gender: form.gender,
    birthYear: birthYearStr ? Number(birthYearStr) : null,
    birthDate: form.birthDate.trim(),
    wechat: form.wechat.trim(),
    clientEmail: form.clientEmail.trim(),
    heightCm: heightStr ? Math.round(Number(heightStr)) : null,
    weightKg: weightStr ? Math.round(Number(weightStr)) : null,
    education: form.education.trim(),
    occupation: form.occupation.trim(),
    annualIncome: form.annualIncome.trim(),
    maritalStatus: form.maritalStatus.trim(),
    city: form.city.trim(),
    housingStatus: form.housingStatus.trim(),
    carStatus: form.carStatus.trim(),
    partnerExpectation: form.partnerExpectation.trim(),
    isPaired: form.isPaired,
    guestPublicVisible: form.isPaired ? false : form.guestPublicVisible,
    isFeatured: form.isPaired ? false : form.guestPublicVisible ? form.isFeatured : false,
    guestDisplayMode: form.guestDisplayMode,
    guestHonorific: form.guestHonorific.trim(),
    guestNickname: form.guestNickname.trim(),
    guestTags: [...form.guestTags],
    soulProfile: {
      mbti: form.soulProfile.mbti,
      lifestyle: [...form.soulProfile.lifestyle],
      hobbies: [...form.soulProfile.hobbies],
      lovePace: form.soulProfile.lovePace,
      bio: form.soulProfile.bio.trim(),
    },
    nextFollowUpAt: form.nextFollowUpAt.trim(),
  };

  if (form.phone.trim()) payload.phone = form.phone.trim();
  if (form.idCard.trim()) payload.idCard = form.idCard.trim().toUpperCase();
  return payload;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
