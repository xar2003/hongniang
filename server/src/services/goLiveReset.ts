import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { generateQrCode, generateStrongPassword, hashPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { getDefaultFormConfig } from '../utils/formConfig.js';

export const PRODUCTION_SEAL_FILENAME = '.production_live.seal';
export const LAUNCH_SEAL_TABLE = '_production_launch_seal';

/**
 * All 18 business & identity tables cleared before official launch.
 * Intentionally excludes system_settings (robot/webhook keys are explicitly reset)
 * and _production_launch_seal (the permanent one-way launch lock).
 */
export const PRE_LAUNCH_WIPE_TABLES = [
  'board_replies',
  'board_likes',
  'board_posts',
  'content_reports',
  'user_blocks',
  'profile_views',
  'membership_logs',
  'success_stories',
  'match_request_logs',
  'match_requests',
  'profile_change_requests',
  'guest_likes',
  'ownership_logs',
  'submission_followups',
  'submission_photos',
  'attribution_fingerprints',
  'submissions',
  'users',
] as const;

/**
 * Robot / Webhook / Digest / Test-moderation settings cleared on go-live.
 */
const ROBOT_SETTING_RESETS: ReadonlyArray<readonly [string, string]> = [
  ['webhook_enabled', '0'],
  ['webhook_type', 'wecom'],
  ['webhook_url', ''],
  ['webhook_notify_collision', '1'],
  ['webhook_notify_profile_request', '1'],
  ['webhook_notify_wechat_copy', '1'],
  ['webhook_notify_board_qa', '1'],
  ['webhook_notify_report', '1'],
  ['webhook_notify_risk_intercept', '1'],
  ['webhook_notify_client_pause', '1'],
  ['webhook_notify_celebration', '1'],
  ['webhook_notify_membership', '1'],
  ['webhook_notify_membership_amount', '0'],
  ['webhook_notify_security_audit', '1'],
  ['daily_digest_enabled', '0'],
  ['daily_digest_hour', '9'],
  ['daily_digest_last_sent_date', ''],
  ['board_banned_words', ''],
];

const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,31}$/;

export interface LaunchSealStatus {
  launched: boolean;
  source: 'none' | 'file' | 'database' | 'both';
  launchedAt: string;
  adminUsername: string;
  sealPath: string;
}

export interface PreLaunchWipeSummary {
  wipedTables: Array<{ table: string; deletedRows: number }>;
  totalDeletedRows: number;
  deletedUploadEntries: number;
  resetRobotKeysCount: number;
}

export interface GoLiveFinalizeResult {
  launchedAt: string;
  adminId: number;
  adminUsername: string;
  adminDisplayName: string;
  generatedPassword: string;
  adminQrCode: string;
  loginUrl: string;
  publicFormUrl: string;
  sealPath: string;
  sealDigest: string;
}

export function getSealFilePath(dataDir: string): string {
  return path.join(dataDir, PRODUCTION_SEAL_FILENAME);
}

export function validateNewAdminUsername(raw: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const value = (raw || '').trim();
  if (!value) {
    return { valid: false, value: '', error: '管理员登录账号不能为空' };
  }
  if (!USERNAME_RE.test(value)) {
    return {
      valid: false,
      value,
      error: '登录账号须为 3~32 位，以字母或数字开头，仅允许字母、数字、下划线(_)、点(.)或短横线(-)',
    };
  }
  return { valid: true, value };
}

export function validateNewAdminDisplayName(raw: string): string {
  const cleaned = (raw || '').trim().slice(0, 30);
  return cleaned || '总管理员';
}

function readSealFromFile(sealPath: string): { launchedAt: string; adminUsername: string } | null {
  if (!fs.existsSync(sealPath)) return null;
  try {
    const raw = fs.readFileSync(sealPath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      launchedAt: typeof parsed.launchedAt === 'string' ? parsed.launchedAt : 'unknown',
      adminUsername: typeof parsed.adminUsername === 'string' ? parsed.adminUsername : '',
    };
  } catch {
    return { launchedAt: 'unknown', adminUsername: '' };
  }
}

