import type {
  SoulProfile,
  SubmissionRow,
  ValuesAnswersMap,
  ValuesQuestionKey,
} from '../types.js';
import { AppError } from './errors.js';

export const VALUES_QUESTION_KEYS: readonly ValuesQuestionKey[] = [
  'living',
  'finance',
  'children',
  'conflict',
  'weekend',
  'timeline',
];

const VALID_VALUES_QUESTION_KEY_SET = new Set<string>(VALUES_QUESTION_KEYS);

export const VALID_MBTI_SET = new Set<string>([
  'INTJ', 'INTP', 'ENTJ', 'ENTP',
  'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
  'ISTP', 'ISFP', 'ESTP', 'ESFP',
]);

const GOLDEN_MBTI_PAIRS = new Set<string>([
  'ENFJ:INFP', 'ENFJ:ISFP',
  'ENFP:INFJ', 'ENFP:INTJ',
  'ENTJ:INFP', 'ENTJ:INTP',
  'ENTP:INFJ', 'ENTP:INTJ',
  'ESFJ:ISFP', 'ESFJ:ISTP',
  'ESFP:ISFJ', 'ESFP:ISTJ',
  'ESTJ:ISFP', 'ESTJ:ISTP',
  'ESTP:ISFJ', 'ESTP:ISTJ',
]);

function mbtiPairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function createEmptySoulProfile(): SoulProfile {
  return {
    mbti: '',
    lifestyle: [],
    hobbies: [],
    lovePace: '',
    bio: '',
    valuesAnswers: {},
  };
}

function parseValuesAnswers(raw: unknown): ValuesAnswersMap {
  const out: ValuesAnswersMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  const rec = raw as Record<string, unknown>;
  for (const key of VALUES_QUESTION_KEYS) {
    const val = rec[key];
    if (typeof val === 'string') {
      const trimmed = val.trim().slice(0, 40);
      if (trimmed) {
        out[key] = trimmed;
      }
    }
  }
  return out;
}

function dedupeStringArray(values: unknown[], maxCount: number, maxItemLen: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const trimmed = String(raw ?? '').trim().slice(0, maxItemLen);
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

export function parseSoulProfile(
  raw: string | Partial<SoulProfile> | null | undefined
): SoulProfile {
  if (!raw) return createEmptySoulProfile();

  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return createEmptySoulProfile();
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return createEmptySoulProfile();
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) return createEmptySoulProfile();

  const rawMbti = typeof obj.mbti === 'string' ? obj.mbti.trim().toUpperCase() : '';
  const mbti = VALID_MBTI_SET.has(rawMbti) ? rawMbti : '';

  const lifestyle = Array.isArray(obj.lifestyle)
    ? dedupeStringArray(obj.lifestyle, 8, 24)
    : [];

  const hobbies = Array.isArray(obj.hobbies)
    ? dedupeStringArray(obj.hobbies, 10, 24)
    : [];

  const lovePace = typeof obj.lovePace === 'string' ? obj.lovePace.trim().slice(0, 40) : '';
  const bio = typeof obj.bio === 'string' ? obj.bio.trim().slice(0, 300) : '';
  const valuesAnswers = parseValuesAnswers(obj.valuesAnswers);

  return {
    mbti,
    lifestyle,
    hobbies,
    lovePace,
    bio,
    valuesAnswers,
  };
}

