import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ExcelJS from 'exceljs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type CreatedApp } from '../app.js';
import { createConfig } from '../config.js';
import { initDatabase, runMigrations } from '../db/index.js';
import { computeSoulCompatibility, buildPublicDisplayTitle } from '../utils/soul.js';

function buildMultipart(
  fieldName: string,
  filename: string,
  contentType: string,
  content: Buffer
): { payload: Buffer; boundary: string } {
  const boundary = `----VitestBoundaryV20${Date.now()}${Math.random().toString(16).slice(2)}`;
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    boundary,
    payload: Buffer.concat([header, content, footer]),
  };
}

async function createSamplePng(r = 225, g = 29, b = 72): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 240, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe('Hongniang V2.0 Idempotent Migration from Live v1.2 SQLite Schema', () => {
  it('adds V2.0 columns & tables, backfills unique FC-XXXXXX guest_code on existing rows, preserves raw photo_type, and stays idempotent', async () => {
    const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v12-to-v20-'));
    try {
      const dbPath = path.join(migDir, 'hongniang.db');
      const v12Db = new DatabaseSync(dbPath);

      // Build exact v1.2 schema WITHOUT any V2.0 columns/tables
      v12Db.exec(`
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
      `);

      const now = '2026-06-01T08:00:00.000Z';
      v12Db
        .prepare(
          `INSERT INTO users (username, password_hash, role, display_name, phone, qr_code, is_active, must_change_password, form_config_json, created_at, updated_at)
           VALUES ('admin_v12', 'hash', 'admin', '老板', '', 'V12ADM01', 1, 0, '{}', ?, ?)`
        )
        .run(now, now);

      const insSub = v12Db.prepare(
        `INSERT INTO submissions (
           owner_matchmaker_id, source_matchmaker_id, status, is_collision, collision_note, locked_until,
           full_name, gender, phone_enc, phone_masked, phone_hash, city, created_at, updated_at
         ) VALUES (1, 1, 'verified', 0, '', '2026-09-01T08:00:00.000Z', ?, ?, 'enc', ?, ?, '上海', ?, ?)`
      );
      insSub.run('旧客甲', 'female', '138****0001', 'h1', now, now);
      insSub.run('旧客乙', 'male', '138****0002', 'h2', now, now);
      insSub.run('旧客丙', 'female', '138****0003', 'h3', now, now);

      v12Db
        .prepare(
          `INSERT INTO submission_photos (id, submission_id, upload_token, orig_path, thumb_path, size_bytes, mime_type, sort_order, created_at)
           VALUES ('p_old_1', 1, NULL, '2026-06/orig_1.webp', '2026-06/thumb_1.webp', 1234, 'image/webp', 0, ?),
                  ('p_old_2', 2, NULL, '2026-06/orig_2.webp', '2026-06/thumb_2.webp', 2345, 'image/webp', 0, ?)`
        )
        .run(now, now);

      v12Db.close();

      // Upgrade via V2.0 initDatabase
      const cfg = createConfig({ nodeEnv: 'test', dataDir: migDir, bcryptRounds: 4 });
      const db = await initDatabase(cfg);

      // Verify V2.0 columns on submissions
      const subCols = new Set(
        (db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>).map(
          (c) => c.name
        )
      );
      for (const col of [
        'guest_code',
        'client_password_hash',
        'client_email',
        'soul_profile_json',
        'guest_display_mode',
        'guest_honorific',
        'is_featured',
      ]) {
        expect(subCols.has(col)).toBe(true);
      }

      // Verify photo_type column on submission_photos and preserved 'raw'
      const photoRows = db
        .prepare(`SELECT id, photo_type FROM submission_photos ORDER BY id ASC`)
        .all() as Array<{ id: string; photo_type: string }>;
      expect(photoRows).toEqual([
        { id: 'p_old_1', photo_type: 'raw' },
        { id: 'p_old_2', photo_type: 'raw' },
      ]);

      // Verify all 3 existing rows backfilled with unique valid FC-XXXXXX guest_code
      const backfilled = db
        .prepare(
          `SELECT id, guest_code, guest_display_mode, guest_honorific, soul_profile_json
           FROM submissions ORDER BY id ASC`
        )
        .all() as Array<{
        id: number;
        guest_code: string;
        guest_display_mode: string;
        guest_honorific: string;
        soul_profile_json: string;
      }>;
      expect(backfilled).toHaveLength(3);
      const codePattern = /^FC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
      const seenCodes = new Set<string>();
      for (const row of backfilled) {
        expect(row.guest_code).toMatch(codePattern);
        seenCodes.add(row.guest_code);
        expect(row.guest_display_mode).toBe('surname');
        expect(row.guest_honorific).toBe('');
        expect(row.soul_profile_json).toBe('{}');
      }
      expect(seenCodes.size).toBe(3);

      // Verify unique index idx_submissions_guest_code, V2.2 featured index, and new tables exist
      const idx = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name='idx_submissions_guest_code'`)
        .get() as { name: string } | undefined;
      expect(idx?.name).toBe('idx_submissions_guest_code');

      const featuredIdx = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='index' AND name='idx_submissions_public_featured'`
        )
        .get() as { name: string } | undefined;
      expect(featuredIdx?.name).toBe('idx_submissions_public_featured');

      const tables = new Set(
        (
          db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as Array<{
            name: string;
          }>
        ).map((t) => t.name)
      );
      expect(tables.has('guest_likes')).toBe(true);
      expect(tables.has('match_requests')).toBe(true);

      // Verify idempotency: re-running runMigrations & initDatabase preserves exact guest_codes
      runMigrations(db);
      db.close();
      const dbAgain = await initDatabase(cfg);
      const codesAfter = (
        dbAgain.prepare(`SELECT id, guest_code FROM submissions ORDER BY id ASC`).all() as Array<{
          id: number;
          guest_code: string;
        }>
      ).map((r) => r.guest_code);
      expect(codesAfter).toEqual(backfilled.map((r) => r.guest_code));
      dbAgain.close();
    } finally {
      fs.rmSync(migDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('Hongniang V2.0 Client Square, Soul Compatibility, Security Isolation & Match Requests', () => {
  let tmpDir: string;
  let created: CreatedApp;
  const adminPassword = 'AdminV20@2026!';
  let adminToken = '';

  let mmAId = 0;
  let mmAQr = '';
  let mmAToken = '';

  let mmBId = 0;
  let mmBQr = '';
  let mmBToken = '';

  let webhookServer: http.Server;
  let webhookPort = 0;
  const receivedWebhooks: Array<{ path: string; body: Record<string, unknown> }> = [];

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

  async function loginClient(account: string, password: string) {
    const cap = await solveCaptcha('/api/client/captcha');
    return created.app.inject({
      method: 'POST',
      url: '/api/client/auth/login',
      payload: { account, password, ...cap },
    });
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

  async function uploadStaffPhoto(
    rolePath: 'matchmaker' | 'admin',
    token: string,
    submissionId: number,
    photoType?: string
  ) {
    const png = await createSamplePng();
    const mp = buildMultipart('file', 'photo.png', 'image/png', png);
    const qs = photoType ? `?photoType=${encodeURIComponent(photoType)}` : '';
    return created.app.inject({
      method: 'POST',
      url: `/api/${rolePath}/submissions/${submissionId}/photos${qs}`,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': `multipart/form-data; boundary=${mp.boundary}`,
      },
      payload: mp.payload,
    });
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hongniang-v20-e2e-'));
    created = await createApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      initAdminUsername: 'boss_v20',
      initAdminPassword: adminPassword,
      initAdminName: '总管理员',
      storageQuotaGb: 40,
      bcryptRounds: 4,
      disableRateLimit: true,
    });

    webhookServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = { raw };
        }
        receivedWebhooks.push({ path: req.url || '/', body: parsed });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' }));
      });
    });

    await new Promise<void>((resolve) => {
      webhookServer.listen(0, '127.0.0.1', () => {
        webhookPort = (webhookServer.address() as AddressInfo).port;
        resolve();
      });
    });

    adminToken = await loginStaff('boss_v20', adminPassword);

    // Enable custom webhook pointing to local mock server
    const settingsRes = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        webhookEnabled: true,
        webhookType: 'custom',
        webhookUrl: `http://127.0.0.1:${webhookPort}/v20-hook`,
        maxPhotos: 2,
      },
    });
    expect(settingsRes.statusCode).toBe(200);

    // Create Matchmaker A & B
    const resA = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_a_v20',
        displayName: '张老师',
        phone: '13930000001',
        password: 'PasswordA@20',
      },
    });
    expect(resA.statusCode).toBe(201);
    mmAId = resA.json().user.id;
    mmAQr = resA.json().user.qrCode;
    mmAToken = await loginStaff('mm_a_v20', 'PasswordA@20');

    // Configure Matchmaker A contactWechat
    const cfgA = await created.app.inject({
      method: 'PUT',
      url: '/api/matchmaker/form-config',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        formConfig: {
          title: '非诚勿扰嘉宾登记',
          subtitle: '专属红娘一对一牵线',
          intro: '张老师十年婚恋经验',
          contactWechat: 'zhang_matchmaker_vx',
          themeColor: '#e11d48',
          privacyNotice: '严格加密保护',
          extraFields: [],
        },
      },
    });
    expect(cfgA.statusCode).toBe(200);

    const resB = await created.app.inject({
      method: 'POST',
      url: '/api/admin/matchmakers',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        username: 'mm_b_v20',
        displayName: '李老师',
        phone: '13930000002',
        password: 'PasswordB@20',
      },
    });
    expect(resB.statusCode).toBe(201);
    mmBId = resB.json().user.id;
    mmBQr = resB.json().user.qrCode;
    mmBToken = await loginStaff('mm_b_v20', 'PasswordB@20');
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    await created.app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('submits public profile with clientPassword & soulProfile -> returns guestCode + clientToken -> immediate /api/client/me & soul-profile edit', async () => {
    receivedWebhooks.length = 0;

    // Upload a public photo first (stored as raw)
    const png = await createSamplePng(100, 120, 200);
    const mp = buildMultipart('file', 'selfie.png', 'image/png', png);
    const upRes = await created.app.inject({
      method: 'POST',
      url: '/api/public/upload-photo',
      headers: { 'content-type': `multipart/form-data; boundary=${mp.boundary}` },
      payload: mp.payload,
    });
    expect(upRes.statusCode).toBe(200);
    const uploadedRef = upRes.json() as { photoId: string; uploadToken: string };

    const subRes = await submitPublic(mmAQr, {
      fullName: '张小红',
      gender: 'female',
      birthYear: 1995,
      phone: '13880000001',
      wechat: 'secret_wx_zxh',
      heightCm: 166,
      weightKg: 50,
      education: '硕士',
      occupation: '产品经理',
      annualIncome: '20-50万',
      maritalStatus: '未婚',
      city: '上海',
      partnerExpectation: '希望对方成熟稳重，热爱生活',
      photos: [{ photoId: uploadedRef.photoId, uploadToken: uploadedRef.uploadToken }],
      clientPassword: 'ClientPass123',
      clientEmail: 'zxh@example.com',
      soulProfile: {
        mbti: 'infp',
        lifestyle: ['早睡早起', '不抽烟', '喜欢做饭'],
        hobbies: ['旅行摄影', '咖啡茶艺'],
        lovePace: '以结婚为前提，认真相处',
        bio: '热爱摄影与咖啡，期待真诚稳定的感情。',
      },
    });

    expect(subRes.statusCode).toBe(201);
    const body = subRes.json();
    expect(body.ok).toBe(true);
    expect(body.guestCode).toMatch(/^FC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    expect(typeof body.clientToken).toBe('string');
    expect(body.clientToken.length).toBeGreaterThan(20);

    // Webhook received with guestCode
    await waitFor(() => receivedWebhooks.some((w) => w.body.event === 'submission.created'));
    const subHook = receivedWebhooks.find((w) => w.body.event === 'submission.created');
    expect(subHook?.body.guestCode).toBe(body.guestCode);

    // Immediate GET /api/client/me works with returned clientToken
    const meRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${body.clientToken}` },
    });
    expect(meRes.statusCode).toBe(200);
    const meData = meRes.json();
    expect(meData.profile.guestCode).toBe(body.guestCode);
    expect(meData.profile.displayTitle).toBe('95年 · 张女士');
    expect(meData.profile.clientEmail).toBe('zxh@example.com');
    expect(meData.profile.soulProfile.mbti).toBe('INFP');
    expect(meData.profile.guestPublicVisible).toBe(false);
    expect(meData.profile.ownerMatchmakerName).toBe('张老师');
    expect(meData.profile.ownerMatchmakerWechat).toBe('zhang_matchmaker_vx');
    expect(meData.profile.showcasePhotoCount).toBe(0);
    expect(meData.stats).toMatchObject({
      likedCount: 0,
      receivedLikeCount: 0,
      mutualCount: 0,
      requestCount: 0,
    });

    // PUT /api/client/me/soul-profile updates soulProfile/email/nickname, NEVER flips guestPublicVisible!
    const updateSoul = await created.app.inject({
      method: 'PUT',
      url: '/api/client/me/soul-profile',
      headers: { authorization: `Bearer ${body.clientToken}` },
      payload: {
        guestPublicVisible: true, // MUST BE IGNORED
        guestNickname: '云端咖啡师',
        clientEmail: 'new_zxh@example.com',
        soulProfile: {
          mbti: 'INFJ',
          hobbies: ['旅行摄影', '咖啡茶艺', '阅读写作'],
        },
      },
    });
    expect(updateSoul.statusCode).toBe(200);
    expect(updateSoul.json().profile.guestPublicVisible).toBe(false);
    expect(updateSoul.json().profile.guestNickname).toBe('云端咖啡师');
    expect(updateSoul.json().profile.clientEmail).toBe('new_zxh@example.com');
    expect(updateSoul.json().profile.soulProfile.mbti).toBe('INFJ');
    expect(updateSoul.json().profile.soulProfile.lifestyle).toEqual(['早睡早起', '不抽烟', '喜欢做饭']);
    expect(updateSoul.json().profile.soulProfile.hobbies).toEqual(['旅行摄影', '咖啡茶艺', '阅读写作']);

    // Change password via /api/client/auth/change-password
    const chPwd = await created.app.inject({
      method: 'POST',
      url: '/api/client/auth/change-password',
      headers: { authorization: `Bearer ${body.clientToken}` },
      payload: { oldPassword: 'ClientPass123', newPassword: 'NewClientPass99' },
    });
    expect(chPwd.statusCode).toBe(200);

    // Old password rejected, new password succeeds with lowercase guestCode
    const failOld = await loginClient(body.guestCode, 'ClientPass123');
    expect(failOld.statusCode).toBe(401);

    const okNewCode = await loginClient(body.guestCode.toLowerCase(), 'NewClientPass99');
    expect(okNewCode.statusCode).toBe(200);
    expect(okNewCode.json().profile.guestCode).toBe(body.guestCode);

    // Login via 11-digit phone also succeeds
    const okPhone = await loginClient('13880000001', 'NewClientPass99');
    expect(okPhone.statusCode).toBe(200);
    expect(okPhone.json().profile.guestCode).toBe(body.guestCode);
  });

  it('enforces strict JWT isolation, showcase-only media isolation, and zero PII on /api/client/square', async () => {
    // Create Guest Public (verified, public) and Guest Private (non-public)
    const pubSub = await submitPublic(mmAQr, {
      fullName: '林秘密真名',
      gender: 'female',
      birthYear: 1996,
      phone: '13881000001',
      wechat: 'private_wx_9999',
      city: '杭州',
      education: '本科',
      occupation: '设计师',
      annualIncome: '20-50万',
      maritalStatus: '未婚',
      partnerExpectation: '三观合拍',
      clientPassword: 'PublicUser88',
      clientEmail: 'secret_email@example.com',
      soulProfile: {
        mbti: 'ENFP',
        lifestyle: ['规律健身', '不抽烟'],
        hobbies: ['徒步露营', '电影追剧'],
        lovePace: '以结婚为前提，认真相处',
        bio: '喜欢户外与电影',
      },
    });
    expect(pubSub.statusCode).toBe(201);
    const pubSubId = Number(pubSub.json().submissionId);
    const pubGuestCode = String(pubSub.json().guestCode);
    const pubClientToken = String(pubSub.json().clientToken);

    const privSub = await submitPublic(mmAQr, {
      fullName: '周隐藏嘉宾',
      gender: 'male',
      birthYear: 1993,
      phone: '13881000002',
      wechat: 'hidden_wx_8888',
      city: '杭州',
      clientPassword: 'HiddenUser88',
    });
    expect(privSub.statusCode).toBe(201);
    const privSubId = Number(privSub.json().submissionId);
    const privGuestCode = String(privSub.json().guestCode);

    // 1. Client JWT MUST be rejected (401 INVALID_TOKEN) on staff routes!
    for (const url of [
      '/api/matchmaker/overview',
      '/api/matchmaker/submissions',
      '/api/matchmaker/match-requests',
      '/api/admin/dashboard',
      '/api/admin/submissions',
    ]) {
      const res = await created.app.inject({
        method: 'GET',
        url,
        headers: { authorization: `Bearer ${pubClientToken}` },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('INVALID_TOKEN');
    }

    // 2. Legacy staff JWT WITHOUT tokenType claim MUST still be accepted for zero-downtime rollout
    const legacyStaffJwt = jwt.sign(
      { sub: mmAId, role: 'matchmaker', username: 'mm_a_v20' },
      created.ctx.config.jwtSecret,
      { expiresIn: '1h' }
    );
    const legacyRes = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/overview',
      headers: { authorization: `Bearer ${legacyStaffJwt}` },
    });
    expect(legacyRes.statusCode).toBe(200);

    // 3. Staff JWT (matchmaker & admin) MUST be rejected (401 INVALID_TOKEN) on client-protected routes!
    for (const staffTok of [mmAToken, adminToken]) {
      const meRes = await created.app.inject({
        method: 'GET',
        url: '/api/client/me',
        headers: { authorization: `Bearer ${staffTok}` },
      });
      expect(meRes.statusCode).toBe(401);
      expect(meRes.json().code).toBe('INVALID_TOKEN');

      const likesRes = await created.app.inject({
        method: 'GET',
        url: '/api/client/likes',
        headers: { authorization: `Bearer ${staffTok}` },
      });
      expect(likesRes.statusCode).toBe(401);
      expect(likesRes.json().code).toBe('INVALID_TOKEN');
    }

    // 4. Upload raw + showcase photos for Public Guest (testing independent maxPhotos=2 caps!)
    const raw1 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'raw');
    expect(raw1.statusCode).toBe(201);
    expect(raw1.json().photo.photoType).toBe('raw');
    const rawPhotoId = raw1.json().photo.id as string;

    const raw2 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'raw');
    expect(raw2.statusCode).toBe(201);
    const raw3 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'raw');
    expect(raw3.statusCode).toBe(400); // hit raw maxPhotos=2

    // Showcase photos have independent quota of maxPhotos=2
    const show1 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'showcase');
    expect(show1.statusCode).toBe(201);
    expect(show1.json().photo.photoType).toBe('showcase');
    const showcasePhotoId = show1.json().photo.id as string;

    const show2 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'showcase');
    expect(show2.statusCode).toBe(201);
    const show3 = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'showcase');
    expect(show3.statusCode).toBe(400); // hit showcase maxPhotos=2

    // Invalid photoType rejected
    const badType = await uploadStaffPhoto('matchmaker', mmAToken, pubSubId, 'invalid_type');
    expect(badType.statusCode).toBe(400);

    // Upload showcase photo for Private (non-public) guest
    const privShow = await uploadStaffPhoto('matchmaker', mmAToken, privSubId, 'showcase');
    expect(privShow.statusCode).toBe(201);
    const privShowcasePhotoId = privShow.json().photo.id as string;

    // Make pubSub public + verified + custom honorific '美女'
    const editPub = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pubSubId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        guestPublicVisible: true,
        guestDisplayMode: 'surname',
        guestHonorific: '美女',
        guestNickname: '西湖画师',
        guestTags: ['热爱艺术', '独居独立'],
      },
    });
    expect(editPub.statusCode).toBe(200);
    expect(editPub.json().item.guestDisplayMode).toBe('surname');
    expect(editPub.json().item.guestHonorific).toBe('美女');

    await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${pubSubId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'verified' },
    });

    // 5. Client Media Isolation Tests
    // Public guest's showcase photo -> 200 image/webp (orig & thumb)
    const mediaOkOrig = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${showcasePhotoId}`,
    });
    expect(mediaOkOrig.statusCode).toBe(200);
    expect(mediaOkOrig.headers['content-type']).toBe('image/webp');

    const mediaOkThumb = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${showcasePhotoId}?type=thumb`,
    });
    expect(mediaOkThumb.statusCode).toBe(200);
    expect(mediaOkThumb.headers['content-type']).toBe('image/webp');

    // Public guest's RAW archive photo -> STRICT 404!
    const mediaRawBlocked = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${rawPhotoId}`,
    });
    expect(mediaRawBlocked.statusCode).toBe(404);

    // Non-public guest's showcase photo -> STRICT 404!
    const mediaPrivBlocked = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${privShowcasePhotoId}`,
    });
    expect(mediaPrivBlocked.statusCode).toBe(404);

    // Client JWT on staff /api/media/:photoId -> STRICT 401!
    const staffMediaWithClientJwt = await created.app.inject({
      method: 'GET',
      url: `/api/media/${rawPhotoId}`,
      headers: { authorization: `Bearer ${pubClientToken}` },
    });
    expect(staffMediaWithClientJwt.statusCode).toBe(401);

    // 6. Square Zero-PII & Display Title Verification
    const sqRes = await created.app.inject({
      method: 'GET',
      url: '/api/client/square',
    });
    expect(sqRes.statusCode).toBe(200);
    const sqBody = sqRes.json();
    expect(sqBody.items.some((i: { guestCode: string }) => i.guestCode === pubGuestCode)).toBe(true);
    expect(sqBody.items.some((i: { guestCode: string }) => i.guestCode === privGuestCode)).toBe(false);

    const card = sqBody.items.find((i: { guestCode: string }) => i.guestCode === pubGuestCode);
    expect(card.displayTitle).toBe('96年 · 林美女');
    expect(card.verifiedByMatchmaker).toBe(true);
    expect(card.showcasePhotos.map((p: { id: string }) => p.id)).toContain(showcasePhotoId);
    expect(card.showcasePhotos.map((p: { id: string }) => p.id)).not.toContain(rawPhotoId);

    // Assert NO PII keys and NO leaked PII strings anywhere in response!
    for (const forbiddenKey of [
      'fullName',
      'phone',
      'phoneEnc',
      'phoneMasked',
      'wechat',
      'idCard',
      'idCardMasked',
      'clientEmail',
      'clientPasswordHash',
    ]) {
      expect(card).not.toHaveProperty(forbiddenKey);
    }
    const serializedCard = JSON.stringify(card);
    expect(serializedCard).not.toContain('林秘密真名');
    expect(serializedCard).not.toContain('13881000001');
    expect(serializedCard).not.toContain('138****0001');
    expect(serializedCard).not.toContain('private_wx_9999');
    expect(serializedCard).not.toContain('secret_email@example.com');

    // Keyword search on square MUST NOT act as PII oracle for real full name or phone
    const oracleName = await created.app.inject({
      method: 'GET',
      url: `/api/client/square?keyword=${encodeURIComponent('秘密真名')}`,
    });
    expect(oracleName.statusCode).toBe(200);
    expect(oracleName.json().total).toBe(0);

    // Switch guestDisplayMode to 'nickname' -> displayTitle becomes '西湖画师'
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${pubSubId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { guestDisplayMode: 'nickname' },
    });
    const detailAfterNick = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${pubGuestCode}`,
    });
    expect(detailAfterNick.statusCode).toBe(200);
    expect(detailAfterNick.json().displayTitle).toBe('西湖画师');

    // Non-public guest detail returns 404
    const privDetail = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${privGuestCode}`,
    });
    expect(privDetail.statusCode).toBe(404);
  });

  it('supports matchmaker/admin password reset, guest_code search, Excel 嘉宾编号 exports, soul compatibility, mutual-like & match-request webhooks, and cross-matchmaker isolation', async () => {
    // 1. Create Male Guest M (owned by Matchmaker A, no initial password) & Female Guest F (owned by Matchmaker B, with password)
    const subMRes = await submitPublic(mmAQr, {
      fullName: '陈志远',
      gender: 'male',
      birthYear: 1994,
      phone: '13882000001',
      city: '上海',
      education: '硕士',
      occupation: '算法工程师',
      annualIncome: '50-100万',
      maritalStatus: '未婚',
      partnerExpectation: '希望遇到三观契合、热爱旅行的她',
      soulProfile: {
        mbti: 'INTJ',
        lifestyle: ['早睡早起', '不抽烟', '规律健身'],
        hobbies: ['旅行摄影', '徒步露营', '咖啡茶艺'],
        lovePace: '以结婚为前提，认真相处',
        bio: '热爱户外与咖啡',
      },
    });
    expect(subMRes.statusCode).toBe(201);
    const subMId = Number(subMRes.json().submissionId);
    const guestCodeM = String(subMRes.json().guestCode);
    expect(subMRes.json().clientToken).toBeUndefined();

    const subFRes = await submitPublic(mmBQr, {
      fullName: '苏婉清',
      gender: 'female',
      birthYear: 1996,
      phone: '13882000002',
      city: '上海',
      education: '硕士',
      occupation: '建筑设计师',
      annualIncome: '20-50万',
      maritalStatus: '未婚',
      partnerExpectation: '成熟稳重有上进心',
      clientPassword: 'FemalePass88',
      soulProfile: {
        mbti: 'ENFP',
        lifestyle: ['早睡早起', '不抽烟', '喜欢做饭'],
        hobbies: ['旅行摄影', '咖啡茶艺', '阅读写作'],
        lovePace: '以结婚为前提，认真相处',
        bio: '喜欢建筑、咖啡与旅行',
      },
    });
    expect(subFRes.statusCode).toBe(201);
    const subFId = Number(subFRes.json().submissionId);
    const guestCodeF = String(subFRes.json().guestCode);
    const tokenF = String(subFRes.json().clientToken);

    // Publish both M & F and add showcase photo for F
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${subMId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        guestPublicVisible: true,
        guestHonorific: '帅哥',
        guestTags: ['热爱户外', '金融/科技'],
      },
    });
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${subFId}/profile`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        guestPublicVisible: true,
        guestHonorific: '小姐姐',
        guestTags: ['热爱户外', '文艺气质'],
      },
    });
    await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${subFId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { status: 'verified' },
    });
    const showF = await uploadStaffPhoto('matchmaker', mmBToken, subFId, 'showcase');
    expect(showF.statusCode).toBe(201);
    const coverPhotoF = showF.json().photo.id as string;

    // 2. Matchmaker B CANNOT reset Matchmaker A's client password (403)!
    const crossReset = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${subMId}/reset-client-password`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {},
    });
    expect(crossReset.statusCode).toBe(403);

    // Matchmaker A resets Guest M's password (auto-generated 8-char temp password)
    const resetM = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${subMId}/reset-client-password`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {},
    });
    expect(resetM.statusCode).toBe(200);
    expect(resetM.json().ok).toBe(true);
    expect(resetM.json().guestCode).toBe(guestCodeM);
    const tempPwdM = String(resetM.json().tempPassword);
    expect(tempPwdM.length).toBe(8);

    // Verify audit log recorded for password reset
    const resetLogRes = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?action=edit_profile&keyword=${encodeURIComponent('开通/重置交友圈登录密码')}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(resetLogRes.statusCode).toBe(200);
    expect(resetLogRes.json().total).toBeGreaterThanOrEqual(1);

    // Verify Guest M logs in with both guestCode and phone!
    const loginMByCode = await loginClient(guestCodeM, tempPwdM);
    expect(loginMByCode.statusCode).toBe(200);
    const tokenM = String(loginMByCode.json().token);

    const loginMByPhone = await loginClient('13882000001', tempPwdM);
    expect(loginMByPhone.statusCode).toBe(200);

    // Admin can also reset password with custom password
    const adminResetF = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${subFId}/reset-client-password`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { newPassword: 'AdminResetF99' },
    });
    expect(adminResetF.statusCode).toBe(200);
    expect(adminResetF.json().tempPassword).toBe('AdminResetF99');
    const reloginF = await loginClient(guestCodeF, 'AdminResetF99');
    expect(reloginF.statusCode).toBe(200);

    // 3. Search by guest_code on both matchmaker & admin submissions list (case-insensitive)
    const mmSearch = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions?keyword=${guestCodeM.toLowerCase()}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmSearch.statusCode).toBe(200);
    expect(mmSearch.json().total).toBe(1);
    expect(mmSearch.json().items[0].guestCode).toBe(guestCodeM);
    expect(mmSearch.json().items[0].hasClientPassword).toBe(true);

    const adminSearch = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions?keyword=${guestCodeF.slice(3).toLowerCase()}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminSearch.statusCode).toBe(200);
    expect(adminSearch.json().items.some((x: { guestCode: string }) => x.guestCode === guestCodeF)).toBe(
      true
    );

    // 4. Verify 嘉宾编号 column in both admin exports
    await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/submissions/${subMId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'deal', dealAmount: 10000, commissionRate: 10, commissionAmount: 1000 },
    });

    const commExport = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export/commissions',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(commExport.statusCode).toBe(200);
    const commWb = new ExcelJS.Workbook();
    await commWb.xlsx.load(commExport.rawPayload as unknown as ExcelJS.Buffer);
    const detailSheet = commWb.getWorksheet('成交与提成明细表')!;
    const detailHeaders = detailSheet.getRow(1).values as unknown[];
    expect(detailHeaders).toContain('嘉宾编号');
    const codeColIdx = detailHeaders.indexOf('嘉宾编号');
    let foundMInComm = false;
    for (let r = 2; r <= detailSheet.rowCount; r++) {
      if (detailSheet.getRow(r).getCell(codeColIdx).value === guestCodeM) {
        foundMInComm = true;
      }
    }
    expect(foundMInComm).toBe(true);

    const zipExport = await created.app.inject({
      method: 'GET',
      url: '/api/admin/export?includePhotos=false',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(zipExport.statusCode).toBe(200);
    expect(zipExport.rawPayload.includes(Buffer.from('customers.xlsx'))).toBe(true);

    // 5. Bootstrap & Square with Soul Compatibility (organic web registrations route to Admin public pool!)
    const adminRow = created.ctx.db
      .prepare(`SELECT qr_code FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
      .get() as { qr_code: string };
    const bootRes = await created.app.inject({ method: 'GET', url: '/api/client/bootstrap' });
    expect(bootRes.statusCode).toBe(200);
    expect(bootRes.json().defaultQrCode).toBe(adminRow.qr_code);
    expect(bootRes.json().publicGuestCount).toBeGreaterThanOrEqual(3);
    expect(bootRes.json().verifiedGuestCount).toBeGreaterThanOrEqual(2);

    const sqForM = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?gender=female&city=上海&verifiedOnly=true',
      headers: { authorization: `Bearer ${tokenM}` },
    });
    expect(sqForM.statusCode).toBe(200);
    const sqItems = sqForM.json().items;
    expect(sqItems.some((i: { guestCode: string }) => i.guestCode === guestCodeM)).toBe(false);
    const cardF = sqItems.find((i: { guestCode: string }) => i.guestCode === guestCodeF);
    expect(cardF).toBeTruthy();
    expect(cardF.displayTitle).toBe('96年 · 苏小姐姐');
    expect(cardF.matchScore).toBeGreaterThanOrEqual(85);
    expect(cardF.matchScore).toBeLessThanOrEqual(99);
    expect(Array.isArray(cardF.matchReasons)).toBe(true);
    expect(cardF.matchReasons.length).toBeGreaterThanOrEqual(2);
    expect(cardF.matchReasons.length).toBeLessThanOrEqual(4);
    expect(cardF.likedByMe).toBe(false);
    expect(cardF.isMutual).toBe(false);

    // Direct unit check on computeSoulCompatibility determinism & buildPublicDisplayTitle
    const compat1 = computeSoulCompatibility(
      { id: 1, city: '上海', age: 30, birth_year: 1996, guest_tags_json: '["跑步"]', soul_profile_json: '{"mbti":"INTJ","hobbies":["摄影"],"lifestyle":["不抽烟"],"lovePace":"以结婚为前提"}' },
      { id: 2, city: '上海市', age: 28, birth_year: 1998, guest_tags_json: '["跑步"]', soul_profile_json: '{"mbti":"ENFP","hobbies":["摄影"],"lifestyle":["不抽烟"],"lovePace":"以结婚为前提"}' }
    );
    const compat2 = computeSoulCompatibility(
      { id: 1, city: '上海', age: 30, birth_year: 1996, guest_tags_json: '["跑步"]', soul_profile_json: '{"mbti":"INTJ","hobbies":["摄影"],"lifestyle":["不抽烟"],"lovePace":"以结婚为前提"}' },
      { id: 2, city: '上海市', age: 28, birth_year: 1998, guest_tags_json: '["跑步"]', soul_profile_json: '{"mbti":"ENFP","hobbies":["摄影"],"lifestyle":["不抽烟"],"lovePace":"以结婚为前提"}' }
    );
    expect(compat1).toEqual(compat2);
    expect(compat1.score).toBeGreaterThanOrEqual(90);
    expect(compat1.score).toBeLessThanOrEqual(99);
    expect(
      buildPublicDisplayTitle({
        full_name: '王建国',
        gender: 'male',
        birth_year: 1990,
        guest_nickname: '   ',
        guest_display_mode: 'nickname',
        guest_honorific: '',
      })
    ).toBe('90年 · 王先生');

    // 6. Likes -> Mutual Like triggers Webhook!
    receivedWebhooks.length = 0;

    // Self-like rejected
    const selfLike = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestCodeM}`,
      headers: { authorization: `Bearer ${tokenM}` },
    });
    expect(selfLike.statusCode).toBe(400);

    // M likes F -> one-way like
    const likeMF = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestCodeF}`,
      headers: { authorization: `Bearer ${tokenM}` },
    });
    expect(likeMF.statusCode).toBe(200);
    expect(likeMF.json()).toEqual({ ok: true, liked: true, isMutual: false });

    // F likes M -> MUTUAL LIKE + Webhook!
    const likeFM = await created.app.inject({
      method: 'POST',
      url: `/api/client/likes/${guestCodeM}`,
      headers: { authorization: `Bearer ${tokenF}` },
    });
    expect(likeFM.statusCode).toBe(200);
    expect(likeFM.json()).toEqual({ ok: true, liked: true, isMutual: true });

    await waitFor(() => receivedWebhooks.some((w) => w.body.event === 'guest.mutual_like'));
    const mutualHook = receivedWebhooks.find((w) => w.body.event === 'guest.mutual_like');
    expect(mutualHook).toBeTruthy();
    expect(mutualHook?.body.title).toContain('双向奔赴');
    expect(mutualHook?.body.isMutual).toBe(true);
    expect(mutualHook?.body.fromGuestCode).toBe(guestCodeF);
    expect(mutualHook?.body.toGuestCode).toBe(guestCodeM);

    // GET /api/client/likes for M shows mutual match
    const likesForM = await created.app.inject({
      method: 'GET',
      url: '/api/client/likes',
      headers: { authorization: `Bearer ${tokenM}` },
    });
    expect(likesForM.statusCode).toBe(200);
    expect(likesForM.json().myLikes).toHaveLength(1);
    expect(likesForM.json().mutualMatches).toHaveLength(1);
    expect(likesForM.json().mutualMatches[0].guestCode).toBe(guestCodeF);
    expect(likesForM.json().likedMeCount).toBe(1);

    // 7. Match Request -> Webhook -> Duplicate 409 -> Staff Processing & Cross-Matchmaker Isolation
    receivedWebhooks.length = 0;

    // Self match request rejected
    const selfReq = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${tokenM}` },
      payload: { toGuestCode: guestCodeM },
    });
    expect(selfReq.statusCode).toBe(400);

    // V4.2 default enables VIP paywall on client match-requests; disable for legacy free-guest V2.0 flow
    await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vipRequireForMatchRequest: false },
    });

    // Valid match request M -> F (handled by M's ownerMatchmaker = Matchmaker A!)
    const reqCreate = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${tokenM}` },
      payload: {
        toGuestCode: guestCodeF,
        note: '很欣赏她的设计品味，希望张老师帮忙牵线认识一下！',
      },
    });
    expect(reqCreate.statusCode).toBe(201);
    const reqBody = reqCreate.json();
    expect(reqBody.ok).toBe(true);
    expect(reqBody.matchmakerName).toBe('张老师');
    expect(reqBody.contactWechat).toBe('zhang_matchmaker_vx');
    expect(reqBody.request.toGuestCode).toBe(guestCodeF);
    expect(reqBody.request.toDisplayTitle).toBe('96年 · 苏小姐姐');
    expect(reqBody.request.toCoverPhotoId).toBe(coverPhotoF);
    expect(reqBody.request.isMutual).toBe(true);
    expect(reqBody.request.status).toBe('pending');
    const matchRequestId = Number(reqBody.request.id);

    // Match request webhook delivered!
    await waitFor(() => receivedWebhooks.some((w) => w.body.event === 'match_request.created'));
    const mrHook = receivedWebhooks.find((w) => w.body.event === 'match_request.created');
    expect(mrHook).toBeTruthy();
    expect(mrHook?.body.title).toContain('双向奔赴牵线申请');
    expect(mrHook?.body.handlerMatchmakerName).toBe('张老师');

    // Duplicate pending request within 24h returns 409
    const dupReq = await created.app.inject({
      method: 'POST',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${tokenM}` },
      payload: { toGuestCode: guestCodeF, note: '再发一次' },
    });
    expect(dupReq.statusCode).toBe(409);

    // Matchmaker A sees it; Matchmaker B sees 0 and gets 403 on PATCH!
    const mmAReqs = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(mmAReqs.statusCode).toBe(200);
    expect(mmAReqs.json().total).toBe(1);
    expect(mmAReqs.json().pendingCount).toBe(1);
    expect(mmAReqs.json().items[0].fromFullName).toBe('陈志远');
    expect(mmAReqs.json().items[0].toFullName).toBe('苏婉清');
    expect(mmAReqs.json().items[0].toOwnerMatchmakerName).toBe('李老师');

    const mmBReqs = await created.app.inject({
      method: 'GET',
      url: '/api/matchmaker/match-requests',
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(mmBReqs.statusCode).toBe(200);
    expect(mmBReqs.json().total).toBe(0);

    const mmBForbiddenPatch = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${matchRequestId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: { status: 'contacted', matchmakerReply: '越权修改' },
    });
    expect(mmBForbiddenPatch.statusCode).toBe(403);

    // Matchmaker A updates status to 'contacted' with reply
    const mmAPatch = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/match-requests/${matchRequestId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'contacted', matchmakerReply: '已联系李老师协调周六下午咖啡厅见面！' },
    });
    expect(mmAPatch.statusCode).toBe(200);
    expect(mmAPatch.json().item.status).toBe('contacted');
    expect(mmAPatch.json().item.matchmakerReply).toBe('已联系李老师协调周六下午咖啡厅见面！');

    // Guest M sees updated status & reply in GET /api/client/match-requests
    const clientReqs = await created.app.inject({
      method: 'GET',
      url: '/api/client/match-requests',
      headers: { authorization: `Bearer ${tokenM}` },
    });
    expect(clientReqs.statusCode).toBe(200);
    expect(clientReqs.json().items).toHaveLength(1);
    expect(clientReqs.json().items[0].status).toBe('contacted');
    expect(clientReqs.json().items[0].matchmakerReply).toBe('已联系李老师协调周六下午咖啡厅见面！');

    // Admin sees global match requests with handlerId & status filters and completes it
    const adminReqs = await created.app.inject({
      method: 'GET',
      url: `/api/admin/match-requests?handlerId=${mmAId}&status=contacted`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminReqs.statusCode).toBe(200);
    expect(adminReqs.json().total).toBe(1);
    expect(adminReqs.json().pendingCount).toBe(0);

    const adminComplete = await created.app.inject({
      method: 'PATCH',
      url: `/api/admin/match-requests/${matchRequestId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'completed', matchmakerReply: '双方已线下顺利见面' },
    });
    expect(adminComplete.statusCode).toBe(200);
    expect(adminComplete.json().item.status).toBe('completed');
    expect(adminComplete.json().item.matchmakerReply).toBe('双方已线下顺利见面');

    // Ensure mmBId referenced cleanly
    expect(mmBId).toBeGreaterThan(0);
  });

  it('V2.1 Publish to Square: adoptRawPhotoAsShowcase (copy isolation, 403 cross-owner, alreadyShowcase, maxPhotos, 507 block) & batch-publish (matchmaker isolation, adoptRawPhotoIfEmpty, unpublish, admin cross-matchmaker)', async () => {
    // Helper to create a public submission with 1 raw photo
    async function createSubmissionWithRawPhoto(
      qrCode: string,
      fullName: string,
      gender: 'male' | 'female',
      phone: string,
      city: string
    ): Promise<{ submissionId: number; guestCode: string; rawPhotoId: string }> {
      const png = await createSamplePng(40, 150, 180);
      const mp = buildMultipart('file', 'raw.png', 'image/png', png);
      const upRes = await created.app.inject({
        method: 'POST',
        url: '/api/public/upload-photo',
        headers: { 'content-type': `multipart/form-data; boundary=${mp.boundary}` },
        payload: mp.payload,
      });
      expect(upRes.statusCode).toBe(200);
      const uploaded = upRes.json() as { photoId: string; uploadToken: string };

      const subRes = await submitPublic(qrCode, {
        fullName,
        gender,
        birthYear: 1995,
        phone,
        city,
        education: '本科',
        occupation: '教师',
        maritalStatus: '未婚',
        photos: [{ photoId: uploaded.photoId, uploadToken: uploaded.uploadToken }],
      });
      expect(subRes.statusCode).toBe(201);
      return {
        submissionId: Number(subRes.json().submissionId),
        guestCode: String(subRes.json().guestCode),
        rawPhotoId: uploaded.photoId,
      };
    }

    // Create 3 clients under Matchmaker A (A1, A2, AInvalid) and 1 client under Matchmaker B (B1)
    const clientA1 = await createSubmissionWithRawPhoto(mmAQr, '赵一宁', 'female', '13883000001', '成都');
    const clientA2 = await createSubmissionWithRawPhoto(mmAQr, '钱二川', 'male', '13883000002', '成都');
    const clientAInvalid = await createSubmissionWithRawPhoto(mmAQr, '孙作废', 'female', '13883000003', '成都');
    const clientB1 = await createSubmissionWithRawPhoto(mmBQr, '周彼岸', 'female', '13883000004', '成都');

    // Mark clientAInvalid as 'invalid'
    const markInv = await created.app.inject({
      method: 'PATCH',
      url: `/api/matchmaker/submissions/${clientAInvalid.submissionId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { status: 'invalid' },
    });
    expect(markInv.statusCode).toBe(200);

    // 1. Cross-matchmaker adopt-showcase MUST return 403!
    const crossAdopt = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${clientB1.submissionId}/photos/${clientB1.rawPhotoId}/adopt-showcase`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(crossAdopt.statusCode).toBe(403);

    // 2. Matchmaker A adopts raw photo of own client A1 -> 201 showcase copy
    const adoptA1 = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${clientA1.submissionId}/photos/${clientA1.rawPhotoId}/adopt-showcase`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(adoptA1.statusCode).toBe(201);
    const adoptedBody = adoptA1.json();
    expect(adoptedBody.ok).toBe(true);
    expect(adoptedBody.photo.photoType).toBe('showcase');
    expect(adoptedBody.photo.id).not.toBe(clientA1.rawPhotoId);
    const adoptedShowcaseId = adoptedBody.photo.id as string;

    // Re-adopting an already-showcase photo returns 200 { ok: true, alreadyShowcase: true }
    const adoptAlready = await created.app.inject({
      method: 'POST',
      url: `/api/matchmaker/submissions/${clientA1.submissionId}/photos/${adoptedShowcaseId}/adopt-showcase`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(adoptAlready.statusCode).toBe(200);
    expect(adoptAlready.json().ok).toBe(true);
    expect(adoptAlready.json().alreadyShowcase).toBe(true);
    expect(adoptAlready.json().photo.id).toBe(adoptedShowcaseId);

    // Verify ownership_logs recorded adopt action
    const adoptLogs = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?action=edit_profile&keyword=${encodeURIComponent('采纳客户原始照片为对外公开展示照')}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adoptLogs.statusCode).toBe(200);
    expect(adoptLogs.json().total).toBeGreaterThanOrEqual(1);

    // Before guest_public_visible = 1, even showcase photo is 404 on /api/client/media
    const beforePubMedia = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${adoptedShowcaseId}`,
    });
    expect(beforePubMedia.statusCode).toBe(404);

    // 3. Test storage 95% block -> 507 STORAGE_FULL_BLOCKED on adopt-showcase
    created.ctx.config.simulatedStorageUsagePercent = 96;
    try {
      const blockedAdopt = await created.app.inject({
        method: 'POST',
        url: `/api/matchmaker/submissions/${clientA2.submissionId}/photos/${clientA2.rawPhotoId}/adopt-showcase`,
        headers: { authorization: `Bearer ${mmAToken}` },
      });
      expect(blockedAdopt.statusCode).toBe(507);
      expect(blockedAdopt.json().code).toBe('STORAGE_FULL_BLOCKED');
    } finally {
      created.ctx.config.simulatedStorageUsagePercent = undefined;
    }

    // 4. Matchmaker A batch-publishes [A1 (already has showcase), A2 (0 showcase, 1 raw), AInvalid (invalid), B1 (other matchmaker), 999999 (missing)]
    const mmBatchPub = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/batch-publish',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        submissionIds: [
          clientA1.submissionId,
          clientA2.submissionId,
          clientAInvalid.submissionId,
          clientB1.submissionId,
          999999,
        ],
        visible: true,
        adoptRawPhotoIfEmpty: true,
      },
    });
    expect(mmBatchPub.statusCode).toBe(200);
    expect(mmBatchPub.json()).toEqual({
      ok: true,
      updatedCount: 2,
      skippedCount: 3,
      adoptedPhotoCount: 1, // Only A2 needed auto-adoption; A1 already had a showcase photo!
      updatedIds: [clientA1.submissionId, clientA2.submissionId],
    });

    // Verify original raw photo of A1 STILL returns 404 on /api/client/media/:rawId!
    const rawBlockedA1 = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${clientA1.rawPhotoId}`,
    });
    expect(rawBlockedA1.statusCode).toBe(404);

    // Verify newly adopted showcase copy of A1 returns 200 image/webp (both orig & thumb)!
    const showOkA1 = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${adoptedShowcaseId}`,
    });
    expect(showOkA1.statusCode).toBe(200);
    expect(showOkA1.headers['content-type']).toBe('image/webp');

    const showOkA1Thumb = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${adoptedShowcaseId}?type=thumb`,
    });
    expect(showOkA1Thumb.statusCode).toBe(200);
    expect(showOkA1Thumb.headers['content-type']).toBe('image/webp');

    // Verify A1 and A2 appear on /api/client/square, while AInvalid and B1 do NOT!
    const sqAfterMmPub = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=成都&pageSize=50',
    });
    expect(sqAfterMmPub.statusCode).toBe(200);
    const sqCodesAfterMm = (sqAfterMmPub.json().items as Array<{ guestCode: string; showcasePhotos: Array<{ id: string }> }>);
    expect(sqCodesAfterMm.some((c) => c.guestCode === clientA1.guestCode)).toBe(true);
    expect(sqCodesAfterMm.some((c) => c.guestCode === clientA2.guestCode)).toBe(true);
    expect(sqCodesAfterMm.some((c) => c.guestCode === clientAInvalid.guestCode)).toBe(false);
    expect(sqCodesAfterMm.some((c) => c.guestCode === clientB1.guestCode)).toBe(false);

    // Verify A2's auto-adopted showcase photo is served, while A2's raw photo stays 404!
    const cardA2 = sqCodesAfterMm.find((c) => c.guestCode === clientA2.guestCode)!;
    expect(cardA2.showcasePhotos).toHaveLength(1);
    expect(cardA2.showcasePhotos[0].id).not.toBe(clientA2.rawPhotoId);

    const rawBlockedA2 = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${clientA2.rawPhotoId}`,
    });
    expect(rawBlockedA2.statusCode).toBe(404);

    const showOkA2 = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${cardA2.showcasePhotos[0].id}`,
    });
    expect(showOkA2.statusCode).toBe(200);
    expect(showOkA2.headers['content-type']).toBe('image/webp');

    // Deleting adopted showcase copy MUST NOT break the original raw photo!
    const delShowcaseA1 = await created.app.inject({
      method: 'DELETE',
      url: `/api/matchmaker/submissions/${clientA1.submissionId}/photos/${adoptedShowcaseId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(delShowcaseA1.statusCode).toBe(200);

    const staffRawStillOk = await created.app.inject({
      method: 'GET',
      url: `/api/media/${clientA1.rawPhotoId}`,
      headers: { authorization: `Bearer ${mmAToken}` },
    });
    expect(staffRawStillOk.statusCode).toBe(200);
    expect(staffRawStillOk.headers['content-type']).toBe('image/webp');

    // 5. Matchmaker A batch-unpublishes A1 & A2 (still skips B1) -> both disappear from /api/client/square!
    const mmBatchUnpub = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/batch-publish',
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: {
        submissionIds: [clientA1.submissionId, clientA2.submissionId, clientB1.submissionId],
        visible: false,
      },
    });
    expect(mmBatchUnpub.statusCode).toBe(200);
    expect(mmBatchUnpub.json()).toEqual({
      ok: true,
      updatedCount: 2,
      skippedCount: 1,
      adoptedPhotoCount: 0,
      updatedIds: [clientA1.submissionId, clientA2.submissionId],
    });

    const sqAfterUnpub = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=成都&pageSize=50',
    });
    expect(sqAfterUnpub.statusCode).toBe(200);
    expect(
      (sqAfterUnpub.json().items as Array<{ guestCode: string }>).some(
        (c) => c.guestCode === clientA1.guestCode || c.guestCode === clientA2.guestCode
      )
    ).toBe(false);

    // 6. Admin adopt-showcase & batch-publish works across Matchmaker A & Matchmaker B!
    const adminAdoptB1 = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${clientB1.submissionId}/photos/${clientB1.rawPhotoId}/adopt-showcase`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminAdoptB1.statusCode).toBe(201);
    const adminAdoptedB1Id = adminAdoptB1.json().photo.id as string;

    // Hit maxPhotos=2 limit on B1 via a second adopt + third rejected with 400 TOO_MANY_PHOTOS
    const adminAdoptB1Second = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${clientB1.submissionId}/photos/${clientB1.rawPhotoId}/adopt-showcase`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminAdoptB1Second.statusCode).toBe(201);

    const adminAdoptB1Third = await created.app.inject({
      method: 'POST',
      url: `/api/admin/submissions/${clientB1.submissionId}/photos/${clientB1.rawPhotoId}/adopt-showcase`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminAdoptB1Third.statusCode).toBe(400);
    expect(adminAdoptB1Third.json().code).toBe('TOO_MANY_PHOTOS');

    // Admin batch-publishes across Matchmaker A (A1, currently 0 showcase after delete) and Matchmaker B (B1, 2 showcase)
    const adminBatchPub = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [clientA1.submissionId, clientB1.submissionId, clientAInvalid.submissionId],
        visible: true,
        adoptRawPhotoIfEmpty: true,
      },
    });
    expect(adminBatchPub.statusCode).toBe(200);
    expect(adminBatchPub.json()).toEqual({
      ok: true,
      updatedCount: 2,
      skippedCount: 1, // invalid record skipped
      adoptedPhotoCount: 1, // A1 got auto-adopted, B1 already had showcase photos
      updatedIds: [clientA1.submissionId, clientB1.submissionId],
    });

    const sqAfterAdminPub = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?city=成都&pageSize=50',
    });
    expect(sqAfterAdminPub.statusCode).toBe(200);
    const adminSqItems = sqAfterAdminPub.json().items as Array<{
      guestCode: string;
      showcasePhotos: Array<{ id: string }>;
    }>;
    expect(adminSqItems.some((c) => c.guestCode === clientA1.guestCode)).toBe(true);
    expect(adminSqItems.some((c) => c.guestCode === clientB1.guestCode)).toBe(true);
    expect(adminSqItems.some((c) => c.guestCode === clientAInvalid.guestCode)).toBe(false);

    // B1's showcase photo is accessible while B1's raw photo remains 404
    const mediaB1Show = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${adminAdoptedB1Id}`,
    });
    expect(mediaB1Show.statusCode).toBe(200);
    expect(mediaB1Show.headers['content-type']).toBe('image/webp');

    const mediaB1Raw = await created.app.inject({
      method: 'GET',
      url: `/api/client/media/${clientB1.rawPhotoId}`,
    });
    expect(mediaB1Raw.statusCode).toBe(404);
  });

  it('V2.2 Featured Guests (unlimited count via profile & batch-publish) & Unauthenticated Row-1 Security Gate', async () => {
    // Helper to create quick public guest under a matchmaker
    async function createQuickGuest(
      qrCode: string,
      fullName: string,
      gender: 'male' | 'female',
      phone: string,
      city: string,
      clientPassword?: string
    ): Promise<{ submissionId: number; guestCode: string; clientToken?: string }> {
      const res = await submitPublic(qrCode, {
        fullName,
        gender,
        birthYear: 1994,
        phone,
        city,
        education: '硕士',
        occupation: '金融分析师',
        maritalStatus: '未婚',
        ...(clientPassword ? { clientPassword } : {}),
      });
      expect(res.statusCode).toBe(201);
      const data = res.json();
      return {
        submissionId: Number(data.submissionId),
        guestCode: String(data.guestCode),
        clientToken: data.clientToken ? String(data.clientToken) : undefined,
      };
    }

    // Create 5 candidates to mark featured (proving NO cap above 3!) + 2 non-featured + 1 logged-in viewer
    const f1 = await createQuickGuest(mmAQr, '精选一', 'female', '13884000001', '深圳');
    const f2 = await createQuickGuest(mmAQr, '精选二', 'male', '13884000002', '深圳');
    const f3 = await createQuickGuest(mmBQr, '精选三', 'female', '13884000003', '深圳');
    const f4 = await createQuickGuest(mmBQr, '精选四', 'male', '13884000004', '深圳');
    const f5 = await createQuickGuest(mmAQr, '精选五', 'female', '13884000005', '深圳');
    const normal1 = await createQuickGuest(mmAQr, '普通一', 'female', '13884000006', '深圳');
    const normal2 = await createQuickGuest(mmBQr, '普通二', 'male', '13884000007', '深圳');
    const viewerGuest = await createQuickGuest(
      mmAQr,
      '浏览会员',
      'male',
      '13884000008',
      '深圳',
      'ViewerPass88'
    );
    const viewerToken = viewerGuest.clientToken!;

    // Client CANNOT self-promote to isFeatured via /api/client/me/soul-profile
    const selfPromo = await created.app.inject({
      method: 'PUT',
      url: '/api/client/me/soul-profile',
      headers: { authorization: `Bearer ${viewerToken}` },
      payload: { isFeatured: true, guestNickname: '普通会员昵称' },
    });
    expect(selfPromo.statusCode).toBe(200);
    expect(selfPromo.json().profile.isFeatured).toBe(false);

    // 1. Matchmaker A marks f1 & f2 public + isFeatured: true via PUT .../profile (checks audit log '红娘精选')
    for (const target of [f1, f2]) {
      const editRes = await created.app.inject({
        method: 'PUT',
        url: `/api/matchmaker/submissions/${target.submissionId}/profile`,
        headers: { authorization: `Bearer ${mmAToken}` },
        payload: { guestPublicVisible: true, isFeatured: true },
      });
      expect(editRes.statusCode).toBe(200);
      expect(editRes.json().item.guestPublicVisible).toBe(true);
      expect(editRes.json().item.isFeatured).toBe(true);
    }

    // Verify audit log recorded '红娘精选'
    const featuredLogs = await created.app.inject({
      method: 'GET',
      url: `/api/admin/audit-logs?action=edit_profile&keyword=${encodeURIComponent('红娘精选')}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(featuredLogs.statusCode).toBe(200);
    expect(featuredLogs.json().total).toBeGreaterThanOrEqual(2);

    // Matchmaker A CANNOT mark Matchmaker B's guest f3 via PUT .../profile -> 403
    const crossEdit = await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${f3.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isFeatured: true },
    });
    expect(crossEdit.statusCode).toBe(403);

    // 2. Matchmaker B marks f3 & f4 public + isFeatured: true via POST .../batch-publish
    const mmBBatch = await created.app.inject({
      method: 'POST',
      url: '/api/matchmaker/submissions/batch-publish',
      headers: { authorization: `Bearer ${mmBToken}` },
      payload: {
        submissionIds: [f3.submissionId, f4.submissionId],
        visible: true,
        isFeatured: true,
      },
    });
    expect(mmBBatch.statusCode).toBe(200);
    expect(mmBBatch.json().updatedCount).toBe(2);

    // Verify f3 & f4 persisted isFeatured = true
    const f3Detail = await created.app.inject({
      method: 'GET',
      url: `/api/matchmaker/submissions/${f3.submissionId}`,
      headers: { authorization: `Bearer ${mmBToken}` },
    });
    expect(f3Detail.statusCode).toBe(200);
    expect(f3Detail.json().isFeatured).toBe(true);

    // 3. Admin marks f5 public + isFeatured: true via PUT /api/admin/submissions/:id/profile (5 featured total -> no cap!)
    const adminEditF5 = await created.app.inject({
      method: 'PUT',
      url: `/api/admin/submissions/${f5.submissionId}/profile`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { guestPublicVisible: true, isFeatured: true },
    });
    expect(adminEditF5.statusCode).toBe(200);
    expect(adminEditF5.json().item.isFeatured).toBe(true);

    // Admin batch-publishes normal1 & normal2 across matchmakers with isFeatured omitted (stays false)
    const adminBatchNorm = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        submissionIds: [normal1.submissionId, normal2.submissionId],
        visible: true,
      },
    });
    expect(adminBatchNorm.statusCode).toBe(200);
    expect(adminBatchNorm.json().updatedCount).toBe(2);

    // Admin batch-unpublishes f5 WITHOUT passing isFeatured -> leaves is_featured=1 intact, then re-publishes
    const unpubKeepFeatured = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { submissionIds: [f5.submissionId], visible: false },
    });
    expect(unpubKeepFeatured.statusCode).toBe(200);
    const f5AfterUnpub = await created.app.inject({
      method: 'GET',
      url: `/api/admin/submissions/${f5.submissionId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(f5AfterUnpub.json().guestPublicVisible).toBe(false);
    expect(f5AfterUnpub.json().isFeatured).toBe(true);

    const repubF5 = await created.app.inject({
      method: 'POST',
      url: '/api/admin/submissions/batch-publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { submissionIds: [f5.submissionId], visible: true, isFeatured: true },
    });
    expect(repubF5.statusCode).toBe(200);

    // Also verify ClientSelfProfile reflects isFeatured when staff toggles viewerGuest to featured & back
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${viewerGuest.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isFeatured: true },
    });
    const viewerMeFeatured = await created.app.inject({
      method: 'GET',
      url: '/api/client/me',
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(viewerMeFeatured.statusCode).toBe(200);
    expect(viewerMeFeatured.json().profile.isFeatured).toBe(true);
    await created.app.inject({
      method: 'PUT',
      url: `/api/matchmaker/submissions/${viewerGuest.submissionId}/profile`,
      headers: { authorization: `Bearer ${mmAToken}` },
      payload: { isFeatured: false },
    });

    // Explicitly configure guestPreviewLimit=3 for this V2.2 top-3 featured preview gate scenario (V5.4 raised default to 6)
    const setPreview3 = await created.app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { guestPreviewLimit: 3 },
    });
    expect(setPreview3.statusCode).toBe(200);

    // 4. Unauthenticated GET /api/client/square?page=2&pageSize=20 MUST force page=1, pageSize=3, guestPreviewLimited=true, featured first!
    const anonSquare = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?page=2&pageSize=20',
    });
    expect(anonSquare.statusCode).toBe(200);
    const anonBody = anonSquare.json() as {
      items: Array<{ guestCode: string; isFeatured: boolean }>;
      total: number;
      page: number;
      pageSize: number;
      featuredCount: number;
      guestPreviewLimited: boolean;
      guestPreviewLimit: number;
    };
    expect(anonBody.page).toBe(1);
    expect(anonBody.pageSize).toBe(3);
    expect(anonBody.guestPreviewLimit).toBe(3);
    expect(anonBody.guestPreviewLimited).toBe(true);
    expect(anonBody.items).toHaveLength(3);
    expect(anonBody.total).toBeGreaterThanOrEqual(7);
    expect(anonBody.featuredCount).toBe(5);
    expect(anonBody.items.every((c) => c.isFeatured === true)).toBe(true);

    const top3Codes = anonBody.items.map((c) => c.guestCode);

    // 5. Unauthenticated GET /api/client/square/:guestCode -> 200 for all top-3 preview cards, 401 LOGIN_REQUIRED for 4th+ guest!
    for (const previewCode of top3Codes) {
      const okPreview = await created.app.inject({
        method: 'GET',
        url: `/api/client/square/${previewCode}`,
      });
      expect(okPreview.statusCode).toBe(200);
      expect(okPreview.json().guestCode).toBe(previewCode);
      expect(okPreview.json().isFeatured).toBe(true);
    }

    // 4th+ featured guest (not in top3Codes) AND non-featured guest MUST return 401 LOGIN_REQUIRED for unauthenticated visitor!
    const allFeaturedCodes = [f1.guestCode, f2.guestCode, f3.guestCode, f4.guestCode, f5.guestCode];
    const hiddenFeaturedCode = allFeaturedCodes.find((c) => !top3Codes.includes(c))!;
    expect(hiddenFeaturedCode).toBeTruthy();

    for (const lockedCode of [hiddenFeaturedCode, normal1.guestCode, normal2.guestCode]) {
      const lockedRes = await created.app.inject({
        method: 'GET',
        url: `/api/client/square/${lockedCode}`,
      });
      expect(lockedRes.statusCode).toBe(401);
      expect(lockedRes.json().code).toBe('LOGIN_REQUIRED');
      expect(lockedRes.json().error).toBe('登录后即可查看全部嘉宾详情');
    }

    // 6. Logged-in client GET /api/client/square returns ALL guests (guestPreviewLimited: false), featured strictly before non-featured!
    const authSquare = await created.app.inject({
      method: 'GET',
      url: '/api/client/square?page=1&pageSize=50',
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(authSquare.statusCode).toBe(200);
    const authBody = authSquare.json() as {
      items: Array<{ guestCode: string; isFeatured: boolean }>;
      total: number;
      page: number;
      pageSize: number;
      featuredCount: number;
      guestPreviewLimited: boolean;
      guestPreviewLimit: number;
    };
    expect(authBody.guestPreviewLimited).toBe(false);
    expect(authBody.guestPreviewLimit).toBe(3);
    expect(authBody.page).toBe(1);
    expect(authBody.pageSize).toBe(50);
    expect(authBody.items.length).toBe(authBody.total);
    expect(authBody.total).toBeGreaterThanOrEqual(7);
    expect(authBody.featuredCount).toBe(5);

    // Verify strict ordering: first 5 are ALL featured, all remaining are non-featured!
    const firstNonFeaturedIdx = authBody.items.findIndex((c) => !c.isFeatured);
    expect(firstNonFeaturedIdx).toBe(5);
    expect(authBody.items.slice(0, 5).every((c) => c.isFeatured === true)).toBe(true);
    expect(authBody.items.slice(5).every((c) => c.isFeatured === false)).toBe(true);

    // Logged-in client can open 4th+ guest detail without 401!
    const authLockedDetail = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${hiddenFeaturedCode}`,
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(authLockedDetail.statusCode).toBe(200);
    expect(authLockedDetail.json().guestCode).toBe(hiddenFeaturedCode);
    expect(authLockedDetail.json().isFeatured).toBe(true);

    const authNormalDetail = await created.app.inject({
      method: 'GET',
      url: `/api/client/square/${normal1.guestCode}`,
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(authNormalDetail.statusCode).toBe(200);
    expect(authNormalDetail.json().isFeatured).toBe(false);

    // 7. featuredOnly=true & featuredOnly=1 filter cleanly for logged-in client
    for (const flag of ['true', '1']) {
      const featuredOnlyRes = await created.app.inject({
        method: 'GET',
        url: `/api/client/square?featuredOnly=${flag}&pageSize=50`,
        headers: { authorization: `Bearer ${viewerToken}` },
      });
      expect(featuredOnlyRes.statusCode).toBe(200);
      const foBody = featuredOnlyRes.json() as {
        items: Array<{ guestCode: string; isFeatured: boolean }>;
        total: number;
        featuredCount: number;
        guestPreviewLimited: boolean;
      };
      expect(foBody.guestPreviewLimited).toBe(false);
      expect(foBody.total).toBe(5);
      expect(foBody.featuredCount).toBe(5);
      expect(foBody.items).toHaveLength(5);
      expect(foBody.items.every((c) => c.isFeatured === true)).toBe(true);
    }
  });
});
