import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { generateQrCode, hashPassword } from '../utils/crypto.js';
import { getDefaultFormConfig } from '../utils/formConfig.js';
import { seedDefaultSettings } from './settings.js';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'matchmaker')),
  display_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  qr_code TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  form_config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attribution_fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_hash TEXT NOT NULL UNIQUE,
  id_card_hash TEXT DEFAULT '',
  owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  first_submission_at TEXT NOT NULL,
  locked_until TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fingerprints_id_card_hash
  ON attribution_fingerprints(id_card_hash);
CREATE INDEX IF NOT EXISTS idx_fingerprints_owner
  ON attribution_fingerprints(owner_matchmaker_id);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','verified','matched','deal','settled','invalid')),
  is_collision INTEGER NOT NULL DEFAULT 0,
  collision_note TEXT NOT NULL DEFAULT '',
  locked_until TEXT NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK(gender IN ('male','female')),
  birth_year INTEGER,
  birth_date TEXT NOT NULL DEFAULT '',
  age INTEGER,
  phone_enc TEXT NOT NULL,
  phone_masked TEXT NOT NULL,
  phone_hash TEXT NOT NULL,
  wechat TEXT NOT NULL DEFAULT '',
  id_card_enc TEXT NOT NULL DEFAULT '',
  id_card_masked TEXT NOT NULL DEFAULT '',
  id_card_hash TEXT NOT NULL DEFAULT '',
  id_card_verified_format INTEGER NOT NULL DEFAULT 0,
  id_card_region TEXT NOT NULL DEFAULT '',
  height_cm INTEGER,
  weight_kg INTEGER,
  education TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '',
  annual_income TEXT NOT NULL DEFAULT '',
  marital_status TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  partner_expectation TEXT NOT NULL DEFAULT '',
  extra_answers_json TEXT NOT NULL DEFAULT '[]',
  matchmaker_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  submit_ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_owner ON submissions(owner_matchmaker_id);
CREATE INDEX IF NOT EXISTS idx_submissions_source ON submissions(source_matchmaker_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
CREATE INDEX IF NOT EXISTS idx_submissions_phone_hash ON submissions(phone_hash);
CREATE INDEX IF NOT EXISTS idx_submissions_id_card_hash ON submissions(id_card_hash);
CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at);
CREATE INDEX IF NOT EXISTS idx_submissions_collision ON submissions(is_collision);

CREATE TABLE IF NOT EXISTS submission_photos (
  id TEXT PRIMARY KEY,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
  upload_token TEXT,
  orig_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_photos_submission_id ON submission_photos(submission_id);

CREATE TABLE IF NOT EXISTS ownership_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  from_matchmaker_id INTEGER REFERENCES users(id),
  to_matchmaker_id INTEGER REFERENCES users(id),
  operator_user_id INTEGER REFERENCES users(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ownership_logs_submission ON ownership_logs(submission_id);
CREATE INDEX IF NOT EXISTS idx_ownership_logs_created_at ON ownership_logs(created_at);
`;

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

export async function initDatabase(config: AppConfig): Promise<DatabaseSync> {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);

  // Always ensure default settings keys exist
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