export function validateAndNormalizeSoulProfile(
  raw: unknown,
  base?: SoulProfile
): SoulProfile {
  const current: SoulProfile = base
    ? {
        ...base,
        lifestyle: [...base.lifestyle],
        hobbies: [...base.hobbies],
        valuesAnswers: { ...(base.valuesAnswers ?? {}) },
      }
    : createEmptySoulProfile();
  if (raw === undefined || raw === null) {
    return current;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError(400, 'INVALID_SOUL_PROFILE', '灵魂档案格式不正确');
  }

  const rec = raw as Record<string, unknown>;

  let mbti = current.mbti;
  if (rec.mbti !== undefined) {
    if (rec.mbti === null || rec.mbti === '') {
      mbti = '';
    } else if (typeof rec.mbti === 'string') {
      const candidate = rec.mbti.trim().toUpperCase();
      if (candidate === '') {
        mbti = '';
      } else if (!VALID_MBTI_SET.has(candidate)) {
        throw new AppError(400, 'INVALID_MBTI', 'MBTI 类型格式无效，请选择标准 16 型人格');
      } else {
        mbti = candidate;
      }
    } else {
      throw new AppError(400, 'INVALID_MBTI', 'MBTI 类型格式无效');
    }
  }

  let lifestyle = current.lifestyle;
  if (rec.lifestyle !== undefined) {
    if (!Array.isArray(rec.lifestyle)) {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '生活习惯标签必须为字符串数组');
    }
    const clean: string[] = [];
    const seen = new Set<string>();
    for (const item of rec.lifestyle) {
      if (typeof item !== 'string') {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '生活习惯标签内容必须为文本');
      }
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (trimmed.length > 24) {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '单个生活习惯标签长度不能超过 24 字');
      }
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        clean.push(trimmed);
      }
    }
    if (clean.length > 8) {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '生活习惯标签最多选择 8 项');
    }
    lifestyle = clean;
  }

  let hobbies = current.hobbies;
  if (rec.hobbies !== undefined) {
    if (!Array.isArray(rec.hobbies)) {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '兴趣爱好标签必须为字符串数组');
    }
    const clean: string[] = [];
    const seen = new Set<string>();
    for (const item of rec.hobbies) {
      if (typeof item !== 'string') {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '兴趣爱好标签内容必须为文本');
      }
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (trimmed.length > 24) {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '单个兴趣爱好标签长度不能超过 24 字');
      }
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        clean.push(trimmed);
      }
    }
    if (clean.length > 10) {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '兴趣爱好标签最多选择 10 项');
    }
    hobbies = clean;
  }

  let lovePace = current.lovePace;
  if (rec.lovePace !== undefined) {
    if (rec.lovePace === null) {
      lovePace = '';
    } else if (typeof rec.lovePace === 'string') {
      const trimmed = rec.lovePace.trim();
      if (trimmed.length > 40) {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '恋爱节奏描述不能超过 40 字');
      }
      lovePace = trimmed;
    } else {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '恋爱节奏描述必须为文本');
    }
  }

  let bio = current.bio;
  if (rec.bio !== undefined) {
    if (rec.bio === null) {
      bio = '';
    } else if (typeof rec.bio === 'string') {
      const trimmed = rec.bio.trim();
      if (trimmed.length > 300) {
        throw new AppError(400, 'INVALID_SOUL_PROFILE', '自我介绍不能超过 300 字');
      }
      bio = trimmed;
    } else {
      throw new AppError(400, 'INVALID_SOUL_PROFILE', '自我介绍必须为文本');
    }
  }

  let valuesAnswers: ValuesAnswersMap = { ...(current.valuesAnswers ?? {}) };
  if (rec.valuesAnswers !== undefined) {
    if (rec.valuesAnswers === null) {
      valuesAnswers = {};
    } else if (typeof rec.valuesAnswers === 'object' && !Array.isArray(rec.valuesAnswers)) {
      const nextAnswers: ValuesAnswersMap = {};
      for (const [rawKey, rawVal] of Object.entries(rec.valuesAnswers as Record<string, unknown>)) {
        if (!VALID_VALUES_QUESTION_KEY_SET.has(rawKey)) continue;
        const key = rawKey as ValuesQuestionKey;
        if (rawVal === null || rawVal === undefined || rawVal === '') continue;
        if (typeof rawVal !== 'string') {
          throw new AppError(400, 'INVALID_VALUES_ANSWERS', '婚恋观问答选项必须为文本');
        }
        const trimmed = rawVal.trim();
        if (!trimmed) continue;
        if (trimmed.length > 40) {
          throw new AppError(400, 'INVALID_VALUES_ANSWERS', '单题婚恋观回答长度不能超过 40 字');
        }
        nextAnswers[key] = trimmed;
      }
      valuesAnswers = nextAnswers;
    } else {
      throw new AppError(400, 'INVALID_VALUES_ANSWERS', '婚恋观问答格式不正确');
    }
  }

  return {
    mbti,
    lifestyle,
    hobbies,
    lovePace,
    bio,
    valuesAnswers,
  };
}

