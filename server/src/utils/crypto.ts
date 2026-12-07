import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const QR_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const GUEST_CODE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PWD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PWD_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const PWD_DIGIT = '23456789';
const PWD_SYMBOL = '@#$%&*!';
const PWD_ALL = PWD_UPPER + PWD_LOWER + PWD_DIGIT + PWD_SYMBOL;
const CLIENT_PWD_ALL = PWD_UPPER + PWD_LOWER + PWD_DIGIT;

function deriveAesKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

export async function hashPassword(plain: string, rounds = 11): Promise<string> {
  return bcrypt.hash(plain, rounds);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!plain || !hash) return false;
  return bcrypt.compare(plain, hash);
}

export function encryptPii(plaintext: string, encryptionKey: string): string {
  if (!plaintext) return '';
  const key = deriveAesKey(encryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptPii(payload: string, encryptionKey: string): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted PII payload format');
  }
  const key = deriveAesKey(encryptionKey);
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function hmacHash(
  value: string,
  pepper: string,
  kind: 'phone' | 'idcard' | 'raw' = 'raw'
): string {
  let normalized = value.trim();
  if (kind === 'phone') {
    normalized = normalized.replace(/\D/g, '');
  } else if (kind === 'idcard') {
    normalized = normalized.replace(/\s+/g, '').toUpperCase();
  } else {
    normalized = normalized.toUpperCase();
  }
  if (!normalized) return '';
  return crypto.createHmac('sha256', pepper).update(normalized, 'utf8').digest('hex');
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}****${digits.slice(7)}`;
  }
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  }
  if (digits.length <= 2) return '****';
  return `${digits.slice(0, 1)}***${digits.slice(-1)}`;
}

export function maskIdCard(idCard: string): string {
  const clean = idCard.trim().toUpperCase();
  if (!clean) return '';
  if (clean.length === 18) {
    return `${clean.slice(0, 6)}********${clean.slice(14)}`;
  }
  if (clean.length >= 10) {
    return `${clean.slice(0, 4)}******${clean.slice(-4)}`;
  }
  return '********';
}

export function generateQrCode(len = 8): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += QR_CHARSET[crypto.randomInt(0, QR_CHARSET.length)];
  }
  return out;
}

export function generateGuestCode(suffixLen = 6): string {
  let out = 'FC-';
  for (let i = 0; i < suffixLen; i++) {
    out += GUEST_CODE_CHARSET[crypto.randomInt(0, GUEST_CODE_CHARSET.length)];
  }
  return out;
}

export function generateClientTempPassword(len = 8): string {
  const finalLen = Math.max(len, 6);
  const chars: string[] = [
    PWD_UPPER[crypto.randomInt(0, PWD_UPPER.length)],
    PWD_LOWER[crypto.randomInt(0, PWD_LOWER.length)],
    PWD_DIGIT[crypto.randomInt(0, PWD_DIGIT.length)],
  ];
  while (chars.length < finalLen) {
    chars.push(CLIENT_PWD_ALL[crypto.randomInt(0, CLIENT_PWD_ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function generateStrongPassword(len = 10): string {
  const finalLen = Math.max(len, 8);
  const chars: string[] = [
    PWD_UPPER[crypto.randomInt(0, PWD_UPPER.length)],
    PWD_LOWER[crypto.randomInt(0, PWD_LOWER.length)],
    PWD_DIGIT[crypto.randomInt(0, PWD_DIGIT.length)],
    PWD_SYMBOL[crypto.randomInt(0, PWD_SYMBOL.length)],
  ];
  while (chars.length < finalLen) {
    chars.push(PWD_ALL[crypto.randomInt(0, PWD_ALL.length)]);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}
