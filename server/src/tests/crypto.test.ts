import { describe, expect, it } from 'vitest';
import {
  decryptPii,
  encryptPii,
  generateQrCode,
  generateStrongPassword,
  hashPassword,
  hmacHash,
  maskIdCard,
  maskPhone,
  verifyPassword,
} from '../utils/crypto.js';
import { SlidingWindowRateLimiter } from '../utils/rateLimit.js';

describe('Crypto & Security Utilities', () => {
  const testKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const testPepper = 'test-pepper-secret-001';

  it('encrypts and decrypts PII with AES-256-GCM using random IVs', () => {
    const plain = '13812348888';
    const c1 = encryptPii(plain, testKey);
    const c2 = encryptPii(plain, testKey);

    expect(c1).not.toBe(plain);
    expect(c1).not.toBe(c2); // random IV guarantees distinct ciphertexts
    expect(decryptPii(c1, testKey)).toBe(plain);
    expect(decryptPii(c2, testKey)).toBe(plain);

    // Tampered ciphertext must throw
    const parts = c1.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptPii(parts.join(':'), testKey)).toThrow();
  });

  it('computes stable normalized HMAC hashes for phone and ID card', () => {
    const h1 = hmacHash('138 1234 5678', testPepper, 'phone');
    const h2 = hmacHash('13812345678', testPepper, 'phone');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);

    const id1 = hmacHash(' 11010119900101123x ', testPepper, 'idcard');
    const id2 = hmacHash('11010119900101123X', testPepper, 'idcard');
    expect(id1).toBe(id2);
  });

  it('masks phones and ID cards properly', () => {
    expect(maskPhone('13812348888')).toBe('138****8888');
    expect(maskIdCard('110101199001011234')).toBe('110101********1234');
    expect(maskIdCard('')).toBe('');
  });

  it('hashes and verifies passwords via bcryptjs', async () => {
    const hash = await hashPassword('Secret@2026', 4);
    expect(await verifyPassword('Secret@2026', hash)).toBe(true);
    expect(await verifyPassword('Wrong@2026', hash)).toBe(false);
  });

  it('generates unambiguous QR codes and strong passwords', () => {
    for (let i = 0; i < 30; i++) {
      const code = generateQrCode(8);
      expect(code).toHaveLength(8);
      expect(code).not.toMatch(/[0O1Il]/);

      const pwd = generateStrongPassword(10);
      expect(pwd).toHaveLength(10);
      expect(pwd).toMatch(/[A-Z]/);
      expect(pwd).toMatch(/[a-z]/);
      expect(pwd).toMatch(/[2-9]/);
      expect(pwd).toMatch(/[@#$%&*!]/);
    }
  });

  it('enforces sliding window rate limits cleanly', () => {
    const limiter = new SlidingWindowRateLimiter(3, 10_000, false);
    const t0 = 1_000_000;
    expect(limiter.consume('ip:1', t0).allowed).toBe(true);
    expect(limiter.consume('ip:1', t0 + 1000).allowed).toBe(true);
    expect(limiter.consume('ip:1', t0 + 2000).allowed).toBe(true);
    const blocked = limiter.consume('ip:1', t0 + 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // After window slides past t0
    expect(limiter.consume('ip:1', t0 + 10_001).allowed).toBe(true);
  });
});
