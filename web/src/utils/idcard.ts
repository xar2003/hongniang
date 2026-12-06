export interface IdCardValidationResult {
  valid: boolean;
  error?: string;
  birthDate?: string;
  birthYear?: number;
  age?: number;
  gender?: 'male' | 'female';
  region?: string;
}

const PROVINCE_MAP: Record<string, string> = {
  '11': '北京',
  '12': '天津',
  '13': '河北',
  '14': '山西',
  '15': '内蒙古',
  '21': '辽宁',
  '22': '吉林',
  '23': '黑龙江',
  '31': '上海',
  '32': '江苏',
  '33': '浙江',
  '34': '安徽',
  '35': '福建',
  '36': '江西',
  '37': '山东',
  '41': '河南',
  '42': '湖北',
  '43': '湖南',
  '44': '广东',
  '45': '广西',
  '46': '海南',
  '50': '重庆',
  '51': '四川',
  '52': '贵州',
  '53': '云南',
  '54': '西藏',
  '61': '陕西',
  '62': '甘肃',
  '63': '青海',
  '64': '宁夏',
  '65': '新疆',
  '71': '台湾',
  '81': '香港',
  '82': '澳门',
};

const WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const CHECK_CODES = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'] as const;

/**
 * GB 11643-1999 18-digit Chinese Citizen Identity Number validator.
 * Checks format, province prefix, valid calendar date, mod-11 checksum, and age (18~100).
 */
export function validateIdCard(raw: string): IdCardValidationResult {
  const value = (raw || '').trim().toUpperCase();

  if (!value) {
    return { valid: false, error: '请输入18位身份证号' };
  }

  if (value.length !== 18) {
    return { valid: false, error: `身份证号长度应为18位（当前 ${value.length} 位）` };
  }

  if (!/^\d{17}[\dX]$/.test(value)) {
    return { valid: false, error: '身份证号格式不正确，前17位须为数字，末位为数字或X' };
  }

  const provinceCode = value.slice(0, 2);
  const region = PROVINCE_MAP[provinceCode];
  if (!region) {
    return { valid: false, error: '身份证号前两位行政区划代码无效' };
  }

  const yearStr = value.slice(6, 10);
  const monthStr = value.slice(10, 12);
  const dayStr = value.slice(12, 14);
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: '身份证号中的出生日期无效' };
  }

  const dateObj = new Date(year, month - 1, day);
  if (
    dateObj.getFullYear() !== year ||
    dateObj.getMonth() !== month - 1 ||
    dateObj.getDate() !== day
  ) {
    return { valid: false, error: '身份证号中的出生日期不存在（请核对闰年及月份天数）' };
  }

  // Exact GB 11643-1999 weighted mod-11 checksum
  let sum = 0;
  for (let i = 0; i < 17; i += 1) {
    sum += Number(value[i]) * WEIGHTS[i];
  }
  const expectedCheck = CHECK_CODES[sum % 11];
  if (value[17] !== expectedCheck) {
    return { valid: false, error: '身份证号校验码错误，请核对输入是否有误' };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (dateObj.getTime() > today.getTime()) {
    return { valid: false, error: '身份证出生日期晚于当前日期' };
  }

  let age = now.getFullYear() - year;
  const monthDiff = now.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < day)) {
    age -= 1;
  }

  if (age < 18) {
    return { valid: false, error: '需满18周岁方可登记婚恋资料' };
  }
  if (age > 100) {
    return { valid: false, error: '出生年份超出合理范围（需在18~100周岁之间）' };
  }

  const genderDigit = Number(value[16]);
  const gender: 'male' | 'female' = genderDigit % 2 === 1 ? 'male' : 'female';

  return {
    valid: true,
    birthDate: `${yearStr}-${monthStr}-${dayStr}`,
    birthYear: year,
    age,
    gender,
    region,
  };
}
