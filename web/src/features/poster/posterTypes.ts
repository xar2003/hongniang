import type {
  GuestDisplayMode,
  SubmissionItem,
  SubmissionPhotoMeta,
} from '@/types';

export type GuestCardStyle = 'rose' | 'editorial';
export type HonorificStylePair = 'formal' | 'charming' | 'youth';

export const FEMALE_HONORIFIC_PRESETS = ['女士', '美女', '小姐姐'] as const;
export const MALE_HONORIFIC_PRESETS = ['男士', '帅哥', '小哥哥', '先生'] as const;

export const MAX_CATALOG_CANVAS_HEIGHT = 14000;

export interface GuestCardPosterOptions {
  submission: SubmissionItem;
  qrUrl: string;
  qrCtaText?: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  style: GuestCardStyle;
  photoBlobUrl?: string | null;
  showIncome: boolean;
  showAssets: boolean;
  showMaskedPhone?: boolean;
  honorific?: string;
  customTitle?: string;
  customHeadline?: string;
  customBio?: string;
}

export interface MultiGuestCatalogItem {
  submission: SubmissionItem;
  displayTitle: string;
  photoBlobUrl?: string | null;
  expectationText?: string;
}

export interface MultiGuestCatalogOptions {
  items: MultiGuestCatalogItem[];
  qrUrl: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  style: GuestCardStyle;
  catalogTitle?: string;
  catalogSubtitle?: string;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
}

export interface BatchGuestConfig {
  submission: SubmissionItem;
  orderedPhotos: SubmissionPhotoMeta[];
  selectedPhotoId: string | null;
  displayMode: GuestDisplayMode;
  honorific: string;
  customNickname: string;
  expectationText: string;
}

export interface ThemePalette {
  style: GuestCardStyle;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  frameStroke: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
  accentBorder: string;
  gold: string;
  goldSoft: string;
  surface: string;
  surfaceBorder: string;
  surfaceShadow: string;
  cellBg: string;
  cellBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  tagBg: string;
  tagBorder: string;
  tagText: string;
  bioBg: string;
  bioBorder: string;
  footerStart: string;
  footerEnd: string;
  footerBorder: string;
  footerTitle: string;
  footerSub: string;
  footerMuted: string;
  footerChipBg: string;
  footerChipText: string;
  qrDark: string;
}

export interface SpecItem {
  label: string;
  value: string;
}

export const ROSE_PALETTE: ThemePalette = {
  style: 'rose',
  bgStart: '#fffaf7',
  bgMid: '#fdf2ed',
  bgEnd: '#f7e5df',
  frameStroke: 'rgba(198, 148, 114, 0.42)',
  accent: '#c81e4a',
  accentDark: '#9f1239',
  accentSoft: 'rgba(200, 30, 74, 0.09)',
  accentBorder: 'rgba(200, 30, 74, 0.22)',
  gold: '#b8845a',
  goldSoft: 'rgba(184, 132, 90, 0.14)',
  surface: '#ffffff',
  surfaceBorder: 'rgba(200, 155, 125, 0.34)',
  surfaceShadow: 'rgba(130, 45, 65, 0.10)',
  cellBg: '#fffaf8',
  cellBorder: 'rgba(200, 155, 125, 0.25)',
  textPrimary: '#2b161e',
  textSecondary: '#664751',
  textMuted: '#997a83',
  tagBg: '#fff1f3',
  tagBorder: 'rgba(200, 30, 74, 0.20)',
  tagText: '#b01840',
  bioBg: '#fff6f7',
  bioBorder: 'rgba(200, 30, 74, 0.24)',
  footerStart: '#3a1523',
  footerEnd: '#260d17',
  footerBorder: 'rgba(218, 173, 132, 0.42)',
  footerTitle: '#ffffff',
  footerSub: '#f8e3d8',
  footerMuted: '#c5a4ac',
  footerChipBg: 'rgba(255, 240, 232, 0.13)',
  footerChipText: '#fde8dc',
  qrDark: '#260d17',
};

