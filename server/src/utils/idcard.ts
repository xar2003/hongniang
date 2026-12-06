export const PROVINCE_CODES: Record<string, string> = {
  '11': '北京市',
  '12': '天津市',
  '13': '河北省',
  '14': '山西省',
  '15': '内蒙古自治区',
  '21': '辽宁省',
  '22': '吉林省',
  '23': '黑龙江省',
  '31': '上海市',
  '32': '江苏省',
  '33': '浙江省',
  '34': '安徽省',
  '35': '福建省',
  '36': '江西省',
  '37': '山东省',
  '41': '河南省',
  '42': '湖北省',
  '43': '湖南省',
  '44': '广东省',
  '45': '广西壮族自治区',
  '46': '海南省',
  '50': '重庆市',
  '51': '四川省',
  '52': '贵州省',
  '53': '云南省',
  '54': '西藏自治区',
  '61': '陕西省',
  '62': '甘肃省',
  '63': '青海省',
  '64': '宁夏回族自治区',
  '65': '新疆维吾尔自治区',
  '71': '台湾省',
  '81': '香港特别行政区',
  '82': '澳门特别行政区',
};

const WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const CHECK_MAP = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'] as const;

const ID_CARD_REGEX =
  /^[1-9]\d{5}(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{3}[\dXx]$/;

export interface IdCardValidResult {
  valid: true;
  normalized: string;
  birthDate: string;
  birthYear: number;
  age: number;
  gender: 'male' | 'female';
  region: string;
}

export interface IdCardInvalidResult {
  valid: false;
  error: string;
}

export type IdCardValidationResult = IdCardValidResult | IdCardInvalidResult;

export function computeIdCardCheckDigit(first17: string): string {
  if (!/^\d{17}$/.test(first17)) {
    throw new Error('First 17 characters of ID card must be digits');
  }
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += Number(first17[i]) * WEIGHTS[i];
  }
  return CHECK_MAP[sum % 11];
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() + 1 === month &&
    d.getUTCDate() === day
  );
}

export function calculateAge(
  year: number,
  month: number,
  day: number,
  referenceDate: Date = new Date()
): number {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();
  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }
  return age;
}

export function validateChineseIdCard(
  rawInput: string,
  referenceDate: Date = new Date()
): IdCardValidationResult {
  const normalized = (rawInput || '').trim().toUpperCase();
  if (!ID_CARD_REGEX.test(normalized)) {
    return { valid: false, error: '身份证号格式不正确，请输入有效的18位二代居民身份证号' };
  }

  const provinceCode = normalized.slice(0, 2);
  const region = PROVINCE_CODES[provinceCode];
  if (!region) {
    return { valid: false, error: '身份证号前两位行政区划代码无效' };
  }

  const year = Number(normalized.slice(6, 10));
  const month = Number(normalized.slice(10, 12));
  const day = Number(normalized.slice(12, 14));

  if (!isValidCalendarDate(year, month, day)) {
    return { valid: false, error: '身份证号中的出生日期不合法' };
  }

  const expectedCheck = computeIdCardCheckDigit(normalized.slice(0, 17));
  if (normalized[17] !== expectedCheck) {
    return { valid: false, error: '身份证号校验位验证未通过，请核对是否输入有误' };
  }

  const age = calculateAge(year, month, day, referenceDate);
  if (age < 18) {
    return { valid: false, error: '根据平台规定，登记人须年满18周岁' };
  }
  if (age > 100) {
    return { valid: false, error: '身份证号出生年份超出合理范围（须在100周岁以内）' };
  }

  const genderDigit = Number(normalized[16]);
  const gender: 'male' | 'female' = genderDigit % 2 === 1 ? 'male' : 'female';
  const birthDate = `${normalized.slice(6, 10)}-${normalized.slice(10, 12)}-${normalized.slice(12, 14)}`;

  return {
    valid: true,
    normalized,
    birthDate,
    birthYear: year,
    age,
    gender,
    region,
  };
}
