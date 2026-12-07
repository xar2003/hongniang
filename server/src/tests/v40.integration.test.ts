import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import type {
  AdminDashboardResponse,
  ClientSelfProfile,
  MatchmakerOverview,
  MembershipLogItem,
  PublicGuestCard,
  PublicGuestShareCardResponse,
  RecommendationCandidate,
  SubmissionItem,
  SubmissionMembershipResponse,
} from '../types.js';
import { buildDailyDigestSnapshot, buildDailyDigestWebhookBody } from '../utils/webhook.js';

describe('Hongniang V4.0 Idempotent Live SQLite Migration (V3.1 -> V4.0)', () => {
  it('adds 6 member_* columns on submissions and membership_logs table without losing rows and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v31-to-v40-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Pre-V4.0 schema WITHOUT member_* columns and WITHOUT membership_logs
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
          paired_story_id INTEGER DEFAULT NULL,
          is_slimmed INTEGER NOT NULL DEFAULT 0,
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
        CREATE TABLE match_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
          is_mutual INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
          matchmaker_reply TEXT NOT NULL DEFAULT '',
          is_deleted INTEGER NOT NULL DEFAULT 0,
          deleted_at TEXT NOT NULL DEFAULT '',
          deleted_by_user_id INTEGER DEFAULT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE success_stories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_request_id INTEGER UNIQUE REFERENCES match_requests(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('auto', 'manual')),
          message TEXT NOT NULL,
          guest_a_label TEXT NOT NULL DEFAULT '',
          guest_b_label TEXT NOT NULL DEFAULT '',
          guest_a_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          guest_b_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
          pair_key TEXT NOT NULL DEFAULT '',
          matchmaker_name TEXT NOT NULL DEFAULT '',
          celebrated_date TEXT NOT NULL DEFAULT '',
          is_visible INTEGER NOT NULL DEFAULT 1,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      const now = '2026-06-01T00:00:00.000Z';
      oldDb
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES ('admin', 'hash', 'admin', '总管理员', '', 'ADM00001', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);

      oldDb
        .prepare(
          `INSERT INTO submissions (
             guest_code, owner_matchmaker_id, source_matchmaker_id, status, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash, created_at, updated_at
           ) VALUES ('FC-MIG401', 1, 1, 'verified', '2026-12-01T00:00:00.000Z',
             '老客户张三', 'male', 'enc', '138****0001', 'h1', ?, ?)`
        )
        .run(now, now);

      oldDb.close();

      const cfg = createConfig({
        nodeEnv: 'test',
        dataDir: migDir,
        dbPath,
        uploadsDir: path.join(migDir, 'uploads'),
        bcryptRounds: 4,
      });

      const migratedDb = await initDatabase(cfg);
      // Idempotency: run migrations a second time
      runMigrations(migratedDb);

      const subCols = (
        migratedDb.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>
      ).map((r) => r.name);

      expect(subCols).toContain('member_tier');
      expect(subCols).toContain('member_started_at');
      expect(subCols).toContain('member_expires_at');
      expect(subCols).toContain('member_quota_total');
      expect(subCols).toContain('member_quota_used');
      expect(subCols).toContain('member_note');

      const existingSub = migratedDb
        .prepare(
          `SELECT full_name, member_tier, member_expires_at, member_quota_total, member_quota_used, member_note
           FROM submissions WHERE guest_code = 'FC-MIG401'`
        )
        .get() as {
        full_name: string;
        member_tier: string;
        member_expires_at: string;
        member_quota_total: number;
        member_quota_used: number;
        member_note: string;
      };
      expect(existingSub.full_name).toBe('老客户张三');
      expect(existingSub.member_tier).toBe('free');
      expect(existingSub.member_expires_at).toBe('');
      expect(Number(existingSub.member_quota_total)).toBe(0);
      expect(Number(existingSub.member_quota_used)).toBe(0);
      expect(existingSub.member_note).toBe('');

      const tables = (
        migratedDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((r) => r.name);
      expect(tables).toContain('membership_logs');

      const indexes = (
        migratedDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
          .all() as Array<{ name: string }>
      ).map((r) => r.name);
      expect(indexes).toContain('idx_membership_logs_submission');
      expect(indexes).toContain('idx_submissions_member_tier_expires');

      migratedDb.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V4.0 VIP Membership, Quota & Expiration/Renewal End-to-End Integration', () => {
  let tmpDir: string;
  let created: CreatedApp;

  let adminToken = '';
  let mmAToken = '';
  let mmBToken = '';
  let mmAQr = '';
  let mmBQr = '';

  const solveCaptcha = async (
    endpoint: '/api/auth/captcha' | '/api/public/captcha'
  ): Promise<{ captchaId: string; captchaCode: string }> => {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const { captchaId } = res.json() as { captchaId: string };
    const code = created.ctx.captcha.getCodeForTest(captchaId);
    expect(code).toBeTruthy();
    return { captchaId, captchaCode: code! };
  };

  const loginStaff = async (username: string, password: string): Promise<string> => {
    const cap = await solveCaptcha('/api/auth/captcha');
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password, ...cap },
    });
    expect(res.statusCode).toBe(200);
    return (res.json() as { token: string }).token;
  };

  const getCaptcha = async (): Promise<{ captchaId: string; captchaCode: string }> => {
    return solveCaptcha('/api/public/captcha');
  };

  const submitClient = async (
    qrCode: string,
    opts: {
      fullName: string;
      gender: 'male' | 'female';
      phone: string;
      birthYear?: number;
      city?: string;
      education?: string;
      clientPassword?: string;
    }
  ): Promise<{ submissionId: number; guestCode: string; clientToken?: string }> => {
    const { captchaId, captchaCode } = await getCaptcha();
    const res = await created.app.inject({
      method: 'POST',
      url: `/api/public/submit/${qrCode}`,
      payload: {
        captchaId,
        captchaCode,
        privacyAccepted: true,
        fullName: opts.fullName,
        gender: opts.gender,
        phone: opts.phone,
        birthYear: opts.birthYear ?? 1995,
        city: opts.city ?? '杭州市',
        education: opts.education ?? '本科',
        ...(opts.clientPassword ? { clientPassword: opts.clientPassword } : {}),
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { submissionId: number; guestCode: string; clientToken?: string };
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v40-int-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'data', 'hongniang.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      jwtSecret: 'test-jwt-secret-v40',
      dataEncryptionKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      dataHashPepper: 'test-pepper-v40',
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff('admin', 'AdminPassword123!');

    const mmARes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'mm_vip_a', displayName: '红娘甲', password: 'Password123!' },
    });
    expect(mmARes.statusCode).toBe(201);
    mmAQr = (mmARes.json() as { user: { qrCode: string } }).user.qrCode;
    mmAToken = await loginStaff('mm_vip_a', 'Password123!');

    const mmBRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'mm_vip_b', displayName: '红娘乙', password: 'Password123!' },
    });
    expect(mmBRes.statusCode).toBe(201);
    mmBQr = (mmBRes.json() as { user: { qrCode: string } }).user.qrCode;
    mmBToken = await loginStaff('mm_vip_b', 'Password123!');
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('supports activate, renew, upgrade, adjust_quota, consume_quota (+ QUOTA_EXHAUSTED), cancel, and full membership_logs + ownership_logs audit trail', async () => {
    const client = await submitClient(mmAQr, {
      fullName: '林致远',
      gender: 'male',
      phone: '13910000001',
      clientPassword: 'ClientPass123!',
    });

    // 1. Activate vip_quarter (default 90 days) with quota 3 & ¥1999.5
    const actRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_quarter',
        quotaTotal: 3,
        amountYuan: 1999.5,
        note: '线下微信转账开通季度VIP',
      },
    });
    expect(actRes.statusCode).toBe(200);
    const actBody = actRes.json() as {
      ok: true;
      submission: SubmissionItem;
      log: MembershipLogItem;
    };
    expect(actBody.submission.memberTier).toBe('vip_quarter');
    expect(actBody.submission.memberStatus).toBe('active');
    expect(actBody.submission.memberDaysLeft).toBeGreaterThanOrEqual(89);
    expect(actBody.submission.memberDaysLeft).toBeLessThanOrEqual(91);
    expect(actBody.submission.memberQuotaTotal).toBe(3);
    expect(actBody.submission.memberQuotaUsed).toBe(0);
    expect(actBody.submission.memberNote).toBe('线下微信转账开通季度VIP');
    expect(actBody.log.action).toBe('activate');
    expect(actBody.log.prevTier).toBe('free');
    expect(actBody.log.nextTier).toBe('vip_quarter');
    expect(actBody.log.deltaDays).toBe(90);
    expect(actBody.log.deltaQuota).toBe(3);
    expect(actBody.log.amountYuan).toBe(1999.5);

    const expiryAfterActivate = Date.parse(actBody.submission.memberExpiresAt);

    // 2. Renew (+30 days, +2 quota, ¥500) -> extends from EXISTING expiry
    const renRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        action: 'renew',
        addDays: 30,
        deltaQuota: 2,
        amountYuan: 500,
        note: '活动加赠30天',
      },
    });
    expect(renRes.statusCode).toBe(200);
    const renBody = renRes.json() as { submission: SubmissionItem; log: MembershipLogItem };
    const expiryAfterRenew = Date.parse(renBody.submission.memberExpiresAt);
    expect(Math.round((expiryAfterRenew - expiryAfterActivate) / 86_400_000)).toBe(30);
    expect(renBody.submission.memberQuotaTotal).toBe(5);
    expect(renBody.log.deltaDays).toBe(30);
    expect(renBody.log.deltaQuota).toBe(2);
    expect(renBody.log.amountYuan).toBe(500);

    // 3. Upgrade to vip_year (default 365 days)
    const upgRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'upgrade',
        tier: 'vip_year',
        amountYuan: 2888,
        note: '补差价升级年度VIP',
      },
    });
    expect(upgRes.statusCode).toBe(200);
    const upgBody = upgRes.json() as { submission: SubmissionItem; log: MembershipLogItem };
    expect(upgBody.submission.memberTier).toBe('vip_year');
    expect(upgBody.submission.memberStatus).toBe('active');
    expect(upgBody.submission.memberDaysLeft).toBeGreaterThanOrEqual(364);
    expect(upgBody.log.prevTier).toBe('vip_quarter');
    expect(upgBody.log.nextTier).toBe('vip_year');

    // 4. Adjust quota down to 2
    const adjRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'adjust_quota', quotaTotal: 2, note: '协议调整总次数为2次' },
    });
    expect(adjRes.statusCode).toBe(200);
    expect((adjRes.json() as { submission: SubmissionItem }).submission.memberQuotaTotal).toBe(2);

    // 5. Consume quota twice, then 3rd time returns 400 QUOTA_EXHAUSTED
    const c1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'consume_quota', note: '第一次线下约见核销' },
    });
    expect(c1.statusCode).toBe(200);
    expect((c1.json() as { submission: SubmissionItem }).submission.memberQuotaUsed).toBe(1);

    const c2 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'consume_quota', note: '第二次线下约见核销' },
    });
    expect(c2.statusCode).toBe(200);
    expect((c2.json() as { submission: SubmissionItem }).submission.memberQuotaUsed).toBe(2);

    const c3 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { action: 'consume_quota' },
    });
    expect(c3.statusCode).toBe(400);
    expect((c3.json() as { code: string; error: string }).code).toBe('QUOTA_EXHAUSTED');
    expect((c3.json() as { error: string }).error).toContain('牵线次数已用完');

    // 6. GET membership history (newest first) + audit log trail
    const histRes = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(histRes.statusCode).toBe(200);
    const hist = histRes.json() as SubmissionMembershipResponse;
    expect(hist.logs.length).toBe(6);
    expect(hist.logs[0].action).toBe('consume_quota');
    expect(hist.logs[hist.logs.length - 1].action).toBe('activate');

    const auditRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/audit-logs?action=update_membership',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(auditRes.statusCode).toBe(200);
    expect((auditRes.json() as { total: number }).total).toBeGreaterThanOrEqual(6);

    // 7. Cancel membership -> resets back to free & zero quota
    const cancelRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.submissionId}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'cancel', note: '客户申请退费解约' },
    });
    expect(cancelRes.statusCode).toBe(200);
    const cancelBody = cancelRes.json() as { submission: SubmissionItem };
    expect(cancelBody.submission.memberTier).toBe('free');
    expect(cancelBody.submission.memberStatus).toBe('free');
    expect(cancelBody.submission.memberExpiresAt).toBe('');
    expect(cancelBody.submission.memberQuotaTotal).toBe(0);
    expect(cancelBody.submission.memberQuotaUsed).toBe(0);
  });

  it('enforces strict matchmaker cross-owner RBAC isolation (403 on other matchmaker clients)', async () => {
    const clientA = await submitClient(mmAQr, {
      fullName: '陈明轩',
      gender: 'male',
      phone: '13910000010',
    });

    const getForbidden = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${clientA.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(getForbidden.statusCode).toBe(403);

    const postForbidden = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${clientA.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { action: 'activate', tier: 'vip_quarter' },
    });
    expect(postForbidden.statusCode).toBe(403);

    // Admin has global access
    const adminGet = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${clientA.submissionId}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminGet.statusCode).toBe(200);
  });

  it('enforces priority ordering (active VIP -> active free -> expired protection -> expired VIP -> paired -> invalid) and ?memberFilter= filters', async () => {
    // Use matchmaker B exclusively for a clean isolated list
    const subInvalid = await submitClient(mmBQr, {
      fullName: '排序无效',
      gender: 'female',
      phone: '13920000001',
    });
    const subPaired = await submitClient(mmBQr, {
      fullName: '排序脱单',
      gender: 'female',
      phone: '13920000002',
    });
    const subExpiredVip = await submitClient(mmBQr, {
      fullName: '排序过期会员',
      gender: 'female',
      phone: '13920000003',
    });
    const subExpiredLock = await submitClient(mmBQr, {
      fullName: '排序过期保护',
      gender: 'female',
      phone: '13920000004',
    });
    const subActiveFree = await submitClient(mmBQr, {
      fullName: '排序活跃免费',
      gender: 'female',
      phone: '13920000005',
    });
    const subActiveVip = await submitClient(mmBQr, {
      fullName: '排序活跃会员',
      gender: 'female',
      phone: '13920000006',
    });
    const subExpiringVip = await submitClient(mmBQr, {
      fullName: '排序将过期会员',
      gender: 'female',
      phone: '13920000007',
    });

    const pastIso = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const soonIso = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const futureIso = new Date(Date.now() + 60 * 86_400_000).toISOString();

    // Mark statuses directly / via API
    created.ctx.db
      .prepare(`UPDATE submissions SET status = 'invalid' WHERE id = ?`)
      .run(subInvalid.submissionId);
    created.ctx.db
      .prepare(`UPDATE submissions SET is_paired = 1, paired_at = ? WHERE id = ?`)
      .run(pastIso, subPaired.submissionId);
    created.ctx.db
      .prepare(`UPDATE submissions SET locked_until = ? WHERE id = ?`)
      .run(pastIso, subExpiredLock.submissionId);

    // Activate expired VIP (with past expiresAt)
    const expVipRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${subExpiredVip.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { action: 'activate', tier: 'vip_quarter', expiresAt: pastIso, amountYuan: 999 },
    });
    expect(expVipRes.statusCode).toBe(200);
    expect((expVipRes.json() as { submission: SubmissionItem }).submission.memberStatus).toBe('expired');
    expect((expVipRes.json() as { submission: SubmissionItem }).submission.memberDaysLeft).toBeLessThan(0);

    // Activate active VIP (60d)
    await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${subActiveVip.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { action: 'activate', tier: 'vip_exclusive', expiresAt: futureIso, amountYuan: 3999 },
    });

    // Activate expiring soon VIP (3d)
    const soonRes = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${subExpiringVip.submissionId}/membership`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { action: 'activate', tier: 'vip_quarter', expiresAt: soonIso, amountYuan: 1200 },
    });
    expect(soonRes.statusCode).toBe(200);
    expect((soonRes.json() as { submission: SubmissionItem }).submission.memberStatus).toBe('expiring_soon');

    // Verify exact default sort order on matchmaker B's list
    const listRes = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/submissions?pageSize=20',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const orderedIds = (listRes.json() as { items: SubmissionItem[] }).items.map((x) => x.id);

    // First two MUST be active VIPs (subActiveVip & subExpiringVip)
    expect(orderedIds.slice(0, 2).sort()).toEqual(
      [subActiveVip.submissionId, subExpiringVip.submissionId].sort()
    );
    // Then active free -> expired lock -> expired VIP -> paired -> invalid
    expect(orderedIds.slice(2)).toEqual([
      subActiveFree.submissionId,
      subExpiredLock.submissionId,
      subExpiredVip.submissionId,
      subPaired.submissionId,
      subInvalid.submissionId,
    ]);

    // Verify ?memberFilter=active | expiring | expired | free
    const activeOnly = (
      (
        await created.app.inject({
          method: 'GET',
          url: '/api/matchmaker/submissions?memberFilter=active',
          headers: { authorization: `Bearer ${mmBToken}` },
        })
      ).json() as { items: SubmissionItem[] }
    ).items.map((x) => x.id);
    expect(activeOnly.sort()).toEqual(
      [subActiveVip.submissionId, subExpiringVip.submissionId].sort()
    );

    const expiringOnly = (
      (
        await created.app.inject({
          method: 'GET',
          url: '/api/matchmaker/submissions?memberFilter=expiring',
          headers: { authorization: `Bearer ${mmBToken}` },
        })
      ).json() as { items: SubmissionItem[] }
    ).items.map((x) => x.id);
    expect(expiringOnly).toEqual([subExpiringVip.submissionId]);

    const expiredOnly = (
      (
        await created.app.inject({
          method: 'GET',
          url: '/api/matchmaker/submissions?memberFilter=expired',
          headers: { authorization: `Bearer ${mmBToken}` },
        })
      ).json() as { items: SubmissionItem[] }
    ).items.map((x) => x.id);
    expect(expiredOnly).toEqual([subExpiredVip.submissionId]);

    const freeOnly = (
      (
        await created.app.inject({
          method: 'GET',
          url: '/api/matchmaker/submissions?memberFilter=free',
          headers: { authorization: `Bearer ${mmBToken}` },
        })
      ).json() as { items: SubmissionItem[] }
    ).items.map((x) => x.id);
    expect(freeOnly).toContain(subActiveFree.submissionId);
    expect(freeOnly).toContain(subExpiredLock.submissionId);
    expect(freeOnly).not.toContain(subActiveVip.submissionId);
    expect(freeOnly).not.toContain(subExpiredVip.submissionId);
    expect(freeOnly).not.toContain(subInvalid.submissionId);

    // Matchmaker B overview VIP counters
    const ovRes = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(ovRes.statusCode).toBe(200);
    const ov = ovRes.json() as MatchmakerOverview;
    expect(ov.activeVipCount).toBe(2);
    expect(ov.memberExpiringSoonCount).toBe(1);
    expect(ov.expiredVipCount).toBe(1);
  });

  it('shows active VIP badges & post-featured sort on Square/ShareCard, hides expired VIP badge immediately, boosts recommendations, and exposes member state in /api/client/me', async () => {
    const viewer = await submitClient(mmAQr, {
      fullName: '周景行',
      gender: 'male',
      phone: '13930000001',
      birthYear: 1986,
      city: '南京市',
      education: '本科',
      clientPassword: 'ViewerPass123!',
    });

    const featuredFree = await submitClient(mmAQr, {
      fullName: '精选普通女',
      gender: 'female',
      phone: '13930000002',
      birthYear: 1995,
      city: '杭州市',
      education: '本科',
    });

    const activeVipGirl = await submitClient(mmAQr, {
      fullName: '活跃贵宾女',
      gender: 'female',
      phone: '13930000003',
      birthYear: 1995,
      city: '杭州市',
      education: '本科',
      clientPassword: 'VipGirlPass123!',
    });

    const expiredVipGirl = await submitClient(mmAQr, {
      fullName: '过期贵宾女',
      gender: 'female',
      phone: '13930000004',
      birthYear: 1995,
      city: '杭州市',
      education: '本科',
    });

    const newerFreeGirl = await submitClient(mmAQr, {
      fullName: '最新普通女',
      gender: 'female',
      phone: '13930000005',
      birthYear: 1995,
      city: '杭州市',
      education: '本科',
    });

    // Publish all 4 female guests; only featuredFree is featured
    await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${featuredFree.submissionId}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { guestPublicVisible: true, isFeatured: true },
    });
    for (const sid of [activeVipGirl.submissionId, expiredVipGirl.submissionId, newerFreeGirl.submissionId]) {
      await created.app.inject({
        method: 'PUT',
        url: `/api/admin/submissions/${sid}/profile`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { guestPublicVisible: true, isFeatured: false },
      });
    }

    // Activate activeVipGirl (vip_year, 100d, quota 6) & expiredVipGirl (past expiry)
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${activeVipGirl.submissionId}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_year',
        addDays: 100,
        quotaTotal: 6,
        amountYuan: 1680,
        note: '年度尊享',
      },
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${expiredVipGirl.submissionId}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_quarter',
        expiresAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      },
    });

    // 1. Square list order: featuredFree first, then activeVipGirl (ahead of newerFreeGirl & expiredVipGirl!)
    const sqRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?gender=female&pageSize=20',
      headers: { authorization: `Bearer ${viewer.clientToken}` },
    });
    expect(sqRes.statusCode).toBe(200);
    const cards = (sqRes.json() as { items: PublicGuestCard[] }).items;
    const codes = cards.map((c) => c.guestCode);
    expect(codes.indexOf(featuredFree.guestCode)).toBeLessThan(codes.indexOf(activeVipGirl.guestCode));
    expect(codes.indexOf(activeVipGirl.guestCode)).toBeLessThan(codes.indexOf(newerFreeGirl.guestCode));
    expect(codes.indexOf(activeVipGirl.guestCode)).toBeLessThan(codes.indexOf(expiredVipGirl.guestCode));

    const vipCard = cards.find((c) => c.guestCode === activeVipGirl.guestCode)!;
    const expCard = cards.find((c) => c.guestCode === expiredVipGirl.guestCode)!;
    expect(vipCard.isVip).toBe(true);
    expect(vipCard.memberTierLabel).toBe('年度 VIP');
    expect(expCard.isVip).toBe(false);
    expect(expCard.memberTierLabel).toBe('');

    // 2. Public Share Card reflects active VIP badge & hides expired VIP badge
    const shareActive = (
      await created.app.inject({ method: 'GET', url: `/api/client/card/${activeVipGirl.guestCode}` })
    ).json() as PublicGuestShareCardResponse;
    expect(shareActive.guest.isVip).toBe(true);
    expect(shareActive.guest.memberTierLabel).toBe('年度 VIP');

    const shareExpired = (
      await created.app.inject({ method: 'GET', url: `/api/client/card/${expiredVipGirl.guestCode}` })
    ).json() as PublicGuestShareCardResponse;
    expect(shareExpired.guest.isVip).toBe(false);
    expect(shareExpired.guest.memberTierLabel).toBe('');

    // 3. /api/client/me exposes client's own membership fields
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${activeVipGirl.clientToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meProfile = (meRes.json() as { profile: ClientSelfProfile }).profile;
    expect(meProfile.memberTier).toBe('vip_year');
    expect(meProfile.memberStatus).toBe('active');
    expect(meProfile.memberDaysLeft).toBeGreaterThanOrEqual(99);
    expect(meProfile.memberQuotaTotal).toBe(6);
    expect(meProfile.memberQuotaUsed).toBe(0);
    expect(meProfile.memberNote).toBe('年度尊享');

    // 4. Smart Recommendations gives active VIP +4 boost & '尊享 VIP 会员' reason (expired VIP gets none)
    const recRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${viewer.submissionId}/recommendations`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(recRes.statusCode).toBe(200);
    const recs = (recRes.json() as { items: RecommendationCandidate[] }).items;
    const recVip = recs.find((r) => r.id === activeVipGirl.submissionId)!;
    const recExp = recs.find((r) => r.id === expiredVipGirl.submissionId)!;
    expect(recVip.matchReasons).toContain('尊享 VIP 会员');
    expect(recExp.matchReasons).not.toContain('尊享 VIP 会员');
    expect(recVip.matchScore).toBeGreaterThan(recExp.matchScore);
    expect(recVip.matchScore).toBeLessThanOrEqual(99);
  });

  it('aggregates VIP stats & membershipRevenueAmount on Admin Dashboard, includes memberExpiringSoonCount in Daily Digest, and exports Excel cleanly', async () => {
    const dashRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/dashboard',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json() as AdminDashboardResponse;
    // Active VIPs: subActiveVip + subExpiringVip + activeVipGirl = 3
    expect(dash.summary.activeVipCount).toBe(3);
    // Expiring within 7 days: subExpiringVip = 1
    expect(dash.summary.memberExpiringSoonCount).toBe(1);
    // Expired VIPs: subExpiredVip + expiredVipGirl = 2
    expect(dash.summary.expiredVipCount).toBe(2);
    // Revenue: 1999.5 + 500 + 2888 + 999 + 3999 + 1200 + 1680 = 13265.5
    expect(dash.summary.membershipRevenueAmount).toBe(13265.5);

    // Daily Digest snapshot + Webhook formatting
    const settings = getSystemSettings(created.ctx.db, created.ctx.config);
    const snap = buildDailyDigestSnapshot(created.ctx.db, created.ctx.config, settings);
    expect(snap.summary.memberExpiringSoonCount).toBe(1);

    const dingBody = buildDailyDigestWebhookBody(
      'dingtalk',
      settings.orgName,
      'http://localhost/admin/dashboard',
      snap.summary,
      snap.topDueMatchmakers
    ) as { markdown: { text: string } };
    expect(dingBody.markdown.text).toContain('VIP 7天内到期续费');

    const wecomBody = buildDailyDigestWebhookBody(
      'wecom',
      settings.orgName,
      'http://localhost/admin/dashboard',
      snap.summary,
      snap.topDueMatchmakers
    ) as { markdown: { content: string } };
    expect(wecomBody.markdown.content).toContain('VIP 7天内到期续费');

    const feishuBody = buildDailyDigestWebhookBody(
      'feishu',
      settings.orgName,
      'http://localhost/admin/dashboard',
      snap.summary,
      snap.topDueMatchmakers
    ) as { content: { text: string } };
    expect(feishuBody.content.text).toContain('VIP 7天内到期续费');

    // Admin export ZIP succeeds with the new VIP columns
    const exportRes = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export?includePhotos=false',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers['content-type']).toContain('application/zip');
    expect(exportRes.rawPayload.length).toBeGreaterThan(100);
  });
});
