import type { DatabaseSync } from 'node:sqlite';
import { generateGuestCode, generateQrCode } from '../utils/crypto.js';

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function generateUniqueGuestCode(db: DatabaseSync): string {
  const checkStmt = db.prepare(`SELECT 1 FROM submissions WHERE guest_code = ?`);
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = generateGuestCode(6);
    if (!checkStmt.get(code)) {
      return code;
    }
  }
  // Fallback with 8 chars in virtually impossible collision case
  return generateGuestCode(8);
}

export function generateUniqueQrCode(db: DatabaseSync, length = 8): string {
  const checkStmt = db.prepare(`SELECT 1 FROM users WHERE qr_code = ?`);
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = generateQrCode(length);
    if (!checkStmt.get(code)) {
      return code;
    }
  }
  return generateQrCode(length + 2);
}