export const EDITORIAL_PALETTE: ThemePalette = {
  style: 'editorial',
  bgStart: '#ffffff',
  bgMid: '#fafbfc',
  bgEnd: '#f4f6f9',
  frameStroke: '#e2e8f0',
  accent: '#e11d48',
  accentDark: '#be123c',
  accentSoft: 'rgba(225, 29, 72, 0.08)',
  accentBorder: 'rgba(225, 29, 72, 0.22)',
  gold: '#64748b',
  goldSoft: 'rgba(15, 23, 42, 0.05)',
  surface: '#ffffff',
  surfaceBorder: '#e2e8f0',
  surfaceShadow: 'rgba(15, 23, 42, 0.07)',
  cellBg: '#f8fafc',
  cellBorder: '#e2e8f0',
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#94a3b8',
  tagBg: '#f8fafc',
  tagBorder: '#cbd5e1',
  tagText: '#334155',
  bioBg: '#fff7f8',
  bioBorder: 'rgba(225, 29, 72, 0.24)',
  footerStart: '#0f172a',
  footerEnd: '#1e293b',
  footerBorder: '#334155',
  footerTitle: '#ffffff',
  footerSub: '#e2e8f0',
  footerMuted: '#94a3b8',
  footerChipBg: 'rgba(255, 255, 255, 0.10)',
  footerChipText: '#f1f5f9',
  qrDark: '#0f172a',
};

export function getGuestCardPalette(style: GuestCardStyle): ThemePalette {
  return style === 'editorial' ? EDITORIAL_PALETTE : ROSE_PALETTE;
}

export function getHonorificPresets(gender: 'male' | 'female'): readonly string[] {
  return gender === 'female' ? FEMALE_HONORIFIC_PRESETS : MALE_HONORIFIC_PRESETS;
}

export function getDefaultHonorific(
  gender: 'male' | 'female',
  pair: HonorificStylePair = 'formal'
): string {
  if (pair === 'charming') {
    return gender === 'female' ? '美女' : '帅哥';
  }
  if (pair === 'youth') {
    return gender === 'female' ? '小姐姐' : '小哥哥';
  }
  return gender === 'female' ? '女士' : '男士';
}

/**
 * Sorts submission photos with publicly redacted/curated `showcase` photos FIRST,
 * followed by internal `raw` photos (preserving relative sortOrder within each group).
 */
