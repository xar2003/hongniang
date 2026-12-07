import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  CelebrationConfig,
  ClientMatchRequestItem,
  PublicCelebrationsResponse,
  StaffMatchRequestItem,
  SuccessStoryItem,
} from '../types.js';

describe('Hongniang V2.3 Live SQLite Migration (4-status match_requests -> 7-status + logs + celebrations)', () => {
  it('rebuilds pre-existing 4-status match_requests without losing rows, accepts evaluating/agreed/meetup, backfills logs, creates success_stories, and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v22-to-v23-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Build exact pre-V2.3 schema with 4-status CHECK on match_requests (and NO match_request_logs / success_stories)
      oldDb.exec(`
        CREATE TABLE users (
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
        CREATE TABLE system_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE attribution_fingerprints (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          phone_hash TEXT NOT NULL UNIQUE,
          id_card_hash TEXT DEFAULT '',
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          first_submission_at TEXT NOT NULL,
          locked_until TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guest_code TEXT NOT NULL DEFAULT '',
          client_password_hash TEXT NOT NULL DEFAULT '',
          client_email TEXT NOT NULL DEFAULT '',
          soul_profile_json TEXT NOT NULL DEFAULT '{}',
          guest_display_mode TEXT NOT NULL DEFAULT 'surname',
          guest_honorific TEXT NOT NULL DEFAULT '',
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
          housing_status TEXT NOT NULL DEFAULT '',
          car_status TEXT NOT NULL DEFAULT '',
          guest_public_visible INTEGER NOT NULL DEFAULT 0,
          is_featured INTEGER NOT NULL DEFAULT 0,
          guest_nickname TEXT NOT NULL DEFAULT '',
          guest_tags_json TEXT NOT NULL DEFAULT '[]',
          next_follow_up_at TEXT NOT NULL DEFAULT '',
          deal_amount_fen INTEGER NOT NULL DEFAULT 0,
          commission_rate REAL NOT NULL DEFAULT 0,
          commission_amount_fen INTEGER NOT NULL DEFAULT 0,
          settled_at TEXT NOT NULL DEFAULT '',
          settlement_batch TEXT NOT NULL DEFAULT '',
          partner_expectation TEXT NOT NULL DEFAULT '',
          extra_answers_json TEXT NOT NULL DEFAULT '[]',
          matchmaker_note TEXT NOT NULL DEFAULT '',
          admin_note TEXT NOT NULL DEFAULT '',
          submit_ip TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE submission_photos (
          id TEXT PRIMARY KEY,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
          upload_token TEXT,
          photo_type TEXT NOT NULL DEFAULT 'raw',
          orig_path TEXT NOT NULL,
          thumb_path TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'image/webp',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE TABLE submission_followups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          operator_user_id INTEGER NOT NULL REFERENCES users(id),
          category TEXT NOT NULL DEFAULT 'contact',
          content TEXT NOT NULL,
          next_follow_up_at TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE ownership_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          from_matchmaker_id INTEGER REFERENCES users(id),
          to_matchmaker_id INTEGER REFERENCES users(id),
          operator_user_id INTEGER REFERENCES users(id),
          reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE guest_likes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          UNIQUE(from_submission_id, to_submission_id)
        );
        CREATE TABLE match_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          is_mutual INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','completed','closed')),
          matchmaker_reply TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const t1 = '2026-07-01T09:00:00.000Z';
      const t2 = '2026-07-02T11:30:00.000Z';

      oldDb
        .prepare(
          `INSERT INTO users (id, username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES (1, 'admin_v22', 'hash', 'admin', '老板', '', 'V22ADM01', 1, 0, '{}', ?, ?),
                  (2, 'mm_v22', 'hash', 'matchmaker', '王红娘', '', 'V22MM001', 1, 0, '{}', ?, ?)`
        )
        .run(t1, t1, t1, t1);

      oldDb
        .prepare(
          `INSERT INTO submissions (
             id, guest_code, owner_matchmaker_id, source_matchmaker_id, status, is_collision, collision_note,
             locked_until, full_name, gender, birth_year, age, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
           ) VALUES
             (10, 'FC-AAA111', 2, 2, 'verified', 0, '', '2026-10-01T00:00:00.000Z', '陈老客户', 'male', 1992, 34, 'enc1', '138****1111', 'ph1', '上海', ?, ?),
             (11, 'FC-BBB222', 2, 2, 'verified', 0, '', '2026-10-01T00:00:00.000Z', '林老客户', 'female', 1995, 31, 'enc2', '138****2222', 'ph2', '上海', ?, ?)`
        )
        .run(t1, t1, t1, t1);

      oldDb
        .prepare(
          `INSERT INTO match_requests (
             id, from_submission_id, to_submission_id, handler_matchmaker_id,
             is_mutual, note, status, matchmaker_reply, created_at, updated_at
           ) VALUES
             (5, 10, 11, 2, 1, '请帮忙引荐', 'pending', '', ?, ?),
             (9, 11, 10, 2, 0, '条件挺合适', 'contacted', '已初步联系双方沟通', ?, ?)`
        )
        .run(t1, t1, t1, t2);

      // Confirm pre-migration CHECK constraint rejects 'evaluating'
      expect(() => {
        oldDb
          .prepare(
            `INSERT INTO match_requests (
               from_submission_id, to_submission_id, handler_matchmaker_id,
               is_mutual, note, status, matchmaker_reply, created_at, updated_at
             ) VALUES (10, 11, 2, 0, '', 'evaluating', '', ?, ?)`
          )
          .run(t2, t2);
      }).toThrow();

      oldDb.close();

      // Upgrade via V2.3 initDatabase
      const cfg = createConfig({ nodeEnv: 'test', dataDir: migDir, bcryptRounds: 4 });
      const db = await initDatabase(cfg);

      // Verify V2.4 / V2.4.1 is_paired, paired_at & paired_story_id columns added idempotently
      const subCols = new Set(
        (db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      expect(subCols.has('is_paired')).toBe(true);
      expect(subCols.has('paired_at')).toBe(true);
      expect(subCols.has('paired_story_id')).toBe(true);
      const pairedDefaults = db
        .prepare(`SELECT id, is_paired, paired_at, paired_story_id FROM submissions ORDER BY id ASC`)
        .all() as Array<{
        id: number;
        is_paired: number;
        paired_at: string;
        paired_story_id: number | null;
      }>;
      expect(pairedDefaults).toEqual([
        { id: 10, is_paired: 0, paired_at: '', paired_story_id: null },
        { id: 11, is_paired: 0, paired_at: '', paired_story_id: null },
      ]);

      // Verify V2.4.1 unified couple columns & partial unique index exist on success_stories
      const storyCols = new Set(
        (db.prepare(`PRAGMA table_info(success_stories)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      expect(storyCols.has('guest_a_submission_id')).toBe(true);
      expect(storyCols.has('guest_b_submission_id')).toBe(true);
      expect(storyCols.has('pair_key')).toBe(true);
      const uniqPairIdx = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='index' AND name='idx_success_stories_unique_pair_key'`
        )
        .get() as { name: string } | undefined;
      expect(uniqPairIdx?.name).toBe('idx_success_stories_unique_pair_key');

      // Verify FK integrity passes cleanly
      const fkViolations = db.prepare(`PRAGMA foreign_key_check`).all();
      expect(fkViolations).toEqual([]);

      // Verify match_requests DDL now includes all 7 statuses
      const mrDdl = db
        .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='match_requests'`)
        .get() as { sql: string };
      for (const st of ['pending', 'contacted', 'evaluating', 'agreed', 'meetup', 'completed', 'closed']) {
        expect(mrDdl.sql).toContain(`'${st}'`);
      }

      // Verify ALL existing rows and columns preserved verbatim!
      const preserved = db
        .prepare(
          `SELECT id, from_submission_id, to_submission_id, handler_matchmaker_id, is_mutual, note, status, matchmaker_reply, created_at, updated_at
           FROM match_requests ORDER BY id ASC`
        )
        .all() as Array<Record<string, unknown>>;
      expect(preserved).toEqual([
        {
          id: 5,
          from_submission_id: 10,
          to_submission_id: 11,
          handler_matchmaker_id: 2,
          is_mutual: 1,
          note: '请帮忙引荐',
          status: 'pending',
          matchmaker_reply: '',
          created_at: t1,
          updated_at: t1,
        },
        {
          id: 9,
          from_submission_id: 11,
          to_submission_id: 10,
          handler_matchmaker_id: 2,
          is_mutual: 0,
          note: '条件挺合适',
          status: 'contacted',
          matchmaker_reply: '已初步联系双方沟通',
          created_at: t1,
          updated_at: t2,
        },
      ]);

      // Verify backfilled match_request_logs for both pre-existing requests
      const backfilledLogs = db
        .prepare(
          `SELECT match_request_id, status, note, operator_user_id, operator_name, created_at
           FROM match_request_logs ORDER BY match_request_id ASC`
        )
        .all() as Array<Record<string, unknown>>;
      expect(backfilledLogs).toEqual([
        {
          match_request_id: 5,
          status: 'pending',
          note: '牵线申请已创建',
          operator_user_id: null,
          operator_name: '嘉宾申请',
          created_at: t1,
        },
        {
          match_request_id: 9,
          status: 'contacted',
          note: '已初步联系双方沟通',
          operator_user_id: 2,
          operator_name: '王红娘',
          created_at: t2,
        },
      ]);

      // Verify migrated match_requests now accepts 'evaluating', 'agreed', 'meetup' and continues AUTOINCREMENT > 9
      for (const st of ['evaluating', 'agreed', 'meetup'] as const) {
        const insRes = db
          .prepare(
            `INSERT INTO match_requests (
               from_submission_id, to_submission_id, handler_matchmaker_id,
               is_mutual, note, status, matchmaker_reply, created_at, updated_at
             ) VALUES (10, 11, 2, 0, ?, ?, '', ?, ?)`
          )
          .run(`test-${st}`, st, t2, t2);
        expect(Number(insRes.lastInsertRowid)).toBeGreaterThan(9);
      }

      // Verify success_stories table & default celebration settings exist
      const storiesTbl = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='success_stories'`)
        .get() as { name: string } | undefined;
      expect(storiesTbl?.name).toBe('success_stories');

      const celSettings = db
        .prepare(
          `SELECT key, value FROM system_settings WHERE key LIKE 'celebration_%' ORDER BY key ASC`
        )
        .all() as Array<{ key: string; value: string }>;
      expect(celSettings).toEqual([
        { key: 'celebration_enabled', value: '1' },
        { key: 'celebration_limit', value: '10' },
        { key: 'celebration_mode', value: 'continuous' },
        { key: 'celebration_sort_mode', value: 'auto_first' },
      ]);

      // Verify idempotency: re-running runMigrations & initDatabase does NOT duplicate logs!
      const logCountBefore = (
        db.prepare(`SELECT COUNT(*) AS cnt FROM match_request_logs WHERE match_request_id IN (5, 9)`).get() as {
          cnt: number;
        }
      ).cnt;
      expect(Number(logCountBefore)).toBe(2);

      runMigrations(db);
      db.close();

      const dbAgain = await initDatabase(cfg);
      const logCountAfter = (
        dbAgain
          .prepare(`SELECT COUNT(*) AS cnt FROM match_request_logs WHERE match_request_id IN (5, 9)`)
          .get() as { cnt: number }
      ).cnt;
      expect(Number(logCountAfter)).toBe(2);
      expect(dbAgain.prepare(`PRAGMA foreign_key_check`).all()).toEqual([]);
      dbAgain.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('migrates pre-V2.4.1 success_stories (without guest_a/b/pair_key) with duplicate reverse pairs without crashing and backfills paired_story_id', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v24-to-v241-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const v24Db = new DatabaseSync(dbPath);
      v24Db.exec('PRAGMA foreign_keys = ON;');

      // Minimal V2.4 schema where success_stories lacks guest_a_submission_id, guest_b_submission_id, pair_key
      v24Db.exec(`
        CREATE TABLE users (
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
        CREATE TABLE system_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE attribution_fingerprints (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          phone_hash TEXT NOT NULL UNIQUE,
          id_card_hash TEXT DEFAULT '',
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          first_submission_at TEXT NOT NULL,
          locked_until TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          guest_code TEXT NOT NULL DEFAULT '',
          client_password_hash TEXT NOT NULL DEFAULT '',
          client_email TEXT NOT NULL DEFAULT '',
          soul_profile_json TEXT NOT NULL DEFAULT '{}',
          guest_display_mode TEXT NOT NULL DEFAULT 'surname',
          guest_honorific TEXT NOT NULL DEFAULT '',
          owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          status TEXT NOT NULL DEFAULT 'new',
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
          housing_status TEXT NOT NULL DEFAULT '',
          car_status TEXT NOT NULL DEFAULT '',
          guest_public_visible INTEGER NOT NULL DEFAULT 0,
          is_featured INTEGER NOT NULL DEFAULT 0,
          is_paired INTEGER NOT NULL DEFAULT 0,
          paired_at TEXT NOT NULL DEFAULT '',
          guest_nickname TEXT NOT NULL DEFAULT '',
          guest_tags_json TEXT NOT NULL DEFAULT '[]',
          next_follow_up_at TEXT NOT NULL DEFAULT '',
          deal_amount_fen INTEGER NOT NULL DEFAULT 0,
          commission_rate REAL NOT NULL DEFAULT 0,
          commission_amount_fen INTEGER NOT NULL DEFAULT 0,
          settled_at TEXT NOT NULL DEFAULT '',
          settlement_batch TEXT NOT NULL DEFAULT '',
          partner_expectation TEXT NOT NULL DEFAULT '',
          extra_answers_json TEXT NOT NULL DEFAULT '[]',
          matchmaker_note TEXT NOT NULL DEFAULT '',
          admin_note TEXT NOT NULL DEFAULT '',
          submit_ip TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE submission_photos (
          id TEXT PRIMARY KEY,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
          upload_token TEXT,
          photo_type TEXT NOT NULL DEFAULT 'raw',
          orig_path TEXT NOT NULL,
          thumb_path TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'image/webp',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE TABLE submission_followups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          operator_user_id INTEGER NOT NULL REFERENCES users(id),
          category TEXT NOT NULL DEFAULT 'contact',
          content TEXT NOT NULL,
          next_follow_up_at TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE ownership_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          from_matchmaker_id INTEGER REFERENCES users(id),
          to_matchmaker_id INTEGER REFERENCES users(id),
          operator_user_id INTEGER REFERENCES users(id),
          reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE guest_likes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          UNIQUE(from_submission_id, to_submission_id)
        );
        CREATE TABLE match_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          is_mutual INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
          matchmaker_reply TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE match_request_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_request_id INTEGER NOT NULL REFERENCES match_requests(id) ON DELETE CASCADE,
          status TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          operator_user_id INTEGER REFERENCES users(id),
          operator_name TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        CREATE TABLE success_stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_request_id INTEGER UNIQUE REFERENCES match_requests(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('auto', 'manual')),
          message TEXT NOT NULL,
          guest_a_label TEXT NOT NULL DEFAULT '',
          guest_b_label TEXT NOT NULL DEFAULT '',
          matchmaker_name TEXT NOT NULL DEFAULT '',
          celebrated_date TEXT NOT NULL DEFAULT '',
          is_visible INTEGER NOT NULL DEFAULT 1,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const now = '2026-11-01T10:00:00.000Z';
      v24Db
        .prepare(
          `INSERT INTO users (id, username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES (1, 'admin24', 'h', 'admin', '总管', '', 'ADM24001', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);

      v24Db
        .prepare(
          `INSERT INTO submissions (
             id, guest_code, owner_matchmaker_id, source_matchmaker_id, status, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, is_paired, paired_at, created_at, updated_at
           ) VALUES
             (20, 'FC-OLD001', 1, 1, 'verified', ?, '旧男', 'male', 'e1', '138****0001', 'h1', 1, ?, ?, ?),
             (21, 'FC-OLD002', 1, 1, 'verified', ?, '旧女', 'female', 'e2', '138****0002', 'h2', 1, ?, ?, ?)`
        )
        .run(now, now, now, now, now, now, now, now);

      // Two reverse match requests (20->21 and 21->20) that BOTH had pre-existing success_stories rows!
      v24Db
        .prepare(
          `INSERT INTO match_requests (id, from_submission_id, to_submission_id, handler_matchmaker_id, is_mutual, note, status, matchmaker_reply, created_at, updated_at)
           VALUES (100, 20, 21, 1, 1, '', 'completed', '', ?, ?),
                  (101, 21, 20, 1, 1, '', 'completed', '', ?, ?)`
        )
        .run(now, now, now, now);

      v24Db
        .prepare(
          `INSERT INTO success_stories (id, match_request_id, source, message, guest_a_label, guest_b_label, matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order, created_at, updated_at)
           VALUES (1, 100, 'auto', '旧喜报1', 'FC-OLD001 旧先生', 'FC-OLD002 旧女士', '总管', '2026-11-01', 1, 0, 0, ?, ?),
                  (2, 101, 'auto', '旧喜报2', 'FC-OLD002 旧女士', 'FC-OLD001 旧先生', '总管', '2026-11-01', 1, 0, 0, ?, ?)`
        )
        .run(now, now, now, now);

      v24Db.close();

      const cfg = createConfig({ nodeEnv: 'test', dataDir: migDir, bcryptRounds: 4 });
      const db = await initDatabase(cfg);

      // Latest row (id=2) keeps pair_key '20:21', older duplicate (id=1) has pair_key cleared '' -> unique index succeeded!
      const migratedStories = db
        .prepare(
          `SELECT id, guest_a_submission_id, guest_b_submission_id, pair_key
           FROM success_stories ORDER BY id ASC`
        )
        .all() as Array<{
        id: number;
        guest_a_submission_id: number | null;
        guest_b_submission_id: number | null;
        pair_key: string;
      }>;
      expect(migratedStories).toEqual([
        { id: 1, guest_a_submission_id: 20, guest_b_submission_id: 21, pair_key: '' },
        { id: 2, guest_a_submission_id: 21, guest_b_submission_id: 20, pair_key: '20:21' },
      ]);

      // Both paired submissions backfilled with paired_story_id = 2
      const linkedSubs = db
        .prepare(`SELECT id, paired_story_id FROM submissions ORDER BY id ASC`)
        .all() as Array<{ id: number; paired_story_id: number | null }>;
      expect(linkedSubs).toEqual([
        { id: 20, paired_story_id: 2 },
        { id: 21, paired_story_id: 2 },
      ]);

      // Re-running migration stays 100% idempotent
      runMigrations(db);
      expect(db.prepare(`PRAGMA foreign_key_check`).all()).toEqual([]);
      db.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V2.3 Matchmaking 7-Stage Progress Logs, Proactive Staff Creation & Real Match Celebrations', () => {
  let tmpDir: string;
  let created: CreatedApp;
  const adminPassword = 'AdminV23@2026!';
  let adminToken = '';

  let mmAId = 0;
  let mmAQr = '';
  let mmAToken = '';

  let mmBId = 0;
  let mmBQr = '';
  let mmBToken = '';

  async function solveCaptcha(
    endpoint: '/api/auth/captcha' | '/api/public/captcha' | '/api/client/captcha'
  ) {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const data = res.json() as { captchaId: string; svg: string };
    const code = created.ctx.captcha.getCodeForTest(data.captchaId);
    return { captchaId: data.captchaId, captchaCode: code! };
  }

  async function loginStaff(username: string, password: string): Promise<string> {
    const cap = await solveCaptcha('/api/auth/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password, ...cap },
    });
    expect(res.statusCode).toBe(200);
    return res.json().token as string;
  }

  async function submitPublic(qrCode: string, payload: Record<string, unknown>) {
    const cap = await solveCaptcha('/api/public/captcha');
    return created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${qrCode}`,
      payload: {
        ...cap,
        privacyAccepted: true,
        ...payload,
      },
    });
  }

  async function createGuest(
    qrCode: string,
    staffToken: string,
    opts: {
      fullName: string;
      gender: 'male' | 'female';
      birthYear: number;
      phone: string;
      wechat?: string;
      city?: string;
      guestPublicVisible?: boolean;
      guestHonorific?: string;
      guestDisplayMode?: 'surname' | 'nickname';
      guestNickname?: string;
      clientPassword?: string;
    }
  ) {
    const res = await submitPublic(qrCode, {
      fullName: opts.fullName,
      gender: opts.gender,
      birthYear: opts.birthYear,
      phone: opts.phone,
      wechat: opts.wechat ?? `wx_${opts.phone.slice(-4)}`,
      city: opts.city ?? '杭州',
      education: '本科',
      occupation: '工程师',
      maritalStatus: '未婚',
      ...(opts.clientPassword ? { clientPassword: opts.clientPassword } : {}),
    });
    expect(res.statusCode).toBe(201);
    const data = res.json();
    const submissionId = Number(data.submissionId);
    const guestCode = String(data.guestCode);
    const clientToken = data.clientToken ? String(data.clientToken) : '';

    if (
      opts.guestPublicVisible ||
      opts.guestHonorific ||
      opts.guestDisplayMode ||
      opts.guestNickname
    ) {
      const edit = await created.app.inject({
        method: 'PUT',
        url: `/api/matchmaker/submissions/${submissionId}/profile`,
        headers: { authorization: `Bearer ${staffToken}` },
        payload: {
          guestPublicVisible: Boolean(opts.guestPublicVisible),
          ...(opts.guestHonorific ? { guestHonorific: opts.guestHonorific } : {}),
          ...(opts.guestDisplayMode ? { guestDisplayMode: opts.guestDisplayMode } : {}),
          ...(opts.guestNickname ? { guestNickname: opts.guestNickname } : {}),
        },
      });
      expect(edit.statusCode).toBe(200);
    }

    return { submissionId, guestCode, clientToken };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v23-e2e-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss_v23',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

    adminToken = await loginStaff('boss_v23', adminPassword);

    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_a_v23',
        displayName: '张老师',
        phone: '13990000001',
        password: 'PasswordA@23',
      },
    });
    expect(resA.statusCode).toBe(201);
    mmAId = resA.json().user.id;
    mmAQr = resA.json().user.qrCode;
    mmAToken = await loginStaff('mm_a_v23', 'PasswordA@23');

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_b_v23',
        displayName: '李老师',
        phone: '13990000002',
        password: 'PasswordB@23',
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBId = resB.json().user.id;
    mmBQr = resB.json().user.qrCode;
    mmBToken = await loginStaff('mm_b_v23', 'PasswordB@23');
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('tracks full 7-stage matchmaking lifecycle with chronological progressLogs on both staff & client APIs and accurate pendingMatchRequestCount', async () => {
    const guestM = await createGuest(mmAQr, mmAToken, {
      fullName: '周秘密真名男',
      gender: 'male',
      birthYear: 1993,
      phone: '13891000001',
      wechat: 'secret_male_vx',
      guestPublicVisible: true,
      clientPassword: 'PassMale23',
    });
    const guestF = await createGuest(mmBQr, mmBToken, {
      fullName: '吴隐藏真名女',
      gender: 'female',
      birthYear: 1996,
      phone: '13891000002',
      wechat: 'secret_female_vx',
      guestPublicVisible: true,
      guestHonorific: '小姐姐',
      clientPassword: 'PassFemale23',
    });

    // Overview & Dashboard initially have pendingMatchRequestCount === 0
    const ovBefore = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovBefore.statusCode).toBe(200);
    expect(ovBefore.json().pendingMatchRequestCount).toBe(0);

    const dashBefore = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashBefore.statusCode).toBe(200);
    expect(dashBefore.json().summary.pendingMatchRequestCount).toBe(0);

    // V4.2 default enables VIP paywall on client match-requests; disable for legacy V2.3 matchmaking lifecycle test
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: false },
    });

    // 1. Client M creates match request -> initial log attached on POST response
    const createRes = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${guestM.clientToken}` },
      payload: {
        toGuestCode: guestF.guestCode,
        note: '希望张老师帮忙牵线认识一下',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdReq = createRes.json().request as ClientMatchRequestItem;
    expect(createdReq.status).toBe('pending');
    expect(createdReq.progressLogs).toHaveLength(1);
    expect(createdReq.progressLogs[0]).toMatchObject({
      matchRequestId: createdReq.id,
      status: 'pending',
      note: '发起牵线申请：希望张老师帮忙牵线认识一下',
      operatorUserId: null,
      operatorName: '嘉宾申请',
    });
    const reqId = createdReq.id;

    // Overview (Matchmaker A) & Dashboard now reflect pendingMatchRequestCount === 1; Matchmaker B stays 0
    const ovAPending = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovAPending.json().pendingMatchRequestCount).toBe(1);

    const ovBPending = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(ovBPending.json().pendingMatchRequestCount).toBe(0);

    const dashPending = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashPending.json().summary.pendingMatchRequestCount).toBe(1);

    // 2. Stage 2: contacted (with reply)
    const step2 = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'contacted',
        matchmakerReply: '已电话沟通男方意向，准备整理脱敏资料给女方。',
      },
    });
    expect(step2.statusCode).toBe(200);
    expect(step2.json().item.status).toBe('contacted');
    expect(step2.json().item.progressLogs).toHaveLength(2);
    expect(step2.json().item.progressLogs[0]).toMatchObject({
      status: 'contacted',
      note: '已电话沟通男方意向，准备整理脱敏资料给女方。',
      operatorUserId: mmAId,
      operatorName: '张老师',
    });

    // Pending count dropped back to 0!
    const ovAAfterContact = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(ovAAfterContact.json().pendingMatchRequestCount).toBe(0);

    // 3. Stage 3: evaluating (with empty reply -> preserves previous matchmakerReply summary AND logs status transition!)
    const step3 = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'evaluating',
        matchmakerReply: '',
      },
    });
    expect(step3.statusCode).toBe(200);
    expect(step3.json().item.status).toBe('evaluating');
    expect(step3.json().item.matchmakerReply).toBe('已电话沟通男方意向，准备整理脱敏资料给女方。');
    expect(step3.json().item.progressLogs).toHaveLength(3);
    expect(step3.json().item.progressLogs[0].status).toBe('evaluating');

    // 3b. Same status 'evaluating' + non-empty reply -> appends additional log row!
    const step3Note = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'evaluating',
        matchmakerReply: '女方已查看资料和生活照，反馈印象很不错。',
      },
    });
    expect(step3Note.statusCode).toBe(200);
    expect(step3Note.json().item.progressLogs).toHaveLength(4);
    expect(step3Note.json().item.matchmakerReply).toBe('女方已查看资料和生活照，反馈印象很不错。');

    // Verify filtering by 'evaluating' works on both matchmaker and admin endpoints!
    const filterEvalMm = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests?status=evaluating',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(filterEvalMm.statusCode).toBe(200);
    expect(filterEvalMm.json().total).toBe(1);
    expect(filterEvalMm.json().pendingCount).toBe(0);
    expect(filterEvalMm.json().items[0].id).toBe(reqId);

    // 4. Stage 4: agreed
    const step4 = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'agreed',
        matchmakerReply: '双方均表达进一步了解意愿！',
      },
    });
    expect(step4.statusCode).toBe(200);
    expect(step4.json().item.status).toBe('agreed');

    // 5. Stage 5: meetup
    const step5 = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'meetup',
        matchmakerReply: '已预约本周六下午 3 点西湖边咖啡馆见面。',
      },
    });
    expect(step5.statusCode).toBe(200);
    expect(step5.json().item.status).toBe('meetup');

    // 6. Stage 6: completed (auto-creates desensitized celebration!)
    const step6 = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'completed',
        matchmakerReply: '线下约见非常愉快，双方正式确定交往关系！',
      },
    });
    expect(step6.statusCode).toBe(200);
    const completedStaffItem = step6.json().item as StaffMatchRequestItem;
    expect(completedStaffItem.status).toBe('completed');
    expect(completedStaffItem.progressLogs).toHaveLength(7);

    // Verify chronological reverse order (latest first: completed -> meetup -> agreed -> evaluating -> evaluating -> contacted -> pending)
    expect(completedStaffItem.progressLogs.map((l) => l.status)).toEqual([
      'completed',
      'meetup',
      'agreed',
      'evaluating',
      'evaluating',
      'contacted',
      'pending',
    ]);

    // Verify BOTH staff GET /api/matchmaker/match-requests AND client GET /api/client/match-requests show identical progressLogs!
    const staffListRes = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/match-requests?status=completed&keyword=${guestM.guestCode}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(staffListRes.statusCode).toBe(200);
    expect(staffListRes.json().items).toHaveLength(1);
    expect(staffListRes.json().items[0].progressLogs).toEqual(completedStaffItem.progressLogs);

    const clientListRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${guestM.clientToken}` },
    });
    expect(clientListRes.statusCode).toBe(200);
    const clientItems = clientListRes.json().items as ClientMatchRequestItem[];
    expect(clientItems).toHaveLength(1);
    expect(clientItems[0].status).toBe('completed');
    expect(clientItems[0].progressLogs).toEqual(completedStaffItem.progressLogs);

    // Verify auto-generated celebration exists on public /api/client/celebrations AND leaks ZERO PII!
    const pubCelRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubCelRes.statusCode).toBe(200);
    const pubCelBody = pubCelRes.json() as PublicCelebrationsResponse;
    expect(pubCelBody.config).toEqual({
      enabled: true,
      limit: 10,
      mode: 'continuous',
      sortMode: 'auto_first',
    });
    expect(pubCelBody.totalVisible).toBe(1);
    expect(pubCelBody.items).toHaveLength(1);
    const autoStory = pubCelBody.items[0];
    expect(autoStory.matchRequestId).toBe(reqId);
    expect(autoStory.source).toBe('auto');
    expect(autoStory.guestALabel).toBe(`${guestM.guestCode} 93年 · 周先生`);
    expect(autoStory.guestBLabel).toBe(`${guestF.guestCode} 96年 · 吴小姐姐`);
    expect(autoStory.matchmakerName).toBe('张老师');
    expect(autoStory.message).toContain(guestM.guestCode);
    expect(autoStory.message).toContain(guestF.guestCode);
    expect(autoStory.message).toContain('张老师');

    // STRICT zero-PII verification!
    const serializedCel = JSON.stringify(pubCelBody);
    expect(serializedCel).not.toContain('周秘密真名男');
    expect(serializedCel).not.toContain('吴隐藏真名女');
    expect(serializedCel).not.toContain('13891000001');
    expect(serializedCel).not.toContain('13891000002');
    expect(serializedCel).not.toContain('secret_male_vx');
    expect(serializedCel).not.toContain('secret_female_vx');
  });

  it('supports proactive POST /api/matchmaker/match-requests (with cross-matchmaker 403 isolation) and POST /api/admin/match-requests', async () => {
    const gA1 = await createGuest(mmAQr, mmAToken, {
      fullName: '赵甲一',
      gender: 'male',
      birthYear: 1991,
      phone: '13892000001',
      guestPublicVisible: true,
      clientPassword: 'PassGA1!',
    });
    const gA2 = await createGuest(mmAQr, mmAToken, {
      fullName: '钱甲二',
      gender: 'female',
      birthYear: 1994,
      phone: '13892000002',
      guestPublicVisible: false, // private offline VIP guest!
    });
    const gB1 = await createGuest(mmBQr, mmBToken, {
      fullName: '孙乙一',
      gender: 'female',
      birthYear: 1995,
      phone: '13892000003',
      guestPublicVisible: true,
      clientPassword: 'PassGB1!',
    });
    const gInvalid = await createGuest(mmAQr, mmAToken, {
      fullName: '李作废',
      gender: 'female',
      birthYear: 1995,
      phone: '13892000004',
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${gInvalid.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'invalid' },
    });

    // Mutual like between gA1 and gB1
    await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${gB1.guestCode}`,
      headers: { authorization: `Bearer ${gA1.clientToken}` },
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${gA1.guestCode}`,
      headers: { authorization: `Bearer ${gB1.clientToken}` },
    });

    // 1. Self-match rejected (400)
    const selfRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { fromSubmissionId: gA1.submissionId, toSubmissionId: gA1.submissionId },
    });
    expect(selfRes.statusCode).toBe(400);

    // 2. Invalid or missing submission rejected (404)
    const invRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { fromSubmissionId: gA1.submissionId, toSubmissionId: gInvalid.submissionId },
    });
    expect(invRes.statusCode).toBe(404);

    // 3. Cross-matchmaker 403 isolation: Matchmaker B owns NEITHER gA1 nor gA2!
    const forbiddenRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        fromSubmissionId: gA1.submissionId,
        toSubmissionId: gA2.submissionId,
        note: '越权撮合他人客户',
      },
    });
    expect(forbiddenRes.statusCode).toBe(403);
    expect(forbiddenRes.json().code).toBe('FORBIDDEN');

    // 4. Matchmaker A proactively creates match between own gA1 and Matchmaker B's gB1 (defaults to 'contacted', detects isMutual=true!)
    const mmProactive = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: gA1.submissionId,
        toSubmissionId: gB1.submissionId,
        note: '两位互有好感，主动撮合',
        initialReply: '已分别与两位沟通初步印象',
      },
    });
    expect(mmProactive.statusCode).toBe(201);
    const proactiveItem = mmProactive.json().item as StaffMatchRequestItem;
    expect(proactiveItem.status).toBe('contacted');
    expect(proactiveItem.isMutual).toBe(true);
    expect(proactiveItem.handlerMatchmakerId).toBe(mmAId);
    expect(proactiveItem.matchmakerReply).toBe('已分别与两位沟通初步印象');
    expect(proactiveItem.progressLogs).toHaveLength(1);
    expect(proactiveItem.progressLogs[0]).toMatchObject({
      status: 'contacted',
      note: '已分别与两位沟通初步印象',
      operatorUserId: mmAId,
      operatorName: '张老师',
    });

    // 5. Matchmaker B CAN proactively create match when owning toSubmissionId (gB1), even via guestCodes & with private guest gA2!
    const mmBReverse = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        fromGuestCode: gA2.guestCode,
        toGuestCode: gB1.guestCode,
        status: 'closed',
      },
    });
    expect(mmBReverse.statusCode).toBe(201);
    const reverseItem = mmBReverse.json().item as StaffMatchRequestItem;
    expect(reverseItem.handlerMatchmakerId).toBe(mmBId);
    expect(reverseItem.status).toBe('closed');
    expect(reverseItem.isMutual).toBe(false);
    expect(reverseItem.progressLogs[0].note).toBe('红娘主动发起牵线撮合');

    // 6. Admin creates match request -> handlerMatchmakerId assigned to fromRow's owner (mmBId), status='pending' increments pendingMatchRequestCount!
    const adminCreate = await created.app.inject({
      method: 'POST',
      url: '/api/admin/match-requests',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        fromSubmissionId: gB1.submissionId,
        toSubmissionId: gA2.submissionId,
        status: 'pending',
        note: '总管理员统筹指派撮合',
      },
    });
    expect(adminCreate.statusCode).toBe(201);
    const adminItem = adminCreate.json().item as StaffMatchRequestItem;
    expect(adminItem.handlerMatchmakerId).toBe(mmBId);
    expect(adminItem.status).toBe('pending');
    expect(adminItem.progressLogs).toHaveLength(1);
    expect(adminItem.progressLogs[0].operatorName).toBe('总管理员');
    expect(adminItem.progressLogs[0].note).toBe('总管理员统筹指派撮合');

    const ovB = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(ovB.json().pendingMatchRequestCount).toBe(1);

    const dash = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dash.json().summary.pendingMatchRequestCount).toBe(1);
  });

  it('supports real match celebrations: autoCelebration=false, custom celebrationMessage, preserving admin edits, offline manual CRUD, and config (limit/mode/sortMode/enabled)', async () => {
    const g1 = await createGuest(mmAQr, mmAToken, {
      fullName: '冯隐藏一号',
      gender: 'male',
      birthYear: 1990,
      phone: '13893000001',
      guestDisplayMode: 'nickname',
      guestNickname: '钱塘清风',
    });
    const g2 = await createGuest(mmAQr, mmAToken, {
      fullName: '陈隐藏二号',
      gender: 'female',
      birthYear: 1993,
      phone: '13893000002',
    });

    // Matchmaker CANNOT access /api/admin/celebrations (403)
    const mmBlocked = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmBlocked.statusCode).toBe(403);

    // 1. Completing with autoCelebration: false (autoMarkPaired default true) creates a hidden internal archive (NOT shown on public banner!)
    const noAutoCreate = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: g1.submissionId,
        toSubmissionId: g2.submissionId,
        status: 'completed',
        autoCelebration: false,
      },
    });
    expect(noAutoCreate.statusCode).toBe(201);
    const noAutoReqId = noAutoCreate.json().item.id as number;

    const pubList0 = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubList0.statusCode).toBe(200);
    expect(
      (pubList0.json().items as SuccessStoryItem[]).some((s) => s.matchRequestId === noAutoReqId)
    ).toBe(false);

    const adminList0 = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminList0.statusCode).toBe(200);
    const hiddenArchive = (adminList0.json().items as SuccessStoryItem[]).find(
      (s) => s.matchRequestId === noAutoReqId
    )!;
    expect(hiddenArchive).toBeTruthy();
    expect(hiddenArchive.isVisible).toBe(false);
    expect(hiddenArchive.pairType).toBe('couple');

    // 2. Completing another request for the SAME couple with explicit custom celebrationMessage REUSES that single unified story and makes it visible!
    const customAutoCreate = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: g1.submissionId,
        toSubmissionId: g2.submissionId,
        status: 'completed',
        celebrationMessage: '喜讯！钱塘清风与陈女士在张老师撮合下甜蜜牵手啦！',
      },
    });
    expect(customAutoCreate.statusCode).toBe(201);

    const adminList1 = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const storiesForCouple = (adminList1.json().items as SuccessStoryItem[]).filter(
      (s) =>
        (s.guestASubmissionId === g1.submissionId && s.guestBSubmissionId === g2.submissionId) ||
        (s.guestASubmissionId === g2.submissionId && s.guestBSubmissionId === g1.submissionId)
    );
    expect(storiesForCouple).toHaveLength(1);
    const autoCustomStory = storiesForCouple[0];
    expect(autoCustomStory.id).toBe(hiddenArchive.id);
    expect(autoCustomStory.source).toBe('auto');
    expect(autoCustomStory.isVisible).toBe(true);
    expect(autoCustomStory.message).toBe('喜讯！钱塘清风与陈女士在张老师撮合下甜蜜牵手啦！');
    expect(autoCustomStory.guestALabel).toBe(`${g1.guestCode} 钱塘清风`);
    expect(autoCustomStory.guestBLabel).toBe(`${g2.guestCode} 93年 · 陈女士`);

    // 3. Admin edits auto story -> subsequent matchmaker PATCH on completed request (without celebrationMessage) MUST NOT overwrite admin's edit!
    const editAuto = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/celebrations/${autoCustomStory.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        message: '【总管精修】杭州优质青年甜蜜牵手，祝福长长久久！',
        celebratedDate: '2026-12-05',
      },
    });
    expect(editAuto.statusCode).toBe(200);
    expect(editAuto.json().item.message).toBe('【总管精修】杭州优质青年甜蜜牵手，祝福长长久久！');

    const followPatch = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${noAutoReqId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'completed',
        matchmakerReply: '回访双方感情稳定',
      },
    });
    expect(followPatch.statusCode).toBe(200);

    const adminListAfterFollow = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const stillEdited = (adminListAfterFollow.json().items as SuccessStoryItem[]).find(
      (s) => s.id === autoCustomStory.id
    )!;
    expect(stillEdited.message).toBe('【总管精修】杭州优质青年甜蜜牵手，祝福长长久久！');

    // 4. Admin creates manual offline market stories: one high sortOrder (unpinned), one pinned, one hidden!
    const manualHighSort = await created.app.inject({
      method: 'POST',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        message: '线下相亲会喜报：92年张先生与95年刘女士成功牵手！',
        guestALabel: '92年 · 张先生',
        guestBLabel: '95年 · 刘女士',
        matchmakerName: '线下专员',
        celebratedDate: '2026-12-06',
        isVisible: true,
        isPinned: false,
        sortOrder: 90,
      },
    });
    expect(manualHighSort.statusCode).toBe(201);
    const manualHighId = manualHighSort.json().item.id as number;
    expect(manualHighSort.json().item.source).toBe('manual');
    expect(manualHighSort.json().item.matchRequestId).toBeNull();

    const manualPinned = await created.app.inject({
      method: 'POST',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        message: '置顶喜报：本季线下红娘沙龙促成第 100 对佳偶！',
        celebratedDate: '2026-12-01',
        isVisible: true,
        isPinned: true,
        sortOrder: 10,
      },
    });
    expect(manualPinned.statusCode).toBe(201);
    const manualPinnedId = manualPinned.json().item.id as number;

    const manualHidden = await created.app.inject({
      method: 'POST',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        message: '暂存隐藏草稿喜报',
        isVisible: false,
      },
    });
    expect(manualHidden.statusCode).toBe(201);
    const manualHiddenId = manualHidden.json().item.id as number;

    // Admin list sees hidden story; Public list NEVER sees hidden story!
    const adminAll = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(
      (adminAll.json().items as SuccessStoryItem[]).some((s) => s.id === manualHiddenId)
    ).toBe(true);

    // 5. Verify sortMode='auto_first' (default): pinned first, then ALL auto stories before unpinned manual stories!
    const pubAutoFirst = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubAutoFirst.statusCode).toBe(200);
    const autoFirstBody = pubAutoFirst.json() as PublicCelebrationsResponse;
    expect(autoFirstBody.items.some((s) => s.id === manualHiddenId)).toBe(false);
    expect(autoFirstBody.items[0].id).toBe(manualPinnedId); // pinned first
    // Unpinned stories: auto stories come before unpinned manualHighId (even though manualHighId has sortOrder=90!)
    const unpinnedAutoFirst = autoFirstBody.items.slice(1);
    const firstManualIdx = unpinnedAutoFirst.findIndex((s) => s.source === 'manual');
    const lastAutoIdx = unpinnedAutoFirst.map((s) => s.source).lastIndexOf('auto');
    expect(firstManualIdx).toBeGreaterThan(lastAutoIdx);

    // 6. Switch config to sortMode='pinned_first', mode='step', limit=2!
    const cfgUpdate = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        enabled: true,
        limit: 2,
        mode: 'step',
        sortMode: 'pinned_first',
      },
    });
    expect(cfgUpdate.statusCode).toBe(200);
    expect(cfgUpdate.json().config as CelebrationConfig).toEqual({
      enabled: true,
      limit: 2,
      mode: 'step',
      sortMode: 'pinned_first',
    });

    // Verify /api/admin/settings reflects the exact same 4 celebration settings
    const sysSettings = await created.app.inject({
      method: 'GET',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(sysSettings.statusCode).toBe(200);
    expect(sysSettings.json()).toMatchObject({
      celebrationEnabled: true,
      celebrationLimit: 2,
      celebrationMode: 'step',
      celebrationSortMode: 'pinned_first',
    });

    // In pinned_first with limit=2: #1 is manualPinnedId (isPinned=true), #2 is manualHighId (sortOrder=90 > auto sortOrder=0), totalVisible >= 4!
    const pubPinnedFirst = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubPinnedFirst.statusCode).toBe(200);
    const pinnedBody = pubPinnedFirst.json() as PublicCelebrationsResponse;
    expect(pinnedBody.config).toEqual({
      enabled: true,
      limit: 2,
      mode: 'step',
      sortMode: 'pinned_first',
    });
    expect(pinnedBody.items).toHaveLength(2);
    expect(pinnedBody.totalVisible).toBeGreaterThanOrEqual(4);
    expect(pinnedBody.items.map((s) => s.id)).toEqual([manualPinnedId, manualHighId]);

    // 7. Raise limit to 20 -> returns all visible stories
    const cfgLimit20 = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { limit: 20 },
    });
    expect(cfgLimit20.statusCode).toBe(200);
    const pubLimit20 = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubLimit20.json().items.length).toBe(pubLimit20.json().totalVisible);

    // 8. Validation rejects out-of-range limit or invalid mode
    const badLimit = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { limit: 51 },
    });
    expect(badLimit.statusCode).toBe(400);

    const badMode = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { mode: 'invalid' },
    });
    expect(badMode.statusCode).toBe(400);

    // 9. Disable celebration ticker -> public endpoint returns empty items & totalVisible=0
    const disableRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: false },
    });
    expect(disableRes.statusCode).toBe(200);

    const pubDisabled = await created.app.inject({
      method: 'GET',
      url: '/api/client/celebrations',
    });
    expect(pubDisabled.statusCode).toBe(200);
    expect(pubDisabled.json()).toEqual({
      config: {
        enabled: false,
        limit: 20,
        mode: 'step',
        sortMode: 'pinned_first',
      },
      items: [],
      totalVisible: 0,
    });

    // 10. Delete story works & returns 404 on repeat delete
    const delRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/celebrations/${manualHiddenId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json()).toEqual({ ok: true });

    const delAgain = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/celebrations/${manualHiddenId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delAgain.statusCode).toBe(404);
  });

  it('V2.4 Paired Status (isPaired/pairedAt): auto-pairs & unlists both guests on match completion, enforces ALREADY_PAIRED invariant, batch-publish skip, and client defense-in-depth', async () => {
    async function uploadShowcasePhoto(staffToken: string, submissionId: number): Promise<string> {
      const png = await sharp({
        create: { width: 240, height: 240, channels: 3, background: { r: 220, g: 60, b: 100 } },
      })
        .png()
        .toBuffer();
      const boundary = `----VitestV24${Date.now()}${Math.random().toString(16).slice(2)}`;
      const header = Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="file"; filename="show.png"\r\n` +
          `Content-Type: image/png\r\n\r\n`,
        'utf8'
      );
      const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
      const res = await created.app.inject({
        method: 'POST',
        url: `/api/matchmaker/submissions/${submissionId}/photos?photoType=showcase`,
        headers: {
          authorization: `Bearer ${staffToken}`,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: Buffer.concat([header, png, footer]),
      });
      expect(res.statusCode).toBe(201);
      return String(res.json().photo.id);
    }

    const pM = await createGuest(mmAQr, mmAToken, {
      fullName: '周脱单男',
      gender: 'male',
      birthYear: 1994,
      phone: '13894000001',
      city: '宁波',
      guestPublicVisible: true,
      clientPassword: 'PairedMale24',
    });
    const pF = await createGuest(mmBQr, mmBToken, {
      fullName: '吴脱单女',
      gender: 'female',
      birthYear: 1996,
      phone: '13894000002',
      city: '宁波',
      guestPublicVisible: true,
      clientPassword: 'PairedFemale24',
    });
    const pViewer = await createGuest(mmAQr, mmAToken, {
      fullName: '郑观察员',
      gender: 'male',
      birthYear: 1993,
      phone: '13894000003',
      city: '宁波',
      guestPublicVisible: true,
      clientPassword: 'ViewerPass24',
    });

    // Mark both pM & pF as featured and upload showcase photos
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pM.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isFeatured: true },
    });
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pF.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { isFeatured: true },
    });
    const photoM = await uploadShowcasePhoto(mmAToken, pM.submissionId);
    const photoF = await uploadShowcasePhoto(mmBToken, pF.submissionId);

    // Pre-completion checks: both visible in square, showcase photos 200, /api/client/me isPaired=false
    const sqBefore = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=宁波&pageSize=50',
      headers: { authorization: `Bearer ${pViewer.clientToken}` },
    });
    expect(sqBefore.statusCode).toBe(200);
    const beforeCodes = (sqBefore.json().items as Array<{ guestCode: string }>).map(
      (i) => i.guestCode
    );
    expect(beforeCodes).toContain(pM.guestCode);
    expect(beforeCodes).toContain(pF.guestCode);

    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${photoM}` })).statusCode
    ).toBe(200);
    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${photoF}` })).statusCode
    ).toBe(200);

    const meMBefore = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${pM.clientToken}` },
    });
    expect(meMBefore.statusCode).toBe(200);
    expect(meMBefore.json().profile.isPaired).toBe(false);
    expect(meMBefore.json().profile.pairedAt).toBe('');

    // 1. Create match request pM -> pF and complete it -> auto-pairs & unlists BOTH guests!
    const mrRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: pM.submissionId,
        toSubmissionId: pF.submissionId,
        status: 'meetup',
      },
    });
    expect(mrRes.statusCode).toBe(201);
    const mrId = Number(mrRes.json().item.id);

    const completeRes = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${mrId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        status: 'completed',
        matchmakerReply: '双方确认牵手！',
      },
    });
    expect(completeRes.statusCode).toBe(200);

    // Staff detail shows BOTH pM & pF are now isPaired=true, pairedAt!='', guestPublicVisible=false, isFeatured=false
    for (const [subId, tok] of [
      [pM.submissionId, mmAToken],
      [pF.submissionId, mmBToken],
    ] as const) {
      const det = await created.app.inject({
        method: 'GET',
        url: `/api/matchmaker/submissions/${subId}`,
        headers: { authorization: `Bearer ${tok}` },
      });
      expect(det.statusCode).toBe(200);
      expect(det.json().isPaired).toBe(true);
      expect(det.json().pairedAt.length).toBeGreaterThan(10);
      expect(det.json().guestPublicVisible).toBe(false);
      expect(det.json().isFeatured).toBe(false);
    }

    // Verify audit log recorded auto-pair reason
    const pairAudit = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?action=edit_profile&keyword=${encodeURIComponent('自动标记双方「已脱单」')}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(pairAudit.statusCode).toBe(200);
    expect(pairAudit.json().total).toBeGreaterThanOrEqual(2);

    // Client square, detail, media, likes, and match-requests immediately hide/block both pM & pF!
    const sqAfter = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=宁波&pageSize=50',
      headers: { authorization: `Bearer ${pViewer.clientToken}` },
    });
    const afterCodes = (sqAfter.json().items as Array<{ guestCode: string }>).map(
      (i) => i.guestCode
    );
    expect(afterCodes).not.toContain(pM.guestCode);
    expect(afterCodes).not.toContain(pF.guestCode);

    for (const code of [pM.guestCode, pF.guestCode]) {
      const detRes = await created.app.inject({
        method: 'GET',
        url: `/api/client/square/${code}`,
        headers: { authorization: `Bearer ${pViewer.clientToken}` },
      });
      expect(detRes.statusCode).toBe(404);

      const likeRes = await created.app.inject({
        method: 'POST',
        url: `/api/client/likes/${code}`,
        headers: { authorization: `Bearer ${pViewer.clientToken}` },
      });
      expect(likeRes.statusCode).toBe(404);

      const reqRes = await created.app.inject({
        method: 'POST',
        url: '/api/client/match-requests',
        headers: { authorization: `Bearer ${pViewer.clientToken}` },
        payload: { toGuestCode: code },
      });
      expect(reqRes.statusCode).toBe(404);
    }

    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${photoM}` })).statusCode
    ).toBe(404);
    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${photoF}` })).statusCode
    ).toBe(404);

    // Paired guest CAN still access /api/client/me and see their celebratory paired status!
    const meMAfter = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${pM.clientToken}` },
    });
    expect(meMAfter.statusCode).toBe(200);
    expect(meMAfter.json().profile.isPaired).toBe(true);
    expect(meMAfter.json().profile.pairedAt.length).toBeGreaterThan(10);
    expect(meMAfter.json().profile.guestPublicVisible).toBe(false);

    // Defense-in-depth: even if DB somehow has guest_public_visible=1 while is_paired=1, client endpoints STILL exclude/404!
    created.ctx.db
      .prepare(`UPDATE submissions SET guest_public_visible = 1 WHERE id = ?`)
      .run(pM.submissionId);
    try {
      const defSq = await created.app.inject({
        method: 'GET',
        url: '/api/client/square?city=宁波&pageSize=50',
        headers: { authorization: `Bearer ${pViewer.clientToken}` },
      });
      expect(
        (defSq.json().items as Array<{ guestCode: string }>).some(
          (i) => i.guestCode === pM.guestCode
        )
      ).toBe(false);
      expect(
        (await created.app.inject({ method: 'GET', url: `/api/client/media/${photoM}` })).statusCode
      ).toBe(404);
    } finally {
      created.ctx.db
        .prepare(`UPDATE submissions SET guest_public_visible = 0 WHERE id = ?`)
        .run(pM.submissionId);
    }

    // 2. autoMarkPaired: false does NOT mark guests paired
    const pNoAuto1 = await createGuest(mmAQr, mmAToken, {
      fullName: '王不自动一',
      gender: 'male',
      birthYear: 1992,
      phone: '13894000004',
      city: '宁波',
      guestPublicVisible: true,
    });
    const pNoAuto2 = await createGuest(mmAQr, mmAToken, {
      fullName: '冯不自动二',
      gender: 'female',
      birthYear: 1995,
      phone: '13894000005',
      city: '宁波',
      guestPublicVisible: true,
    });
    const noAutoPairRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        fromSubmissionId: pNoAuto1.submissionId,
        toSubmissionId: pNoAuto2.submissionId,
        status: 'completed',
        autoMarkPaired: false,
        autoCelebration: false,
      },
    });
    expect(noAutoPairRes.statusCode).toBe(201);
    const detNoAuto = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(detNoAuto.json().isPaired).toBe(false);
    expect(detNoAuto.json().guestPublicVisible).toBe(true);

    // 3. Manual toggle isPaired=true forces unlist & rejects guestPublicVisible=true with 400 ALREADY_PAIRED
    const manualPhoto = await uploadShowcasePhoto(mmAToken, pNoAuto1.submissionId);
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isFeatured: true },
    });

    const manualPair = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isPaired: true },
    });
    expect(manualPair.statusCode).toBe(200);
    expect(manualPair.json().item.isPaired).toBe(true);
    expect(manualPair.json().item.pairedAt.length).toBeGreaterThan(10);
    expect(manualPair.json().item.guestPublicVisible).toBe(false);
    expect(manualPair.json().item.isFeatured).toBe(false);
    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${manualPhoto}` }))
        .statusCode
    ).toBe(404);

    // Attempting to publish paired guest -> 400 ALREADY_PAIRED!
    const rejectRepub = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { guestPublicVisible: true },
    });
    expect(rejectRepub.statusCode).toBe(400);
    expect(rejectRepub.json().code).toBe('ALREADY_PAIRED');

    // Attempting simultaneous { isPaired: true, guestPublicVisible: true } on single guest -> 400 ALREADY_PAIRED!
    const rejectBoth = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto2.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isPaired: true, guestPublicVisible: true },
    });
    expect(rejectBoth.statusCode).toBe(400);
    expect(rejectBoth.json().code).toBe('ALREADY_PAIRED');

    // 4. batch-publish skips paired guests cleanly!
    const batchPub = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/batch-publish',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        submissionIds: [pNoAuto1.submissionId, pNoAuto2.submissionId],
        visible: true,
      },
    });
    expect(batchPub.statusCode).toBe(200);
    expect(batchPub.json()).toMatchObject({
      ok: true,
      updatedCount: 1,
      skippedCount: 1,
      updatedIds: [pNoAuto2.submissionId],
    });

    // 5. Manual un-pair { isPaired: false } clears pairedAt and stays unlisted until explicitly published!
    const unpairRes = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isPaired: false },
    });
    expect(unpairRes.statusCode).toBe(200);
    expect(unpairRes.json().item.isPaired).toBe(false);
    expect(unpairRes.json().item.pairedAt).toBe('');
    expect(unpairRes.json().item.guestPublicVisible).toBe(false);

    // After un-pairing, guest CAN be published again cleanly
    const repubOk = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pNoAuto1.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { guestPublicVisible: true },
    });
    expect(repubOk.statusCode).toBe(200);
    expect(repubOk.json().item.guestPublicVisible).toBe(true);
    expect(
      (await created.app.inject({ method: 'GET', url: `/api/client/media/${manualPhoto}` }))
        .statusCode
    ).toBe(200);

    // 6. Admin export ZIP succeeds with the new 是否脱单 column
    const exportRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export?includePhotos=false',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.rawPayload.includes(Buffer.from('customers.xlsx'))).toBe(true);
  });

  it('V2.4.1 Unified Single Pairing Record per Couple: reverse match dedupe + auto-close, manual internal/external pair & unpair, 409 conflicts, admin delete ?restoreSingle=true, and dashboard pairedCoupleCount', async () => {
    // Ensure celebrations banner is enabled for public assertions in this test
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/celebrations/config',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { enabled: true, limit: 50, mode: 'continuous', sortMode: 'auto_first' },
    });

    // === Scenario 1: Reverse match requests (A -> B and B -> A) ===
    const revA = await createGuest(mmAQr, mmAToken, {
      fullName: '韩无向男',
      gender: 'male',
      birthYear: 1992,
      phone: '13895000001',
      city: '苏州',
      guestPublicVisible: true,
      clientPassword: 'RevPassA24',
    });
    const revB = await createGuest(mmBQr, mmBToken, {
      fullName: '沈无向女',
      gender: 'female',
      birthYear: 1995,
      phone: '13895000002',
      city: '苏州',
      guestPublicVisible: true,
      clientPassword: 'RevPassB24',
    });

    const reqAB = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { fromSubmissionId: revA.submissionId, toSubmissionId: revB.submissionId, status: 'meetup' },
    });
    expect(reqAB.statusCode).toBe(201);
    const reqABId = Number(reqAB.json().item.id);

    const reqBA = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { fromSubmissionId: revB.submissionId, toSubmissionId: revA.submissionId, status: 'agreed' },
    });
    expect(reqBA.statusCode).toBe(201);
    const reqBAId = Number(reqBA.json().item.id);

    // Completing A -> B creates ONLY 1 success_stories row, auto-closes B -> A, marks BOTH paired with SAME pairedStoryId!
    const compAB = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${reqABId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'completed', matchmakerReply: '双方牵手成功！' },
    });
    expect(compAB.statusCode).toBe(200);

    // Verify B -> A was auto-closed with a progress log entry!
    const listB = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    const closedBA = (listB.json().items as StaffMatchRequestItem[]).find((r) => r.id === reqBAId)!;
    expect(closedBA.status).toBe('closed');
    expect(closedBA.matchmakerReply).toContain('另一条牵线单牵手成功');
    expect(closedBA.progressLogs[0].status).toBe('closed');

    // Verify BOTH revA and revB share the exact same pairedStoryId and have opposite partner code & label!
    const detA = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${revA.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    const detB = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${revB.submissionId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(detA.json().isPaired).toBe(true);
    expect(detB.json().isPaired).toBe(true);
    expect(detA.json().pairedStoryId).toBeGreaterThan(0);
    expect(detA.json().pairedStoryId).toBe(detB.json().pairedStoryId);
    expect(detA.json().pairedPartnerCode).toBe(revB.guestCode);
    expect(detA.json().pairedPartnerLabel).toBe(`${revB.guestCode} 95年 · 沈女士`);
    expect(detB.json().pairedPartnerCode).toBe(revA.guestCode);
    expect(detB.json().pairedPartnerLabel).toBe(`${revA.guestCode} 92年 · 韩先生`);

    // Verify /api/client/me returns desensitized pairedPartnerLabel for BOTH revA and revB!
    const meA = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${revA.clientToken}` },
    });
    const meB = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${revB.clientToken}` },
    });
    expect(meA.json().profile.pairedPartnerLabel).toBe(`${revB.guestCode} 95年 · 沈女士`);
    expect(meB.json().profile.pairedPartnerLabel).toBe(`${revA.guestCode} 92年 · 韩先生`);

    // Even if reverse B -> A is later updated to 'completed', success_stories STILL has ONLY 1 row for (revA, revB)!
    const compBA = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/match-requests/${reqBAId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'completed' },
    });
    expect(compBA.statusCode).toBe(200);

    const adminCelAfterRev = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const revStories = (adminCelAfterRev.json().items as SuccessStoryItem[]).filter(
      (s) =>
        (s.guestASubmissionId === revA.submissionId && s.guestBSubmissionId === revB.submissionId) ||
        (s.guestASubmissionId === revB.submissionId && s.guestBSubmissionId === revA.submissionId)
    );
    expect(revStories).toHaveLength(1);
    expect(revStories[0].pairType).toBe('couple');
    expect(revStories[0].guestACode).toBe(revA.guestCode);
    expect(revStories[0].guestBCode).toBe(revB.guestCode);

    // Public /api/client/celebrations NEVER exposes internal guestASubmissionId / guestBSubmissionId!
    const pubCel = await created.app.inject({ method: 'GET', url: '/api/client/celebrations' });
    expect(pubCel.statusCode).toBe(200);
    for (const pubItem of pubCel.json().items as Record<string, unknown>[]) {
      expect(pubItem).not.toHaveProperty('guestASubmissionId');
      expect(pubItem).not.toHaveProperty('guestBSubmissionId');
    }

    // === Scenario 2 & 3: Manual Internal Pair, 409 Conflict, and Unpair ===
    const manA = await createGuest(mmAQr, mmAToken, {
      fullName: '徐手动男',
      gender: 'male',
      birthYear: 1991,
      phone: '13895000003',
      city: '苏州',
      guestPublicVisible: true,
      clientPassword: 'ManPassA24',
    });
    const manB = await createGuest(mmBQr, mmBToken, {
      fullName: '朱手动女',
      gender: 'female',
      birthYear: 1994,
      phone: '13895000004',
      city: '苏州',
      guestPublicVisible: true,
      clientPassword: 'ManPassB24',
    });
    const thirdC = await createGuest(mmAQr, mmAToken, {
      fullName: '秦第三者',
      gender: 'female',
      birthYear: 1996,
      phone: '13895000005',
      city: '苏州',
      guestPublicVisible: true,
    });

    // Cross-matchmaker 403 on POST /api/matchmaker/submissions/:id/pair
    const crossPair = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${manB.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'internal', partnerGuestCode: manA.guestCode },
    });
    expect(crossPair.statusCode).toBe(403);

    // Self-pair 400
    const selfPair = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${manA.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'internal', partnerGuestCode: manA.guestCode },
    });
    expect(selfPair.statusCode).toBe(400);

    // Create an open match request between manA & manB to confirm manual internal pair auto-closes it
    const openMrRes = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { fromSubmissionId: manA.submissionId, toSubmissionId: manB.submissionId, status: 'contacted' },
    });
    const openMrId = Number(openMrRes.json().item.id);

    // Matchmaker A pairs own manA with cross-matchmaker internal guest manB -> 1 unified story, BOTH marked paired & unlisted!
    const pairRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${manA.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        partnerMode: 'internal',
        partnerGuestCode: manB.guestCode,
        publishToBanner: true,
      },
    });
    expect(pairRes.statusCode).toBe(200);
    const pairBody = pairRes.json();
    expect(pairBody.ok).toBe(true);
    expect(pairBody.story.pairType).toBe('couple');
    expect(pairBody.story.guestASubmissionId).toBe(manA.submissionId);
    expect(pairBody.story.guestBSubmissionId).toBe(manB.submissionId);
    expect(pairBody.submission.isPaired).toBe(true);
    expect(pairBody.submission.guestPublicVisible).toBe(false);
    expect(pairBody.submission.pairedStoryId).toBe(pairBody.story.id);
    expect(pairBody.submission.pairedPartnerCode).toBe(manB.guestCode);
    expect(pairBody.partnerSubmission.isPaired).toBe(true);
    expect(pairBody.partnerSubmission.guestPublicVisible).toBe(false);
    expect(pairBody.partnerSubmission.pairedStoryId).toBe(pairBody.story.id);
    expect(pairBody.partnerSubmission.pairedPartnerCode).toBe(manA.guestCode);

    // Verify open match request was auto-closed
    const afterOpenMr = await created.app.inject({
      method: 'GET',
      url: `/api/admin/match-requests`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(
      (afterOpenMr.json().items as StaffMatchRequestItem[]).find((r) => r.id === openMrId)?.status
    ).toBe('closed');

    // Verify /api/client/me for manB reflects manA as partner
    const meManB = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${manB.clientToken}` },
    });
    expect(meManB.json().profile.isPaired).toBe(true);
    expect(meManB.json().profile.pairedPartnerLabel).toContain(manA.guestCode);

    // Reject pairing already-paired manA with 3rd guest thirdC -> 409 ALREADY_PAIRED
    const conflictA = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${manA.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'internal', partnerGuestCode: thirdC.guestCode },
    });
    expect(conflictA.statusCode).toBe(409);
    expect(conflictA.json().code).toBe('ALREADY_PAIRED');

    // Reject pairing single thirdC with already-paired manB -> 409 PARTNER_ALREADY_PAIRED
    const conflictB = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${thirdC.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { partnerMode: 'internal', partnerGuestCode: manB.guestCode },
    });
    expect(conflictB.statusCode).toBe(409);
    expect(conflictB.json().code).toBe('PARTNER_ALREADY_PAIRED');

    // Unpair manA -> deletes the 1 unified story and restores BOTH manA and manB to single (still unlisted!)
    const unpairRes = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${manA.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(unpairRes.statusCode).toBe(200);
    expect(unpairRes.json().ok).toBe(true);
    expect(unpairRes.json().deletedStoryId).toBe(pairBody.story.id);
    expect(new Set(unpairRes.json().restoredSubmissionIds)).toEqual(
      new Set([manA.submissionId, manB.submissionId])
    );
    expect(unpairRes.json().submission.isPaired).toBe(false);
    expect(unpairRes.json().submission.pairedStoryId).toBeNull();
    expect(unpairRes.json().submission.pairedPartnerCode).toBe('');
    expect(unpairRes.json().submission.guestPublicVisible).toBe(false);

    const detManBAfterUnpair = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${manB.submissionId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(detManBAfterUnpair.json().isPaired).toBe(false);
    expect(detManBAfterUnpair.json().pairedStoryId).toBeNull();
    expect(detManBAfterUnpair.json().guestPublicVisible).toBe(false);

    // === Scenario 4: External/Offline Pairing with publishToBanner: false ===
    const extRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${thirdC.submissionId}/pair`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        partnerMode: 'external',
        partnerLabel: '线下相亲角李先生',
        publishToBanner: false,
      },
    });
    expect(extRes.statusCode).toBe(200);
    const extBody = extRes.json();
    expect(extBody.story.pairType).toBe('solo');
    expect(extBody.story.isVisible).toBe(false);
    expect(extBody.story.guestBLabel).toBe('线下相亲角李先生');
    expect(extBody.partnerSubmission).toBeNull();
    expect(extBody.submission.isPaired).toBe(true);
    expect(extBody.submission.guestPublicVisible).toBe(false);
    expect(extBody.submission.pairedPartnerLabel).toBe('线下相亲角李先生');

    // Hidden solo archive MUST NOT leak to public /api/client/celebrations!
    const pubAfterExt = await created.app.inject({ method: 'GET', url: '/api/client/celebrations' });
    expect(
      (pubAfterExt.json().items as SuccessStoryItem[]).some((s) => s.id === extBody.story.id)
    ).toBe(false);

    // === Scenario 5: Admin POST /api/admin/celebrations with codes & DELETE ?restoreSingle=true + Dashboard pairedCoupleCount ===
    const adminCreateCouple = await created.app.inject({
      method: 'POST',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        guestACode: manA.guestCode,
        guestBCode: manB.guestCode,
        message: '管理员线下补录：徐先生与朱女士牵手成功！',
        markGuestsPaired: true,
      },
    });
    expect(adminCreateCouple.statusCode).toBe(201);
    const adminStoryId = Number(adminCreateCouple.json().item.id);
    expect(adminCreateCouple.json().item.pairType).toBe('couple');

    // Both manA and manB marked paired!
    const detManAPairedByAdmin = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${manA.submissionId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(detManAPairedByAdmin.json().isPaired).toBe(true);
    expect(detManAPairedByAdmin.json().pairedStoryId).toBe(adminStoryId);

    // Verify Admin Dashboard summary.pairedCoupleCount matches total rows in success_stories!
    const dashBeforeDel = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const adminAllStories = await created.app.inject({
      method: 'GET',
      url: '/api/admin/celebrations',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashBeforeDel.json().summary.pairedCoupleCount).toBe(
      (adminAllStories.json().items as SuccessStoryItem[]).length
    );

    // Admin DELETE /api/admin/celebrations/:id?restoreSingle=true restores BOTH manA and manB to single!
    const delRestore = await created.app.inject({
      method: 'DELETE',
      url: `/api/admin/celebrations/${adminStoryId}?restoreSingle=true`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delRestore.statusCode).toBe(200);
    expect(delRestore.json().ok).toBe(true);
    expect(new Set(delRestore.json().restoredSubmissionIds)).toEqual(
      new Set([manA.submissionId, manB.submissionId])
    );

    for (const sid of [manA.submissionId, manB.submissionId]) {
      const detAfterDel = await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${sid}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(detAfterDel.json().isPaired).toBe(false);
      expect(detAfterDel.json().pairedStoryId).toBeNull();
    }
  });
});
