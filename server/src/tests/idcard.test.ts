import { describe, expect, it } from 'vitest';
import { computeIdCardCheckDigit, validateChineseIdCard } from '../utils/idcard.js';

function makeValidIdCard(prefix6: string, yyyymmdd: string, seq3: string): string {
  const first17 = `${prefix6}${yyyymmdd}${seq3}`;
  return `${first17}${computeIdCardCheckDigit(first17)}`;
}

describe('GB 11643-1999 Chinese ID Card Validator', () => {
  const refDate = new Date('2026-06-15T00:00:00Z');

  it('validates a valid male ID card and extracts exact info', () => {
    const id = makeValidIdCard('110101', '19920520', '121'); // odd -> male
    const res = validateChineseIdCard(id, refDate);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.gender).toBe('male');
      expect(res.birthDate).toBe('1992-05-20');
      expect(res.birthYear).toBe(1992);
      expect(res.age).toBe(34);
      expect(res.region).toBe('北京市');
    }
  });

  it('validates a valid female ID card with lowercase x check digit', () => {
    // Find a seq3 that yields check digit 'X' for female (even last digit)
    let targetId = '';
    for (let i = 0; i < 1000; i += 2) {
      const seq3 = String(i).padStart(3, '0');
      const first17 = `31010119950810${seq3}`;
      if (computeIdCardCheckDigit(first17) === 'X') {
        targetId = `${first17}x`;
        break;
      }
    }
    expect(targetId).toMatch(/x$/);

    const res = validateChineseIdCard(targetId, refDate);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.normalized.endsWith('X')).toBe(true);
      expect(res.gender).toBe('female');
      expect(res.birthDate).toBe('1995-08-10');
      expect(res.age).toBe(30); // birthday Aug 10 not yet passed on Jun 15
      expect(res.region).toBe('上海市');
    }
  });

  it('handles leap day Feb 29 correctly (accepts 2000-02-29, rejects 1999-02-29 and Feb 30)', () => {
    const leapId = makeValidIdCard('440101', '20000229', '002');
    const leapRes = validateChineseIdCard(leapId, refDate);
    expect(leapRes.valid).toBe(true);
    if (leapRes.valid) {
      expect(leapRes.region).toBe('广东省');
      expect(leapRes.birthDate).toBe('2000-02-29');
    }

    const nonLeapId = makeValidIdCard('440101', '19990229', '002');
    expect(validateChineseIdCard(nonLeapId, refDate).valid).toBe(false);

    const feb30Id = makeValidIdCard('440101', '19950230', '002');
    expect(validateChineseIdCard(feb30Id, refDate).valid).toBe(false);
  });

  it('rejects invalid checksum digit', () => {
    const valid = makeValidIdCard('510101', '19901001', '123');
    const wrongCheck = valid[17] === '0' ? '1' : '0';
    const tampered = `${valid.slice(0, 17)}${wrongCheck}`;
    const res = validateChineseIdCard(tampered, refDate);
    expect(res.valid).toBe(false);
  });

  it('rejects invalid province code', () => {
    const badProvince = makeValidIdCard('990101', '19901001', '123');
    const res = validateChineseIdCard(badProvince, refDate);
    expect(res.valid).toBe(false);
  });

  it('enforces exact 18+ and <=100 age boundaries', () => {
    // 1 day before 18th birthday on 2026-06-15 -> born 2008-06-16 -> age 17 -> rejected
    const underage = makeValidIdCard('110101', '20080616', '001');
    const underageRes = validateChineseIdCard(underage, refDate);
    expect(underageRes.valid).toBe(false);

    // Exact 18th birthday on 2026-06-15 -> born 2008-06-15 -> age 18 -> accepted
    const adult = makeValidIdCard('110101', '20080615', '001');
    const adultRes = validateChineseIdCard(adult, refDate);
    expect(adultRes.valid).toBe(true);
    if (adultRes.valid) {
      expect(adultRes.age).toBe(18);
    }

    // Over 100 years old -> born 1920-01-01 -> rejected
    const tooOld = makeValidIdCard('110101', '19200101', '001');
    expect(validateChineseIdCard(tooOld, refDate).valid).toBe(false);
  });
});
