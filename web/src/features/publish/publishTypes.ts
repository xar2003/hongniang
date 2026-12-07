import type {
  GuestDisplayMode,
  ProfileEditPayload,
  SoulProfile,
  SubmissionItem,
  SubmissionPhotoMeta,
} from '@/types';

export const FEMALE_HONORIFIC_PRESETS = ['女士', '美女', '小姐姐'] as const;
export const MALE_HONORIFIC_PRESETS = ['男士', '帅哥', '小哥哥', '先生'] as const;

export const MAX_BATCH_SIZE = 20;
export const MAX_GUEST_TAGS = 10;
export const MAX_TAG_LENGTH = 16;
export const MAX_HOBBIES = 10;
export const VERIFIED_STATUSES = new Set(['verified', 'matched', 'deal', 'settled']);

export const QUICK_TAGS = [
  '有房有车',
  '体制内',
  '本科以上',
  '性格温和',
  '爱旅游',
  '不抽烟',
  '热爱生活',
  '独立自主',
] as const;

export const CURRENT_YEAR = new Date().getFullYear();
export const MAX_BIRTH_YEAR = CURRENT_YEAR - 18;

export interface SquareEditForm {
  birthYear: string;
  heightCm: string;
  education: string;
  maritalStatus: string;
  city: string;
  occupation: string;
  annualIncome: string;
  housingStatus: string;
  carStatus: string;
  partnerExpectation: string;
  guestPublicVisible: boolean;
  isFeatured: boolean;
  isPaired: boolean;
  guestDisplayMode: GuestDisplayMode;
  guestHonorific: string;
  guestNickname: string;
  guestTags: string[];
  soulProfile: SoulProfile;
}

export interface GuestDraft {
  id: number;
  submission: SubmissionItem;
  originalPublicVisible: boolean;
  dirty: boolean;
  photos: SubmissionPhotoMeta[];
  form: SquareEditForm;
}

export interface CompletenessReport {
  score: number;
  total: number;
  missing: string[];
}

export interface AdoptShowcaseResponse {
  ok: true;
  photo?: SubmissionPhotoMeta;
  alreadyShowcase?: boolean;
}

export interface BatchPublishResponse {
  ok: true;
  updatedCount: number;
  skippedCount: number;
  adoptedPhotoCount?: number;
  updatedIds: number[];
}

export type SubmissionDetailApiResponse = SubmissionItem | { item: SubmissionItem };

export function unwrapSubmission(res: SubmissionDetailApiResponse): SubmissionItem {
  return 'item' in res && res.item ? res.item : (res as SubmissionItem);
}

export function createDraftFromSubmission(sub: SubmissionItem): GuestDraft {
  const sp = sub.soulProfile;
  const isAlreadyPublic = Boolean(sub.guestPublicVisible);
  const isPaired = Boolean(sub.isPaired);
  return {
    id: sub.id,
    submission: sub,
    originalPublicVisible: isAlreadyPublic,
    dirty: false,
    photos: Array.isArray(sub.photos) ? [...sub.photos] : [],
    form: {
      birthYear: sub.birthYear != null ? String(sub.birthYear) : '',
      heightCm: sub.heightCm != null ? String(sub.heightCm) : '',
      education: sub.education || '',
      maritalStatus: sub.maritalStatus || '',
      city: sub.city || '',
      occupation: sub.occupation || '',
      annualIncome: sub.annualIncome || '',
      housingStatus: sub.housingStatus || '',
      carStatus: sub.carStatus || '',
      partnerExpectation: sub.partnerExpectation || '',
      guestPublicVisible: isPaired ? false : true,
      isFeatured: isPaired ? false : Boolean(sub.isFeatured),
      isPaired,
      guestDisplayMode: sub.guestDisplayMode === 'nickname' ? 'nickname' : 'surname',
      guestHonorific: sub.guestHonorific || '',
      guestNickname: sub.guestNickname || '',
      guestTags: Array.isArray(sub.guestTags) ? [...sub.guestTags] : [],
      soulProfile: {
        mbti: sp?.mbti || '',
        lifestyle: Array.isArray(sp?.lifestyle) ? [...sp.lifestyle] : [],
        hobbies: Array.isArray(sp?.hobbies) ? [...sp.hobbies] : [],
        lovePace: sp?.lovePace || '',
        bio: sp?.bio || '',
      },
    },
  };
}

