import type { AppConfig } from '../config.js';
import type { GuestDisplayMode, SubmissionRow } from '../types.js';
import { encryptPii, hmacHash, maskIdCard, maskPhone } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { calculateAge, isValidCalendarDate, validateChineseIdCard } from '../utils/idcard.js';
import { parseSoulProfile, validateAndNormalizeSoulProfile } from '../utils/soul.js';

export const PHONE_REGEX = /^1[3-9]\d{9}$/;
export const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) return Number.NaN;
  return n;
}

export function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function validateCalendarDateString(
  raw: string,
  errCode: string,
  label: string
): { y: number; m: number; d: number } {
  const match = raw.match(DATE_REGEX);
  if (!match) {
    throw new AppError(400, errCode, `${label}格式须为 YYYY-MM-DD`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!isValidCalendarDate(y, m, d)) {
    throw new AppError(400, errCode, `${label}不是有效的日历日期`);
  }
  return { y, m, d };
}

export function parseSubmissionIdParam(raw: string): number {
  const subId = Number.parseInt(raw, 10);
  if (!Number.isInteger(subId) || subId <= 0) {
    throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
  }
  return subId;
}

export interface ValidatedProfileFields {
  changedLabels: string[];
  oldPhoneHash: string;
  phoneChanged: boolean;
  idCardUpdated: boolean;
  oldIsPaired: number;
  nextFullName: string;
  nextGender: 'male' | 'female';
  nextBirthYear: number | null;
  nextBirthDate: string;
  nextAge: number | null;
  nextPhoneEnc: string;
  nextPhoneMasked: string;
  nextPhoneHash: string;
  nextWechat: string;
  nextIdCardEnc: string;
  nextIdCardMasked: string;
  nextIdCardHash: string;
  nextIdCardVerified: number;
  nextIdCardRegion: string;
  nextHeightCm: number | null;
  nextWeightKg: number | null;
  nextEducation: string;
  nextOccupation: string;
  nextAnnualIncome: string;
  nextMaritalStatus: string;
  nextCity: string;
  nextHousingStatus: string;
  nextCarStatus: string;
  nextGuestPublicVisible: number;
  nextIsFeatured: number;
  nextIsPaired: number;
  nextPairedAt: string;
  nextGuestNickname: string;
  nextGuestDisplayMode: GuestDisplayMode;
  nextGuestHonorific: string;
  nextGuestTagsJson: string;
  nextClientEmail: string;
  nextSoulProfileJson: string;
  nextFollowUpAt: string;
  nextPartnerExpectation: string;
}

export function validateProfileEditFields(
  row: SubmissionRow,
  payload: Record<string, unknown>,
  config: AppConfig,
  nowIso: string
): ValidatedProfileFields {
  const changedLabels: string[] = [];

  // 1. fullName
  let nextFullName = String(row.full_name);
  if (payload.fullName !== undefined) {
    const candidate = sanitizeText(payload.fullName, 30);
    if (candidate.length < 2 || candidate.length > 30) {
      throw new AppError(400, 'INVALID_FULL_NAME', '请输入真实姓名（2~30个字符）');
    }
    if (candidate !== nextFullName) {
      changedLabels.push('姓名');
    }
    nextFullName = candidate;
  }

  // 2. gender
  let nextGender: 'male' | 'female' = row.gender;
  if (payload.gender !== undefined) {
    if (payload.gender !== 'male' && payload.gender !== 'female') {
      throw new AppError(400, 'INVALID_GENDER', '请选择有效的性别');
    }
    if (payload.gender !== nextGender) {
      changedLabels.push('性别');
    }
    nextGender = payload.gender;
  }

  // 3. phone (optional; empty string means unchanged)
  const oldPhoneHash = String(row.phone_hash);
  let nextPhoneEnc = String(row.phone_enc);
  let nextPhoneMasked = String(row.phone_masked);
  let nextPhoneHash = oldPhoneHash;
  let phoneChanged = false;

  if (payload.phone !== undefined) {
    if (typeof payload.phone !== 'string') {
      throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
    }
    const rawPhone = payload.phone.replace(/\s+/g, '');
    if (rawPhone.length > 0) {
      if (!PHONE_REGEX.test(rawPhone)) {
        throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
      }
      const candidateHash = hmacHash(rawPhone, config.dataHashPepper, 'phone');
      if (candidateHash !== oldPhoneHash) {
        nextPhoneEnc = encryptPii(rawPhone, config.dataEncryptionKey);
        nextPhoneMasked = maskPhone(rawPhone);
        nextPhoneHash = candidateHash;
        phoneChanged = true;
        changedLabels.push('手机号');
      }
    }
  }

  // 4. birthYear / birthDate / age + idCard (with GB 11643-1999 check & auto-fill)
  const currentYear = new Date().getFullYear();
  let nextBirthYear: number | null =
    row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null;
  let nextBirthDate = String(row.birth_date ?? '');
  let nextAge: number | null =
    row.age !== null && row.age !== undefined ? Number(row.age) : null;

  const oldBirthYear = nextBirthYear;
  const oldBirthDate = nextBirthDate;

  const birthYearProvided = payload.birthYear !== undefined;
  const birthDateProvided = payload.birthDate !== undefined;

  if (birthYearProvided) {
    const parsed = parseOptionalInt(payload.birthYear);
    if (Number.isNaN(parsed)) {
      throw new AppError(400, 'INVALID_BIRTH_YEAR', '出生年份格式不正确');
    }
    if (parsed !== null && (parsed < 1940 || parsed > currentYear - 18)) {
      throw new AppError(
        400,
        'INVALID_BIRTH_YEAR',
        `出生年份须在 1940~${currentYear - 18} 之间（须年满18周岁）`
      );
    }
    nextBirthYear = parsed;
  }

  if (birthDateProvided) {
    if (payload.birthDate === null || payload.birthDate === '') {
      nextBirthDate = '';
    } else if (typeof payload.birthDate === 'string') {
      const trimmed = payload.birthDate.trim();
      if (trimmed === '') {
        nextBirthDate = '';
      } else {
        const { y, m, d } = validateCalendarDateString(trimmed, 'INVALID_BIRTH_DATE', '出生日期');
        const computedAge = calculateAge(y, m, d);
        if (computedAge < 18 || computedAge > 100) {
          throw new AppError(400, 'INVALID_AGE', '登记人年龄须在 18~100 周岁之间');
        }
        nextBirthDate = trimmed;
        if (!birthYearProvided || nextBirthYear === null) {
          nextBirthYear = y;
        }
        nextAge = computedAge;
      }
    } else {
      throw new AppError(400, 'INVALID_BIRTH_DATE', '出生日期格式须为 YYYY-MM-DD');
    }
  }

  let nextIdCardEnc = String(row.id_card_enc ?? '');
  let nextIdCardMasked = String(row.id_card_masked ?? '');
  let nextIdCardHash = String(row.id_card_hash ?? '');
  let nextIdCardVerified = Number(row.id_card_verified_format ?? 0);
  let nextIdCardRegion = String(row.id_card_region ?? '');
  let idCardUpdated = false;

  if (payload.clearIdCard === true) {
    if (nextIdCardHash !== '' || nextIdCardEnc !== '') {
      changedLabels.push('身份证号');
    }
    nextIdCardEnc = '';
    nextIdCardMasked = '';
    nextIdCardHash = '';
    nextIdCardVerified = 0;
    nextIdCardRegion = '';
  } else if (payload.idCard !== undefined) {
    if (typeof payload.idCard !== 'string') {
      throw new AppError(400, 'INVALID_ID_CARD', '身份证号格式不正确');
    }
    const rawIdCard = payload.idCard.trim();
    if (rawIdCard.length > 0) {
      const check = validateChineseIdCard(rawIdCard);
      if (!check.valid) {
        throw new AppError(400, 'INVALID_ID_CARD', check.error);
      }
      const candidateHash = hmacHash(check.normalized, config.dataHashPepper, 'idcard');
      if (candidateHash !== nextIdCardHash || nextIdCardVerified !== 1) {
        changedLabels.push('身份证号');
      }
      nextIdCardEnc = encryptPii(check.normalized, config.dataEncryptionKey);
      nextIdCardMasked = maskIdCard(check.normalized);
      nextIdCardHash = candidateHash;
      nextIdCardVerified = 1;
      nextIdCardRegion = check.region;
      idCardUpdated = true;

      if (!nextBirthDate) {
        nextBirthDate = check.birthDate;
      }
      if (nextBirthYear === null) {
        nextBirthYear = check.birthYear;
      }
      if (nextAge === null) {
        nextAge = check.age;
      }
    }
  }

  if (nextBirthDate) {
    const match = nextBirthDate.match(DATE_REGEX);
    if (match && (birthDateProvided || nextAge === null || idCardUpdated)) {
      nextAge = calculateAge(Number(match[1]), Number(match[2]), Number(match[3]));
    }
  } else if (nextBirthYear !== null) {
    if (birthYearProvided || birthDateProvided || nextAge === null) {
      nextAge = currentYear - nextBirthYear;
    }
  } else if (birthYearProvided || birthDateProvided) {
    nextAge = null;
  }

  if (nextBirthYear !== oldBirthYear) {
    changedLabels.push('出生年份');
  }
  if (nextBirthDate !== oldBirthDate) {
    changedLabels.push('出生日期');
  }

  // 5. heightCm & weightKg
  let nextHeightCm: number | null =
    row.height_cm !== null && row.height_cm !== undefined ? Number(row.height_cm) : null;
  if (payload.heightCm !== undefined) {
    const parsed = parseOptionalInt(payload.heightCm);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 120 || parsed > 230))) {
      throw new AppError(400, 'INVALID_HEIGHT', '身高须为 120~230 cm 之间的整数');
    }
    if (parsed !== nextHeightCm) {
      changedLabels.push('身高');
    }
    nextHeightCm = parsed;
  }

  let nextWeightKg: number | null =
    row.weight_kg !== null && row.weight_kg !== undefined ? Number(row.weight_kg) : null;
  if (payload.weightKg !== undefined) {
    const parsed = parseOptionalInt(payload.weightKg);
    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 30 || parsed > 200))) {
      throw new AppError(400, 'INVALID_WEIGHT', '体重须为 30~200 kg 之间的整数');
    }
    if (parsed !== nextWeightKg) {
      changedLabels.push('体重');
    }
    nextWeightKg = parsed;
  }

  // 6. Text profile fields
  const updateStr = (
    rawVal: unknown,
    currentVal: string,
    maxLen: number,
    label: string
  ): string => {
    if (rawVal === undefined) return currentVal;
    const next = rawVal === null ? '' : sanitizeText(rawVal, maxLen);
    if (next !== currentVal) {
      changedLabels.push(label);
    }
    return next;
  };

  const nextWechat = updateStr(payload.wechat, String(row.wechat ?? ''), 64, '微信号');
  const nextEducation = updateStr(payload.education, String(row.education ?? ''), 32, '学历');
  const nextOccupation = updateStr(payload.occupation, String(row.occupation ?? ''), 64, '职业');
  const nextAnnualIncome = updateStr(payload.annualIncome, String(row.annual_income ?? ''), 32, '年收入');
  const nextMaritalStatus = updateStr(payload.maritalStatus, String(row.marital_status ?? ''), 32, '婚姻状况');
  const nextCity = updateStr(payload.city, String(row.city ?? ''), 64, '现居城市');
  const nextHousingStatus = updateStr(payload.housingStatus, String(row.housing_status ?? ''), 32, '房产情况');
  const nextCarStatus = updateStr(payload.carStatus, String(row.car_status ?? ''), 32, '车辆情况');
  const nextPartnerExpectation = updateStr(
    payload.partnerExpectation,
    String(row.partner_expectation ?? ''),
    1000,
    '择偶期望'
  );
  const nextGuestNickname = updateStr(
    payload.guestNickname,
    String(row.guest_nickname ?? ''),
    40,
    '嘉宾展示昵称'
  );

  // 7. guestPublicVisible, isFeatured & V2.4 isPaired (with hard safety invariants)
  let nextGuestPublicVisible = Number(row.guest_public_visible ?? 0);
  if (payload.guestPublicVisible !== undefined) {
    const candidate = Boolean(payload.guestPublicVisible) ? 1 : 0;
    if (candidate !== nextGuestPublicVisible) {
      changedLabels.push('嘉宾展示开关');
    }
    nextGuestPublicVisible = candidate;
  }

  let nextIsFeatured = Number(row.is_featured ?? 0);
  if (payload.isFeatured !== undefined) {
    const candidate = Boolean(payload.isFeatured) ? 1 : 0;
    if (candidate !== nextIsFeatured) {
      changedLabels.push('红娘精选');
    }
    nextIsFeatured = candidate;
  }

  const oldIsPaired = Number(row.is_paired ?? 0);
  const oldPairedAt = String(row.paired_at ?? '');
  let nextIsPaired = oldIsPaired;
  let nextPairedAt = oldPairedAt;

  if (payload.isPaired !== undefined) {
    const candidatePaired = Boolean(payload.isPaired) ? 1 : 0;
    if (candidatePaired !== oldIsPaired) {
      changedLabels.push('脱单状态');
    }
    if (candidatePaired === 1) {
      nextIsPaired = 1;
      nextPairedAt = oldPairedAt || nowIso;
    } else {
      nextIsPaired = 0;
      nextPairedAt = '';
    }
  }

  if (nextIsPaired === 1 && payload.guestPublicVisible === true) {
    throw new AppError(
      400,
      'ALREADY_PAIRED',
      '该嘉宾已标记「已脱单」，不可发布到交友圈大厅；如需重新上墙请先取消脱单状态'
    );
  }

  if (nextIsPaired === 1) {
    nextGuestPublicVisible = 0;
    nextIsFeatured = 0;
  }

  // 7b. V2.0 guestDisplayMode, guestHonorific, clientEmail, soulProfile
  let nextGuestDisplayMode: GuestDisplayMode =
    row.guest_display_mode === 'nickname' ? 'nickname' : 'surname';
  if (payload.guestDisplayMode !== undefined) {
    if (payload.guestDisplayMode !== 'surname' && payload.guestDisplayMode !== 'nickname') {
      throw new AppError(400, 'INVALID_DISPLAY_MODE', '展示称呼模式仅支持 surname 或 nickname');
    }
    if (payload.guestDisplayMode !== nextGuestDisplayMode) {
      changedLabels.push('展示称呼模式');
    }
    nextGuestDisplayMode = payload.guestDisplayMode;
  }

  const nextGuestHonorific = updateStr(
    payload.guestHonorific,
    String(row.guest_honorific ?? ''),
    16,
    '展示称呼后缀'
  );

  let nextClientEmail = String(row.client_email ?? '');
  if (payload.clientEmail !== undefined) {
    if (payload.clientEmail === null || payload.clientEmail === '') {
      if (nextClientEmail !== '') {
        changedLabels.push('备用邮箱');
      }
      nextClientEmail = '';
    } else if (typeof payload.clientEmail === 'string') {
      const trimmed = payload.clientEmail.trim();
      if (trimmed === '') {
        if (nextClientEmail !== '') {
          changedLabels.push('备用邮箱');
        }
        nextClientEmail = '';
      } else {
        if (trimmed.length > 100 || !EMAIL_REGEX.test(trimmed)) {
          throw new AppError(400, 'INVALID_EMAIL', '备用邮箱格式不正确');
        }
        if (trimmed !== nextClientEmail) {
          changedLabels.push('备用邮箱');
        }
        nextClientEmail = trimmed;
      }
    } else {
      throw new AppError(400, 'INVALID_EMAIL', '备用邮箱格式不正确');
    }
  }

  const currentSoulProfile = parseSoulProfile(row.soul_profile_json);
  let nextSoulProfileJson = JSON.stringify(currentSoulProfile);
  if (payload.soulProfile !== undefined) {
    const normalizedSoul = validateAndNormalizeSoulProfile(payload.soulProfile, currentSoulProfile);
    const serialized = JSON.stringify(normalizedSoul);
    if (serialized !== nextSoulProfileJson) {
      changedLabels.push('灵魂档案');
    }
    nextSoulProfileJson = serialized;
  }

  // 8. guestTags
  let nextGuestTagsJson = String(row.guest_tags_json ?? '[]');
  if (payload.guestTags !== undefined) {
    if (!Array.isArray(payload.guestTags)) {
      throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签必须为字符串数组');
    }
    const cleanTags: string[] = [];
    const seen = new Set<string>();
    for (const rawTag of payload.guestTags) {
      if (typeof rawTag !== 'string') {
        throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签内容必须为文本');
      }
      const trimmed = rawTag.trim();
      if (!trimmed) continue;
      if (trimmed.length > 16) {
        throw new AppError(400, 'INVALID_GUEST_TAGS', '单个嘉宾标签长度不能超过 16 个字符');
      }
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        cleanTags.push(trimmed);
      }
    }
    if (cleanTags.length > 10) {
      throw new AppError(400, 'INVALID_GUEST_TAGS', '嘉宾标签最多只能设置 10 个');
    }
    const serialized = JSON.stringify(cleanTags);
    if (serialized !== nextGuestTagsJson) {
      changedLabels.push('嘉宾标签');
    }
    nextGuestTagsJson = serialized;
  }

  // 9. nextFollowUpAt
  let nextFollowUpAt = String(row.next_follow_up_at ?? '');
  if (payload.nextFollowUpAt !== undefined) {
    if (payload.nextFollowUpAt === null || payload.nextFollowUpAt === '') {
      if (nextFollowUpAt !== '') {
        changedLabels.push('下次跟进日期');
      }
      nextFollowUpAt = '';
    } else if (typeof payload.nextFollowUpAt === 'string') {
      const trimmed = payload.nextFollowUpAt.trim();
      if (trimmed === '') {
        if (nextFollowUpAt !== '') {
          changedLabels.push('下次跟进日期');
        }
        nextFollowUpAt = '';
      } else {
        validateCalendarDateString(trimmed, 'INVALID_FOLLOWUP_DATE', '下次跟进日期');
        if (trimmed !== nextFollowUpAt) {
          changedLabels.push('下次跟进日期');
        }
        nextFollowUpAt = trimmed;
      }
    } else {
      throw new AppError(400, 'INVALID_FOLLOWUP_DATE', '下次跟进日期格式须为 YYYY-MM-DD');
    }
  }

  return {
    changedLabels,
    oldPhoneHash,
    phoneChanged,
    idCardUpdated,
    oldIsPaired,
    nextFullName,
    nextGender,
    nextBirthYear,
    nextBirthDate,
    nextAge,
    nextPhoneEnc,
    nextPhoneMasked,
    nextPhoneHash,
    nextWechat,
    nextIdCardEnc,
    nextIdCardMasked,
    nextIdCardHash,
    nextIdCardVerified,
    nextIdCardRegion,
    nextHeightCm,
    nextWeightKg,
    nextEducation,
    nextOccupation,
    nextAnnualIncome,
    nextMaritalStatus,
    nextCity,
    nextHousingStatus,
    nextCarStatus,
    nextGuestPublicVisible,
    nextIsFeatured,
    nextIsPaired,
    nextPairedAt,
    nextGuestNickname,
    nextGuestDisplayMode,
    nextGuestHonorific,
    nextGuestTagsJson,
    nextClientEmail,
    nextSoulProfileJson,
    nextFollowUpAt,
    nextPartnerExpectation,
  };
}