export function sortPhotosShowcaseFirst(
  photos: SubmissionPhotoMeta[] | undefined | null
): SubmissionPhotoMeta[] {
  if (!Array.isArray(photos) || photos.length === 0) return [];
  return [...photos].sort((a, b) => {
    const aRank = a.photoType === 'showcase' ? 0 : 1;
    const bRank = b.photoType === 'showcase' ? 0 : 1;
    if (aRank !== bRank) return aRank - bRank;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

/**
 * Safely derives a birth year (4-digit) if available from birthYear or birthDate.
 */
export function extractBirthYear(sub: SubmissionItem): number | null {
  if (
    typeof sub.birthYear === 'number' &&
    Number.isFinite(sub.birthYear) &&
    sub.birthYear >= 1940 &&
    sub.birthYear <= 2020
  ) {
    return Math.trunc(sub.birthYear);
  }
  const dateStr = (sub.birthDate || '').trim();
  const match = dateStr.match(/^(\d{4})/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1940 && parsed <= 2020) return parsed;
  }
  return null;
}

/**
 * Safely extracts ONLY the 1-character surname from fullName.
 * STRICT PRIVACY: Never returns full real name.
 */
export function extractGuestSurname(sub: SubmissionItem): string {
  return (sub.fullName || '').trim().slice(0, 1);
}

/**
 * Builds a strictly masked title using ONLY the 1-character surname + custom honorific,
 * optionally prefixed with 2-digit birth year (e.g. "95年 · 张美女" or "张美女").
 */
export function buildSurnameHonorificTitle(
  sub: SubmissionItem,
  honorific: string,
  includeBirthYear = true
): string {
  const cleanSuffix =
    honorific.trim() || (sub.gender === 'female' ? '女士' : '先生');
  const surname = extractGuestSurname(sub);
  const baseName = surname ? `${surname}${cleanSuffix}` : `优质${cleanSuffix}`;

  if (includeBirthYear) {
    const year = extractBirthYear(sub);
    if (year !== null) {
      const shortYear = String(year).slice(-2);
      return `${shortYear}年 · ${baseName}`;
    }
  }
  return baseName;
}

/**
 * Builds a privacy-safe masked guest title for recommendation cards.
 * STRICT PRIVACY: Never returns fullName, raw phone, guest wechat, or idCard.
 */
export function buildMaskedGuestTitle(
  sub: SubmissionItem,
  options?: { honorific?: string; includeBirthYear?: boolean }
): string {
  const includeBirthYear = options?.includeBirthYear ?? true;
  const customHonorific = options?.honorific?.trim();
  if (customHonorific) {
    return buildSurnameHonorificTitle(sub, customHonorific, includeBirthYear);
  }

  const savedNickname = (sub.guestNickname || '').trim();
  const savedHonorific = (sub.guestHonorific || '').trim();
  const defaultSuffix = savedHonorific || (sub.gender === 'female' ? '女士' : '先生');

  if (sub.guestDisplayMode === 'nickname') {
    if (savedNickname) return savedNickname;
    return buildSurnameHonorificTitle(sub, defaultSuffix, includeBirthYear);
  }

  if (sub.guestDisplayMode === 'surname') {
    return buildSurnameHonorificTitle(sub, defaultSuffix, includeBirthYear);
  }

  if (savedNickname) {
    return savedNickname;
  }

  return buildSurnameHonorificTitle(sub, defaultSuffix, includeBirthYear);
}

/**
 * Defense-in-depth sanitizer ensuring any phone displayed on a poster/export
 * is ALWAYS strictly masked (e.g. 138****8888), never an unmasked 11-digit number.
 */
export function sanitizeMaskedPhone(phoneMasked: string | undefined | null): string {
  const raw = (phoneMasked || '').trim();
  if (!raw) return '';
  if (raw.includes('*')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  }
  return '';
}

export function buildGuestSpecs(
  sub: SubmissionItem,
  showIncome: boolean,
  showAssets: boolean
): SpecItem[] {
  const heightWeightParts: string[] = [];
  if (sub.heightCm) heightWeightParts.push(`${sub.heightCm}cm`);
  if (sub.weightKg) heightWeightParts.push(`${sub.weightKg}kg`);
  const heightWeight = heightWeightParts.length ? heightWeightParts.join(' / ') : '详询红娘';

  const year = extractBirthYear(sub);
  let ageYear = sub.gender === 'female' ? '女嘉宾' : '男嘉宾';
  if (sub.age && year) {
    ageYear = `${sub.age}岁 · ${year}年`;
  } else if (sub.age) {
    ageYear = `${sub.age}岁`;
  } else if (year) {
    ageYear = `${year}年生`;
  }

  const specs: SpecItem[] = [
    { label: '最高学历', value: sub.education?.trim() || '详询红娘' },
    { label: '从事职业', value: sub.occupation?.trim() || '详询红娘' },
    { label: '身高体重', value: heightWeight },
    { label: '婚姻状况', value: sub.maritalStatus?.trim() || '详询红娘' },
    { label: '现居城市', value: sub.city?.trim() || '详询红娘' },
    { label: '年龄年份', value: ageYear },
  ];

  if (showIncome) {
    specs.push({
      label: '年收入区间',
      value: sub.annualIncome?.trim() || '详询红娘',
    });
  }

  if (showAssets) {
    const assetsText = [sub.housingStatus?.trim(), sub.carStatus?.trim()]
      .filter(Boolean)
      .join(' · ');
    specs.push({
      label: '房车情况',
      value: assetsText || '详询红娘',
    });
  }

  return specs;
}

export function buildHeroMetaLine(sub: SubmissionItem): string {
  const parts: string[] = [];
  if (sub.city?.trim()) parts.push(sub.city.trim());
  if (sub.age) parts.push(`${sub.age}岁`);
  if (sub.heightCm) parts.push(`${sub.heightCm}cm`);
  if (sub.education?.trim()) parts.push(sub.education.trim());
  if (sub.maritalStatus?.trim() && parts.length < 4) parts.push(sub.maritalStatus.trim());
  if (!parts.length) {
    parts.push(sub.gender === 'female' ? '优质单身女嘉宾' : '优质单身男嘉宾');
  }
  return parts.join(' · ');
}

export function buildGuestStatPills(sub: SubmissionItem): string[] {
  const pills: string[] = [];
  if (sub.age) pills.push(`${sub.age}岁`);
  if (sub.heightCm) pills.push(`${sub.heightCm}cm`);
  if (sub.education?.trim()) pills.push(sub.education.trim());
  if (sub.maritalStatus?.trim()) pills.push(sub.maritalStatus.trim());
  if (sub.city?.trim()) pills.push(sub.city.trim());
  if (!pills.length) {
    pills.push(sub.gender === 'female' ? '女嘉宾' : '男嘉宾', '红娘严选');
  }
  return pills.slice(0, 5);
}

/**
 * Generates clean, structured WeChat-ready copy text for selected guests.
 * STRICT PRIVACY: Never includes fullName, raw phone, guest wechat, or idCard.
 */
export function buildBatchGuestCopyText(opts: {
  items: MultiGuestCatalogItem[];
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  qrUrl: string;
  catalogTitle?: string;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
}): string {
  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const title = (opts.catalogTitle || '精选优质单身嘉宾推荐').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();

  const blocks: string[] = [`【${orgName} · ${title}】`];

  opts.items.forEach((entry, index) => {
    const sub = entry.submission;
    const lines: string[] = [];
    const genderLabel = sub.gender === 'female' ? '女' : '男';
    const guestCodeSegment = sub.guestCode?.trim()
      ? `｜编号 ${sub.guestCode.trim()}`
      : '';
    lines.push(`${index + 1}. ${entry.displayTitle}（${genderLabel}${guestCodeSegment}）`);

    const basics: string[] = [];
    if (sub.age) basics.push(`${sub.age}岁`);
    if (sub.heightCm) basics.push(`${sub.heightCm}cm`);
    if (sub.education?.trim()) basics.push(sub.education.trim());
    if (sub.maritalStatus?.trim()) basics.push(sub.maritalStatus.trim());
    if (sub.city?.trim()) basics.push(sub.city.trim());
    if (sub.occupation?.trim()) basics.push(sub.occupation.trim());
    if (basics.length) {
      lines.push(`   基本情况：${basics.join('｜')}`);
    }

    const extras: string[] = [];
    if (opts.showIncome && sub.annualIncome?.trim()) {
      extras.push(`年收入 ${sub.annualIncome.trim()}`);
    }
    if (opts.showAssets) {
      const assets = [sub.housingStatus?.trim(), sub.carStatus?.trim()]
        .filter(Boolean)
        .join(' · ');
      if (assets) extras.push(`房车 ${assets}`);
    }
    if (extras.length) {
      lines.push(`   经济状况：${extras.join('｜')}`);
    }

    if (opts.showMaskedPhone) {
      const safePhone = sanitizeMaskedPhone(sub.phoneMasked);
      if (safePhone) {
        lines.push(`   脱敏手机：${safePhone}`);
      }
    }

    const expectation = (
      entry.expectationText !== undefined
        ? entry.expectationText
        : sub.partnerExpectation || ''
    )
      .replace(/\s+/g, ' ')
      .trim();
    lines.push(
      `   求偶标准：${expectation || '三观合拍、真诚踏实，详情联系红娘了解'}`
    );

    blocks.push(lines.join('\n'));
  });

  const footerLines: string[] = [`—— 专属红娘：${matchmakerName}`];
  if (contactWechat) {
    footerLines.push(`红娘微信：${contactWechat}`);
  }
  if (opts.qrUrl?.trim()) {
    footerLines.push(`登记牵线入口：${opts.qrUrl.trim()}`);
  }
  footerLines.push('（以上资料已严格脱敏保护，诚意相亲欢迎联系红娘一对一牵线）');
  blocks.push(footerLines.join('\n'));

  return blocks.join('\n\n');
}
