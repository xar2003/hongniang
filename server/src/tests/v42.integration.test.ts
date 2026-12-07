import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import type {
  ClientBootstrapResponse,
  ClientLikesResponse,
  ClientSelfProfile,
  MembershipLogItem,
  SubmissionItem,
  SubmissionMembershipResponse,
  VipConfigResponse,
} from '../types.js';

describe('Hongniang V4.2 Idempotent Live SQLite Migration (V4.0 -> V4.2)', () => {
  it('adds member_meetup_total, member_meetup_used, and membership_logs.delta_meetup without losing rows and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v40-to-v42-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const oldDb = new DatabaseSync(dbPath);
      oldDb.exec('PRAGMA foreign_keys = ON;');

      // Pre-V4.2 schema (V4.0): has member_tier..member_note and membership_logs WITHOUT meetup columns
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
          member_tier TEXT NOT NULL DEFAULT 'free',
          member_started_at TEXT NOT NULL DEFAULT '',
          member_expires_at TEXT NOT NULL DEFAULT '',
          member_quota_total INTEGER NOT NULL DEFAULT 0,
          member_quota_used INTEGER NOT NULL DEFAULT 0,
          member_note TEXT NOT NULL DEFAULT '',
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
        CREATE TABLE membership_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
          action TEXT NOT NULL,
          prev_tier TEXT NOT NULL DEFAULT 'free',
          next_tier TEXT NOT NULL DEFAULT 'free',
          prev_expires_at TEXT NOT NULL DEFAULT '',
          next_expires_at TEXT NOT NULL DEFAULT '',
          delta_days INTEGER NOT NULL DEFAULT 0,
          delta_quota INTEGER NOT NULL DEFAULT 0,
          amount_fen INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          operator_user_id INTEGER REFERENCES users(id),
          operator_name TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);

      const now = '2026-08-01T00:00:00.000Z';
      oldDb
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES ('admin', 'h', 'admin', '老板', '', 'ADM42001', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO submissions (
             guest_code, owner_matchmaker_id, source_matchmaker_id, status, locked_until,
             full_name, gender, phone_enc, phone_masked, phone_hash,
             member_tier, member_quota_total, member_quota_used, created_at, updated_at
           ) VALUES ('FC-MIG420', 1, 1, 'verified', '2027-01-01T00:00:00.000Z',
             '旧会员甲', 'female', 'enc', '138****4200', 'h42', 'vip_year', 12, 2, ?, ?)`
        )
        .run(now, now);
      oldDb
        .prepare(
          `INSERT INTO membership_logs (
             submission_id, action, prev_tier, next_tier, delta_days, delta_quota, amount_fen, created_at
           ) VALUES (1, 'activate', 'free', 'vip_year', 365, 12, 299900, ?)`
        )
        .run(now);
      oldDb.close();

      const cfg = createConfig({
        nodeEnv: 'test',
        dataDir: migDir,
        dbPath,
        uploadsDir: path.join(migDir, 'uploads'),
        bcryptRounds: 4,
      });

      const db = await initDatabase(cfg);
      runMigrations(db);

      const subCols = (db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>).map(
        (r) => r.name
      );
      expect(subCols).toContain('member_meetup_total');
      expect(subCols).toContain('member_meetup_used');

      const logCols = (
        db.prepare(`PRAGMA table_info(membership_logs)`).all() as Array<{ name: string }>
      ).map((r) => r.name);
      expect(logCols).toContain('delta_meetup');

      const subRow = db
        .prepare(
          `SELECT full_name, member_tier, member_quota_total, member_meetup_total, member_meetup_used
           FROM submissions WHERE guest_code = 'FC-MIG420'`
        )
        .get() as {
        full_name: string;
        member_tier: string;
        member_quota_total: number;
        member_meetup_total: number;
        member_meetup_used: number;
      };
      expect(subRow.full_name).toBe('旧会员甲');
      expect(subRow.member_tier).toBe('vip_year');
      expect(Number(subRow.member_quota_total)).toBe(12);
      expect(Number(subRow.member_meetup_total)).toBe(0);
      expect(Number(subRow.member_meetup_used)).toBe(0);

      const logRow = db
        .prepare(`SELECT delta_quota, delta_meetup FROM membership_logs WHERE submission_id = 1`)
        .get() as { delta_quota: number; delta_meetup: number };
      expect(Number(logRow.delta_quota)).toBe(12);
      expect(Number(logRow.delta_meetup)).toBe(0);

      db.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V4.2 Dual-Quota VIP, Configurable Presets & Paywall Enforcement', () => {
  let tmpDir: string;
  let created: CreatedApp;
  let adminToken = '';
  let mmToken = '';

  const solveCaptcha = async (
    endpoint: '/api/auth/captcha' | '/api/client/captcha'
  ): Promise<{ captchaId: string; captchaCode: string }> => {
    const res = await created.app.inject({ method: 'GET', url: endpoint });
    expect(res.statusCode).toBe(200);
    const { captchaId } = res.json() as { captchaId: string };
    return { captchaId, captchaCode: created.ctx.captcha.getCodeForTest(captchaId)! };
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

  const quickCreateClient = async (
    payload: Record<string, unknown>
  ): Promise<{ submission: SubmissionItem; clientToken?: string }> => {
    const res = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/quick-create',
      headers: { authorization: `Bearer ${adminToken}` },
      payload,
    });
    expect(res.statusCode).toBe(201);
    const submission = (res.json() as { submission: SubmissionItem }).submission;
    let clientToken: string | undefined;
    if (typeof payload.clientPassword === 'string' && payload.clientPassword.length >= 6) {
      const cap = await solveCaptcha('/api/client/captcha');
      const loginRes = await created.app.inject({
        method: 'POST',
        url: '/api/client/auth/login',
        payload: { account: submission.guestCode, password: payload.clientPassword, ...cap },
      });
      expect(loginRes.statusCode).toBe(200);
      clientToken = (loginRes.json() as { token: string }).token;
    }
    return { submission, clientToken };
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v42-int-'));
    const config = createConfig({
      nodeEnv: 'test',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'data', 'hongniang.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      jwtSecret: 'test-jwt-secret-v42',
      dataEncryptionKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      dataHashPepper: 'test-pepper-v42',
      initAdminUsername: 'admin',
      initAdminPassword: 'AdminPassword123!',
      bcryptRounds: 4,
    });
    created = await createApp(config);
    await created.app.ready();

    adminToken = await loginStaff('admin', 'AdminPassword123!');

    const mmRes = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { username: 'mm_v42', displayName: '红娘老师', password: 'Password123!' },
    });
    expect(mmRes.statusCode).toBe(201);
    mmToken = await loginStaff('mm_v42', 'Password123!');
  });

  afterAll(async () => {
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('persists admin VIP presets & paywall flags via /api/admin/settings and exposes them via vip-config & client bootstrap', async () => {
    // 1. Check defaults
    const bootDefault = (
      await created.app.inject({ method: 'GET', url: '/api/client/bootstrap' })
    ).json() as ClientBootstrapResponse;
    expect(bootDefault.vipRequireForMatchRequest).toBe(true);
    expect(bootDefault.freeMatchRequestQuota).toBe(0);
    expect(bootDefault.vipRequireForLikedMe).toBe(true);

    const mmCfgDefault = (
      await created.app.inject({
        method: 'GET',
        url: '/api/matchmaker/vip-config',
        headers: { authorization: `Bearer ${mmToken}` },
      })
    ).json() as VipConfigResponse;
    expect(mmCfgDefault.presets.vip_quarter).toEqual({
      tier: 'vip_quarter',
      days: 90,
      quotaTotal: 3,
      meetupTotal: 1,
    });
    expect(mmCfgDefault.presets.vip_year).toEqual({
      tier: 'vip_year',
      days: 365,
      quotaTotal: 12,
      meetupTotal: 4,
    });
    expect(mmCfgDefault.presets.vip_exclusive).toEqual({
      tier: 'vip_exclusive',
      days: 365,
      quotaTotal: 0,
      meetupTotal: 10,
    });

    // 2. Admin updates presets
    const putRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        vipQuarterDays: 100,
        vipQuarterQuota: 5,
        vipQuarterMeetup: 2,
      },
    });
    expect(putRes.statusCode).toBe(200);

    const adminCfg = (
      await created.app.inject({
        method: 'GET',
        url: '/api/admin/vip-config',
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json() as VipConfigResponse;
    expect(adminCfg.presets.vip_quarter).toEqual({
      tier: 'vip_quarter',
      days: 100,
      quotaTotal: 5,
      meetupTotal: 2,
    });
  });

  it('activates dual-quota VIP using admin presets, enforces consume_meetup + MEETUP_QUOTA_EXHAUSTED, supports adjust_quota & quick-create meetup preset', async () => {
    const { submission: client, clientToken } = await quickCreateClient({
      fullName: '双额度嘉宾',
      gender: 'male',
      phone: '13742000001',
      clientPassword: 'DualPass123!',
    });

    // Activate vip_quarter WITHOUT explicit days/quota/meetup -> inherits admin preset (100d, 5 match, 2 meetup)
    const actRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'activate', tier: 'vip_quarter', amountYuan: 1580 },
    });
    expect(actRes.statusCode).toBe(200);
    const actBody = actRes.json() as { submission: SubmissionItem; log: MembershipLogItem };
    expect(actBody.submission.memberDaysLeft).toBeGreaterThanOrEqual(99);
    expect(actBody.submission.memberQuotaTotal).toBe(5);
    expect(actBody.submission.memberMeetupTotal).toBe(2);
    expect(actBody.submission.memberMeetupUsed).toBe(0);
    expect(actBody.log.deltaQuota).toBe(5);
    expect(actBody.log.deltaMeetup).toBe(2);

    // /api/client/me exposes meetup quotas
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${clientToken}` },
    });
    const meProfile = (meRes.json() as { profile: ClientSelfProfile }).profile;
    expect(meProfile.memberQuotaTotal).toBe(5);
    expect(meProfile.memberMeetupTotal).toBe(2);
    expect(meProfile.memberMeetupUsed).toBe(0);

    // Consume meetup twice -> 3rd call hits 400 MEETUP_QUOTA_EXHAUSTED
    expect(
      (
        await created.app.inject({
          method: 'POST',
          url: `/api/admin/submissions/${client.id}/membership`,
          headers: { authorization: `Bearer ${adminToken}` },
          payload: { action: 'consume_meetup', note: '第一次咖啡厅线下约见' },
        })
      ).statusCode
    ).toBe(200);

    const m2 = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'consume_meetup', note: '第二次线下约见' },
    });
    expect(m2.statusCode).toBe(200);
    expect((m2.json() as { submission: SubmissionItem }).submission.memberMeetupUsed).toBe(2);

    const m3 = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'consume_meetup' },
    });
    expect(m3.statusCode).toBe(400);
    expect((m3.json() as { code: string; error: string }).code).toBe('MEETUP_QUOTA_EXHAUSTED');

    // Adjust meetup quota via deltaMeetup
    const adj = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'adjust_quota', deltaMeetup: 2, note: '赠送2次线下约见' },
    });
    expect(adj.statusCode).toBe(200);
    expect((adj.json() as { submission: SubmissionItem }).submission.memberMeetupTotal).toBe(4);
    expect((adj.json() as { log: MembershipLogItem }).log.deltaMeetup).toBe(2);

    // Quick-create with initialMemberTier='vip_quarter' inherits preset meetup=2
    const qcDefault = await quickCreateClient({
      fullName: '快建默认预设',
      gender: 'female',
      phone: '13742000002',
      initialMemberTier: 'vip_quarter',
    });
    expect(qcDefault.submission.memberQuotaTotal).toBe(5);
    expect(qcDefault.submission.memberMeetupTotal).toBe(2);

    // Quick-create with explicit initialMemberMeetup overrides preset
    const qcCustom = await quickCreateClient({
      fullName: '快建自定义约见',
      gender: 'female',
      phone: '13742000003',
      initialMemberTier: 'vip_quarter',
      initialMemberMeetup: 6,
    });
    expect(qcCustom.submission.memberMeetupTotal).toBe(6);

    // Cancel resets meetup quotas too
    const cancelRes = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${client.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'cancel' },
    });
    const cancelled = (cancelRes.json() as { submission: SubmissionItem }).submission;
    expect(cancelled.memberMeetupTotal).toBe(0);
    expect(cancelled.memberMeetupUsed).toBe(0);

    const hist = (
      await created.app.inject({
        method: 'GET',
        url: `/api/admin/submissions/${client.id}/membership`,
        headers: { authorization: `Bearer ${adminToken}` },
      })
    ).json() as SubmissionMembershipResponse;
    expect(hist.memberMeetupTotal).toBe(0);
    expect(hist.logs.some((l) => l.action === 'consume_meetup' && l.deltaMeetup === -1)).toBe(true);
  });

  it('enforces Paywall 1 on POST /api/client/match-requests (VIP_REQUIRED, VIP_QUOTA_EXHAUSTED, freeMatchRequestQuota, and toggle)', async () => {
    const { submission: target1 } = await quickCreateClient({
      fullName: '公开目标女一',
      gender: 'female',
      phone: '13742001001',
    });
    const { submission: target2 } = await quickCreateClient({
      fullName: '公开目标女二',
      gender: 'female',
      phone: '13742001002',
    });
    for (const sid of [target1.id, target2.id]) {
      await created.app.inject({
        method: 'PUT',
        url: `/api/admin/submissions/${sid}/profile`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { guestPublicVisible: true },
      });
    }

    const { submission: freeUser, clientToken: freeTok } = await quickCreateClient({
      fullName: '普通测试男',
      gender: 'male',
      phone: '13742001010',
      clientPassword: 'UserPass123!',
    });

    const { submission: expiredVip, clientToken: expiredTok } = await quickCreateClient({
      fullName: '过期会员男',
      gender: 'male',
      phone: '13742001011',
      clientPassword: 'UserPass123!',
    });
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${expiredVip.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        action: 'activate',
        tier: 'vip_quarter',
        expiresAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      },
    });

    const { submission: vipUser, clientToken: vipTok } = await quickCreateClient({
      fullName: '有效会员男',
      gender: 'male',
      phone: '13742001012',
      clientPassword: 'UserPass123!',
      initialMemberTier: 'vip_quarter',
      initialMemberQuota: 1,
    });

    // 1. Default strict VIP paywall (freeMatchRequestQuota = 0)
    const freeBlocked = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${freeTok}` },
      payload: { toGuestCode: target1.guestCode, note: '想认识' },
    });
    expect(freeBlocked.statusCode).toBe(403);
    expect((freeBlocked.json() as { code: string }).code).toBe('VIP_REQUIRED');

    const expBlocked = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${expiredTok}` },
      payload: { toGuestCode: target1.guestCode },
    });
    expect(expBlocked.statusCode).toBe(403);
    expect((expBlocked.json() as { code: string }).code).toBe('VIP_REQUIRED');

    // Active VIP with quota 1 (used 0) succeeds!
    const vipOk = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${vipTok}` },
      payload: { toGuestCode: target1.guestCode, note: 'VIP申请' },
    });
    expect(vipOk.statusCode).toBe(201);

    // Exhaust VIP quota (consume_quota -> 1/1), then next match request returns 403 VIP_QUOTA_EXHAUSTED
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${vipUser.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'consume_quota' },
    });
    const vipExhausted = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${vipTok}` },
      payload: { toGuestCode: target2.guestCode },
    });
    expect(vipExhausted.statusCode).toBe(403);
    expect((vipExhausted.json() as { code: string }).code).toBe('VIP_QUOTA_EXHAUSTED');

    // 2. Admin sets freeMatchRequestQuota = 1 -> free user gets 1st request, blocked on 2nd
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: true, freeMatchRequestQuota: 1 },
    });

    const freeFirst = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${freeTok}` },
      payload: { toGuestCode: target1.guestCode },
    });
    expect(freeFirst.statusCode).toBe(201);

    const freeSecond = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${adminToken ? freeTok : ''}` },
      payload: { toGuestCode: target2.guestCode },
    });
    expect(freeSecond.statusCode).toBe(403);
    expect((freeSecond.json() as { code: string }).code).toBe('VIP_REQUIRED');

    // 3. Admin disables vipRequireForMatchRequest -> free user can submit 2nd request freely
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: false },
    });
    const freeUnblocked = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${freeTok}` },
      payload: { toGuestCode: target2.guestCode },
    });
    expect(freeUnblocked.statusCode).toBe(201);
    expect(freeUser.id).toBeGreaterThan(0);

    // Restore default paywall toggle
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: true, freeMatchRequestQuota: 0 },
    });
  });

  it('enforces Paywall 2 on GET /api/client/likes (strictly anonymous blurred previews for non-VIP, instant unlock on VIP or toggle)', async () => {
    const { submission: admirer, clientToken: admirerTok } = await quickCreateClient({
      fullName: '暗恋者小雅',
      gender: 'female',
      phone: '13742002001',
      birthYear: 1996,
      city: '杭州市',
      clientPassword: 'UserPass123!',
    });
    const { submission: receiver, clientToken: receiverTok } = await quickCreateClient({
      fullName: '被心动男神',
      gender: 'male',
      phone: '13742002002',
      birthYear: 1993,
      city: '杭州市',
      clientPassword: 'UserPass123!',
    });

    for (const sid of [admirer.id, receiver.id]) {
      await created.app.inject({
        method: 'PUT',
        url: `/api/admin/submissions/${sid}/profile`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { guestPublicVisible: true },
      });
    }

    // Admirer likes receiver
    const likeRes = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${receiver.guestCode}`,
      headers: { authorization: `Bearer ${admirerTok}` },
    });
    expect(likeRes.statusCode).toBe(200);

    // 1. Free receiver with vipRequireForLikedMe = true -> locked + anonymous blurred preview ONLY
    const lockedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/likes',
      headers: { authorization: `Bearer ${receiverTok}` },
    });
    expect(lockedRes.statusCode).toBe(200);
    const lockedBody = lockedRes.json() as ClientLikesResponse;
    expect(lockedBody.likedMeCount).toBe(1);
    expect(lockedBody.likedMeLocked).toBe(true);
    expect(lockedBody.likedMe).toEqual([]);
    expect(lockedBody.likedMeBlurredPreviews).toHaveLength(1);
    const preview = lockedBody.likedMeBlurredPreviews[0];
    expect(preview.hintGender).toBe('female');
    expect(preview.hintAgeGroup).toBe('90后');
    expect(preview.hintCity).toBe('杭州市');
    expect(preview.likedAt).toBeTruthy();
    // Strict zero identity leakage check!
    const previewRaw = JSON.stringify(preview);
    expect(previewRaw).not.toContain(admirer.guestCode);
    expect(previewRaw).not.toContain('暗恋者');
    expect(previewRaw).not.toContain('displayTitle');
    expect(previewRaw).not.toContain('showcasePhotos');

    // 2. Activate VIP on receiver -> immediately unlocks full likedMe card!
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${receiver.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'activate', tier: 'vip_quarter' },
    });

    const unlockedRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/likes',
      headers: { authorization: `Bearer ${receiverTok}` },
    });
    const unlockedBody = unlockedRes.json() as ClientLikesResponse;
    expect(unlockedBody.likedMeCount).toBe(1);
    expect(unlockedBody.likedMeLocked).toBe(false);
    expect(unlockedBody.likedMeBlurredPreviews).toEqual([]);
    expect(unlockedBody.likedMe).toHaveLength(1);
    expect(unlockedBody.likedMe[0].guestCode).toBe(admirer.guestCode);

    // 3. Cancel VIP -> re-locks; then Admin sets vipRequireForLikedMe = false -> unlocks for free user!
    await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${receiver.id}/membership`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'cancel' },
    });
    const relocked = (
      await created.app.inject({
        method: 'GET',
        url: '/api/client/likes',
        headers: { authorization: `Bearer ${receiverTok}` },
      })
    ).json() as ClientLikesResponse;
    expect(relocked.likedMeLocked).toBe(true);
    expect(relocked.likedMe).toEqual([]);

    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForLikedMe: false },
    });
    const toggledOpen = (
      await created.app.inject({
        method: 'GET',
        url: '/api/client/likes',
        headers: { authorization: `Bearer ${receiverTok}` },
      })
    ).json() as ClientLikesResponse;
    expect(toggledOpen.likedMeLocked).toBe(false);
    expect(toggledOpen.likedMe).toHaveLength(1);
    expect(toggledOpen.likedMe[0].guestCode).toBe(admirer.guestCode);
  });
});