function readSealFromDatabase(
  dbPath: string
): { launchedAt: string; adminUsername: string } | null {
  if (!fs.existsSync(dbPath)) return null;
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const tableRow = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(LAUNCH_SEAL_TABLE) as { name?: string } | undefined;
    if (!tableRow?.name) return null;
    const row = db
      .prepare(`SELECT launched_at, admin_username FROM ${LAUNCH_SEAL_TABLE} WHERE id = 1`)
      .get() as { launched_at?: string; admin_username?: string } | undefined;
    if (!row) return null;
    return {
      launchedAt: String(row.launched_at ?? 'unknown'),
      adminUsername: String(row.admin_username ?? ''),
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/**
 * Checks both the immutable filesystem seal AND the internal SQLite seal table.
 * Either seal existing permanently blocks the pre-launch reset script.
 */
export function checkProductionLaunchSeal(dbPath: string, dataDir: string): LaunchSealStatus {
  const sealPath = getSealFilePath(dataDir);
  const fileSeal = readSealFromFile(sealPath);
  const dbSeal = readSealFromDatabase(dbPath);

  if (fileSeal && dbSeal) {
    return {
      launched: true,
      source: 'both',
      launchedAt: dbSeal.launchedAt || fileSeal.launchedAt,
      adminUsername: dbSeal.adminUsername || fileSeal.adminUsername,
      sealPath,
    };
  }
  if (fileSeal) {
    return {
      launched: true,
      source: 'file',
      launchedAt: fileSeal.launchedAt,
      adminUsername: fileSeal.adminUsername,
      sealPath,
    };
  }
  if (dbSeal) {
    return {
      launched: true,
      source: 'database',
      launchedAt: dbSeal.launchedAt,
      adminUsername: dbSeal.adminUsername,
      sealPath,
    };
  }
  return {
    launched: false,
    source: 'none',
    launchedAt: '',
    adminUsername: '',
    sealPath,
  };
}

function assertNotLaunchedYet(config: AppConfig): void {
  const status = checkProductionLaunchSeal(config.dbPath, config.dataDir);
  if (status.launched) {
    throw new AppError(
      403,
      'ALREADY_LIVE_LOCKED',
      `系统已于 ${status.launchedAt || '此前'} 开启正式上线（锁来源: ${status.source}），全线清理脚本已永久锁定，禁止再次执行！`
    );
  }
}

function wipeUploadsDirectory(uploadsDir: string): number {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const entries = fs.readdirSync(uploadsDir);
  let removed = 0;
  for (const name of entries) {
    const fullPath = path.join(uploadsDir, name);
    fs.rmSync(fullPath, { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

/**
 * Phase 1: Wipe ALL test data (customers, photos, matchmakers, old admin, audit logs,
 * fingerprints, community posts/replies, VIP logs, and all robot/webhook configs).
 * Refuses immediately if already launched.
 */
export function wipeAllPreLaunchData(config: AppConfig): PreLaunchWipeSummary {
  assertNotLaunchedYet(config);

  if (!fs.existsSync(config.dbPath)) {
    throw new AppError(404, 'DB_NOT_FOUND', `未找到数据库文件：${config.dbPath}`);
  }

  const db = new DatabaseSync(config.dbPath);
  const wipedTables: Array<{ table: string; deletedRows: number }> = [];
  let totalDeletedRows = 0;

  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = OFF;');

    const existingTables = new Set(
      (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((r) => String(r.name))
    );

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const table of PRE_LAUNCH_WIPE_TABLES) {
        if (!existingTables.has(table)) continue;
        const cntRow = db.prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`).get() as {
          cnt: number;
        };
        const cnt = Number(cntRow?.cnt ?? 0);
        db.prepare(`DELETE FROM "${table}"`).run();
        wipedTables.push({ table, deletedRows: cnt });
        totalDeletedRows += cnt;
      }

      if (existingTables.has('sqlite_sequence')) {
        db.prepare(`DELETE FROM sqlite_sequence`).run();
      }

      if (existingTables.has('system_settings')) {
        const upsert = db.prepare(
          `INSERT INTO system_settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        );
        for (const [key, val] of ROBOT_SETTING_RESETS) {
          upsert.run(key, val, now);
        }
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } finally {
    db.close();
  }

  const deletedUploadEntries = wipeUploadsDirectory(config.uploadsDir);

  return {
    wipedTables,
    totalDeletedRows,
    deletedUploadEntries,
    resetRobotKeysCount: ROBOT_SETTING_RESETS.length,
  };
}

/**
 * Phase 2: Create the brand-new sole admin user with a CSPRNG random strong password
 * (must_change_password = 1 so admin must set their own password immediately on login),
 * vacuum SQLite, and write BOTH irreversible launch seals (DB table + read-only file).
 */
export async function createLaunchAdminAndSeal(opts: {
  config: AppConfig;
  adminUsername: string;
  adminDisplayName?: string;
}): Promise<GoLiveFinalizeResult> {
  const { config } = opts;
  assertNotLaunchedYet(config);

  const usernameCheck = validateNewAdminUsername(opts.adminUsername);
  if (!usernameCheck.valid) {
    throw new AppError(400, 'INVALID_ADMIN_USERNAME', usernameCheck.error || '管理员账号无效');
  }
  const adminUsername = usernameCheck.value;
  const adminDisplayName = validateNewAdminDisplayName(opts.adminDisplayName || '');

  const generatedPassword = generateStrongPassword(14);
  const passwordHash = await hashPassword(generatedPassword, config.bcryptRounds);
  const adminQrCode = generateQrCode(8);
  const defaultFormConfig = JSON.stringify(getDefaultFormConfig(adminDisplayName));
  const launchedAt = new Date().toISOString();
  const sealDigest = crypto
    .createHash('sha256')
    .update(`${launchedAt}:${adminUsername}:${adminQrCode}:${crypto.randomBytes(16).toString('hex')}`)
    .digest('hex');

  const db = new DatabaseSync(config.dbPath);
  let adminId = 0;

  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = ON;');

    db.exec('BEGIN IMMEDIATE;');
    try {
      // Ensure zero stale users remain before creating the sole launch admin
      const existingUsers = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as {
        cnt: number;
      };
      if (Number(existingUsers?.cnt ?? 0) > 0) {
        throw new AppError(
          409,
          'USERS_NOT_EMPTY',
          '用户表尚未清空，拒绝在未完成清理的状态下写入上线封签'
        );
      }

      const insertRes = db
        .prepare(
          `INSERT INTO users (
             username, password_hash, role, display_name, phone, region, note,
             qr_code, is_active, must_change_password, form_config_json,
             created_at, updated_at
           ) VALUES (?, ?, 'admin', ?, '', '', '', ?, 1, 1, ?, ?, ?)`
        )
        .run(
          adminUsername,
          passwordHash,
          adminDisplayName,
          adminQrCode,
          defaultFormConfig,
          launchedAt,
          launchedAt
        );
      adminId = Number(insertRes.lastInsertRowid);

      // Write permanent internal SQLite launch seal (NOT exposed by any API/UI)
      db.exec(`
        CREATE TABLE IF NOT EXISTS ${LAUNCH_SEAL_TABLE} (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          launched_at TEXT NOT NULL,
          admin_username TEXT NOT NULL,
          seal_digest TEXT NOT NULL
        );
      `);
      db.prepare(
        `INSERT INTO ${LAUNCH_SEAL_TABLE} (id, launched_at, admin_username, seal_digest)
         VALUES (1, ?, ?, ?)`
      ).run(launchedAt, adminUsername, sealDigest);

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    db.exec('VACUUM;');
  } finally {
    db.close();
  }

  // Write read-only filesystem launch seal (wrapper script will additionally chown root + chattr +i)
  const sealPath = getSealFilePath(config.dataDir);
  const sealContent = JSON.stringify(
    {
      status: 'PRODUCTION_LIVE_LOCKED',
      launchedAt,
      adminUsername,
      sealDigest,
      note: 'One-way production launch seal. Pre-launch reset script is permanently disabled.',
    },
    null,
    2
  );
  fs.writeFileSync(sealPath, `${sealContent}\n`, { encoding: 'utf8', mode: 0o444 });
  try {
    fs.chmodSync(sealPath, 0o444);
  } catch {
    // ignore on platforms without POSIX chmod
  }

  const baseUrl = config.publicBaseUrl.replace(/\/+$/, '');
  return {
    launchedAt,
    adminId,
    adminUsername,
    adminDisplayName,
    generatedPassword,
    adminQrCode,
    loginUrl: `${baseUrl}/login`,
    publicFormUrl: `${baseUrl}/f/${adminQrCode}`,
    sealPath,
    sealDigest,
  };
}