export function buildPublicDisplayTitle(
  row: Pick<
    SubmissionRow,
    'full_name' | 'gender' | 'birth_year' | 'guest_nickname' | 'guest_display_mode' | 'guest_honorific'
  >
): string {
  const mode = row.guest_display_mode === 'nickname' ? 'nickname' : 'surname';
  const nickname = String(row.guest_nickname ?? '').trim();
  if (mode === 'nickname' && nickname.length > 0) {
    return nickname;
  }

  const surname = String(row.full_name ?? '').trim().slice(0, 1) || '嘉宾';
  const customHonorific = String(row.guest_honorific ?? '').trim();
  const suffix = customHonorific || (row.gender === 'female' ? '女士' : '先生');

  const birthYearNum =
    row.birth_year !== null && row.birth_year !== undefined ? Number(row.birth_year) : null;
  const yearPrefix =
    birthYearNum !== null && Number.isFinite(birthYearNum) && birthYearNum >= 1900
      ? `${String(Math.trunc(birthYearNum)).slice(-2)}年 · `
      : '';

  return `${yearPrefix}${surname}${suffix}`;
}

function normalizeCityName(raw: string): string {
  return raw
    .trim()
    .replace(/(省|市|自治区|特别行政区)$/g, '')
    .toLowerCase();
}

