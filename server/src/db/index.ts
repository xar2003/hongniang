import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { hashPassword } from '../utils/crypto.js';
import { getDefaultFormConfig } from '../utils/formConfig.js';
import { runMigrations } from './migrations.js';
import { SCHEMA_SQL } from './schema.js';
import { seedDefaultSettings } from './settings.js';
import { generateUniqueQrCode } from './tx.js';

export { runMigrations } from './migrations.js';
export { generateUniqueGuestCode, generateUniqueQrCode, withTransaction } from './tx.js';

export async function initDatabase(config: AppConfig): Promise<DatabaseSync> {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);

  // Idempotent migrations for pre-existing live v1.0 databases
  runMigrations(db);

  // Always ensure default settings keys (including V1.1 keys) exist
  seedDefaultSettings(db, config);

  // Seed initial admin user ONLY when users table is completely empty
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
  if (Number(countRow?.cnt ?? 0) === 0) {
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(config.initAdminPassword, config.bcryptRounds);
    const qrCode = generateUniqueQrCode(db, 8);
    const defaultFormConfig = JSON.stringify(getDefaultFormConfig(config.initAdminName));

    db.prepare(
      `INSERT INTO users (
         username, password_hash, role, display_name, phone, qr_code,
         is_active, must_change_password, form_config_json, created_at, updated_at
       ) VALUES (?, ?, 'admin', ?, '', ?, 1, 0, ?, ?, ?)`
    ).run(
      config.initAdminUsername.trim(),
      passwordHash,
      config.initAdminName.trim() || '总管理员',
      qrCode,
      defaultFormConfig,
      now,
      now
    );
  }

  return db;
}