export function getShowcasePhotos(draft: GuestDraft): SubmissionPhotoMeta[] {
  return draft.photos
    .filter((p) => p.photoType === 'showcase')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function getRawPhotos(draft: GuestDraft): SubmissionPhotoMeta[] {
  return draft.photos
    .filter((p) => p.photoType !== 'showcase')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function computeCompleteness(draft: GuestDraft): CompletenessReport {
  const missing: string[] = [];
  if (getShowcasePhotos(draft).length === 0) missing.push('公开展示照');

  const yrStr = String(draft.form.birthYear ?? '').trim();
  const yrNum = yrStr ? Number(yrStr) : Number.NaN;
  if (!yrStr || !Number.isInteger(yrNum) || yrNum < 1940 || yrNum > MAX_BIRTH_YEAR) {
    missing.push('出生年份');
  }

  const hStr = String(draft.form.heightCm ?? '').trim();
  const hNum = hStr ? Number(hStr) : Number.NaN;
  if (!hStr || !Number.isFinite(hNum) || hNum < 120 || hNum > 230) {
    missing.push('身高');
  }

  if (!draft.form.education.trim()) missing.push('学历');
  if (!draft.form.occupation.trim()) missing.push('职业');
  if (!draft.form.city.trim()) missing.push('现居城市');
  if (!draft.form.partnerExpectation.trim()) missing.push('求偶标准/期望');

  return { score: 7 - missing.length, total: 7, missing };
}

export function getDraftPillStatus(draft: GuestDraft): 'paired' | 'live' | 'ready' | 'missing' {
  if (draft.form.isPaired) return 'paired';
  if (draft.originalPublicVisible) return 'live';
  return computeCompleteness(draft).missing.length === 0 ? 'ready' : 'missing';
}

export function buildSelectOptions(baseOptions: string[], currentValue: string): string[] {
  const val = currentValue.trim();
  if (val && !baseOptions.includes(val)) {
    return [val, ...baseOptions];
  }
  return baseOptions;
}

export function computePreviewAge(draft: GuestDraft): number | null {
  const yrStr = String(draft.form.birthYear ?? '').trim();
  if (yrStr) {
    const yr = Number(yrStr);
    if (Number.isInteger(yr) && yr >= 1940 && yr <= MAX_BIRTH_YEAR) {
      if (draft.submission.birthYear === yr && draft.submission.age !== null) {
        return draft.submission.age;
      }
      return CURRENT_YEAR - yr;
    }
  }
  return null;
}

export function computePreviewDisplayTitle(draft: GuestDraft): string {
  const mode = draft.form.guestDisplayMode === 'nickname' ? 'nickname' : 'surname';
  const nick = draft.form.guestNickname.trim();
  if (mode === 'nickname' && nick.length > 0) return nick;

  const surname = (draft.submission.fullName || '').trim().slice(0, 1) || '嘉宾';
  const suffix =
    draft.form.guestHonorific.trim() ||
    (draft.submission.gender === 'female' ? '女士' : '先生');
  const yrStr = String(draft.form.birthYear ?? '').trim();
  const yrNum = yrStr ? Number(yrStr) : Number.NaN;
  const yearPrefix =
    yrStr.length === 4 && Number.isFinite(yrNum) && yrNum >= 1900
      ? `${String(Math.trunc(yrNum)).slice(-2)}年 · `
      : '';
  return `${yearPrefix}${surname}${suffix}`;
}

export function validatePublishDraft(draft: GuestDraft): string | null {
  const label = `${draft.submission.guestCode || `#${draft.id}`}（${draft.submission.fullName}）`;
  const yrStr = String(draft.form.birthYear ?? '').trim();
  if (yrStr) {
    const yr = Number(yrStr);
    if (!Number.isInteger(yr) || yr < 1940 || yr > MAX_BIRTH_YEAR) {
      return `${label}：出生年份须在 1940 ~ ${MAX_BIRTH_YEAR} 之间`;
    }
  }
  const hStr = String(draft.form.heightCm ?? '').trim();
  if (hStr) {
    const h = Number(hStr);
    if (!Number.isFinite(h) || h < 120 || h > 230) {
      return `${label}：身高须在 120 ~ 230 cm 之间`;
    }
  }
  if (draft.form.guestTags.length > MAX_GUEST_TAGS) {
    return `${label}：个性标签最多 ${MAX_GUEST_TAGS} 个`;
  }
  return null;
}

export function buildPublishProfilePayload(
  draft: GuestDraft,
  overrideVisible?: boolean,
  overrideFeatured?: boolean
): ProfileEditPayload {
  const yrStr = String(draft.form.birthYear ?? '').trim();
  const hStr = String(draft.form.heightCm ?? '').trim();
  const targetPaired = draft.form.isPaired;
  const targetVisible = targetPaired
    ? false
    : overrideVisible !== undefined
      ? overrideVisible
      : draft.form.guestPublicVisible;
  const targetFeatured = targetPaired
    ? false
    : overrideFeatured !== undefined
      ? overrideFeatured
      : targetVisible
        ? draft.form.isFeatured
        : false;

  return {
    birthYear: yrStr ? Number(yrStr) : null,
    heightCm: hStr ? Math.round(Number(hStr)) : null,
    education: draft.form.education.trim(),
    maritalStatus: draft.form.maritalStatus.trim(),
    city: draft.form.city.trim(),
    occupation: draft.form.occupation.trim(),
    annualIncome: draft.form.annualIncome.trim(),
    housingStatus: draft.form.housingStatus.trim(),
    carStatus: draft.form.carStatus.trim(),
    partnerExpectation: draft.form.partnerExpectation.trim(),
    isPaired: targetPaired,
    guestPublicVisible: targetVisible,
    isFeatured: targetFeatured,
    guestDisplayMode: draft.form.guestDisplayMode,
    guestHonorific: draft.form.guestHonorific.trim(),
    guestNickname: draft.form.guestNickname.trim(),
    guestTags: [...draft.form.guestTags],
    soulProfile: {
      mbti: draft.form.soulProfile.mbti,
      lifestyle: [...draft.form.soulProfile.lifestyle],
      hobbies: [...draft.form.soulProfile.hobbies],
      lovePace: draft.form.soulProfile.lovePace,
      bio: draft.form.soulProfile.bio,
    },
  };
}

export function applySavedItemToDraft(draft: GuestDraft, updated: SubmissionItem): void {
  draft.submission = {
    ...draft.submission,
    ...updated,
    photos: updated.photos ?? draft.photos,
  };
  draft.originalPublicVisible = Boolean(updated.guestPublicVisible);
  draft.form.isPaired = Boolean(updated.isPaired);
  draft.form.guestPublicVisible = draft.form.isPaired ? false : Boolean(updated.guestPublicVisible);
  draft.form.isFeatured = draft.form.isPaired ? false : Boolean(updated.isFeatured);
  draft.dirty = false;
}