function parseTagsSimple(rawJson: string | null | undefined): string[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function resolveAge(row: Pick<SubmissionRow, 'age' | 'birth_year'>): number | null {
  if (row.age !== null && row.age !== undefined && Number.isFinite(Number(row.age))) {
    return Number(row.age);
  }
  if (row.birth_year !== null && row.birth_year !== undefined && Number.isFinite(Number(row.birth_year))) {
    return new Date().getFullYear() - Number(row.birth_year);
  }
  return null;
}

export interface SoulCompatibilityResult {
  score: number;
  reasons: string[];
}

export function computeSoulCompatibility(
  viewerRow: Pick<
    SubmissionRow,
    'id' | 'city' | 'age' | 'birth_year' | 'guest_tags_json' | 'soul_profile_json'
  >,
  targetRow: Pick<
    SubmissionRow,
    'id' | 'city' | 'age' | 'birth_year' | 'guest_tags_json' | 'soul_profile_json'
  >
): SoulCompatibilityResult {
  const viewerSoul = parseSoulProfile(viewerRow.soul_profile_json);
  const targetSoul = parseSoulProfile(targetRow.soul_profile_json);

  const viewerTags = parseTagsSimple(viewerRow.guest_tags_json);
  const targetTags = parseTagsSimple(targetRow.guest_tags_json);

  const vId = Number(viewerRow.id) || 0;
  const tId = Number(targetRow.id) || 0;
  const deterministicJitter = ((Math.min(vId, tId) * 31 + Math.max(vId, tId) * 17) % 4);

  let score = 64 + deterministicJitter;
  const reasons: string[] = [];

  // 0. Core 6 marriage-values Q&A overlap
  const viewerValues = viewerSoul.valuesAnswers ?? {};
  const targetValues = targetSoul.valuesAnswers ?? {};
  let valuesOverlap = 0;
  let valuesMatched = 0;
  for (const key of VALUES_QUESTION_KEYS) {
    const vAns = viewerValues[key];
    const tAns = targetValues[key];
    if (vAns && tAns) {
      valuesOverlap += 1;
      if (vAns === tAns) {
        valuesMatched += 1;
      }
    }
  }
  if (valuesMatched > 0) {
    score += Math.min(18, valuesMatched * 4);
    if (valuesMatched >= 2) {
      reasons.push(`三观 ${valuesOverlap} 题中 ${valuesMatched} 题同频`);
    }
  }

  // 1. Overlapping hobbies
  const targetHobbySet = new Set(targetSoul.hobbies);
  const commonHobbies = viewerSoul.hobbies.filter((h) => targetHobbySet.has(h));
  if (commonHobbies.length > 0) {
    score += Math.min(12, commonHobbies.length * 5);
    reasons.push(`共同爱好：${commonHobbies.slice(0, 2).join('、')}`);
  }

  // 2. Overlapping lifestyle
  const targetLifeSet = new Set(targetSoul.lifestyle);
  const commonLifestyle = viewerSoul.lifestyle.filter((l) => targetLifeSet.has(l));
  if (commonLifestyle.length > 0) {
    score += Math.min(10, commonLifestyle.length * 4);
    reasons.push(`生活同频：${commonLifestyle.slice(0, 2).join('、')}`);
  }

  // 3. Matching lovePace
  if (viewerSoul.lovePace && targetSoul.lovePace && viewerSoul.lovePace === targetSoul.lovePace) {
    score += 7;
    reasons.push('恋爱节奏一致');
  }

  // 4. MBTI synergy
  if (viewerSoul.mbti && targetSoul.mbti) {
    const vM = viewerSoul.mbti;
    const tM = targetSoul.mbti;
    if (GOLDEN_MBTI_PAIRS.has(mbtiPairKey(vM, tM))) {
      score += 8;
      reasons.push(`MBTI 灵魂互补（${vM} × ${tM}）`);
    } else if (vM === tM) {
      score += 5;
      reasons.push(`MBTI 同频共振（${vM}）`);
    } else if (vM[1] === tM[1] && vM[0] !== tM[0]) {
      score += 6;
      reasons.push(`MBTI 性格互补（${vM} × ${tM}）`);
    } else {
      let matchingLetters = 0;
      for (let i = 0; i < 4; i++) {
        if (vM[i] === tM[i]) matchingLetters += 1;
      }
      if (matchingLetters >= 2) {
        score += 3;
        reasons.push(`MBTI 气场相合（${vM} × ${tM}）`);
      }
    }
  }

  // 5. Same city
  const vCityRaw = String(viewerRow.city ?? '').trim();
  const tCityRaw = String(targetRow.city ?? '').trim();
  const vCityNorm = normalizeCityName(vCityRaw);
  const tCityNorm = normalizeCityName(tCityRaw);
  if (
    vCityNorm.length >= 2 &&
    tCityNorm.length >= 2 &&
    (vCityNorm === tCityNorm || vCityNorm.includes(tCityNorm) || tCityNorm.includes(vCityNorm))
  ) {
    score += 6;
    reasons.push(`同城${tCityRaw}，见面方便`);
  }

  // 6. Overlapping guestTags
  const targetTagSet = new Set(targetTags);
  const commonTags = viewerTags.filter((tag) => targetTagSet.has(tag));
  if (commonTags.length > 0) {
    score += Math.min(8, commonTags.length * 4);
    reasons.push(`共同标签：${commonTags.slice(0, 2).join('、')}`);
  }

  // 7. Age closeness (<= 6 years)
  const vAge = resolveAge(viewerRow);
  const tAge = resolveAge(targetRow);
  if (vAge !== null && tAge !== null) {
    const diff = Math.abs(vAge - tAge);
    if (diff <= 3) {
      score += 6;
      reasons.push('年龄相仿，相处无代沟');
    } else if (diff <= 6) {
      score += 4;
      reasons.push('年龄差在 6 岁以内');
    }
  }

  const finalScore = Math.max(62, Math.min(99, Math.round(score)));
  const finalReasons =
    reasons.length > 0 ? reasons.slice(0, 4) : ['优质实名嘉宾，值得深入了解'];

  return {
    score: finalScore,
    reasons: finalReasons,
  };
}
